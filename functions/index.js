const crypto = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, FieldPath } = require('firebase-admin/firestore');
const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const {
  calculateAuthoritativeServiceFare,
  taskFareMatchesAuthoritativeFare,
} = require('./payment-pricing');
const {
  REVERSAL_STATUSES,
  NEGATIVE_SETTLEMENT_STATUSES,
  matchesVerifiedPayment,
  normalizePayChanguWebhookMetadata,
  executePostVerificationSettlement,
} = require('./paychangu-verification');
const { toPublicRunnerProfile } = require('./public-runner-profile');
const { sanitizeRunnerApplication } = require('./runner-application');
const { createDiditSession, DiditApiError } = require('./didit-session');
const { mapDiditStatus, verifyDiditSignatureV2 } = require('./didit-webhook');
const {
  AdminManagementError,
  listAdminAccounts,
  assignAdminRole,
  updateAdminAccountStatus,
} = require('./admin-management');
const {
  OnlineCatalogueError,
  listPublicOnlineListings,
  updateOnlineProviderStatusServer,
  recoverOnlineProviderListings,
} = require('./online-catalogue');
const { requireVerifiedEmailClaim } = require('./auth-claims');
const {
  FAIL_CLOSED_PILOT_CONFIGURATION,
  parseStrictPilotConfiguration,
  validatePilotConfigurationUpdate,
  evaluatePilotAvailability,
  isValidMalawiPhone,
} = require('./pilot-availability');

initializeApp();
const db = getFirestore();
const authAdmin = getAuth();
const PIN_PATTERN = /^[0-9]{4}$/;
const payChanguSecretKey = defineSecret('PAYCHANGU_SECRET_KEY');
const payChanguWebhookSecret = defineSecret('PAYCHANGU_WEBHOOK_SECRET');
const diditApiKey = defineSecret('DIDIT_API_KEY');
const diditWebhookSecret = defineSecret('DIDIT_WEBHOOK_SECRET');
const RUNNER_CITY_HUBS = ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'];
const DIDIT_WORKFLOW_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getPayChanguWebhookSecret() {
  const localSecret = process.env.PAYCHANGU_WEBHOOK_SECRET?.trim();
  if (localSecret) return localSecret;

  const configuredSecret = payChanguWebhookSecret.value();
  if (typeof configuredSecret !== 'string' || !configuredSecret.trim()) {
    throw new Error('PAYCHANGU_WEBHOOK_SECRET is not configured.');
  }
  return configuredSecret.trim();
}

async function callPayChanguStandardCheckout(intent, userData) {
  const secretKey = getPayChanguSecretKey();
  const callbackUrl = process.env.PAYCHANGU_CALLBACK_URL || 'https://api.tumamw.com/webhook';
  const returnUrl = process.env.PAYCHANGU_RETURN_URL || 'https://www.tumamw.com/customer?payment=returned';

  const payload = {
    amount: intent.amountMWK,
    currency: 'MWK',
    email: userData.email || 'customer@tumamw.com',
    first_name: userData.fullName?.split(' ')[0] || 'TUMA',
    last_name: userData.fullName?.split(' ').slice(1).join(' ') || 'Customer',
    tx_ref: intent.txRef,
    callback_url: callbackUrl,
    return_url: returnUrl,
    customization: {
      title: 'TUMA Errand Service Fee',
      description: `Task Reference: ${intent.taskReference}`,
    },
  };

  try {
    const res = await fetch('https://api.paychangu.com/payment', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secretKey}`,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.error('[PayChanguCheckout] API error:', errText);
      return `https://checkout.paychangu.com/pay/${intent.txRef}`;
    }

    const data = await res.json();
    const checkoutUrl = data?.data?.checkout_url || data?.checkout_url || `https://checkout.paychangu.com/pay/${intent.txRef}`;
    return checkoutUrl;
  } catch (err) {
    console.warn('[PayChanguCheckout] Network fetch failed, falling back to secure reference URL:', err);
    return `https://checkout.paychangu.com/pay/${intent.txRef}`;
  }
}

async function requireRunner(request) {
  const uid = requireVerifiedEmailClaim(request, {
    unauthenticatedMessage: 'Sign in with a TUMA Runner account.',
    unverifiedMessage: 'Verify your runner email address before starting identity verification or checking status.',
  });

  const userSnap = await db.collection('users').doc(uid).get();
  if (
    !userSnap.exists ||
    userSnap.get('role') !== 'runner' ||
    ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))
  ) {
    throw new HttpsError('permission-denied', 'An eligible Runner account is required.');
  }
  return uid;
}

async function requireOperationsAdmin(request) {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Sign in with a TUMA Operations account.');
  }

  const adminSnap = await db.collection('users').doc(uid).get();
  if (
    !adminSnap.exists ||
    !['admin', 'operations_admin', 'super_admin'].includes(adminSnap.get('role')) ||
    adminSnap.get('accountStatus') !== 'active'
  ) {
    throw new HttpsError('permission-denied', 'An active TUMA Operations administrator is required.');
  }
  return uid;
}

function getDiditApiKey() {
  const localSecret = process.env.DIDIT_API_KEY?.trim();
  if (localSecret) return localSecret;

  const configuredSecret = diditApiKey.value();
  if (typeof configuredSecret !== 'string' || !configuredSecret.trim()) {
    throw new Error('DIDIT_API_KEY is not configured.');
  }
  return configuredSecret.trim();
}

function getDiditWorkflowId() {
  const workflowId = process.env.DIDIT_WORKFLOW_ID?.trim();
  if (!workflowId || !DIDIT_WORKFLOW_ID_PATTERN.test(workflowId)) {
    throw new Error('DIDIT_WORKFLOW_ID is not configured with a valid workflow UUID.');
  }
  return workflowId;
}

function getDiditWebhookSecret() {
  const localSecret = process.env.DIDIT_WEBHOOK_SECRET?.trim();
  if (localSecret) return localSecret;

  const configuredSecret = diditWebhookSecret.value();
  if (typeof configuredSecret !== 'string' || !configuredSecret.trim()) {
    throw new Error('DIDIT_WEBHOOK_SECRET is not configured.');
  }
  return configuredSecret.trim();
}

function isUuid(value) {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function requireActiveCustomer(request) {
  const uid = requireVerifiedEmailClaim(request, {
    unauthenticatedMessage: 'Sign in to view runner profiles.',
    unverifiedMessage: 'Verify your customer email address before accessing runner profiles.',
  });

  const customerSnap = await db.collection('users').doc(uid).get();
  if (
    !customerSnap.exists ||
    customerSnap.get('role') !== 'customer' ||
    customerSnap.get('accountStatus') !== 'active'
  ) {
    throw new HttpsError('permission-denied', 'An active customer account is required.');
  }

  return uid;
}

function getPayChanguSecretKey() {
  const localSecret = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (localSecret) return localSecret;

  const configuredSecret = payChanguSecretKey.value();
  if (typeof configuredSecret !== 'string' || !configuredSecret.trim()) {
    throw new Error('PAYCHANGU_SECRET_KEY is not configured.');
  }
  return configuredSecret.trim();
}

exports.createPaySchanguPaymentIntent = onCall({ secrets: [payChanguSecretKey] }, async (request) => {
  const uid = requireVerifiedEmailClaim(request, {
    unauthenticatedMessage: 'Sign in before starting payment.',
    unverifiedMessage: 'Please verify your email address before initiating payment.',
  });

  const taskId = typeof request.data?.taskId === 'string' ? request.data.taskId.trim() : '';
  if (!taskId || taskId.length > 120) {
    throw new HttpsError('invalid-argument', 'A valid task ID is required.');
  }

  const userRef = db.collection('users').doc(uid);
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);

  const intentResult = await db.runTransaction(async (transaction) => {
    const [userSnap, taskSnap, lockSnap] = await Promise.all([
      transaction.get(userRef),
      transaction.get(taskRef),
      transaction.get(lockRef),
    ]);

    if (!userSnap.exists || userSnap.get('role') !== 'customer' || userSnap.get('accountStatus') !== 'active') {
      throw new HttpsError('permission-denied', 'An active customer account is required.');
    }
    if (!taskSnap.exists || taskSnap.get('customerId') !== uid) {
      throw new HttpsError('not-found', 'Customer task not found.');
    }

    const task = taskSnap.data();
    if (task.paymentStatus === 'verified') {
      throw new HttpsError('failed-precondition', 'This task has already been paid.');
    }
    if (!['pending', 'failed'].includes(task.paymentStatus)) {
      throw new HttpsError('failed-precondition', 'This task is not eligible for payment.');
    }
    if (task.status !== 'request_received') {
      throw new HttpsError('failed-precondition', 'Payment can only be started for a newly submitted task.');
    }
    if (!['mobile_money', 'payment_link'].includes(task.paymentPreference)) {
      throw new HttpsError('failed-precondition', 'This task is not set up for online payment.');
    }

    let fare;
    try {
      fare = calculateAuthoritativeServiceFare(task);
    } catch (error) {
      throw new HttpsError('failed-precondition', error.message);
    }
    if (!taskFareMatchesAuthoritativeFare(task, fare)) {
      throw new HttpsError(
        'failed-precondition',
        'This task fare does not match TUMA pricing. No payment was started; please recreate the task or contact support.'
      );
    }

    if (lockSnap.exists) {
      const currentLock = lockSnap.data();
      if (currentLock.status === 'verified') {
        throw new HttpsError('failed-precondition', 'This task has already been paid.');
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
      customerUid: uid,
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

  const checkoutUrl = await callPayChanguStandardCheckout(intentResult, intentResult.userData);
  return {
    txRef: intentResult.txRef,
    checkoutUrl,
    amountMWK: intentResult.amountMWK,
    taskId: intentResult.taskId,
    taskReference: intentResult.taskReference,
  };
});

exports.listPublicRunnerProfiles = onCall(async (request) => {
  await requireActiveCustomer(request);

  const cityHub = typeof request.data?.cityHub === 'string' ? request.data.cityHub.trim() : '';
  if (cityHub && !RUNNER_CITY_HUBS.includes(cityHub)) {
    throw new HttpsError('invalid-argument', 'Choose a supported TUMA city hub.');
  }

  const snapshot = await db.collection('users')
    .where('role', '==', 'runner')
    .where('accountStatus', '==', 'active')
    .limit(100)
    .get();
  const profiles = snapshot.docs
    .map((runnerDoc) => toPublicRunnerProfile(runnerDoc.id, runnerDoc.data()))
    .filter((profile) => profile.isVerified && (!cityHub || profile.cityHub === cityHub))
    .sort((left, right) => left.displayName.localeCompare(right.displayName));

  return { profiles };
});

exports.getAssignedRunnerProfile = onCall(async (request) => {
  const uid = await requireActiveCustomer(request);
  const taskId = typeof request.data?.taskId === 'string' ? request.data.taskId.trim() : '';
  if (!taskId || taskId.length > 120) {
    throw new HttpsError('invalid-argument', 'A valid task ID is required.');
  }

  const taskSnap = await db.collection('tasks').doc(taskId).get();
  if (!taskSnap.exists || taskSnap.get('customerId') !== uid) {
    throw new HttpsError('not-found', 'Customer task not found.');
  }

  const runnerId = taskSnap.get('assignedRunnerId');
  if (typeof runnerId !== 'string' || !runnerId) {
    throw new HttpsError('failed-precondition', 'This task does not have an assigned runner.');
  }

  const runnerSnap = await db.collection('users').doc(runnerId).get();
  if (!runnerSnap.exists || runnerSnap.get('role') !== 'runner') {
    throw new HttpsError('not-found', 'Assigned runner profile not found.');
  }

  return { profile: toPublicRunnerProfile(runnerSnap.id, runnerSnap.data()) };
});

exports.paychanguWebhook = onRequest({ secrets: [payChanguSecretKey, payChanguWebhookSecret] }, async (request, response) => {
  if (request.method !== 'POST') {
    response.set('Allow', 'POST').status(405).json({ success: false, message: 'POST is required.' });
    return;
  }

  let webhookSecret;
  try {
    webhookSecret = getPayChanguWebhookSecret();
  } catch (err) {
    console.error('[PayChanguWebhook] Webhook secret is unavailable:', err);
    response.status(500).json({ success: false, message: 'Webhook verification is not configured.' });
    return;
  }

  const signature = (request.get('Signature') || request.get('x-paychangu-signature') || '').trim();
  if (!signature) {
    response.status(401).json({ success: false, message: 'Missing webhook signature.' });
    return;
  }

  try {
    const rawBody = request.rawBody || Buffer.from(JSON.stringify(request.body || {}));
    const computedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    const sigBuf = Buffer.from(signature.toLowerCase(), 'utf8');
    const compBuf = Buffer.from(computedSignature, 'utf8');
    if (sigBuf.length !== compBuf.length || !crypto.timingSafeEqual(sigBuf, compBuf)) {
      response.status(401).json({ success: false, message: 'Invalid webhook signature.' });
      return;
    }
  } catch (err) {
    console.error('[PayChanguWebhook] Signature verification error:', err);
    response.status(401).json({ success: false, message: 'Webhook signature verification failed.' });
    return;
  }

  const body = request.body && typeof request.body === 'object' ? request.body : {};
  const webhookMeta = normalizePayChanguWebhookMetadata(body);
  const { txRef, webhookEventType } = webhookMeta;
  if (!txRef || txRef.length > 200) {
    response.status(400).json({ success: false, message: 'A valid tx_ref is required.' });
    return;
  }

  const intentRef = db.collection('payment_intents').doc(txRef);
  const intentSnap = await intentRef.get();
  if (!intentSnap.exists) {
    response.status(404).json({ success: false, message: 'Payment attempt not found.' });
    return;
  }

  const currentIntentStatus = intentSnap.get('status');

  let secretKey;
  try {
    secretKey = getPayChanguSecretKey();
  } catch (error) {
    console.error('[PayChanguWebhook] Secret configuration is unavailable:', error);
    response.status(500).json({ success: false, message: 'Payment verification is not configured.' });
    return;
  }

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
    response.status(502).json({ success: false, message: 'Payment verification is temporarily unavailable.' });
    return;
  }

  if (!providerResponse.ok) {
    console.error('[PayChanguWebhook] Verification API returned HTTP', providerResponse.status);
    response.status(502).json({ success: false, message: 'Payment verification is temporarily unavailable.' });
    return;
  }

  let verification;
  try {
    verification = await providerResponse.json();
  } catch (error) {
    console.error('[PayChanguWebhook] Verification API returned invalid JSON:', error);
    response.status(502).json({ success: false, message: 'Payment verification returned an invalid response.' });
    return;
  }

  const payment = verification?.data;
  if (!payment || verification?.status !== 'success' || payment.tx_ref !== txRef) {
    response.status(502).json({ success: false, message: 'Payment verification response was incomplete.' });
    return;
  }

  const expectedAmount = intentSnap.get('amountMWK');
  if (!Number.isSafeInteger(expectedAmount) || expectedAmount <= 0) {
    response.status(500).json({ success: false, message: 'Payment attempt has an invalid expected amount.' });
    return;
  }

  const paymentStatus = String(payment.status || '').toLowerCase();
  const intentType = intentSnap.get('intentType') || 'task_service_fee';
  const providerReference = String(payment.reference || txRef);

  if (currentIntentStatus === 'verified' || REVERSAL_STATUSES.includes(currentIntentStatus)) {
    try {
      const result = await executePostVerificationSettlement({
        db,
        FieldValue,
        intentRef,
        txRef,
        intentType,
        providerReference,
        verification,
        webhookMeta,
        currentIntentStatus,
      });
      response.status(result.httpStatus).json(result.body);
    } catch (error) {
      console.error('[PayChanguWebhook] Failed to persist post-verification settlement audit:', error);
      response.status(500).json({
        success: false,
        message: 'Failed to persist payment settlement audit evidence.',
      });
    }
    return;
  }

  const isTerminalFailure = NEGATIVE_SETTLEMENT_STATUSES.includes(paymentStatus);
  const PROMOTION_DURATIONS = { daily: 1, weekly: 7, monthly: 30 };

  if (intentType === 'runner_promotion') {
    const runnerUid = intentSnap.get('runnerUid');
    if (!runnerUid) {
      response.status(400).json({ success: false, message: 'Runner promotion intent is missing runnerUid.' });
      return;
    }

    if (paymentStatus !== 'success') {
      if (isTerminalFailure) {
        await db.runTransaction(async (transaction) => {
          const currentIntent = await transaction.get(intentRef);
          if (currentIntent.exists && ['pending', 'superseded'].includes(currentIntent.get('status'))) {
            transaction.update(intentRef, {
              status: 'failed',
              providerStatus: paymentStatus,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        });
        response.status(200).json({ success: true, paymentStatus: 'failed' });
        return;
      }

      response.status(200).json({ success: true, acknowledged: true, paymentStatus: paymentStatus || 'pending' });
      return;
    }

    if ((webhookEventType && webhookEventType !== 'checkout.payment') || !matchesVerifiedPayment(verification, txRef, expectedAmount)) {
      await intentRef.update({
        status: 'rejected',
        rejectionReason: 'provider_details_mismatch',
        updatedAt: FieldValue.serverTimestamp(),
      });
      response.status(200).json({ success: false, message: 'Payment details or event type did not match the expected checkout payment.' });
      return;
    }

    const runnerRef = db.collection('users').doc(runnerUid);
    const promoOutcome = await db.runTransaction(async (transaction) => {
      const [currentIntent, runnerSnap] = await Promise.all([
        transaction.get(intentRef),
        transaction.get(runnerRef),
      ]);
      if (!currentIntent.exists || !runnerSnap.exists) {
        return 'missing';
      }
      if (currentIntent.get('status') === 'verified') {
        return 'duplicate';
      }
      const runnerData = runnerSnap.data();
      if (
        !runnerData ||
        runnerData.role !== 'runner' ||
        runnerData.accountStatus !== 'active' ||
        runnerData.contactVerificationStatus !== 'verified' ||
        runnerData.identityVerificationStatus !== 'approved' ||
        runnerData.operationalApprovalStatus !== 'approved'
      ) {
        transaction.update(intentRef, {
          status: 'rejected',
          rejectionReason: 'runner_not_eligible',
          providerReference,
          providerStatus: paymentStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'rejected';
      }

      const planKey = String(currentIntent.get('planKey') || '');
      const durationDays = PROMOTION_DURATIONS[planKey];
      if (!durationDays) {
        transaction.update(intentRef, {
          status: 'rejected',
          rejectionReason: 'invalid_promotion_plan',
          providerReference,
          providerStatus: paymentStatus,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'rejected';
      }

      const existingUntilMs = Date.parse(runnerSnap.get('promotedUntil') || '') || 0;
      const baseMs = Math.max(Date.now(), existingUntilMs);
      const newPromotedUntil = new Date(baseMs + durationDays * 86400000).toISOString();

      transaction.update(intentRef, {
        status: 'verified',
        providerReference,
        providerStatus: paymentStatus,
        providerEventType: payment.event_type,
        verifiedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(runnerRef, {
        isPromoted: true,
        promotionPlan: planKey,
        promotedUntil: newPromotedUntil,
        lastPromotionTxRef: txRef,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return 'verified';
    });

    if (promoOutcome === 'missing') {
      response.status(404).json({ success: false, message: 'Runner profile or payment attempt not found.' });
      return;
    }
    response.status(200).json({ success: promoOutcome !== 'rejected', paymentStatus: promoOutcome });
    return;
  }

  if (paymentStatus !== 'success') {
    if (isTerminalFailure) {
      await db.runTransaction(async (transaction) => {
        const lockRef = db.collection('payment_locks').doc(intentSnap.get('taskId'));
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
      response.status(200).json({ success: true, paymentStatus: 'failed' });
      return;
    }

    response.status(200).json({ success: true, acknowledged: true, paymentStatus: paymentStatus || 'pending' });
    return;
  }

  if ((webhookEventType && webhookEventType !== 'checkout.payment') || !matchesVerifiedPayment(verification, txRef, expectedAmount)) {
    await intentRef.update({
      status: 'rejected',
      rejectionReason: 'provider_details_mismatch',
      updatedAt: FieldValue.serverTimestamp(),
    });
    response.status(200).json({ success: false, message: 'Payment details or event type did not match the expected checkout payment.' });
    return;
  }

  const taskId = intentSnap.get('taskId');
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);

  const outcome = await db.runTransaction(async (transaction) => {
    const [currentIntent, taskSnap, lockSnap] = await Promise.all([
      transaction.get(intentRef),
      transaction.get(taskRef),
      transaction.get(lockRef),
    ]);
    if (!currentIntent.exists || !taskSnap.exists) {
      return 'missing';
    }
    if (currentIntent.get('status') === 'verified') {
      return 'duplicate';
    }

    if (taskSnap.get('paymentStatus') === 'verified' &&
      taskSnap.get('paymentReference') !== providerReference) {
      transaction.update(intentRef, {
        status: 'duplicate_payment',
        providerReference,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return 'duplicate_payment';
    }

    transaction.update(intentRef, {
      status: 'verified',
      providerReference,
      providerStatus: paymentStatus,
      providerEventType: payment.event_type,
      verifiedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(taskRef, {
      paymentStatus: 'verified',
      paymentReference: providerReference,
      paymentVerifiedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    if (lockSnap.exists && lockSnap.get('txRef') === txRef) {
      transaction.update(lockRef, {
        status: 'verified',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return 'verified';
  });

  if (outcome === 'missing') {
    response.status(404).json({ success: false, message: 'Task or payment attempt not found.' });
    return;
  }
  if (outcome === 'duplicate_payment') {
    console.error('[PayChanguWebhook] A second successful payment needs refund review:', txRef);
    response.status(200).json({ success: true, paymentStatus: 'duplicate_payment' });
    return;
  }
  response.status(200).json({ success: true, paymentStatus: outcome });
});

exports.verifyHandoverPin = onCall(async (request) => {
  const uid = requireVerifiedEmailClaim(request, {
    unauthenticatedMessage: 'Sign in as the assigned runner to verify handover.',
    unverifiedMessage: 'Verify your runner email address before verifying handover.',
  });

  const taskId = typeof request.data?.taskId === 'string' ? request.data.taskId.trim() : '';
  const pin = typeof request.data?.pin === 'string' ? request.data.pin.trim() : '';
  if (!taskId || taskId.length > 120 || !PIN_PATTERN.test(pin)) {
    throw new HttpsError('invalid-argument', 'A task reference and 4-digit PIN are required.');
  }

  const userRef = db.collection('users').doc(uid);
  const taskRef = db.collection('tasks').doc(taskId);
  const secretRef = taskRef.collection('secrets').doc('handover');

  return db.runTransaction(async (transaction) => {
    const [userSnap, taskSnap, secretSnap] = await Promise.all([
      transaction.get(userRef),
      transaction.get(taskRef),
      transaction.get(secretRef),
    ]);

    if (
      !userSnap.exists ||
      userSnap.get('role') !== 'runner' ||
      userSnap.get('accountStatus') !== 'active' ||
      userSnap.get('contactVerificationStatus') !== 'verified' ||
      userSnap.get('identityVerificationStatus') !== 'approved' ||
      userSnap.get('operationalApprovalStatus') !== 'approved'
    ) {
      throw new HttpsError('permission-denied', 'A fully approved Runner account is required.');
    }
    if (!taskSnap.exists) throw new HttpsError('not-found', 'Task not found.');

    const task = taskSnap.data();
    if (task.assignedRunnerId !== uid) {
      throw new HttpsError('permission-denied', 'Only the assigned runner can verify this handover.');
    }
    if (task.status !== 'ready_for_handover') {
      throw new HttpsError('failed-precondition', 'This task is not ready for handover verification.');
    }
    if (task.handoverStatus === 'needs_ops_review' || Number(task.failedPinAttempts || 0) >= 3) {
      return { success: false, locked: true, error: 'Too many incorrect PIN attempts. Errand is locked for Operations review.' };
    }
    if (Object.prototype.hasOwnProperty.call(task, 'securityPinHash')) {
      throw new HttpsError('failed-precondition', 'This task needs secure PIN migration before server verification.');
    }
    if (!secretSnap.exists) throw new HttpsError('failed-precondition', 'Handover verification is not configured for this task.');

    const storedHash = secretSnap.get('securityPinHash');
    if (typeof storedHash !== 'string' || !/^[0-9a-f]{64}$/i.test(storedHash)) {
      throw new HttpsError('failed-precondition', 'Handover verification is not configured for this task.');
    }

    const candidateHash = crypto.createHash('sha256').update(pin, 'utf8').digest();
    const expectedHash = Buffer.from(storedHash, 'hex');
    const now = new Date();
    const eventTime = now.toISOString();
    const priorEvents = Array.isArray(task.handoverEvents) ? task.handoverEvents : [];

    if (expectedHash.length === candidateHash.length && crypto.timingSafeEqual(candidateHash, expectedHash)) {
      const timeline = (Array.isArray(task.timeline) ? task.timeline : []).map((item) => {
        if (item.stage === 'ready_for_handover') return { ...item, completed: true, current: false };
        if (item.stage === 'completed') return { ...item, completed: true, current: true, time: 'Just now' };
        return item;
      });
      const runnerEarningsMWK = Number(task.fareBreakdown?.runnerEstimatedEarningsMWK || Math.round((task.estimatedFareMWK || 5000) * 0.70));
      const payoutRef = db.collection('users').doc(uid).collection('payouts').doc();

      transaction.update(taskRef, {
        status: 'completed',
        statusLabel: 'Completed',
        handoverStatus: 'handover_confirmed',
        paymentStatus: 'released',
        handoverEvents: [...priorEvents, {
          time: eventTime,
          label: 'Handover PIN verified & Payout unlocked',
          actor: 'Runner',
          detail: 'Recipient provided valid 4-digit PIN. Escrow funds released.',
        }],
        timeline,
        completedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.set(payoutRef, {
        runnerId: uid,
        taskId,
        amountMWK: runnerEarningsMWK,
        status: 'approved',
        referenceCode: task.referenceCode || taskId,
        createdAt: FieldValue.serverTimestamp(),
        notes: `Automatic payout release upon successful PIN handover for task ${task.referenceCode || taskId}`,
      });

      return { success: true, locked: false };
    }

    const attempts = Number(task.failedPinAttempts || 0) + 1;
    const locked = attempts >= 3;
    transaction.update(taskRef, {
      failedPinAttempts: attempts,
      ...(locked ? { handoverStatus: 'needs_ops_review', statusLabel: 'Handover locked - Ops review' } : {}),
      handoverEvents: [...priorEvents, {
        time: eventTime,
        label: locked ? 'Handover locked - Max PIN attempts exceeded' : 'Incorrect PIN entered',
        actor: 'Runner',
        detail: 'Incorrect PIN entered (Attempt ' + attempts + ' of 3).',
      }],
      updatedAt: FieldValue.serverTimestamp(),
    });
    return {
      success: false,
      locked,
      error: locked
        ? 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.'
        : 'Incorrect PIN. Attempt ' + attempts + ' of 3.',
    };
  });
});

exports.submitRunnerApplication = onCall(async (request) => {
  const uid = requireVerifiedEmailClaim(request, {
    unauthenticatedMessage: 'Sign in with a TUMA Runner account to apply.',
    unverifiedMessage: 'Please verify your email address before submitting a runner application.',
  });

  let application;
  try {
    application = sanitizeRunnerApplication(request.data);
  } catch (error) {
    throw new HttpsError('invalid-argument', error.message);
  }

  const userRef = db.collection('users').doc(uid);
  const applicationRef = db.collection('runner_applications').doc(uid);
  return db.runTransaction(async (transaction) => {
    const [userSnap, applicationSnap] = await Promise.all([
      transaction.get(userRef),
      transaction.get(applicationRef),
    ]);

    if (
      !userSnap.exists ||
      userSnap.get('role') !== 'runner' ||
      ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))
    ) {
      throw new HttpsError('permission-denied', 'An eligible Runner account is required.');
    }

    if (
      applicationSnap.exists &&
      !['pending_review', 'needs_follow_up'].includes(applicationSnap.get('status'))
    ) {
      throw new HttpsError('failed-precondition', 'This runner application has already been reviewed.');
    }

    const applicationId = applicationSnap.exists
      ? applicationSnap.get('applicationId')
      : crypto.randomUUID();
    const applicationData = {
      ...application,
      applicationId,
      runnerUid: uid,
      status: 'pending_review',
      identityVerificationConsentVersion: 'didit-v3-onboarding-1',
      identityVerificationConsentAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (applicationSnap.exists) {
      transaction.update(applicationRef, applicationData);
    } else {
      transaction.create(applicationRef, {
        ...applicationData,
        submittedAt: FieldValue.serverTimestamp(),
      });
    }

    return { applicationId, status: 'pending_review' };
  });
});

exports.createDiditSession = onCall({ secrets: [diditApiKey] }, async (request) => {
  const uid = await requireRunner(request);
  const applicationRef = db.collection('runner_applications').doc(uid);
  const applicationSnap = await applicationRef.get();
  if (
    !applicationSnap.exists ||
    !['pending_review', 'approved'].includes(applicationSnap.get('status'))
  ) {
    throw new HttpsError('failed-precondition', 'Submit a runner application before starting identity verification.');
  }
  if (applicationSnap.get('identityVerificationConsent') !== true) {
    throw new HttpsError('failed-precondition', 'Identity-verification consent is required.');
  }

  let apiKey;
  let workflowId;
  try {
    apiKey = getDiditApiKey();
    workflowId = getDiditWorkflowId();
  } catch (error) {
    throw new HttpsError('failed-precondition', error.message);
  }

  let session;
  try {
    session = await createDiditSession({
      apiKey,
      workflowId,
      vendorData: uid,
    });
  } catch (error) {
    const statusCode = error instanceof DiditApiError ? error.statusCode : null;
    console.error('[Didit] Session creation failed.', statusCode ? `HTTP ${statusCode}` : 'Request unavailable.');
    throw new HttpsError('unavailable', 'Didit could not start identity verification. Please try again later.');
  }

  const verificationRef = db.collection('runner_verifications').doc(uid);
  await db.runTransaction(async (transaction) => {
    const [userSnap, currentVerification] = await Promise.all([
      transaction.get(db.collection('users').doc(uid)),
      transaction.get(verificationRef),
    ]);
    if (
      !userSnap.exists ||
      userSnap.get('role') !== 'runner' ||
      ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))
    ) {
      throw new HttpsError('permission-denied', 'An eligible Runner account is required.');
    }

    const sameSession = currentVerification.exists &&
      currentVerification.get('sessionId') === session.sessionId;
    const update = {
      runnerUid: uid,
      provider: 'didit',
      workflowId,
      sessionId: session.sessionId,
      providerStatus: session.providerStatus,
      identityStatus: sameSession && typeof currentVerification.get('identityStatus') === 'string'
        ? currentVerification.get('identityStatus')
        : mapDiditStatus(session.providerStatus),
      expiresAt: session.expiresAt,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (!sameSession) update.sessionCreatedAt = FieldValue.serverTimestamp();
    transaction.set(verificationRef, update, { merge: true });
    transaction.update(db.collection('users').doc(uid), {
      identityVerificationStatus: update.identityStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return {
    sessionId: session.sessionId,
    url: session.url,
    providerStatus: session.providerStatus,
    expiresAt: session.expiresAt,
  };
});

exports.getRunnerVerificationStatus = onCall(async (request) => {
  const uid = await requireRunner(request);
  const authUser = await authAdmin.getUser(uid);
  const contactVerificationStatus = authUser.emailVerified ? 'verified' : 'pending';
  const [userSnap, verificationSnap, applicationSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('runner_verifications').doc(uid).get(),
    db.collection('runner_applications').doc(uid).get(),
  ]);
  const applicationStatus = applicationSnap.exists
    ? applicationSnap.get('status') || null
    : null;
  if (
    userSnap.get('emailVerified') !== authUser.emailVerified ||
    userSnap.get('contactVerificationStatus') !== contactVerificationStatus
  ) {
    await db.collection('users').doc(uid).update({
      emailVerified: authUser.emailVerified,
      contactVerificationStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  if (!verificationSnap.exists) {
    return {
      identityStatus: 'not_started',
      providerStatus: null,
      updatedAt: null,
      applicationStatus,
      accountStatus: userSnap.get('accountStatus'),
      contactVerificationStatus,
      operationalApprovalStatus: userSnap.get('operationalApprovalStatus') || 'pending',
    };
  }

  const updatedAt = verificationSnap.get('updatedAt');
  return {
    identityStatus: verificationSnap.get('identityStatus') || 'not_started',
    providerStatus: verificationSnap.get('providerStatus') || null,
    updatedAt: updatedAt && typeof updatedAt.toDate === 'function'
      ? updatedAt.toDate().toISOString()
      : null,
    applicationStatus,
    accountStatus: userSnap.get('accountStatus'),
    contactVerificationStatus,
    operationalApprovalStatus: userSnap.get('operationalApprovalStatus') || 'pending',
  };
});

exports.listRunnerApplications = onCall(async (request) => {
  await requireOperationsAdmin(request);
  const snapshot = await db.collection('runner_applications')
    .orderBy('submittedAt', 'desc')
    .limit(200)
    .get();

  const applications = await Promise.all(snapshot.docs.map(async (applicationDoc) => {
    const data = applicationDoc.data();
    const runnerSnap = await db.collection('users').doc(applicationDoc.id).get();
    const submittedAt = data.submittedAt;
    const statusLabels = {
      pending_review: 'Pending review',
      approved: 'Approved',
      needs_follow_up: 'Needs follow-up',
      declined: 'Declined',
    };

    return {
      id: data.applicationId,
      runnerUid: applicationDoc.id,
      applicantName: data.fullName,
      email: data.email || '',
      phone: data.phone,
      cityHub: data.cityHub,
      contactArea: data.homeArea,
      transportMethod: data.transportMethod,
      preferredTaskTypes: data.selectedTaskTypes,
      submittedDate: submittedAt && typeof submittedAt.toDate === 'function'
        ? submittedAt.toDate().toISOString()
        : '',
      status: statusLabels[data.status] || 'Pending review',
      experienceSummary: data.experienceMotivation || '',
      availability: data.availability,
      idType: 'Didit identity verification',
      languages: data.preferredLanguage,
      identityStatus: runnerSnap.get('identityVerificationStatus') || 'not_started',
      contactVerificationStatus: runnerSnap.get('contactVerificationStatus') || 'pending',
      operationalApprovalStatus: runnerSnap.get('operationalApprovalStatus') || 'pending',
    };
  }));
  return { applications };
});

exports.reviewRunnerApplication = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  const runnerUid = typeof request.data?.runnerUid === 'string'
    ? request.data.runnerUid.trim()
    : '';
  const action = request.data?.action;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(runnerUid)) {
    throw new HttpsError('invalid-argument', 'A valid Runner UID is required.');
  }
  if (!['approved', 'needs_follow_up', 'declined'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Choose a valid application decision.');
  }

  const applicationRef = db.collection('runner_applications').doc(runnerUid);
  const userRef = db.collection('users').doc(runnerUid);
  const auditRef = db.collection('runner_application_reviews').doc(crypto.randomUUID());
  const accountStatus = action === 'approved' ? 'active' : 'pending';
  const operationalApprovalStatus = action === 'approved'
    ? 'approved'
    : action === 'declined'
      ? 'rejected'
      : 'pending';

  await db.runTransaction(async (transaction) => {
    const [applicationSnap, userSnap] = await Promise.all([
      transaction.get(applicationRef),
      transaction.get(userRef),
    ]);
    if (
      !applicationSnap.exists ||
      !userSnap.exists ||
      userSnap.get('role') !== 'runner' ||
      applicationSnap.get('runnerUid') !== runnerUid
    ) {
      throw new HttpsError('not-found', 'Runner application not found.');
    }
    if (!['pending_review', 'needs_follow_up'].includes(applicationSnap.get('status'))) {
      throw new HttpsError('failed-precondition', 'This application has already received a final decision.');
    }

    transaction.update(applicationRef, {
      status: action,
      reviewedByUid: actorUid,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(userRef, {
      accountStatus,
      operationalApprovalStatus,
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.create(auditRef, {
      runnerUid,
      applicationId: applicationSnap.get('applicationId'),
      actorUid,
      action,
      previousStatus: applicationSnap.get('status'),
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { runnerUid, status: action };
});

exports.createEmulatorTestRunner = onCall(async (request) => {
  if (process.env.FUNCTIONS_EMULATOR !== 'true') {
    throw new HttpsError('permission-denied', 'Synthetic runners can only be created in the Firebase Emulator.');
  }
  await requireOperationsAdmin(request);

  const fullName = typeof request.data?.fullName === 'string' ? request.data.fullName.trim() : '';
  const cityHub = request.data?.cityHub;
  const phoneNumber = typeof request.data?.phoneNumber === 'string'
    ? request.data.phoneNumber.trim()
    : '';
  const transportMethod = typeof request.data?.transport === 'string'
    ? request.data.transport.trim()
    : '';
  if (
    !fullName ||
    fullName.length > 100 ||
    !RUNNER_CITY_HUBS.includes(cityHub) ||
    phoneNumber.length > 30 ||
    transportMethod.length > 80
  ) {
    throw new HttpsError('invalid-argument', 'Valid test runner details are required.');
  }

  const uid = `test_runner_${crypto.randomUUID()}`;
  const profile = {
    uid,
    role: 'runner',
    fullName,
    email: typeof request.data?.email === 'string' ? request.data.email.trim() : `${uid}@tuma.test`,
    phoneNumber,
    accountStatus: 'active',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    contactVerificationStatus: 'verified',
    syntheticEmulatorProfile: true,
    emailVerified: true,
    cityHub,
    preferredArea: `${cityHub} Central`,
    language: 'English',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  await db.collection('users').doc(uid).create(profile);
  const now = new Date().toISOString();
  return {
    profile: {
      ...profile,
      createdAt: now,
      updatedAt: now,
    },
  };
});

exports.diditWebhook = onRequest({ secrets: [diditWebhookSecret] }, async (request, response) => {
  if (request.method !== 'POST') {
    response.set('Allow', 'POST').status(405).json({ success: false, message: 'POST is required.' });
    return;
  }

  let secret;
  try {
    secret = getDiditWebhookSecret();
  } catch (error) {
    console.error('[DiditWebhook] Signing secret is not configured.');
    response.status(503).json({ success: false, message: 'Webhook verification is not configured.' });
    return;
  }

  const payload = request.body;
  const signature = request.get('X-Signature-V2');
  const previousSignature = request.get('X-Signature-V2-Previous');
  const timestamp = request.get('X-Timestamp');
  if (!verifyDiditSignatureV2({
    payload,
    signature,
    previousSignature,
    timestamp,
    secret,
  })) {
    response.status(401).json({ success: false, message: 'Invalid webhook signature.' });
    return;
  }

  if (!payload || payload.webhook_type !== 'status.updated' || payload.environment !== 'sandbox') {
    response.status(200).json({ success: true, ignored: true });
    return;
  }

  let workflowId;
  try {
    workflowId = getDiditWorkflowId();
  } catch (error) {
    console.error('[DiditWebhook] Workflow configuration is unavailable.');
    response.status(503).json({ success: false, message: 'Webhook processing is not configured.' });
    return;
  }

  const uid = payload.vendor_data;
  const sessionId = payload.session_id;
  const eventId = payload.event_id;
  const createdAt = payload.created_at;
  const providerStatus = payload.status;
  if (
    !isUuid(eventId) ||
    !isUuid(sessionId) ||
    typeof uid !== 'string' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(uid) ||
    payload.workflow_id !== workflowId ||
    !Number.isSafeInteger(createdAt) ||
    createdAt <= 0 ||
    typeof providerStatus !== 'string' ||
    !providerStatus.trim()
  ) {
    response.status(400).json({ success: false, message: 'Invalid status event.' });
    return;
  }

  const eventRef = db.collection('didit_webhook_events').doc(eventId);
  const verificationRef = db.collection('runner_verifications').doc(uid);
  const userRef = db.collection('users').doc(uid);
  try {
    const outcome = await db.runTransaction(async (transaction) => {
      const [eventSnap, verificationSnap, userSnap] = await Promise.all([
        transaction.get(eventRef),
        transaction.get(verificationRef),
        transaction.get(userRef),
      ]);
      if (eventSnap.exists) return 'duplicate';
      if (
        !verificationSnap.exists ||
        verificationSnap.get('sessionId') !== sessionId ||
        verificationSnap.get('workflowId') !== workflowId ||
        verificationSnap.get('runnerUid') !== uid ||
        !userSnap.exists ||
        userSnap.get('role') !== 'runner'
      ) {
        return 'unmatched';
      }

      const previousCreatedAt = verificationSnap.get('providerEventCreatedAt');
      if (Number.isSafeInteger(previousCreatedAt) && createdAt < previousCreatedAt) {
        transaction.create(eventRef, {
          eventId,
          sessionId,
          runnerUid: uid,
          providerStatus,
          providerCreatedAt: createdAt,
          ignoredAsStale: true,
          receivedAt: FieldValue.serverTimestamp(),
        });
        return 'stale';
      }

      transaction.create(eventRef, {
        eventId,
        sessionId,
        runnerUid: uid,
        providerStatus,
        providerCreatedAt: createdAt,
        receivedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(verificationRef, {
        providerStatus,
        identityStatus: mapDiditStatus(providerStatus),
        providerEventCreatedAt: createdAt,
        providerEventId: eventId,
        updatedAt: FieldValue.serverTimestamp(),
      });
      transaction.update(userRef, {
        identityVerificationStatus: mapDiditStatus(providerStatus),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return 'processed';
    });

    response.status(200).json({
      success: true,
      ...(outcome === 'duplicate' ? { duplicate: true } : {}),
      ...(outcome === 'unmatched' ? { ignored: true } : {}),
      ...(outcome === 'stale' ? { ignored: true, stale: true } : {}),
    });
  } catch (error) {
    console.error('[DiditWebhook] Event processing failed.');
    response.status(500).json({ success: false, message: 'Webhook processing failed.' });
  }
});

exports.issueRunnerPayout = onCall(async (request) => {
  const adminUid = await requireOperationsAdmin(request);
  const runnerId = typeof request.data?.runnerId === 'string' ? request.data.runnerId.trim() : '';
  const taskId = typeof request.data?.taskId === 'string' ? request.data.taskId.trim() : '';
  const amountMWK = Number(request.data?.amountMWK || 0);

  if (!runnerId || !taskId || amountMWK <= 0) {
    throw new HttpsError('invalid-argument', 'Valid runnerId, taskId, and positive amountMWK are required.');
  }

  const taskRef = db.collection('tasks').doc(taskId);
  const payoutRef = db.collection('users').doc(runnerId).collection('payouts').doc();

  return db.runTransaction(async (transaction) => {
    const taskSnap = await transaction.get(taskRef);
    if (!taskSnap.exists) {
      throw new HttpsError('not-found', 'Task not found.');
    }
    const task = taskSnap.data();
    if (task.status !== 'completed') {
      throw new HttpsError('failed-precondition', 'Payout can only be issued for completed tasks.');
    }
    if (task.assignedRunnerId !== runnerId) {
      throw new HttpsError('invalid-argument', 'Runner ID does not match assigned runner for this task.');
    }

    const payoutData = {
      runnerId,
      taskId,
      amountMWK,
      status: 'approved',
      referenceCode: task.referenceCode || taskId,
      createdAt: FieldValue.serverTimestamp(),
      notes: `Payout issued by admin ${adminUid} for task ${task.referenceCode || taskId}`,
    };

    transaction.set(payoutRef, payoutData);
    return { success: true, payoutId: payoutRef.id };
  });
});

function toHttpsError(error) {
  if (error instanceof HttpsError) return error;
  if (error instanceof AdminManagementError) {
    return new HttpsError(error.code || 'internal', error.message);
  }
  return new HttpsError('internal', error?.message || 'An unexpected server error occurred.');
}

exports.listAdminAccounts = onCall(async (request) => {
  try {
    return await listAdminAccounts({
      actorUid: request.auth?.uid || null,
      db,
    });
  } catch (error) {
    throw toHttpsError(error);
  }
});

exports.assignAdminRole = onCall(async (request) => {
  try {
    return await assignAdminRole({
      actorUid: request.auth?.uid || null,
      targetEmail: request.data?.email,
      role: request.data?.role,
      db,
      authAdmin,
      serverTimestamp: () => FieldValue.serverTimestamp(),
    });
  } catch (error) {
    throw toHttpsError(error);
  }
});

exports.updateAdminAccountStatus = onCall(async (request) => {
  try {
    return await updateAdminAccountStatus({
      actorUid: request.auth?.uid || null,
      targetUid: request.data?.targetUid,
      accountStatus: request.data?.accountStatus,
      db,
      authAdmin,
      serverTimestamp: () => FieldValue.serverTimestamp(),
    });
  } catch (error) {
    throw toHttpsError(error);
  }
});

exports.onlineServiceCatalogue = onRequest(
  { cors: ['https://tumamw.com', 'https://www.tumamw.com'] },
  async (request, response) => {
    if (request.method !== 'GET') {
      response.set('Allow', 'GET').status(405).json({
        success: false,
        error: 'method-not-allowed',
        message: 'GET is required.',
      });
      return;
    }

    const pickSingleParam = (val) => (Array.isArray(val) ? '__DUPLICATE__' : val);
    const categoryId = pickSingleParam(request.query?.categoryId);
    const limit = pickSingleParam(request.query?.limit);
    const cursor = pickSingleParam(request.query?.cursor);

    if (categoryId === '__DUPLICATE__' || limit === '__DUPLICATE__' || cursor === '__DUPLICATE__') {
      response.status(400).json({
        success: false,
        error: 'invalid-argument',
        message: 'Duplicate query parameters are not permitted.',
      });
      return;
    }

    try {
      const result = await listPublicOnlineListings({
        db,
        categoryId,
        limit,
        cursor,
        documentIdFieldPath: FieldPath.documentId(),
      });
      response.set('Cache-Control', 'no-store').status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      if (error instanceof OnlineCatalogueError) {
        response.status(error.statusCode).json({
          success: false,
          error: error.code,
          message: error.message,
        });
        return;
      }
      console.error('[OnlineServiceCatalogueCF] Unexpected failure:', error?.message || error);
      response.status(500).json({
        success: false,
        error: 'internal',
        message: 'Unable to load online service listings right now. Please try again.',
      });
    }
  }
);

exports.updateOnlineProviderStatus = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  try {
    return await updateOnlineProviderStatusServer({
      actorUid,
      providerUid: request.data?.providerUid,
      status: request.data?.status,
      adminNotes: request.data?.adminNotes,
      documentIdFieldPath: FieldPath.documentId(),
      db,
      serverTimestamp: () => FieldValue.serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof OnlineCatalogueError) {
      throw new HttpsError(error.code || 'invalid-argument', error.message);
    }
    throw new HttpsError('internal', 'Unable to update online provider status.');
  }
});

exports.recoverOnlineProviderListings = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  try {
    return await recoverOnlineProviderListings({
      actorUid,
      providerUid: request.data?.providerUid,
      expectedModerationVersion: request.data?.expectedModerationVersion,
      listingIds: request.data?.listingIds,
      cursor: request.data?.cursor,
      maxListingsPerRun: request.data?.maxListingsPerRun,
      documentIdFieldPath: FieldPath.documentId(),
      db,
    });
  } catch (error) {
    if (error instanceof OnlineCatalogueError) {
      throw new HttpsError(error.code || 'invalid-argument', error.message);
    }
    throw new HttpsError('internal', 'Unable to recover online provider listings.');
  }
});

exports.applyLegacyReconciliation = onCall(async (request) => {
  const uid = await requireOperationsAdmin(request);
  const adminSnap = await db.collection('users').doc(uid).get();
  const role = adminSnap.exists ? adminSnap.get('role') : null;
  const status = adminSnap.exists ? adminSnap.get('accountStatus') : null;

  if (
    !adminSnap.exists ||
    !['admin', 'operations_admin', 'super_admin'].includes(role) ||
    status !== 'active'
  ) {
    throw new HttpsError('permission-denied', 'Active operations administrator permissions are required.');
  }

  const recordIds = request.data?.recordIds;
  if (!Array.isArray(recordIds) || recordIds.length === 0 || recordIds.length > 500) {
    throw new HttpsError('invalid-argument', 'recordIds must be an array between 1 and 500 items.');
  }

  let fixedCount = 0;
  let failedCount = 0;
  const errors = [];
  const nowIso = new Date().toISOString();

  for (const recordId of recordIds) {
    if (typeof recordId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(recordId.trim())) {
      failedCount += 1;
      errors.push({ recordId: String(recordId), error: 'Invalid record identifier format.' });
      continue;
    }
    const cleanId = recordId.trim();

    try {
      await db.runTransaction(async (transaction) => {
        // 1. Check online_provider_profiles
        const profRef = db.collection('online_provider_profiles').doc(cleanId);
        const profSnap = await transaction.get(profRef);
        if (profSnap.exists) {
          const data = profSnap.data() || {};
          const updates = {};
          if (typeof data.moderationVersion !== 'number') updates.moderationVersion = 0;
          if (typeof data.minValidListingVersion !== 'number') updates.minValidListingVersion = 0;
          if (Object.keys(updates).length > 0) {
            updates.updatedAt = nowIso;
            transaction.update(profRef, updates);
          }
          return;
        }

        // 2. Check online_provider_applications
        const appRef = db.collection('online_provider_applications').doc(cleanId);
        const appSnap = await transaction.get(appRef);
        if (appSnap.exists) {
          const data = appSnap.data() || {};
          const updates = {};
          if (typeof data.moderationVersion !== 'number') updates.moderationVersion = 0;
          if (typeof data.minValidListingVersion !== 'number') updates.minValidListingVersion = 0;
          if (Object.keys(updates).length > 0) {
            updates.updatedAt = nowIso;
            transaction.update(appRef, updates);
          }
          return;
        }

        // 3. Check online_service_listings
        const listingRef = db.collection('online_service_listings').doc(cleanId);
        const listingSnap = await transaction.get(listingRef);
        if (listingSnap.exists) {
          const data = listingSnap.data() || {};
          const updates = {};
          if (typeof data.providerModerationVersion !== 'number') {
            updates.providerModerationVersion = 0;
            updates.updatedAt = nowIso;
            transaction.update(listingRef, updates);
          }
          return;
        }

        throw new Error('Record not found or requires manual review.');
      });

      fixedCount += 1;
    } catch (err) {
      failedCount += 1;
      errors.push({
        recordId: cleanId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Record audit log entry using Firebase Admin SDK
  try {
    const auditId = `recon-audit-${Date.now()}`;
    await db.collection('admin_audit_logs').doc(auditId).set({
      id: auditId,
      action: 'legacy_data_reconciliation',
      actorUid: uid,
      actorRole: role,
      processedCount: recordIds.length,
      fixedCount,
      failedCount,
      createdAt: nowIso,
    });
  } catch (auditErr) {
    console.error('[ReconciliationCF] Failed to write audit log:', auditErr);
  }

  return {
    success: failedCount === 0,
    processedCount: recordIds.length,
    fixedCount,
    failedCount,
    errors,
  };
});

exports.claimSupportTicket = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  const ticketId = request.data?.ticketId;
  if (!ticketId || typeof ticketId !== 'string') {
    throw new HttpsError('invalid-argument', 'A valid ticket ID is required.');
  }

  const adminSnap = await db.collection('users').doc(actorUid).get();
  const role = adminSnap.exists ? adminSnap.get('role') : null;
  const fullName = adminSnap.exists ? adminSnap.get('fullName') : 'Administrator';
  const status = adminSnap.exists ? adminSnap.get('accountStatus') : null;

  if (!adminSnap.exists || status !== 'active' || !['super_admin', 'admin', 'operations_admin', 'financial_admin'].includes(role)) {
    throw new HttpsError('permission-denied', 'An active authorized administrator is required.');
  }

  const ticketRef = db.collection('support_tickets').doc(ticketId);

  return await db.runTransaction(async (transaction) => {
    const ticketSnap = await transaction.get(ticketRef);
    if (!ticketSnap.exists) {
      throw new HttpsError('not-found', 'Support ticket not found.');
    }
    const data = ticketSnap.data() || {};
    const category = data.category || 'general';

    // Role-scoped access enforcement
    if (role === 'financial_admin' && category !== 'financial') {
      throw new HttpsError('permission-denied', 'Financial administrators can only claim financial support tickets.');
    }
    if (role === 'admin' && !['general', 'operational'].includes(category)) {
      throw new HttpsError('permission-denied', 'Administrators are not authorized for this support category.');
    }
    if (role === 'operations_admin' && !['general', 'operational', 'runner'].includes(category)) {
      throw new HttpsError('permission-denied', 'Operations administrators are not authorized for financial tickets.');
    }

    if (data.claimedByUid && data.claimedByUid !== actorUid) {
      throw new HttpsError('already-exists', `Ticket is already claimed by another administrator (${data.claimedByName || data.claimedByUid}).`);
    }

    const nowIso = new Date().toISOString();
    const assignmentRecord = {
      actorUid,
      actorName: fullName,
      action: data.claimedByUid ? 'takeover' : 'claim',
      timestamp: nowIso,
    };

    transaction.update(ticketRef, {
      claimedByUid: actorUid,
      claimedByName: fullName,
      claimedAt: data.claimedAt || nowIso,
      status: 'in_progress',
      assignedHistory: FieldValue.arrayUnion(assignmentRecord),
      updatedAt: nowIso,
    });

    const auditId = `ticket-claim-${Date.now()}`;
    transaction.set(db.collection('admin_audit_logs').doc(auditId), {
      id: auditId,
      action: data.claimedByUid ? 'support_ticket_takeover' : 'support_ticket_claim',
      actorUid,
      actorRole: role,
      ticketId,
      previousClaimant: data.claimedByUid || null,
      newClaimant: actorUid,
      createdAt: nowIso,
    });

    return { success: true, ticketId, claimedByUid: actorUid, claimedByName: fullName };
  });
});

exports.reassignSupportTicket = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  const ticketId = request.data?.ticketId;
  const newAssigneeUid = request.data?.newAssigneeUid;
  const reason = request.data?.reason || '';

  if (!ticketId || !newAssigneeUid) {
    throw new HttpsError('invalid-argument', 'ticketId and newAssigneeUid are required.');
  }

  const adminSnap = await db.collection('users').doc(actorUid).get();
  const role = adminSnap.exists ? adminSnap.get('role') : null;
  const fullName = adminSnap.exists ? adminSnap.get('fullName') : 'Administrator';
  if (!['super_admin', 'admin', 'operations_admin'].includes(role)) {
    throw new HttpsError('permission-denied', 'Only Super Admin, Admin, or Operations Admin can reassign tickets.');
  }

  const ticketRef = db.collection('support_tickets').doc(ticketId);
  const targetAdminSnap = await db.collection('users').doc(newAssigneeUid).get();
  if (!targetAdminSnap.exists || targetAdminSnap.get('accountStatus') !== 'active') {
    throw new HttpsError('not-found', 'Target administrator not found or inactive.');
  }
  const targetName = targetAdminSnap.get('fullName') || 'Administrator';

  return await db.runTransaction(async (transaction) => {
    const ticketSnap = await transaction.get(ticketRef);
    if (!ticketSnap.exists) {
      throw new HttpsError('not-found', 'Support ticket not found.');
    }
    const data = ticketSnap.data() || {};
    const nowIso = new Date().toISOString();

    const assignmentRecord = {
      actorUid,
      actorName: fullName,
      action: 'reassign',
      previousAssignee: data.claimedByUid || null,
      newAssignee: newAssigneeUid,
      reason,
      timestamp: nowIso,
    };

    transaction.update(ticketRef, {
      claimedByUid: newAssigneeUid,
      claimedByName: targetName,
      status: 'in_progress',
      assignedHistory: FieldValue.arrayUnion(assignmentRecord),
      updatedAt: nowIso,
    });

    const auditId = `ticket-reassign-${Date.now()}`;
    transaction.set(db.collection('admin_audit_logs').doc(auditId), {
      id: auditId,
      action: 'support_ticket_reassign',
      actorUid,
      actorRole: role,
      ticketId,
      previousClaimant: data.claimedByUid || null,
      newClaimant: newAssigneeUid,
      reason,
      createdAt: nowIso,
    });

    return { success: true, ticketId, claimedByUid: newAssigneeUid, claimedByName: targetName };
  });
});

exports.getPilotConfiguration = onCall(async () => {
  const snap = await db.collection('pilotConfigurations').doc('current').get();
  if (!snap.exists) {
    return {
      success: true,
      initialized: false,
      source: 'missing',
      errorCode: 'PILOT_CONFIG_MISSING',
      message: 'Central TUMA pilot configuration is not initialized. Customer ordering is currently paused.',
      config: FAIL_CLOSED_PILOT_CONFIGURATION,
    };
  }
  const parsed = parseStrictPilotConfiguration(snap.data());
  if (!parsed.valid) {
    return {
      success: true,
      initialized: false,
      source: 'malformed',
      errorCode: parsed.errorCode,
      message: parsed.errorMessage,
      config: parsed.config,
    };
  }
  return { success: true, initialized: true, source: 'firestore', config: parsed.config };
});

exports.savePilotConfiguration = onCall(async (request) => {
  const actorUid = await requireOperationsAdmin(request);
  const validation = validatePilotConfigurationUpdate(request.data);
  if (!validation.valid) {
    throw new HttpsError('invalid-argument', validation.message);
  }

  const nowIso = new Date().toISOString();
  const configDoc = {
    ...validation.normalized,
    lastSaved: `Updated by Operations (${nowIso.slice(0, 16).replace('T', ' ')} UTC)`,
    updatedByUid: actorUid,
    updatedAt: nowIso,
  };

  await db.collection('pilotConfigurations').doc('current').set(configDoc);
  return { success: true, config: configDoc };
});

exports.validateErrandAvailability = onCall(async (request) => {
  const snap = await db.collection('pilotConfigurations').doc('current').get();
  if (!snap.exists) {
    return {
      allowed: false,
      errorCode: 'PILOT_CONFIG_MISSING',
      errorMessage: 'Central TUMA pilot configuration is not initialized. Ordering is currently paused.',
    };
  }
  const parsed = parseStrictPilotConfiguration(snap.data());
  if (!parsed.valid) {
    return {
      allowed: false,
      errorCode: parsed.errorCode,
      errorMessage: parsed.errorMessage,
    };
  }

  const data = request.data && typeof request.data === 'object' ? request.data : {};
  if (typeof data.customerPhone === 'string' && data.customerPhone.trim() && !isValidMalawiPhone(data.customerPhone)) {
    return {
      allowed: false,
      errorCode: 'INVALID_PHONE',
      errorMessage: 'Please enter a valid Malawi contact phone number (+265...).',
    };
  }

  return evaluatePilotAvailability(parsed.config, {
    city: data.cityHub || data.city,
    pickupArea: data.pickupArea,
    dropoffArea: data.dropoffArea,
    category: data.category,
    categoryTitle: data.categoryTitle,
    preferredTime: data.preferredTime,
    preferredDate: data.preferredDate,
    isScheduled: Boolean(data.isScheduled),
  });
});
