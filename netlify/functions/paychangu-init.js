/**
 * TUMA Netlify Serverless Function: PayChangu Payment Initiation (/api/paychangu-init)
 * Authoritatively calculates task fare or runner promotion pricing, validates actor ownership,
 * creates intent/lock records, and initiates PayChangu Standard Checkout.
 */
import crypto from 'node:crypto';
import { ServerAuthError, verifyFirebaseToken, getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

const LILONGWE_ZONE_TARIFFS = {
  'Area 22_Lilongwe Town': { 'public_transport': 2000, 'boda_boda': 5000 },
  'Area 25_Lilongwe Town': { 'public_transport': 5000, 'boda_boda': 15000 },
};
const DISTANCE_FEES_MWK = { same_area: 1500, short_trip: 2500, medium_trip: 4000, longer_trip: 6500, not_sure: 2500 };
const URGENCY_FEES_MWK = { standard: 0, scheduled: 0, same_day: 1000, express: 2500 };
const TASK_CATEGORIES = new Set([
  'grocery_market', 'pickup_delivery', 'pharmacy_medical', 'document_courier',
  'queue_standing', 'personal_errand', 'custom_task', 'hardware_supplies', 'custom_errand'
]);

const RUNNER_PROMOTION_PLANS = {
  daily: { label: '1 Day Boost', amountMWK: 1500, durationDays: 1 },
  weekly: { label: '7 Days Weekly', amountMWK: 7500, durationDays: 7 },
  monthly: { label: '30 Days Monthly Pro', amountMWK: 25000, durationDays: 30 },
};

function calculateAuthoritativeServiceFare(task) {
  if (!task || !TASK_CATEGORIES.has(task.category)) {
    throw new Error('Unsupported task category for authoritative pricing.');
  }
  let transportFee = 0;
  const origin = task.pickup?.area;
  const destination = task.destination?.area;
  const transportMode = task.transportMode || 'public_transport';
  const key = `${origin || ''}_${destination || ''}`;
  const tariff = LILONGWE_ZONE_TARIFFS[key];
  if (tariff) {
    transportFee = tariff[transportMode] !== undefined ? tariff[transportMode] : tariff['public_transport'];
  } else {
    transportFee = DISTANCE_FEES_MWK[task.travelDistanceRange] !== undefined ? DISTANCE_FEES_MWK[task.travelDistanceRange] : 2500;
  }
  const urgencyFee = URGENCY_FEES_MWK[task.urgency] !== undefined ? URGENCY_FEES_MWK[task.urgency] : 0;
  const rawBase = task.baseServiceFee;
  const parsedBase = rawBase === undefined || rawBase === null ? 5000 : Number(rawBase);
  if (!Number.isSafeInteger(parsedBase) || parsedBase < 5000) {
    throw new Error('Invalid base service fee on task.');
  }
  const baseServiceFee = parsedBase;
  const commissionableRevenue = baseServiceFee + urgencyFee + transportFee;
  const runnerEarnings = Math.round(commissionableRevenue * 0.80);
  const tumaCommission = commissionableRevenue - runnerEarnings;
  return {
    baseServiceFeeMWK: baseServiceFee,
    travelDistanceFeeMWK: transportFee,
    urgencyFeeMWK: urgencyFee,
    serviceFeeTotalMWK: commissionableRevenue,
    runnerEarningsMWK: runnerEarnings,
    tumaCommissionMWK: tumaCommission,
  };
}

function taskFareMatchesAuthoritativeFare(task, fare) {
  const breakdown = task?.fareBreakdown;
  return Number.isSafeInteger(task?.estimatedFareMWK) &&
    task.estimatedFareMWK === fare.serviceFeeTotalMWK &&
    breakdown !== null &&
    typeof breakdown === 'object' &&
    breakdown.baseServiceFee === fare.baseServiceFeeMWK &&
    breakdown.travelDistanceFee === fare.travelDistanceFeeMWK &&
    breakdown.urgencyFee === fare.urgencyFeeMWK &&
    Number(breakdown.complexityAdjustmentFee ?? 0) === 0 &&
    breakdown.serviceFeeTotal === fare.serviceFeeTotalMWK &&
    breakdown.runnerEstimatedEarningsMWK === fare.runnerEarningsMWK;
}

const ALLOWED_RETURN_ORIGINS = new Set([
  'https://tumamw.com',
  'https://www.tumamw.com',
]);

function resolveSafeReturnUrl(candidate, fallbackUrl) {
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

export async function handler(event) {
  const req = {
    method: event.httpMethod,
    headers: new Headers(event.headers || {}),
    text: async () => event.body || '',
    json: async () => JSON.parse(event.body || '{}'),
  };

  if (req.method !== 'POST') {
    return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    return jsonResponse(500, { success: false, message: 'PAYCHANGU_SECRET_KEY is not configured on Netlify.' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse(400, { success: false, message: 'Invalid JSON body.' });
  }

  const paymentType = body.paymentType === 'runner_promotion' ? 'runner_promotion' : 'task_service_fee';
  const db = getAdminDb();

  if (paymentType === 'runner_promotion') {
    let authUser;
    try {
      authUser = await verifyFirebaseToken(req, {
        requireProfile: true,
        requireActive: true,
        allowedRoles: ['runner'],
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(401, { success: false, message: `Unauthorized: ${err.message}` });
    }

    const planKey = typeof body.planKey === 'string' ? body.planKey.trim() : '';
    const plan = RUNNER_PROMOTION_PLANS[planKey];
    if (!plan) {
      return jsonResponse(400, { success: false, message: 'Please select a valid runner promotion plan (daily, weekly, or monthly).' });
    }

    const userRef = db.collection('users').doc(authUser.uid);
    let promoIntent;
    try {
      promoIntent = await db.runTransaction(async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists) {
          throw new Error('Runner profile not found.');
        }

        const userData = userSnap.data();
        if (
          userData.role !== 'runner' ||
          userData.accountStatus !== 'active' ||
          userData.contactVerificationStatus !== 'verified' ||
          userData.identityVerificationStatus !== 'approved' ||
          userData.operationalApprovalStatus !== 'approved'
        ) {
          throw new Error('Only fully verified and operations-approved runners can promote their profile.');
        }

        const txRef = `TUMA-PROMO-${authUser.uid}-${crypto.randomUUID()}`;
        const intentRef = db.collection('payment_intents').doc(txRef);
        transaction.create(intentRef, {
          txRef,
          intentType: 'runner_promotion',
          runnerUid: authUser.uid,
          planKey,
          planLabel: plan.label,
          durationDays: plan.durationDays,
          amountMWK: plan.amountMWK,
          currency: 'MWK',
          status: 'pending',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        return {
          txRef,
          amountMWK: plan.amountMWK,
          planKey,
          planLabel: plan.label,
          userData,
        };
      });
    } catch (err) {
      return jsonResponse(400, { success: false, message: err.message });
    }

    const callbackUrl = process.env.PAYCHANGU_CALLBACK_URL?.trim() || 'https://tumamw.com/api/paychangu-webhook';
    const returnUrl = resolveSafeReturnUrl(
      body.return_url,
      process.env.PAYCHANGU_RUNNER_RETURN_URL?.trim() || 'https://tumamw.com/runner?payment=returned'
    );

    const payload = {
      amount: promoIntent.amountMWK,
      currency: 'MWK',
      email: promoIntent.userData.email || authUser.email || 'runner@tumamw.com',
      first_name: promoIntent.userData.fullName?.split(' ')[0] || 'TUMA',
      last_name: promoIntent.userData.fullName?.split(' ').slice(1).join(' ') || 'Runner',
      tx_ref: promoIntent.txRef,
      callback_url: callbackUrl,
      return_url: returnUrl,
      customization: {
        title: 'TUMA Runner Profile Promotion',
        description: `${promoIntent.planLabel} sponsored listing`,
      },
      meta: {
        uuid: authUser.uid,
        response: `runner_promotion:${promoIntent.planKey}`,
      },
    };

    try {
      const response = await fetch('https://api.paychangu.com/payment', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secretKey}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      const data = await response.json();
      if (!response.ok) {
        console.error('[PayChanguInit] Runner promotion API Error:', data);
        return jsonResponse(response.status, {
          success: false,
          message: data?.message || 'PayChangu promotion checkout initialization failed.',
        });
      }

      const checkoutUrl = data?.data?.checkout_url || data?.checkout_url;
      if (!checkoutUrl) {
        return jsonResponse(502, {
          success: false,
          message: 'PayChangu did not return a checkout URL.',
        });
      }

      return jsonResponse(200, {
        success: true,
        checkout_url: checkoutUrl,
        tx_ref: promoIntent.txRef,
        amountMWK: promoIntent.amountMWK,
      });
    } catch (err) {
      console.error('[PayChanguInit] Network error initiating runner promotion:', err);
      return jsonResponse(502, {
        success: false,
        message: 'PayChangu API request failed.',
      });
    }
  }

  // Customer task service fee flow
  let authUser;
  try {
    authUser = await verifyFirebaseToken(req, {
      requireProfile: true,
      requireActive: true,
      allowedRoles: ['customer'],
    });
  } catch (err) {
    if (err instanceof ServerAuthError) {
      return jsonResponse(err.statusCode, {
        success: false,
        error: err.code,
        message: err.message,
      });
    }
    return jsonResponse(401, { success: false, message: `Unauthorized: ${err.message}` });
  }

  const taskId = typeof body.taskId === 'string'
    ? body.taskId.trim()
    : typeof body.meta?.uuid === 'string'
      ? body.meta.uuid.trim()
      : '';
  if (!taskId || taskId.length > 120) {
    return jsonResponse(400, { success: false, message: 'A valid task ID is required.' });
  }

  const userRef = db.collection('users').doc(authUser.uid);
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);

  let intentResult;
  try {
    intentResult = await db.runTransaction(async (transaction) => {
      const [userSnap, taskSnap, lockSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(taskRef),
        transaction.get(lockRef),
      ]);

      if (!userSnap.exists || userSnap.get('role') !== 'customer' || userSnap.get('accountStatus') !== 'active') {
        throw new Error('An active customer account is required.');
      }
      if (!taskSnap.exists || taskSnap.get('customerId') !== authUser.uid) {
        throw new Error('Customer task not found.');
      }

      const task = taskSnap.data();
      if (task.paymentStatus === 'verified') {
        throw new Error('This task has already been paid.');
      }
      if (!['pending', 'failed'].includes(task.paymentStatus)) {
        throw new Error('This task is not eligible for payment.');
      }
      if (task.status !== 'request_received') {
        throw new Error('Payment can only be started for a newly submitted task.');
      }

      const fare = calculateAuthoritativeServiceFare(task);
      if (!taskFareMatchesAuthoritativeFare(task, fare)) {
        throw new Error('Task fare does not match authoritative TUMA pricing.');
      }

      if (lockSnap.exists) {
        const currentLock = lockSnap.data();
        if (currentLock.status === 'verified') {
          throw new Error('This task has already been paid.');
        }
        if (currentLock.status === 'pending' && typeof currentLock.txRef === 'string') {
          const existingIntentRef = db.collection('payment_intents').doc(currentLock.txRef);
          const existingIntentSnap = await transaction.get(existingIntentRef);
          if (existingIntentSnap.exists && existingIntentSnap.get('status') === 'pending') {
            transaction.update(existingIntentRef, {
              status: 'superseded',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        }
      }

      const txRef = `TUMA-${taskId}-${crypto.randomUUID()}`;
      const intentRef = db.collection('payment_intents').doc(txRef);
      const intent = {
        txRef,
        intentType: 'task_service_fee',
        taskId,
        taskReference: task.referenceCode,
        customerUid: authUser.uid,
        amountMWK: fare.serviceFeeTotalMWK,
        currency: 'MWK',
        status: 'pending',
        pricing: fare,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      transaction.create(intentRef, intent);
      transaction.set(lockRef, {
        txRef,
        status: 'pending',
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        txRef,
        amountMWK: fare.serviceFeeTotalMWK,
        taskId,
        taskReference: task.referenceCode,
        userData: userSnap.data(),
      };
    });
  } catch (err) {
    return jsonResponse(400, { success: false, message: err.message });
  }

  const callbackUrl = process.env.PAYCHANGU_CALLBACK_URL?.trim() || 'https://tumamw.com/api/paychangu-webhook';
  const returnUrl = resolveSafeReturnUrl(
    body.return_url,
    process.env.PAYCHANGU_RETURN_URL?.trim() || 'https://tumamw.com/customer?payment=returned'
  );

  const payload = {
    amount: intentResult.amountMWK,
    currency: 'MWK',
    email: intentResult.userData.email || authUser.email || 'customer@tumamw.com',
    first_name: intentResult.userData.fullName?.split(' ')[0] || 'TUMA',
    last_name: intentResult.userData.fullName?.split(' ').slice(1).join(' ') || 'Customer',
    tx_ref: intentResult.txRef,
    callback_url: callbackUrl,
    return_url: returnUrl,
    customization: {
      title: 'TUMA Errand Service Fee',
      description: `Task Reference: ${intentResult.taskReference}`,
    },
    meta: {
      uuid: intentResult.taskId,
      response: intentResult.taskReference,
    },
  };

  try {
    const response = await fetch('https://api.paychangu.com/payment', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error('[PayChanguInit] API Error:', data);
      return jsonResponse(response.status, { success: false, message: data?.message || 'PayChangu payment creation failed.' });
    }

    const checkoutUrl = data?.data?.checkout_url || data?.checkout_url;
    if (!checkoutUrl) {
      return jsonResponse(502, { success: false, message: 'PayChangu did not return a checkout URL.' });
    }

    return jsonResponse(200, {
      success: true,
      checkout_url: checkoutUrl,
      tx_ref: intentResult.txRef,
      amountMWK: intentResult.amountMWK,
    });
  } catch (err) {
    console.error('[PayChanguInit] Network error calling PayChangu:', err);
    return jsonResponse(502, {
      success: false,
      message: 'PayChangu API request failed.',
    });
  }
}

export const config = { path: '/api/paychangu-init' };
export default handler;
