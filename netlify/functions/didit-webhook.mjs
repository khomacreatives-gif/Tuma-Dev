/**
 * TUMA Netlify Serverless Function: Didit KYC Webhook Listener (/api/didit-webhook)
 * Verifies V2 HMAC signature, enforces 300s X-Timestamp freshness, validates webhook_type, workflow_id,
 * and session_id against stored runner verifications, and applies conservative timestamp ordering
 * (eventTs > existingTs, or exact eventId match for eventTs === existingTs).
 */
import crypto from 'node:crypto';
import { FieldValue, getAdminDb, jsonResponse, withNetlifyRequest } from './utils/serverAuth.mjs';

const DIDIT_TIMESTAMP_PATTERN = /^\d{1,12}$/;
const DIDIT_SIGNATURE_HEX_PATTERN = /^[0-9a-f]{64}$/i;
const DIDIT_MAX_TIMESTAMP_SKEW_SECONDS = 300;

export const DIDIT_STATUS_MAP = Object.freeze(
  Object.assign(Object.create(null), {
    'Not Started': 'not_started',
    'In Progress': 'in_progress',
    Approved: 'approved',
    Declined: 'declined',
    'In Review': 'in_review',
    'Awaiting User': 'awaiting_user',
    Resubmitted: 'resubmitted',
    Expired: 'expired',
    Abandoned: 'abandoned',
    'Kyc Expired': 'kyc_expired',
  })
);

function shortenFloats(v) {
  if (Array.isArray(v)) return v.map(shortenFloats);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, shortenFloats(x)])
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

export function canonicalizeDiditPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Didit webhook payload must be a JSON object.');
  }
  return JSON.stringify(sortKeys(shortenFloats(payload)));
}

export function mapDiditStatus(providerStatus) {
  if (typeof providerStatus !== 'string') return 'unknown';
  return Object.hasOwn(DIDIT_STATUS_MAP, providerStatus)
    ? DIDIT_STATUS_MAP[providerStatus]
    : 'unknown';
}

function signatureMatches(expectedDigest, candidate) {
  if (typeof candidate !== 'string' || !DIDIT_SIGNATURE_HEX_PATTERN.test(candidate)) {
    return false;
  }
  const suppliedDigest = Buffer.from(candidate, 'hex');
  return (
    suppliedDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(expectedDigest, suppliedDigest)
  );
}

function parseFreshHeaderTimestamp(timestampHeader, nowSeconds) {
  if (typeof timestampHeader !== 'string' || !DIDIT_TIMESTAMP_PATTERN.test(timestampHeader)) {
    return null;
  }
  const timestampSeconds = Number(timestampHeader);
  if (!Number.isSafeInteger(timestampSeconds) || timestampSeconds <= 0) {
    return null;
  }
  if (Math.abs(nowSeconds - timestampSeconds) > DIDIT_MAX_TIMESTAMP_SKEW_SECONDS) {
    return null;
  }
  return timestampSeconds;
}

function getPayloadTimestamp(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const raw = payload.timestamp;
  if (raw === undefined || raw === null || raw === '') return null;
  if (typeof raw === 'string' && !DIDIT_TIMESTAMP_PATTERN.test(raw)) return null;
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function verifyDiditSignatureV2({
  payload,
  signature,
  previousSignature,
  timestamp,
  secret,
  previousSecret,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (typeof secret !== 'string' || !secret.trim()) return false;
  const headerTs = parseFreshHeaderTimestamp(timestamp, nowSeconds);
  if (headerTs === null) return false;

  const payloadTs = getPayloadTimestamp(payload);
  if (payloadTs === null || payloadTs !== headerTs) {
    return false;
  }

  let canonical;
  try {
    canonical = canonicalizeDiditPayload(payload);
  } catch {
    return false;
  }

  let valid = false;

  if (typeof signature === 'string' && DIDIT_SIGNATURE_HEX_PATTERN.test(signature)) {
    const currentDigest = crypto
      .createHmac('sha256', secret)
      .update(canonical, 'utf8')
      .digest();
    if (signatureMatches(currentDigest, signature)) {
      valid = true;
    }
  }

  if (!valid && typeof previousSignature === 'string' && DIDIT_SIGNATURE_HEX_PATTERN.test(previousSignature)) {
    if (typeof previousSecret === 'string' && previousSecret.trim()) {
      const prevDigest = crypto
        .createHmac('sha256', previousSecret)
        .update(canonical, 'utf8')
        .digest();
      if (signatureMatches(prevDigest, previousSignature)) {
        valid = true;
      }
    }
  }

  return valid;
}

function resolveEventTimestampSeconds(parsed, headerTimestampSeconds) {
  if (parsed.timestamp !== undefined) {
    const payloadTs = Number(parsed.timestamp);
    return Number.isFinite(payloadTs) && payloadTs > 0 ? payloadTs : null;
  }
  return headerTimestampSeconds;
}

export function createDiditWebhookHandler(deps = {}) {
  const getDb = deps.getDb || getAdminDb;
  const getSecret = deps.getSecret || (() => process.env.DIDIT_WEBHOOK_SECRET?.trim());
  const getPreviousSecret =
    deps.getPreviousSecret ||
    (() => process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS?.trim() || process.env.DIDIT_WEBHOOK_SECRET_V1?.trim());
  const getNowMs = deps.getNowMs || (() => Date.now());

  return async function diditWebhookHandler(req, _context) {
    if (req.method !== 'POST') {
      return jsonResponse(405, { error: 'Method Not Allowed' });
    }

    const secret = getSecret();
    if (!secret) {
      return jsonResponse(500, { error: 'Webhook secret not configured' });
    }
    const previousSecret = getPreviousSecret();

    const nowSeconds = Math.floor(getNowMs() / 1000);
    const timestampHeader = req.headers.get('x-timestamp');
    const headerTimestampSeconds = parseFreshHeaderTimestamp(timestampHeader, nowSeconds);
    if (headerTimestampSeconds === null) {
      return jsonResponse(401, { error: 'Invalid or stale timestamp' });
    }

    const sig = req.headers.get('x-signature-v2') || '';
    const prevSig = req.headers.get('x-signature-v2-previous') || '';
    if (!DIDIT_SIGNATURE_HEX_PATTERN.test(sig) && !DIDIT_SIGNATURE_HEX_PATTERN.test(prevSig)) {
      return jsonResponse(401, { error: 'Bad signature' });
    }

    const raw = await req.text();
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return jsonResponse(400, { error: 'Invalid JSON' });
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse(400, { error: 'Invalid JSON payload' });
    }

    if (
      !verifyDiditSignatureV2({
        payload: parsed,
        signature: sig,
        previousSignature: prevSig,
        timestamp: timestampHeader,
        secret,
        previousSecret,
        nowSeconds,
      })
    ) {
      return jsonResponse(401, { error: 'Bad signature' });
    }

    // Validate webhook type
    if (parsed.webhook_type && parsed.webhook_type !== 'status.updated') {
      return jsonResponse(200, { success: true, ignored: true, reason: 'unsupported_webhook_type' });
    }

    const eventId = parsed.event_id;
    const uid = parsed.vendor_data;
    const providerStatus = parsed.status;
    const workflowId = parsed.workflow_id;
    const sessionId = parsed.session_id;
    const eventTs = resolveEventTimestampSeconds(parsed, headerTimestampSeconds);

    if (
      typeof eventId !== 'string' ||
      !eventId.trim() ||
      typeof uid !== 'string' ||
      !uid.trim() ||
      typeof providerStatus !== 'string' ||
      !providerStatus.trim() ||
      eventTs === null
    ) {
      return jsonResponse(400, { error: 'Missing or invalid required event identifiers, status, or vendor data.' });
    }

    // vendor_data is a Firebase uid; reject anything else before using it as
    // a document id (the legacy Firebase stack enforced the same pattern).
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) {
      return jsonResponse(400, { error: 'Invalid vendor data.' });
    }

    // When DIDIT_WORKFLOW_ID is configured, a payload naming a different
    // workflow is not ours. (Absent workflow_id is tolerated for payload
    // compatibility; mismatched stored values are rejected in-transaction.)
    const configuredWorkflowId = process.env.DIDIT_WORKFLOW_ID?.trim();
    if (configuredWorkflowId && workflowId && workflowId !== configuredWorkflowId) {
      return jsonResponse(400, { error: 'Workflow mismatch.' });
    }

    const db = getDb();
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
        // - If eventTs < existingTs, ignore as stale.
        // - If eventTs === existingTs, only process if eventId matches existingEventId (idempotent duplicate). Otherwise ignore ambiguous equal-timestamp updates.
        if (eventTs < existingTs) {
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

        if (eventTs === existingTs && existingEventId && eventId !== existingEventId) {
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

        const mappedStatus = mapDiditStatus(providerStatus);
        const userUpdates = {
          providerStatus,
          identityVerificationStatus: mappedStatus,
          webhookTimestamp: eventTs,
          providerEventId: eventId,
          updatedAt: FieldValue.serverTimestamp(),
        };

        transaction.set(userRef, userUpdates, { merge: true });
        transaction.set(
          verificationRef,
          {
            runnerUid: uid,
            workflowId: workflowId || storedWorkflowId,
            sessionId: sessionId || storedSessionId,
            providerStatus,
            identityStatus: mappedStatus,
            webhookTimestamp: eventTs,
            providerEventId: eventId,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        return 'processed';
      });

      return jsonResponse(200, {
        success: true,
        outcome,
        ...(outcome === 'duplicate' ? { duplicate: true } : {}),
        ...(outcome === 'unmatched' || outcome === 'invalid_workflow' || outcome === 'invalid_session'
          ? { ignored: true }
          : {}),
      });
    } catch (err) {
      console.error(
        '[DiditWebhook] Atomic transaction error:',
        err instanceof Error ? err.message : 'unknown_error'
      );
      return jsonResponse(500, { error: 'Internal transaction error processing webhook event.' });
    }
  };
}

export async function defaultHandler(req, context) {
  return createDiditWebhookHandler()(req, context);
}

export const config = { path: '/api/didit-webhook' };
export default withNetlifyRequest(defaultHandler);
