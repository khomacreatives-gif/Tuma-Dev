/**
 * TUMA Netlify Serverless Function: PayChangu Webhook Listener (/api/paychangu-webhook)
 * Enforces fail-closed HMAC-SHA256 signature verification, server-side API re-verification,
 * and atomic Firestore transaction updates.
 */
import crypto from 'node:crypto';
import { getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

function matchesVerifiedPayment(verification, txRef, expectedAmount) {
  const payment = verification?.data;
  if (!payment || verification?.status !== 'success') return false;
  if (payment.tx_ref !== txRef) return false;
  const paidAmount = Number(payment.amount || payment.charged_amount || 0);
  const currency = String(payment.currency || 'MWK').toUpperCase();
  if (currency !== 'MWK') return false;
  return paidAmount >= expectedAmount;
}

export async function defaultHandler(req, context) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    return jsonResponse(500, { success: false, message: 'PAYCHANGU_SECRET_KEY is not configured.' });
  }

  const webhookSecret = process.env.PAYCHANGU_WEBHOOK_SECRET?.trim();
  const signature = req.headers.get('Signature') || req.headers.get('x-paychangu-signature') || '';

  const rawBody = await req.text();
  let body = {};
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return jsonResponse(400, { success: false, message: 'Invalid JSON body.' });
  }

  // Fail-closed signature verification when webhook secret is configured
  if (webhookSecret) {
    if (!signature) {
      return jsonResponse(401, { success: false, message: 'Missing webhook signature.' });
    }
    try {
      const computedSignature = crypto
        .createHmac('sha256', webhookSecret)
        .update(rawBody, 'utf8')
        .digest('hex');

      const sigBuf = Buffer.from(signature);
      const compBuf = Buffer.from(computedSignature);
      if (sigBuf.length !== compBuf.length || !crypto.timingSafeEqual(sigBuf, compBuf)) {
        return jsonResponse(401, { success: false, message: 'Invalid webhook signature.' });
      }
    } catch (err) {
      console.error('[PayChanguWebhook] Signature verification error:', err);
      return jsonResponse(401, { success: false, message: 'Webhook signature verification failed.' });
    }
  }

  const txRef = typeof body.tx_ref === 'string'
    ? body.tx_ref.trim()
    : typeof body.data?.tx_ref === 'string'
      ? body.data.tx_ref.trim()
      : '';

  if (!txRef || txRef.length > 200) {
    return jsonResponse(400, { success: false, message: 'A valid tx_ref is required.' });
  }

  const db = getAdminDb();
  const intentRef = db.collection('payment_intents').doc(txRef);
  const intentSnap = await intentRef.get();

  if (!intentSnap.exists) {
    return jsonResponse(404, { success: false, message: 'Payment attempt not found.' });
  }
  if (intentSnap.get('status') === 'verified') {
    return jsonResponse(200, { success: true, duplicate: true });
  }

  // Re-verify payment with PayChangu API
  let providerResponse;
  try {
    providerResponse = await fetch(
      `https://api.paychangu.com/verify-payment/${encodeURIComponent(txRef)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${secretKey}`,
        },
        signal: AbortSignal.timeout(10000),
      }
    );
  } catch (error) {
    console.error('[PayChanguWebhook] Verification request failed:', error);
    return jsonResponse(502, { success: false, message: 'Payment verification is temporarily unavailable.' });
  }

  if (!providerResponse.ok) {
    return jsonResponse(502, { success: false, message: 'Payment verification API returned error status.' });
  }

  let verification;
  try {
    verification = await providerResponse.json();
  } catch {
    return jsonResponse(502, { success: false, message: 'Payment verification returned invalid JSON.' });
  }

  const payment = verification?.data;
  if (!payment || verification?.status !== 'success' || payment.tx_ref !== txRef) {
    return jsonResponse(502, { success: false, message: 'Payment verification response was incomplete.' });
  }

  const expectedAmount = intentSnap.get('amountMWK') || 5000;
  if (!matchesVerifiedPayment(verification, txRef, expectedAmount)) {
    await intentRef.update({
      status: 'rejected',
      rejectionReason: 'provider_details_mismatch',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return jsonResponse(200, { success: false, message: 'Payment details did not match expected task amount.' });
  }

  const paymentStatus = String(payment.status || '').toLowerCase();
  const taskId = intentSnap.get('taskId');
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);
  const providerReference = String(payment.reference || txRef);

  if (paymentStatus !== 'success') {
    if (['failed', 'cancelled', 'canceled', 'declined'].includes(paymentStatus)) {
      await db.runTransaction(async (transaction) => {
        const [currentIntent, lockSnap] = await Promise.all([
          transaction.get(intentRef),
          transaction.get(lockRef),
        ]);
        if (currentIntent.exists && ['pending', 'superseded'].includes(currentIntent.get('status'))) {
          transaction.update(intentRef, {
            status: 'failed',
            providerStatus: paymentStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        if (lockSnap.exists && lockSnap.get('txRef') === txRef && lockSnap.get('status') === 'pending') {
          transaction.update(lockRef, {
            status: 'failed',
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
      });
      return jsonResponse(200, { success: true, paymentStatus: 'failed' });
    }
    return jsonResponse(202, { success: true, paymentStatus: paymentStatus || 'pending' });
  }

  // Atomic transaction update on successful verification
  try {
    await db.runTransaction(async (transaction) => {
      const [currentIntent, taskSnap, lockSnap] = await Promise.all([
        transaction.get(intentRef),
        transaction.get(taskRef),
        transaction.get(lockRef),
      ]);
      if (!currentIntent.exists || !taskSnap.exists) {
        throw new Error('Task or payment intent not found during transaction.');
      }
      if (currentIntent.get('status') === 'verified') {
        return; // already verified (idempotent)
      }

      transaction.update(intentRef, {
        status: 'verified',
        providerReference,
        providerStatus: paymentStatus,
        verifiedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(taskRef, {
        paymentStatus: 'verified',
        paymentReference: providerReference,
        paymentVerifiedAt: FieldValue.serverTimestamp(),
        status: taskSnap.get('status') === 'request_received' ? 'payment_confirmed' : taskSnap.get('status'),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (lockSnap.exists) {
        transaction.update(lockRef, {
          status: 'verified',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    });

    return jsonResponse(200, { success: true, paymentStatus: 'verified', txRef });
  } catch (err) {
    console.error('[PayChanguWebhook] Transaction error:', err);
    return jsonResponse(500, { success: false, message: 'Internal transaction error processing payment.' });
  }
}

export const config = { path: '/api/paychangu-webhook' };
export default defaultHandler;
