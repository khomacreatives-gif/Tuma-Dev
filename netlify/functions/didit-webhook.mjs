/**
 * TUMA Netlify Serverless Function: Didit KYC Webhook Listener (/api/didit-webhook)
 * Verifies V2 HMAC signature, enforces 300s freshness, validates webhook_type, workflow_id, and session_id
 * against stored runner verifications, and applies conservative timestamp ordering (ts > existingTs, or exact eventId match for ts === existingTs).
 */
import crypto from 'node:crypto';
import { getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

function shortenFloats(v) {
  if (Array.isArray(v)) return v.map(shortenFloats);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, shortenFloats(x)]),
    );
  }
  if (typeof v === 'number' && !Number.isInteger(v) && v % 1 === 0) return Math.trunc(v);
  return v;
}

function sortKeys(v) {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v && typeof v === 'object') {
    return Object.keys(v)
      .sort()
      .reduce((acc, k) => {
        acc[k] = sortKeys(v[k]);
        return acc;
      }, {});
  }
  return v;
}

const DIDIT_STATUS_MAP = {
  'Approved': 'approved',
  'Declined': 'declined',
  'In Review': 'in_review',
  'Resubmitted': 'resubmitted',
  'Kyc Expired': 'kyc_expired',
};

export async function defaultHandler(req, context) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  const raw = await req.text();
  const sig = req.headers.get('x-signature-v2') || '';
  const secret = process.env.DIDIT_WEBHOOK_SECRET?.trim();

  if (!secret) {
    return jsonResponse(500, { error: 'Webhook secret not configured' });
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON' });
  }

  const canonical = JSON.stringify(sortKeys(shortenFloats(parsed)));
  const expected = crypto
    .createHmac('sha256', secret)
    .update(canonical, 'utf8')
    .digest('hex');

  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))
  ) {
    return jsonResponse(401, { error: 'Bad signature' });
  }

  const ts = Number(parsed.timestamp || parsed.created_at || Date.now() / 1000);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) {
    return jsonResponse(401, { error: 'Stale timestamp' });
  }

  // Validate webhook type
  if (parsed.webhook_type && parsed.webhook_type !== 'status.updated') {
    return jsonResponse(200, { success: true, ignored: true, reason: 'unsupported_webhook_type' });
  }

  const db = getAdminDb();
  const eventId = parsed.event_id;
  const uid = parsed.vendor_data;
  const providerStatus = parsed.status;
  const workflowId = parsed.workflow_id;
  const sessionId = parsed.session_id;

  if (!eventId || !uid || typeof uid !== 'string') {
    return jsonResponse(400, { error: 'Missing required event identifiers or vendor data.' });
  }

  const eventRef = db.collection('didit_webhook_events').doc(eventId);
  const userRef = db.collection('users').doc(uid);
  const verificationRef = db.collection('runner_verifications').doc(uid);

  try {
    const outcome = await db.runTransaction(async (transaction) => {
      const [eventSnap, verificationSnap, userSnap] = await Promise.all([
        transaction.get(eventRef),
        transaction.get(verificationRef),
        transaction.get(userRef),
      ]);

      if (eventSnap.exists) {
        return 'duplicate';
      }

      if (!verificationSnap.exists || !userSnap.exists || userSnap.get('role') !== 'runner') {
        return 'unmatched';
      }

      const storedWorkflowId = verificationSnap.get('workflowId');
      const storedSessionId = verificationSnap.get('sessionId');

      // Validate workflow_id and session_id against stored record
      if (workflowId && storedWorkflowId && workflowId !== storedWorkflowId) {
        return 'invalid_workflow';
      }
      if (sessionId && storedSessionId && sessionId !== storedSessionId) {
        return 'invalid_session';
      }

      const existingTs = Number(verificationSnap.get('webhookTimestamp') || 0);
      const existingEventId = verificationSnap.get('providerEventId');

      // Conservative timestamp ordering:
      // - If ts < existingTs, ignore as stale.
      // - If ts === existingTs, only process if eventId matches existingEventId (idempotent duplicate). Otherwise ignore ambiguous equal-timestamp updates.
      if (ts < existingTs) {
        transaction.set(eventRef, {
          eventId,
          sessionId: sessionId || storedSessionId,
          runnerUid: uid,
          providerStatus,
          ignoredAsStale: true,
          receivedAt: FieldValue.serverTimestamp(),
        });
        return 'stale';
      }

      if (ts === existingTs && existingEventId && eventId !== existingEventId) {
        transaction.set(eventRef, {
          eventId,
          sessionId: sessionId || storedSessionId,
          runnerUid: uid,
          providerStatus,
          ignoredAsAmbiguous: true,
          receivedAt: FieldValue.serverTimestamp(),
        });
        return 'ambiguous_equal_timestamp';
      }

      // Atomically write event record
      transaction.set(eventRef, {
        eventId,
        sessionId: sessionId || storedSessionId,
        runnerUid: uid,
        providerStatus,
        receivedAt: FieldValue.serverTimestamp(),
      });

      const mappedStatus = DIDIT_STATUS_MAP[providerStatus] || 'unknown';
      const updates = {
        providerStatus,
        identityVerificationStatus: mappedStatus,
        webhookTimestamp: ts,
        providerEventId: eventId,
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (providerStatus === 'Approved') {
        updates.operationalApprovalStatus = 'pending'; // independent admin operational approval required
      }

      transaction.set(userRef, updates, { merge: true });
      transaction.set(verificationRef, {
        runnerUid: uid,
        workflowId: workflowId || storedWorkflowId,
        sessionId: sessionId || storedSessionId,
        providerStatus,
        identityStatus: mappedStatus,
        webhookTimestamp: ts,
        providerEventId: eventId,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return 'processed';
    });

    return jsonResponse(200, {
      success: true,
      outcome,
      ...(outcome === 'duplicate' ? { duplicate: true } : {}),
      ...(outcome === 'unmatched' || outcome === 'invalid_workflow' || outcome === 'invalid_session' ? { ignored: true } : {}),
    });
  } catch (err) {
    console.error('[DiditWebhook] Atomic transaction error:', err);
    return jsonResponse(500, { error: 'Internal transaction error processing webhook event.' });
  }
}

export const config = { path: '/api/didit-webhook' };
export default defaultHandler;
