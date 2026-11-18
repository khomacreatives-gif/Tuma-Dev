/**
 * TUMA Netlify Serverless Function: Didit KYC Webhook Listener (/api/didit-webhook)
 */
import crypto from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

if (!getApps().length) {
  initializeApp();
}
const db = getFirestore();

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
    return new Response('Method Not Allowed', { status: 405 });
  }

  const raw = await req.text();
  const sig = req.headers.get('x-signature-v2') || '';
  const secret = process.env.DIDIT_WEBHOOK_SECRET?.trim();

  if (!secret) {
    return new Response('Webhook secret not configured', { status: 500 });
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return new Response('Invalid JSON', { status: 400 });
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
    return new Response('Bad signature', { status: 401 });
  }

  const ts = Number(parsed.timestamp);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) {
    return new Response('Stale timestamp', { status: 401 });
  }

  const eventId = parsed.event_id;
  if (eventId) {
    const eventRef = db.collection('didit_webhook_events').doc(eventId);
    const eventSnap = await eventRef.get();
    if (eventSnap.exists) {
      return new Response('ok (duplicate)', { status: 200 });
    }
    await eventRef.set({
      eventId,
      status: parsed.status,
      receivedAt: FieldValue.serverTimestamp(),
    });
  }

  const uid = parsed.vendor_data;
  const providerStatus = parsed.status;

  if (uid && typeof uid === 'string') {
    const userRef = db.collection('users').doc(uid);
    const verificationRef = db.collection('runner_verifications').doc(uid);
    const mappedStatus = DIDIT_STATUS_MAP[providerStatus] || 'unknown';

    const updates = {
      providerStatus,
      identityVerificationStatus: mappedStatus,
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (providerStatus === 'Approved') {
      updates.operationalApprovalStatus = 'pending'; // hands over to admin for confirmation
    }

    await Promise.all([
      userRef.set(updates, { merge: true }),
      verificationRef.set({
        runnerUid: uid,
        providerStatus,
        identityStatus: mappedStatus,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true }),
    ]);
  }

  return new Response('ok', { status: 200 });
}

export const config = { path: '/api/didit-webhook' };
export default defaultHandler;
