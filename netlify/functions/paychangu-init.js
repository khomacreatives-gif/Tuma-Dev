/**
 * TUMA Netlify Serverless Function: PayChangu Payment Initiation (/api/paychangu-init)
 * Authoritatively calculates task fare or runner promotion pricing, validates actor ownership,
 * creates intent/lock records, and initiates PayChangu Standard Checkout.
 */
import crypto from 'node:crypto';
import { ServerAuthError, verifyFirebaseToken, getAdminDbAdminSDK, jsonResponse, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';
import pilotAvailability from '../../functions/pilot-availability.js';
import paymentPricing from '../../functions/payment-pricing.js';

const {
  evaluatePilotAvailability,
  parseStrictPilotConfiguration,
} = pilotAvailability;

// Shared authoritative engine (functions/payment-pricing.js) — previously
// this file carried a hardcoded copy of the fare tables that had to be kept
// in sync by hand (and could not reproduce handling surcharges).
const { calculateAuthoritativeServiceFare, taskFareMatchesAuthoritativeFare } = paymentPricing;

const RUNNER_PROMOTION_PLANS = {
  daily: { label: '1 Day Boost', amountMWK: 1500, durationDays: 1 },
  weekly: { label: '7 Days Weekly', amountMWK: 7500, durationDays: 7 },
  monthly: { label: '30 Days Monthly Pro', amountMWK: 25000, durationDays: 30 },
};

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

class CheckoutHttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'CheckoutHttpError';
    this.statusCode = statusCode;
  }
}

async function callPayChanguCheckout(secretKey, payload, defaultFailureMessage) {
  let response;
  try {
    response = await fetch('https://api.paychangu.com/payment', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const errMessage = err instanceof Error ? err.message : String(err);
    console.error('[PayChanguInit] Network error calling PayChangu:', errMessage);
    return {
      ok: false,
      status: 502,
      message: 'PayChangu API request failed.',
    };
  }

  let data = null;
  try {
    const rawText = await response.text();
    data = rawText ? JSON.parse(rawText) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const upstreamMessage =
      typeof data?.message === 'string' && data.message.trim()
        ? data.message.trim()
        : defaultFailureMessage;
    console.error('[PayChanguInit] Upstream API Error:', {
      status: response.status,
      message: upstreamMessage,
    });
    const safeStatus = response.status === 400 || response.status === 422 ? response.status : 502;
    return {
      ok: false,
      status: safeStatus,
      message: upstreamMessage,
    };
  }

  const checkoutUrl = data?.data?.checkout_url || data?.checkout_url;
  if (typeof checkoutUrl !== 'string' || !checkoutUrl.startsWith('https://')) {
    return {
      ok: false,
      status: 502,
      message: 'PayChangu did not return a checkout URL.',
    };
  }

  return {
    ok: true,
    checkoutUrl,
  };
}

function resolveInitializationRequestId(req, body) {
  const headerValue = typeof req?.headers?.get === 'function'
    ? req.headers.get('Idempotency-Key')
    : '';
  const candidate = typeof body?.requestId === 'string'
    ? body.requestId
    : typeof headerValue === 'string'
      ? headerValue
      : '';
  const trimmed = candidate.trim();
  if (!trimmed) return crypto.randomUUID();
  if (trimmed.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(trimmed)) {
    throw new CheckoutHttpError(400, 'Invalid payment initialization request ID.');
  }
  return trimmed;
}

function initializationRequestDocumentKey(customerUid, scope, requestId) {
  return crypto.createHash('sha256')
    .update(`${customerUid}:${scope}:${requestId}`, 'utf8')
    .digest('hex');
}

/**
 * The unwrapped handler.
 *
 * Named without being called `handler` on purpose: the default export below is
 * the only entry point, which keeps this file a runtime API **v2** function so
 * Netlify accepts the web `Response` it returns. Exporting a named `handler`
 * would silently downgrade it to v1 and break every response. See the
 * response-shape note in utils/normalizeRequest.mjs.
 */
export async function handlePaychanguInit(req) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    return jsonResponse(500, { success: false, message: 'PAYCHANGU_SECRET_KEY is not configured on Netlify.' });
  }

  let body;
  try {
    const rawBody = await req.text();
    if (!rawBody || !rawBody.trim()) {
      return jsonResponse(400, { success: false, message: 'Request body is required.' });
    }
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, { success: false, message: 'Invalid JSON body.' });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return jsonResponse(400, { success: false, message: 'Request body must be a JSON object.' });
  }

  if (
    body.paymentType !== undefined &&
    body.paymentType !== 'task_service_fee' &&
    body.paymentType !== 'runner_promotion'
  ) {
    return jsonResponse(400, { success: false, message: 'Unsupported payment type.' });
  }

  const paymentType = body.paymentType === 'runner_promotion' ? 'runner_promotion' : 'task_service_fee';
  let db;
  try {
    db = await getAdminDbAdminSDK();
  } catch (err) {
    if (err instanceof ServerAuthError) {
      return jsonResponse(err.statusCode, { success: false, error: err.code, message: err.message });
    }
    return jsonResponse(500, { success: false, message: 'Could not initialize payment transaction.' });
  }

  let requestId;
  try {
    requestId = resolveInitializationRequestId(req, body);
  } catch (err) {
    if (err instanceof CheckoutHttpError) {
      return jsonResponse(err.statusCode, { success: false, message: err.message });
    }
    return jsonResponse(400, { success: false, message: 'Invalid payment initialization request ID.' });
  }

  if (paymentType === 'runner_promotion') {
    let authUser;
    try {
      authUser = await verifyFirebaseToken(req, {
        requireProfile: true,
        requireActive: true,
        requireVerifiedEmail: true,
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
      return jsonResponse(401, { success: false, message: 'Unauthorized.' });
    }

    const planKey = typeof body.planKey === 'string' ? body.planKey.trim() : '';
    const plan = RUNNER_PROMOTION_PLANS[planKey];
    if (!plan) {
      return jsonResponse(400, { success: false, message: 'Please select a valid runner promotion plan (daily, weekly, or monthly).' });
    }

    const userRef = db.collection('users').doc(authUser.uid);
    const promotionLockRef = db.collection('payment_locks').doc(
      `runner_promotion:${authUser.uid}:${planKey}`
    );
    const promotionInitRef = db.collection('payment_init_requests').doc(
      initializationRequestDocumentKey(authUser.uid, `runner_promotion:${planKey}`, requestId)
    );
    let promoIntent;
    try {
      promoIntent = await db.runTransaction(async (transaction) => {
        const [userSnap, initSnap, lockSnap] = await Promise.all([
          transaction.get(userRef),
          transaction.get(promotionInitRef),
          transaction.get(promotionLockRef),
        ]);
        if (!userSnap.exists) {
          throw new CheckoutHttpError(403, 'Runner profile not found.');
        }

        const userData = userSnap.data();
        if (
          userData.role !== 'runner' ||
          userData.accountStatus !== 'active' ||
          userData.contactVerificationStatus !== 'verified' ||
          userData.identityVerificationStatus !== 'approved' ||
          userData.operationalApprovalStatus !== 'approved'
        ) {
          throw new CheckoutHttpError(
            403,
            'Only fully verified and operations-approved runners can promote their profile.'
          );
        }

        if (initSnap.exists) {
          const initData = initSnap.data();
          if (initData.requestId === requestId &&
              typeof initData.txRef === 'string') {
            const existingRef = db.collection('payment_intents').doc(initData.txRef);
            const existingSnap = await transaction.get(existingRef);
            if (existingSnap.exists &&
                existingSnap.get('status') === 'pending' &&
                typeof existingSnap.get('checkoutUrl') === 'string' &&
                lockSnap.exists &&
                lockSnap.get('txRef') === initData.txRef &&
                lockSnap.get('requestId') === requestId &&
                lockSnap.get('status') === 'pending') {
              return {
                txRef: initData.txRef,
                amountMWK: plan.amountMWK,
                planKey,
                planLabel: plan.label,
                userData,
                replayed: true,
                checkoutUrl: existingSnap.get('checkoutUrl'),
              };
            }
            if (initData.txRef !== lockSnap?.get?.('txRef') &&
                typeof lockSnap?.get === 'function' &&
                lockSnap.exists) {
              throw new CheckoutHttpError(
                409,
                'This promotion payment request has been superseded.'
              );
            }
            if (existingSnap.exists &&
                existingSnap.get('status') === 'pending' &&
                (!lockSnap.exists || lockSnap.get('txRef') !== initData.txRef)) {
              throw new CheckoutHttpError(409, 'This promotion payment request was superseded.');
            }
          }
        }

        if (lockSnap.exists &&
            lockSnap.get('status') === 'pending' &&
            typeof lockSnap.get('txRef') === 'string') {
          if (lockSnap.get('requestId') === requestId) {
            throw new CheckoutHttpError(
              409,
              'Payment initialization is already in progress for this request.'
            );
          }
          const currentRef = db.collection('payment_intents').doc(lockSnap.get('txRef'));
          const currentSnap = await transaction.get(currentRef);
          if (currentSnap.exists && currentSnap.get('status') === 'pending') {
            transaction.update(currentRef, {
              status: 'superseded',
              supersededByRequestId: requestId,
              superseded: true,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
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
          requestId,
          checkoutUrl: null,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(promotionLockRef, {
          txRef,
          status: 'pending',
          requestId,
          intentType: 'runner_promotion',
          runnerUid: authUser.uid,
          planKey,
          authority: 'active',
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(promotionInitRef, {
          txRef,
          requestId,
          runnerUid: authUser.uid,
          planKey,
          status: 'pending',
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });

        return {
          txRef,
          amountMWK: plan.amountMWK,
          planKey,
          planLabel: plan.label,
          userData,
        };
      });
    } catch (err) {
      if (err instanceof CheckoutHttpError) {
        return jsonResponse(err.statusCode, { success: false, message: err.message });
      }
      console.error('[PayChanguInit] Transaction error initiating runner promotion:', err instanceof Error ? err.message : String(err));
      return jsonResponse(500, { success: false, message: 'Could not initialize runner promotion payment.' });
    }

    const callbackUrl = process.env.PAYCHANGU_CALLBACK_URL?.trim() || 'https://tumamw.com/api/paychangu-callback';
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

    if (promoIntent.replayed && typeof promoIntent.checkoutUrl === 'string') {
      return jsonResponse(200, {
        success: true,
        replayed: true,
        checkout_url: promoIntent.checkoutUrl,
        tx_ref: promoIntent.txRef,
        amountMWK: promoIntent.amountMWK,
      });
    }

    const checkoutResult = await callPayChanguCheckout(
      secretKey,
      payload,
      'PayChangu promotion checkout initialization failed.'
    );
    if (!checkoutResult.ok) {
      try {
        await db.runTransaction(async (transaction) => {
          const intentRef = db.collection('payment_intents').doc(promoIntent.txRef);
          const [intentSnap, lockSnap] = await Promise.all([
            transaction.get(intentRef),
            transaction.get(promotionLockRef),
          ]);
          if (intentSnap.exists &&
              lockSnap.exists &&
              lockSnap.get('txRef') === promoIntent.txRef &&
              lockSnap.get('requestId') === requestId) {
            transaction.update(intentRef, {
              status: 'failed',
              providerStatus: 'initialization_failed',
              updatedAt: FieldValue.serverTimestamp(),
            });
            transaction.update(promotionLockRef, {
              status: 'failed',
              updatedAt: FieldValue.serverTimestamp(),
            });
            transaction.set(promotionInitRef, {
              status: 'failed',
              txRef: promoIntent.txRef,
              updatedAt: FieldValue.serverTimestamp(),
            }, { merge: true });
          }
        });
      } catch {}
      return jsonResponse(checkoutResult.status, {
        success: false,
        message: checkoutResult.message,
      });
    }

    try {
      let ownerPreserved = false;
      await db.runTransaction(async (transaction) => {
        const intentRef = db.collection('payment_intents').doc(promoIntent.txRef);
        const [intentSnap, lockSnap] = await Promise.all([
          transaction.get(intentRef),
          transaction.get(promotionLockRef),
        ]);
        if (intentSnap.exists &&
            lockSnap.exists &&
            lockSnap.get('txRef') === promoIntent.txRef &&
            lockSnap.get('requestId') === requestId &&
            intentSnap.get('status') === 'pending') {
          ownerPreserved = true;
          transaction.update(intentRef, {
            checkoutUrl: checkoutResult.checkoutUrl,
            providerStatus: 'initialized',
            initializedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          transaction.set(promotionInitRef, {
            status: 'initialized',
            txRef: promoIntent.txRef,
            checkoutUrl: checkoutResult.checkoutUrl,
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
      });
      if (!ownerPreserved) {
        return jsonResponse(409, {
          success: false,
          error: 'PROMOTION_INITIALIZATION_SUPERSEDED',
          message: 'This promotion initialization was superseded before provider setup completed.',
        });
      }
    } catch {
      return jsonResponse(500, {
        success: false,
        message: 'Could not persist promotion initialization result.',
      });
    }

    return jsonResponse(200, {
      success: true,
      checkout_url: checkoutResult.checkoutUrl,
      tx_ref: promoIntent.txRef,
      amountMWK: promoIntent.amountMWK,
    });
  }

  // Customer task service fee flow
  let authUser;
  try {
    authUser = await verifyFirebaseToken(req, {
      requireProfile: true,
      requireActive: true,
      requireVerifiedEmail: true,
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
    return jsonResponse(401, { success: false, message: 'Unauthorized.' });
  }

  const taskId = typeof body.taskId === 'string'
    ? body.taskId.trim()
    : typeof body.meta?.uuid === 'string'
      ? body.meta.uuid.trim()
      : '';
  if (!taskId || taskId.length > 120 || taskId.includes('/')) {
    return jsonResponse(400, { success: false, message: 'A valid task ID is required.' });
  }

  const userRef = db.collection('users').doc(authUser.uid);
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);
  const initRef = db.collection('payment_init_requests').doc(
    initializationRequestDocumentKey(authUser.uid, `task:${taskId}`, requestId)
  );

  let intentResult;
  try {
    intentResult = await db.runTransaction(async (transaction) => {
      const [userSnap, taskSnap, lockSnap, initSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(taskRef),
        transaction.get(lockRef),
        transaction.get(initRef),
      ]);

      if (!userSnap.exists || userSnap.get('role') !== 'customer' || userSnap.get('accountStatus') !== 'active') {
        throw new CheckoutHttpError(403, 'An active customer account is required.');
      }
      if (!taskSnap.exists || taskSnap.get('customerId') !== authUser.uid) {
        throw new CheckoutHttpError(404, 'Customer task not found.');
      }

      const task = taskSnap.data();
      if (task.paymentStatus === 'verified') {
        throw new CheckoutHttpError(400, 'This task has already been paid.');
      }
      if (!['pending', 'failed'].includes(task.paymentStatus)) {
        throw new CheckoutHttpError(400, 'This task is not eligible for payment.');
      }
      if (task.status !== 'request_received') {
        throw new CheckoutHttpError(400, 'Payment can only be started for a newly submitted task.');
      }

      if (task.cityHub || task.pickup?.area || task.destination?.area) {
        const pilotRef = db.collection('pilotConfigurations').doc('current');
        const pilotSnap = await transaction.get(pilotRef);
        if (!pilotSnap.exists) {
          throw new CheckoutHttpError(
            503,
            'Central pilot availability configuration is not initialized. Ordering and payments are paused until Operations initializes service availability.'
          );
        }
        const parsedPilot = parseStrictPilotConfiguration(pilotSnap.data());
        if (!parsedPilot.valid) {
          throw new CheckoutHttpError(
            503,
            parsedPilot.errorMessage || 'Central pilot availability configuration is invalid.'
          );
        }
        const pilotConfig = parsedPilot.config;
        const availabilityCheck = evaluatePilotAvailability(pilotConfig, {
          city: task.cityHub || pilotConfig.cityHub,
          pickupArea: task.pickup?.area,
          dropoffArea: task.destination?.area,
          category: task.category,
          categoryTitle: task.categoryTitle,
        });
        if (!availabilityCheck.allowed) {
          throw new CheckoutHttpError(
            400,
            availabilityCheck.errorMessage || 'This task location or category is unavailable under current TUMA pilot settings.'
          );
        }
      }

      let fare;
      try {
        fare = calculateAuthoritativeServiceFare(task);
      } catch (pricingErr) {
        throw new CheckoutHttpError(
          400,
          pricingErr instanceof Error ? pricingErr.message : 'Unable to calculate authoritative task pricing.'
        );
      }
      if (!taskFareMatchesAuthoritativeFare(task, fare)) {
        throw new CheckoutHttpError(400, 'Task fare does not match authoritative TUMA pricing.');
      }

      let reuseTxRef = null;
      if (initSnap.exists) {
        const initData = initSnap.data();
        if (initData.customerUid === authUser.uid &&
            initData.taskId === taskId &&
            initData.requestId === requestId &&
            typeof initData.txRef === 'string') {
          const replayIntentRef = db.collection('payment_intents').doc(initData.txRef);
          const replayIntentSnap = await transaction.get(replayIntentRef);
          if (replayIntentSnap.exists &&
              replayIntentSnap.get('status') === 'pending' &&
              typeof replayIntentSnap.get('checkoutUrl') === 'string' &&
              lockSnap.exists &&
              lockSnap.get('txRef') === initData.txRef &&
              lockSnap.get('requestId') === requestId &&
              lockSnap.get('status') === 'pending') {
            return {
              txRef: initData.txRef,
              amountMWK: fare.serviceFeeTotalMWK,
              taskId,
              taskReference: task.referenceCode,
              userData: userSnap.data(),
              replayed: true,
              checkoutUrl: replayIntentSnap.get('checkoutUrl'),
            };
          }
          if (replayIntentSnap.exists &&
              replayIntentSnap.get('status') === 'failed') {
            reuseTxRef = initData.txRef;
          }
        }
      }

      if (lockSnap.exists) {
        const currentLock = lockSnap.data();
        if (currentLock.status === 'verified') {
          throw new CheckoutHttpError(400, 'This task has already been paid.');
        }
        if (currentLock.status === 'pending' && typeof currentLock.txRef === 'string') {
          if (initSnap.exists) {
            const staleInitData = initSnap.data();
            if (staleInitData.requestId === requestId &&
                staleInitData.txRef !== currentLock.txRef) {
              throw new CheckoutHttpError(
                409,
                'This payment request has been superseded by a newer payment attempt.'
              );
            }
          }
          if (currentLock.requestId === requestId) {
            const replayIntentRef = db.collection('payment_intents').doc(currentLock.txRef);
            const replayIntentSnap = await transaction.get(replayIntentRef);
            if (replayIntentSnap.exists &&
                replayIntentSnap.get('status') === 'pending') {
              if (typeof replayIntentSnap.get('checkoutUrl') === 'string') {
                return {
                  txRef: currentLock.txRef,
                  amountMWK: fare.serviceFeeTotalMWK,
                  taskId,
                  taskReference: task.referenceCode,
                  userData: userSnap.data(),
                  replayed: true,
                  checkoutUrl: replayIntentSnap.get('checkoutUrl'),
                };
              }
              throw new CheckoutHttpError(
                409,
                'Payment initialization is already in progress for this request.'
              );
            }
          }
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

      const txRef = reuseTxRef || `TUMA-${taskId}-${crypto.randomUUID()}`;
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
        requestId,
        checkoutUrl: null,
        pricing: fare,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (reuseTxRef) {
        transaction.set(intentRef, intent, { merge: true });
      } else {
        transaction.create(intentRef, intent);
      }
      transaction.set(lockRef, {
        txRef,
        status: 'pending',
        requestId,
        authority: 'active',
        ownerKind: 'task_payment',
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.set(initRef, {
        txRef,
        requestId,
        customerUid: authUser.uid,
        taskId,
        status: 'pending',
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });

      return {
        txRef,
        amountMWK: fare.serviceFeeTotalMWK,
        taskId,
        taskReference: task.referenceCode,
        userData: userSnap.data(),
      };
    });
  } catch (err) {
    if (err instanceof CheckoutHttpError) {
      return jsonResponse(err.statusCode, { success: false, message: err.message });
    }
    console.error('[PayChanguInit] Transaction error initiating task checkout:', err instanceof Error ? err.message : String(err));
    return jsonResponse(500, { success: false, message: 'Could not initialize task payment.' });
  }

  const callbackUrl = process.env.PAYCHANGU_CALLBACK_URL?.trim() || 'https://tumamw.com/api/paychangu-callback';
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

  if (intentResult.replayed && typeof intentResult.checkoutUrl === 'string') {
    return jsonResponse(200, {
      success: true,
      replayed: true,
      checkout_url: intentResult.checkoutUrl,
      tx_ref: intentResult.txRef,
      amountMWK: intentResult.amountMWK,
    });
  }

  const checkoutResult = await callPayChanguCheckout(
    secretKey,
    payload,
    'PayChangu payment creation failed.'
  );
  if (!checkoutResult.ok) {
    try {
      await db.runTransaction(async (transaction) => {
        const intentRef = db.collection('payment_intents').doc(intentResult.txRef);
        const lockRef = db.collection('payment_locks').doc(taskId);
        const initRef = db.collection('payment_init_requests').doc(
          initializationRequestDocumentKey(authUser.uid, `task:${taskId}`, requestId)
        );
        const [intentSnap, lockSnap] = await Promise.all([
          transaction.get(intentRef),
          transaction.get(lockRef),
        ]);
        if (lockSnap.exists &&
            lockSnap.get('txRef') === intentResult.txRef &&
            lockSnap.get('requestId') === requestId) {
          if (intentSnap.exists) {
            transaction.update(intentRef, {
              status: 'failed',
              providerStatus: 'initialization_failed',
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
          transaction.update(lockRef, {
            status: 'failed',
            requestId,
            updatedAt: FieldValue.serverTimestamp(),
          });
          transaction.set(initRef, {
            status: 'failed',
            txRef: intentResult.txRef,
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
      });
    } catch {}
    return jsonResponse(checkoutResult.status, {
      success: false,
      message: checkoutResult.message,
    });
  }

  try {
    let ownerPreserved = false;
    await db.runTransaction(async (transaction) => {
      const intentRef = db.collection('payment_intents').doc(intentResult.txRef);
      const lockRef = db.collection('payment_locks').doc(taskId);
      const initRef = db.collection('payment_init_requests').doc(
        initializationRequestDocumentKey(authUser.uid, `task:${taskId}`, requestId)
      );
      const [intentSnap, lockSnap] = await Promise.all([
        transaction.get(intentRef),
        transaction.get(lockRef),
      ]);
      if (intentSnap.exists &&
          lockSnap.exists &&
          lockSnap.get('txRef') === intentResult.txRef &&
          lockSnap.get('requestId') === requestId &&
          intentSnap.get('status') === 'pending') {
        ownerPreserved = true;
        transaction.update(intentRef, {
          checkoutUrl: checkoutResult.checkoutUrl,
          providerStatus: 'initialized',
          initializedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        transaction.set(initRef, {
          status: 'initialized',
          txRef: intentResult.txRef,
          checkoutUrl: checkoutResult.checkoutUrl,
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
    });
    if (!ownerPreserved) {
      return jsonResponse(409, {
        success: false,
        error: 'INITIALIZATION_SUPERSEDED',
        message: 'This payment initialization was superseded before provider setup completed.',
      });
    }
  } catch {
    return jsonResponse(500, {
      success: false,
      message: 'Could not persist PayChangu initialization result.',
    });
  }

  return jsonResponse(200, {
    success: true,
    checkout_url: checkoutResult.checkoutUrl,
    tx_ref: intentResult.txRef,
    amountMWK: intentResult.amountMWK,
  });
}

// NOTE: this file deliberately does NOT export a named `handler`. Netlify
// classifies a function as runtime API v2 only when it has a default export and
// no named `handler`; v2 is what lets it consume a web `Response`, which is the
// contract the test suite drives. Adding `export const handler` here would
// silently downgrade it to v1 and break every response. See the response-shape
// note in utils/normalizeRequest.mjs.
export const config = { path: '/api/paychangu-init' };
export default withNetlifyRequest(handlePaychanguInit);
