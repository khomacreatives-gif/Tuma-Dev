/**
 * TUMA Netlify Serverless Function: Didit KYC Webhook Listener (/api/didit-webhook)
 * Verifies V2 HMAC signature, enforces 300s freshness, and updates Firestore atomically via transactions with out-of-order event protection.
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

  const ts = Number(parsed.timestamp);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) {
    return jsonResponse(401, { error: 'Stale timestamp' });
  }

  const db = getAdminDb();
  const eventId = parsed.event_id;
  const uid = parsed.vendor_data;
  const providerStatus = parsed.status;

  if (eventId) {
    const eventRef = db.collection('didit_webhook_events').doc(eventId);
    const userRef = uid && typeof uid === 'string' ? db.collection('users').doc(uid) : null;
    const verificationRef = uid && typeof uid === 'string' ? db.collection('runner_verifications').doc(uid) : null;

    try {
      const isDuplicate = await db.runTransaction(async (transaction) => {
        const eventSnap = await transaction.get(eventRef);
        if (eventSnap.exists) {
          return true;
        }

        // Atomically write event record
        transaction.set(eventRef, {
          eventId,
          status: providerStatus,
          receivedAt: FieldValue.serverTimestamp(),
        });

        // Atomically update user and runner verification records with out-of-order timestamp protection
        if (userRef && verificationRef && uid) {
          const userSnap = await transaction.get(userRef);
          const existingTs = userSnap.exists ? Number(userSnap.data()?.webhookTimestamp || 0) : 0;

          if (ts >= existingTs) {
            const mappedStatus = DIDIT_STATUS_MAP[providerStatus] || 'unknown';
            const updates = {
              providerStatus,
              identityVerificationStatus: mappedStatus,
              webhookTimestamp: ts,
              updatedAt: FieldValue.serverTimestamp(),
            };

            if (providerStatus === 'Approved') {
              updates.operationalApprovalStatus = 'pending'; // independent admin operational approval required
            }

            transaction.set(userRef, updates, { merge: true });
            transaction.set(verificationRef, {
              runnerUid: uid,
              providerStatus,
              identityStatus: mappedStatus,
              webhookTimestamp: ts,
              updatedAt: FieldValue.serverTimestamp(),
            }, { merge: true });
          }
        }

        return false;
      });

      if (isDuplicate) {
        return jsonResponse(200, { success: true, duplicate: true });
      }
    } catch (err) {
      console.error('[DiditWebhook] Atomic transaction error:', err);
      return jsonResponse(500, { error: 'Internal transaction error processing webhook event.' });
    }
  }

  return jsonResponse(200, { success: true });
}

export const config = { path: '/api/didit-webhook' };
export default defaultHandler;
