/**
 * TUMA Netlify Serverless Function: Runner Application Review (/api/runner-application-review)
 * Server-side replacement for the Firebase callable reviewRunnerApplication.
 *
 * Preserves the callable's review actions, state transitions, and audit schema,
 * and adds the Stage 1G-B3 protections:
 *  - administrators can never review their own runner application;
 *  - approval cannot reactivate suspended/disabled accounts;
 *  - approval activates the runner account only when verified email AND
 *    Didit-approved identity are both established server-side. This endpoint
 *    never marks identity verified itself: Didit remains the identity
 *    authority and operational approval remains a separate decision.
 * Uses a genuine Firebase Admin SDK Firestore transaction (via dynamic
 * import, matching the claim-support-ticket pattern) so concurrent
 * administrators cannot apply conflicting decisions.
 */

import crypto from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { ServerAuthError, getAdminDbAdminSDK, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';

const ADMIN_ROLES = ['operations_admin', 'admin', 'super_admin'];
const REVIEW_ACTIONS = ['approved', 'needs_follow_up', 'declined'];
const REVIEWABLE_STATUSES = ['pending_review', 'needs_follow_up'];
const PROTECTED_ACCOUNT_STATUSES = ['suspended', 'disabled'];

function httpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

export function createRunnerApplicationReviewHandler({
  verifyToken = verifyFirebaseToken,
  getDbAdminSDK = getAdminDbAdminSDK,
} = {}) {
  return async function handleRunnerApplicationReview(req) {
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        // No requireVerifiedEmail: matches requireOperationsAdmin in the
        // callable (and the ops-admin exemption used across admin endpoints).
        allowedRoles: ADMIN_ROLES,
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
        message: err?.message || 'An active TUMA Operations administrator is required.',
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

    const runnerUid = typeof body?.runnerUid === 'string' ? body.runnerUid.trim() : '';
    const action = body?.action;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(runnerUid)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'A valid Runner UID is required.',
      });
    }
    if (!REVIEW_ACTIONS.includes(action)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Choose a valid application decision.',
      });
    }

    // Self-review prevention: the actor UID comes exclusively from the
    // verified token. An administrator must never decide their own runner
    // application, regardless of the requested action.
    if (authUser.uid === runnerUid) {
      return jsonResponse(403, {
        success: false,
        error: 'permission-denied',
        message: 'Administrators cannot review their own runner application.',
      });
    }

    let adminDb;
    try {
      adminDb = await getDbAdminSDK();
    } catch (err) {
      console.error('[RunnerApplicationReview] Failed to initialise Admin SDK:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not review runner application right now. Please try again.',
      });
    }

    const applicationRef = adminDb.collection('runner_applications').doc(runnerUid);
    const userRef = adminDb.collection('users').doc(runnerUid);
    const auditRef = adminDb.collection('runner_application_reviews').doc(crypto.randomUUID());
    const operationalApprovalStatus = action === 'approved'
      ? 'approved'
      : action === 'declined'
        ? 'rejected'
        : 'pending';

    try {
      await adminDb.runTransaction(async (transaction) => {
        // Read every affected document before any write in this transaction.
        const [applicationSnap, userSnap] = await Promise.all([
          transaction.get(applicationRef),
          transaction.get(userRef),
        ]);

        // Defense in depth: re-check self-review inside the transaction
        // against the trusted token UID.
        if (authUser.uid === runnerUid) {
          throw httpError(403, 'permission-denied', 'Administrators cannot review their own runner application.');
        }

        if (
          !applicationSnap.exists ||
          !userSnap.exists ||
          userSnap.get('role') !== 'runner' ||
          applicationSnap.get('runnerUid') !== runnerUid
        ) {
          throw httpError(404, 'not-found', 'Runner application not found.');
        }

        const previousStatus = applicationSnap.get('status');
        if (!REVIEWABLE_STATUSES.includes(previousStatus)) {
          throw httpError(409, 'failed-precondition', 'This application has already received a final decision.');
        }

        const accountStatus = userSnap.get('accountStatus');

        if (action === 'approved') {
          // Ordinary approval must never reactivate a suspended/disabled account.
          if (PROTECTED_ACCOUNT_STATUSES.includes(accountStatus)) {
            throw httpError(409, 'failed-precondition', 'This runner account cannot be reactivated through ordinary application approval.');
          }
          // Activation eligibility (pilot policy): verified email is
          // mandatory, and only Didit can establish identity verification.
          // Approval is rejected (no writes) until both hold server-side;
          // the application simply remains reviewable.
          if (userSnap.get('emailVerified') !== true) {
            throw httpError(409, 'failed-precondition', 'The runner must verify their email address before approval can activate their account.');
          }
          if (userSnap.get('identityVerificationStatus') !== 'approved') {
            throw httpError(409, 'failed-precondition', 'Didit identity verification must be approved before approval can activate this runner account.');
          }
        }

        transaction.update(applicationRef, {
          status: action,
          reviewedByUid: authUser.uid,
          reviewedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        const userUpdate = {
          operationalApprovalStatus,
          updatedAt: FieldValue.serverTimestamp(),
        };
        // Activation happens only on approval (eligibility fully checked
        // above). Suspended/disabled accounts keep their status untouched
        // for non-approval decisions; they are never silently reactivated.
        if (action === 'approved') {
          userUpdate.accountStatus = 'active';
        } else if (!PROTECTED_ACCOUNT_STATUSES.includes(accountStatus)) {
          userUpdate.accountStatus = 'pending';
        }
        transaction.update(userRef, userUpdate);

        // Append-only audit record in the established schema. Didit-owned
        // fields (identityVerificationStatus, providerStatus,
        // contactVerificationStatus) are deliberately never written here.
        transaction.create(auditRef, {
          runnerUid,
          applicationId: applicationSnap.get('applicationId'),
          actorUid: authUser.uid,
          action,
          previousStatus,
          createdAt: FieldValue.serverTimestamp(),
        });
      });

      return jsonResponse(200, { success: true, runnerUid, status: action });
    } catch (err) {
      if (err && typeof err.statusCode === 'number') {
        return jsonResponse(err.statusCode, { success: false, error: err.code, message: err.message });
      }
      console.error('[RunnerApplicationReview] Transaction error:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not review runner application right now. Please try again.',
      });
    }
  };
}

export function createRunnerApplicationReviewNetlifyHandler(deps) {
  const handleRequest = createRunnerApplicationReviewHandler(deps);

  return async function handleRunnerApplicationReviewEvent(event) {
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
      console.error('[RunnerApplicationReview] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Could not review runner application right now. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/runner-application-review' };
export default withNetlifyRequest(createRunnerApplicationReviewNetlifyHandler());
