/**
 * TUMA Netlify Serverless Function: PayChangu Customer Browser Callback (/api/paychangu-callback)
 * Handles browser redirects from PayChangu after payment completion/cancellation.
 * Does NOT modify payment state; only verifies and redirects to appropriate workspace.
 * The authoritative payment settlement is handled by the server-to-server webhook (/api/paychangu-webhook).
 */
import crypto from 'node:crypto';
import { getAdminDb, jsonResponse, withNetlifyRequest } from './utils/serverAuth.mjs';

const ALLOWED_RETURN_ORIGINS = new Set([
  'https://tumamw.com',
  'https://www.tumamw.com',
]);

function resolveSafeRedirectUrl(candidate, fallbackUrl) {
  if (typeof candidate !== 'string' || !candidate.trim()) return fallbackUrl;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.username || parsed.password) {
      return fallbackUrl;
    }
    if (ALLOWED_RETURN_ORIGINS.has(parsed.origin)) {
      return parsed.toString();
    }
    const isNonProd = process.env.CONTEXT !== 'production' && process.env.NODE_ENV !== 'production';
    if (isNonProd && parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return parsed.toString();
    }
    return fallbackUrl;
  } catch {
    return fallbackUrl;
  }
}

async function verifyPaymentWithPayChangu(secretKey, txRef) {
  try {
    const response = await fetch(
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

    if (!response.ok) {
      return { ok: false, status: response.status };
    }

    const data = await response.json();
    const payment = data?.data;
    if (!payment || data?.status !== 'success' || payment.tx_ref !== txRef) {
      return { ok: false, status: 502 };
    }

    return {
      ok: true,
      payment: {
        txRef: payment.tx_ref,
        reference: payment.reference,
        amount: Number(payment.amount),
        currency: String(payment.currency || '').toUpperCase(),
        status: String(payment.status || '').toLowerCase(),
        eventType: String(payment.event_type || '').toLowerCase(),
      },
    };
  } catch (err) {
    console.error('[PayChanguCallback] Verification request failed:', err);
    return { ok: false, status: 502 };
  }
}

export async function handlePaychanguCallback(req) {
  if (req.method !== 'GET') {
    return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
  }

  const url = new URL(req.url);
  const txRef = url.searchParams.get('tx_ref')?.trim() || url.searchParams.get('tx_ref')?.trim();
  const status = url.searchParams.get('status')?.trim();
  const amount = url.searchParams.get('amount')?.trim();
  const currency = url.searchParams.get('currency')?.trim();

  if (!txRef || txRef.length > 200) {
    const fallbackUrl = 'https://tumamw.com/customer?payment=returned';
    return Response.redirect(resolveSafeRedirectUrl(fallbackUrl, fallbackUrl), 302);
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    console.error('[PayChanguCallback] PAYCHANGU_SECRET_KEY not configured');
    const fallbackUrl = 'https://tumamw.com/customer?payment=returned';
    return Response.redirect(resolveSafeRedirectUrl(fallbackUrl, fallbackUrl), 302);
  }

  let intentSnap;
  try {
    const db = getAdminDb();
    const intentRef = db.collection('payment_intents').doc(txRef);
    intentSnap = await intentRef.get();
  } catch (err) {
    console.error('[PayChanguCallback] Failed to load payment configuration or intent:', err);
    const fallbackUrl = 'https://tumamw.com/customer?payment=returned';
    return Response.redirect(resolveSafeRedirectUrl(fallbackUrl, fallbackUrl), 302);
  }

  if (!intentSnap.exists) {
    const fallbackUrl = 'https://tumamw.com/customer?payment=returned';
    return Response.redirect(resolveSafeRedirectUrl(fallbackUrl, fallbackUrl), 302);
  }

  const intentType = intentSnap.get('intentType') || 'task_service_fee';
  const expectedAmount = intentSnap.get('amountMWK');
  const currentIntentStatus = intentSnap.get('status');

  const verification = await verifyPaymentWithPayChangu(secretKey, txRef);

  let redirectUrl;
  const defaultCustomerReturn = 'https://tumamw.com/customer?payment=returned';
  const defaultRunnerReturn = 'https://tumamw.com/runner?payment=returned';
  if (intentType === 'runner_promotion') {
    const candidate = process.env.PAYCHANGU_RUNNER_RETURN_URL?.trim() || defaultRunnerReturn;
    redirectUrl = resolveSafeRedirectUrl(candidate, defaultRunnerReturn);
  } else {
    const candidate = process.env.PAYCHANGU_RETURN_URL?.trim() || defaultCustomerReturn;
    redirectUrl = resolveSafeRedirectUrl(candidate, defaultCustomerReturn);
  }

  if (!verification.ok) {
    const redirectWithStatus = new URL(redirectUrl);
    redirectWithStatus.searchParams.set('payment_verification', 'unavailable');
    return Response.redirect(redirectWithStatus.toString(), 302);
  }

  const payment = verification.payment;
  const isVerifiedSuccess = payment.status === 'success' &&
    payment.eventType === 'checkout.payment' &&
    payment.currency === 'MWK' &&
    Number.isSafeInteger(payment.amount) &&
    payment.amount === expectedAmount;

  const redirectWithParams = new URL(redirectUrl);
  redirectWithParams.searchParams.set('tx_ref', txRef);

  if (isVerifiedSuccess) {
    redirectWithParams.searchParams.set('payment_status', 'verified');
  } else if (['failed', 'cancelled', 'canceled', 'declined', 'reversed', 'refunded', 'chargeback', 'disputed'].includes(payment.status)) {
    redirectWithParams.searchParams.set('payment_status', 'failed');
  } else if (payment.status === 'pending') {
    redirectWithParams.searchParams.set('payment_status', 'pending');
  } else {
    redirectWithParams.searchParams.set('payment_status', 'unknown');
  }

  if (currentIntentStatus === 'verified') {
    redirectWithParams.searchParams.set('payment_duplicate', 'true');
  }

  return Response.redirect(redirectWithParams.toString(), 302);
}

export const config = { path: '/api/paychangu-callback' };
export default withNetlifyRequest(handlePaychanguCallback);