/**
 * TUMA Netlify Serverless Function: PayChangu Payment Initiation (/api/paychangu-init)
 * Authoritatively calculates task fare, validates customer ownership, creates intent and lock records,
 * and initiates PayChangu Standard Checkout.
 */
import crypto from 'node:crypto';
import { verifyFirebaseToken, getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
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
  const baseServiceFee = Math.max(5000, Number(task.baseServiceFee || 5000));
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

export async function handler(event, context) {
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

  let authUser;
  try {
    authUser = await verifyFirebaseToken(req);
  } catch (err) {
    return jsonResponse(401, { success: false, message: `Unauthorized: ${err.message}` });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse(400, { success: false, message: 'Invalid JSON body.' });
  }

  const taskId = typeof body.taskId === 'string' ? body.taskId.trim() : typeof body.meta?.uuid === 'string' ? body.meta.uuid.trim() : '';
  if (!taskId || taskId.length > 120) {
    return jsonResponse(400, { success: false, message: 'A valid task ID is required.' });
  }

  const db = getAdminDb();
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

      let fare;
      try {
        fare = calculateAuthoritativeServiceFare(task);
      } catch (err) {
        throw new Error(err.message);
      }

      const breakdown = task.fareBreakdown;
      if (!breakdown || breakdown.serviceFeeTotal !== fare.serviceFeeTotalMWK) {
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

  const callbackUrl = body.callback_url || process.env.PAYCHANGU_CALLBACK_URL || 'https://api.tumamw.com/webhook';
  const returnUrl = body.return_url || process.env.PAYCHANGU_RETURN_URL || 'https://www.tumamw.com/customer?payment=returned';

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

    const checkoutUrl = data?.data?.checkout_url || data?.checkout_url || `https://checkout.paychangu.com/pay/${intentResult.txRef}`;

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
      checkout_url: `https://checkout.paychangu.com/pay/${intentResult.txRef}`,
    });
  }
}

export const config = { path: '/api/paychangu-init' };
export default handler;
