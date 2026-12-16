/**
 * TUMA Netlify Serverless Function: Support Ticket Claim (/api/claim-support-ticket)
 * Server-side replacement of Firebase callable claimSupportTicket.
 * Verifies Firebase ID token and strictly requires an active authorized administrator.
 * Preserves the original callable's transactional business rules, role-scoped category
 * permissions, duplicate-claim prevention, and audit logging.
 * Uses a genuine Firebase Admin SDK Firestore transaction (via dynamic import,
 * matching the tasks-create.mjs pattern) for serializable isolation.
 */

import crypto from 'node:crypto';
import { ServerAuthError, verifyFirebaseToken, jsonResponse, withNetlifyRequest, getAdminDbAdminSDK } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

const VALID_CLAIM_ROLES = new Set(['super_admin', 'admin', 'operations_admin', 'financial_admin']);

export function createClaimSupportTicketHandler({
  verifyToken = verifyFirebaseToken,
  getDbAdminSDK = getAdminDbAdminSDK,
} = {}) {
  return async function handleClaimSupportTicket(req) {
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        allowedRoles: Array.from(VALID_CLAIM_ROLES),
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(401, {
        success: false,
        error: 'unauthenticated',
        message: err?.message || 'Authentication required.',
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'POST is required.',
      });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Invalid JSON request body.',
      });
    }

    const ticketId = body?.ticketId;
    if (!ticketId || typeof ticketId !== 'string') {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'A valid ticket ID is required.',
      });
    }

    const adminDb = await getDbAdminSDK();

    // Read the ticket document outside transaction first (for quick 404)
    let ticketDoc;
    try {
      ticketDoc = await adminDb.collection('support_tickets').doc(ticketId).get();
    } catch (readErr) {
      console.error('[ClaimSupportTicket] Failed to read ticket:', readErr);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not read support ticket.',
      });
    }

    if (!ticketDoc || !ticketDoc.exists) {
      return jsonResponse(404, {
        success: false,
        error: 'not-found',
        message: 'Support ticket not found.',
      });
    }

    const ticketData = ticketDoc.data() || {};
    const category = ticketData.category || 'general';
    const claimedByUid = ticketData.claimedByUid;
    const fullNameFromTicket = ticketData.claimedByName;

    // Role-scoped access enforcement (exact replica of original callable)
    const role = authUser.role;
    if (role === 'financial_admin' && category !== 'financial') {
      return jsonResponse(403, {
        success: false,
        error: 'permission-denied',
        message: 'Financial administrators can only claim financial support tickets.',
      });
    }
    if (role === 'admin' && !['general', 'operational'].includes(category)) {
      return jsonResponse(403, {
        success: false,
        error: 'permission-denied',
        message: 'Administrators are not authorized for this support category.',
      });
    }
    if (role === 'operations_admin' && !['general', 'operational', 'runner'].includes(category)) {
      return jsonResponse(403, {
        success: false,
        error: 'permission-denied',
        message: 'Operations administrators are not authorized for financial tickets.',
      });
    }

    // Prevent conflicting/duplicate claims (check within transaction)
    if (claimedByUid && claimedByUid !== authUser.uid) {
      return jsonResponse(409, {
        success: false,
        error: 'already-exists',
        message: `Ticket is already claimed by another administrator (${fullNameFromTicket || claimedByUid}).`,
      });
    }

    // Genuine Firestore transaction with serializable isolation
    try {
      const result = await adminDb.runTransaction(async (tx) => {
        // Re-read ticket inside transaction for fresh state
        const ticketSnap = await tx.get(adminDb.collection('support_tickets').doc(ticketId));
        if (!ticketSnap.exists) {
          throw new Error('Support ticket not found during transaction.');
        }
        const data = ticketSnap.data() || {};

        // Re-validate category permission inside transaction
        const txRole = authUser.role;
        const txCategory = data.category || 'general';
        if (txRole === 'financial_admin' && txCategory !== 'financial') {
          throw new Error('Financial administrators can only claim financial support tickets.');
        }
        if (txRole === 'admin' && !['general', 'operational'].includes(txCategory)) {
          throw new Error('Administrators are not authorized for this support category.');
        }
        if (txRole === 'operations_admin' && !['general', 'operational', 'runner'].includes(txCategory)) {
          throw new Error('Operations administrators are not authorized for financial tickets.');
        }

        // Prevent duplicate claims (re-check inside transaction)
        const existingClaimedByUid = data.claimedByUid;
        if (existingClaimedByUid && existingClaimedByUid !== authUser.uid) {
          throw new Error(`Ticket is already claimed by another administrator (${data.claimedByName || existingClaimedByUid}).`);
        }

        const nowIso = new Date().toISOString();
        // verifyFirebaseToken returns no fullName (uid/email/role/status
        // only), so resolve the display name from the profile document —
        // previously this always fell back to the email address.
        const actorSnap = await tx.get(adminDb.collection('users').doc(authUser.uid));
        const fullName = actorSnap.exists
          ? (actorSnap.get('fullName') || authUser.email || 'Administrator')
          : (authUser.email || 'Administrator');

        const assignmentRecord = {
          actorUid: authUser.uid,
          actorName: fullName,
          action: existingClaimedByUid ? 'takeover' : 'claim',
          timestamp: nowIso,
        };

        // Update the ticket: assignHistory uses FieldValue.arrayUnion for atomic append
        await tx.update(adminDb.collection('support_tickets').doc(ticketId), {
          claimedByUid: authUser.uid,
          claimedByName: fullName,
          claimedAt: data.claimedAt || nowIso,
          status: 'in_progress',
          assignedHistory: FieldValue.arrayUnion(assignmentRecord),
          updatedAt: nowIso,
        });

        // Create audit log entry
        const auditId = `ticket-claim-${Date.now()}-${crypto.randomUUID()}`;
        await tx.set(adminDb.collection('admin_audit_logs').doc(auditId), {
          id: auditId,
          action: existingClaimedByUid ? 'support_ticket_takeover' : 'support_ticket_claim',
          actorUid: authUser.uid,
          actorRole: txRole,
          ticketId,
          previousClaimant: existingClaimedByUid || null,
          newClaimant: authUser.uid,
          createdAt: nowIso,
        });

        return { success: true, ticketId, claimedByUid: authUser.uid, claimedByName: fullName };
      });

      return jsonResponse(200, result);
    } catch (err) {
      console.error('[ClaimSupportTicket] Transaction error:', err);
      if (err.message.includes('already claimed')) {
        return jsonResponse(409, {
          success: false,
          error: 'already-exists',
          message: err.message,
        });
      }
      if (err.message.includes('not found')) {
        return jsonResponse(404, {
          success: false,
          error: 'not-found',
          message: err.message,
        });
      }
      if (err.message.includes('authorized') || err.message.includes('permission')) {
        return jsonResponse(403, {
          success: false,
          error: 'permission-denied',
          message: err.message,
        });
      }
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Support ticket claim failed. Please try again.',
      });
    }
  };
}

export function createClaimSupportTicketNetlifyHandler(deps) {
  const handleRequest = createClaimSupportTicketHandler(deps);

  return async function handleClaimSupportTicketEvent(event) {
    try {
      if (event instanceof Request) {
        return handleRequest(event);
      }

      if (!event || typeof event.httpMethod !== 'string') {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          body: JSON.stringify({ success: false, message: 'Invalid request.' }),
        };
      }

      const headers = new Headers();
      for (const [name, value] of Object.entries(event.headers || {})) {
        if (value !== undefined && value !== null) headers.set(name, String(value));
      }
      const body = event.body == null
        ? undefined
        : event.isBase64Encoded
          ? Buffer.from(event.body, 'base64')
          : event.body;
      const request = new Request(event.rawUrl || `http://localhost${event.path || '/'}`, {
        method: event.httpMethod,
        headers,
        body: ['GET', 'HEAD'].includes(event.httpMethod.toUpperCase()) ? undefined : body,
      });
      const response = await handleRequest(request);
      return {
        statusCode: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      };
    } catch (err) {
      console.error('[ClaimSupportTicket] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Support ticket claim failed. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/claim-support-ticket' };
export default withNetlifyRequest(createClaimSupportTicketNetlifyHandler());