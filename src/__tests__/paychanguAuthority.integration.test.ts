import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import crypto from 'node:crypto';
import paychanguInitHandler from '@netlify-functions/paychangu-init.js';
import paychanguWebhookHandler from '@netlify-functions/paychangu-webhook.mjs';

const originalEnv = { ...process.env };
// Restore env vars individually: reassigning `process.env` itself breaks the
// Admin SDK/gRPC env handling in Vitest workers and hangs Firestore writes.
function restoreEnv(snapshot: NodeJS.ProcessEnv) {
  for (const key of Object.keys(process.env)) {
    if (!(key in snapshot)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(snapshot)) {
    if (value !== undefined) process.env[key] = value;
  }
}
let adminDb: ReturnType<typeof getFirestore>;
let mockAuthUid = 'PAYAUTH-CUSTOMER';

vi.mock('@netlify-functions/utils/serverAuth.mjs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@netlify-functions/utils/serverAuth.mjs')>();
  return {
    ...actual,
    getAdminDbAdminSDK: async () => adminDb,
    verifyFirebaseToken: async () => ({
      uid: mockAuthUid,
      email: 'synthetic@invalid.example',
      role: mockAuthUid.includes('RUNNER') ? 'runner' : 'customer',
      accountStatus: 'active',
    }),
  };
});

const ids = {
  customer: 'PAYAUTH-CUSTOMER',
  customer2: 'PAYAUTH-CUSTOMER-2',
  runner: 'PAYAUTH-RUNNER',
  runner2: 'PAYAUTH-RUNNER-2',
  taskSame: 'PAYAUTH-TASK-SAME',
  taskDifferent: 'PAYAUTH-TASK-DIFF',
  taskStale: 'PAYAUTH-TASK-STALE',
  taskLate: 'PAYAUTH-TASK-LATE',
  taskLateFail: 'PAYAUTH-TASK-LATE-FAIL',
  taskCompete: 'PAYAUTH-TASK-COMPETE',
  taskInProgress: 'PAYAUTH-TASK-INPROGRESS',
  taskRetryFail: 'PAYAUTH-TASK-RETRY-FAIL',
  taskIso1: 'PAYAUTH-TASK-ISO-1',
  taskIso2: 'PAYAUTH-TASK-ISO-2',
};

const ALL_TASK_IDS = [
  ids.taskSame,
  ids.taskDifferent,
  ids.taskStale,
  ids.taskLate,
  ids.taskLateFail,
  ids.taskCompete,
  ids.taskInProgress,
  ids.taskRetryFail,
  ids.taskIso1,
  ids.taskIso2,
];

function makeInitRequest(
  taskId: string,
  requestId: string,
  type: 'task_service_fee' | 'runner_promotion' = 'task_service_fee',
  planKey: 'daily' | 'weekly' | 'monthly' = 'weekly'
) {
  return new Request('https://tumamw.com/api/paychangu-init', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer synthetic-emulator-token',
      'Idempotency-Key': requestId,
    },
    body: JSON.stringify(
      type === 'task_service_fee'
        ? { paymentType: type, taskId, requestId }
        : { paymentType: type, planKey, requestId }
    ),
  });
}

function makeWebhookRequest(txRef: string, secret: string, eventId: string) {
  const rawBody = JSON.stringify({
    tx_ref: txRef,
    event_type: 'checkout.payment',
    status: 'success',
    event_id: eventId,
  });
  const sig = crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  return new Request('https://tumamw.com/api/paychangu-webhook', {
    method: 'POST',
    headers: { Signature: sig },
    body: rawBody,
  });
}

async function seedCustomerAndTask(taskId: string, customerUid = ids.customer) {
  await adminDb.collection('users').doc(customerUid).set({
    uid: customerUid,
    role: 'customer',
    accountStatus: 'active',
    fullName: 'Synthetic Customer',
    email: 'synthetic@invalid.example',
  });
  await adminDb.collection('tasks').doc(taskId).set({
    id: taskId,
    referenceCode: `TUMA-${taskId}`,
    customerId: customerUid,
    category: 'pickup_delivery',
    travelDistanceRange: 'short_trip',
    urgency: 'standard',
    status: 'request_received',
    paymentStatus: 'pending',
    estimatedFareMWK: 7500,
    fareBreakdown: {
      baseServiceFee: 5000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 7500,
      runnerEstimatedEarningsMWK: 6000,
    },
  });
}

async function seedApprovedRunner(runnerUid = ids.runner) {
  await adminDb.collection('users').doc(runnerUid).set({
    uid: runnerUid,
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    fullName: 'Synthetic Runner',
    email: 'runner@invalid.example',
  });
}

async function cleanup() {
  for (const taskId of ALL_TASK_IDS) {
    await adminDb.collection('tasks').doc(taskId).delete();
    await adminDb.collection('payment_locks').doc(taskId).delete();
  }
  await adminDb.collection('users').doc(ids.customer).delete();
  await adminDb.collection('users').doc(ids.customer2).delete();
  await adminDb.collection('users').doc(ids.runner).delete();
  await adminDb.collection('users').doc(ids.runner2).delete();

  const intents = await adminDb.collection('payment_intents').get();
  for (const doc of intents.docs) {
    if (doc.id.includes('PAYAUTH') || doc.id.startsWith('TUMA-PAYAUTH') || doc.id.startsWith('TUMA-PROMO-PAYAUTH')) {
      await doc.ref.delete();
    }
  }
  const initReqs = await adminDb.collection('payment_init_requests').get();
  for (const doc of initReqs.docs) {
    const reqId = String(doc.data()?.requestId || '');
    if (reqId.startsWith('PAYAUTH')) {
      await doc.ref.delete();
    }
  }
  const locks = await adminDb.collection('payment_locks').get();
  for (const doc of locks.docs) {
    if (doc.id.startsWith('runner_promotion:PAYAUTH') || doc.id.includes('PAYAUTH')) {
      await doc.ref.delete();
    }
  }
}

beforeAll(async () => {
  restoreEnv(originalEnv);
  process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
  process.env.GCLOUD_PROJECT = 'demo-tumaapp';
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || '127.0.0.1:9099';
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST?.trim() || '127.0.0.1:8088';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = authHost;
  process.env.FIRESTORE_EMULATOR_HOST = firestoreHost;
  process.env.PAYCHANGU_SECRET_KEY = 'synthetic-secret';
  process.env.PAYCHANGU_WEBHOOK_SECRET = 'synthetic-webhook-secret';

  if (getApps().length === 0) {
    initializeApp({ projectId: 'demo-tumaapp' });
  }
  adminDb = getFirestore();
  adminDb.settings({ host: firestoreHost, ssl: false });
}, 120000);

afterAll(async () => {
  try {
    await cleanup();
  } finally {
    restoreEnv(originalEnv);
  }
}, 120000);

describe('PayChangu genuine-emulator authority tests', () => {
  it('T1: same request ID and task uses one intent and lock', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskSame);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ status: 'success', data: { checkout_url: 'https://checkout.paychangu.com/PAYAUTH-SAME' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )));

    const [first, second] = await Promise.all([
      paychanguInitHandler(makeInitRequest(ids.taskSame, 'PAYAUTH-SAME-A')),
      paychanguInitHandler(makeInitRequest(ids.taskSame, 'PAYAUTH-SAME-A')),
    ]);
    expect([first.status, second.status]).toContain(200);
    expect([200, 409]).toContain(first.status);
    expect([200, 409]).toContain(second.status);

    const lock = await adminDb.collection('payment_locks').doc(ids.taskSame).get();
    expect(lock.exists).toBe(true);
    const txRef = lock.data()?.txRef;
    expect(typeof txRef).toBe('string');
    const intent = await adminDb.collection('payment_intents').doc(txRef).get();
    expect(intent.exists).toBe(true);
    expect(intent.data()?.requestId).toBe('PAYAUTH-SAME-A');
  });

  it('T2/T3: a stale request ID cannot supersede a newer lock', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskStale);
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const first = await paychanguInitHandler(makeInitRequest(ids.taskStale, 'PAYAUTH-STALE-A'));
    expect(first.status).toBe(200);
    const newer = await paychanguInitHandler(makeInitRequest(ids.taskStale, 'PAYAUTH-STALE-B'));
    expect(newer.status).toBe(200);

    const staleRetry = await paychanguInitHandler(makeInitRequest(ids.taskStale, 'PAYAUTH-STALE-A'));
    expect(staleRetry.status).toBe(409);
    const staleLock = await adminDb.collection('payment_locks').doc(ids.taskStale).get();
    const newerIntent = await adminDb.collection('payment_intents').doc(staleLock.data()?.txRef).get();
    expect(staleLock.data()?.requestId).toBe('PAYAUTH-STALE-B');
    expect(newerIntent.exists).toBe(true);
    expect(newerIntent.data()?.requestId).toBe('PAYAUTH-STALE-B');
  });

  it('5.2 Task competing request IDs: concurrent A & B settle on one coherent authoritative owner', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskCompete);
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const [resA, resB] = await Promise.all([
      paychanguInitHandler(makeInitRequest(ids.taskCompete, 'PAYAUTH-COMP-A')),
      paychanguInitHandler(makeInitRequest(ids.taskCompete, 'PAYAUTH-COMP-B')),
    ]);
    const bodyA = await resA.json();
    const bodyB = await resB.json();

    const lock = await adminDb.collection('payment_locks').doc(ids.taskCompete).get();
    expect(lock.exists).toBe(true);
    const winningRequestId = lock.data()?.requestId as string;
    const winningTxRef = lock.data()?.txRef as string;
    expect(['PAYAUTH-COMP-A', 'PAYAUTH-COMP-B']).toContain(winningRequestId);

    const losingRequestId = winningRequestId === 'PAYAUTH-COMP-A' ? 'PAYAUTH-COMP-B' : 'PAYAUTH-COMP-A';
    const initWinKey = crypto.createHash('sha256').update(`${ids.customer}:task:${ids.taskCompete}:${winningRequestId}`, 'utf8').digest('hex');
    const initLoseKey = crypto.createHash('sha256').update(`${ids.customer}:task:${ids.taskCompete}:${losingRequestId}`, 'utf8').digest('hex');
    const [initWinSnap, initLoseSnap, winIntentSnap] = await Promise.all([
      adminDb.collection('payment_init_requests').doc(initWinKey).get(),
      adminDb.collection('payment_init_requests').doc(initLoseKey).get(),
      adminDb.collection('payment_intents').doc(winningTxRef).get(),
    ]);

    expect(initWinSnap.data()?.txRef).toBe(winningTxRef);
    expect(winIntentSnap.data()?.status).toBe('pending');
    expect(winIntentSnap.data()?.requestId).toBe(winningRequestId);

    const losingTxRef = initLoseSnap.data()?.txRef;
    if (losingTxRef) {
      const loseIntentSnap = await adminDb.collection('payment_intents').doc(losingTxRef).get();
      expect(loseIntentSnap.data()?.status).toBe('superseded');
    }

    const retryLoser = await paychanguInitHandler(makeInitRequest(ids.taskCompete, losingRequestId));
    expect(retryLoser.status).toBe(409);
    expect([resA.status, resB.status]).toContain(200);
    expect(bodyA.tx_ref || bodyB.tx_ref).toBeTruthy();
  });

  it('5.3a Task delayed provider response: A pauses, B supersedes, A releases and is rejected 409 without overwriting B', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskLate);

    let notifyAEntered!: () => void;
    const aEnteredPromise = new Promise<void>((r) => { notifyAEntered = r; });
    let releaseA!: () => void;
    const releaseAPromise = new Promise<void>((r) => { releaseA = r; });

    let callCount = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      callCount++;
      const payload = JSON.parse(String(init?.body || '{}'));
      if (callCount === 1) {
        notifyAEntered();
        await releaseAPromise;
      }
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const promiseA = paychanguInitHandler(makeInitRequest(ids.taskLate, 'PAYAUTH-LATE-A'));
    await aEnteredPromise;

    const resB = await paychanguInitHandler(makeInitRequest(ids.taskLate, 'PAYAUTH-LATE-B'));
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();

    releaseA();
    const resA = await promiseA;
    expect(resA.status).toBe(409);
    const bodyA = await resA.json();
    expect(bodyA.error).toBe('INITIALIZATION_SUPERSEDED');

    const lock = await adminDb.collection('payment_locks').doc(ids.taskLate).get();
    expect(lock.data()?.requestId).toBe('PAYAUTH-LATE-B');
    expect(lock.data()?.txRef).toBe(bodyB.tx_ref);

    const intentB = await adminDb.collection('payment_intents').doc(bodyB.tx_ref).get();
    expect(intentB.data()?.status).toBe('pending');
    expect(intentB.data()?.checkoutUrl).toBe(bodyB.checkout_url);
  });

  it('5.3b Task delayed provider failure: A fails after B owns lock and cannot clear or fail B', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskLateFail);

    let notifyAEntered!: () => void;
    const aEnteredPromise = new Promise<void>((r) => { notifyAEntered = r; });
    let releaseA!: () => void;
    const releaseAPromise = new Promise<void>((r) => { releaseA = r; });

    let callCount = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      callCount++;
      const payload = JSON.parse(String(init?.body || '{}'));
      if (callCount === 1) {
        notifyAEntered();
        await releaseAPromise;
        return new Response(JSON.stringify({ message: 'Upstream timeout' }), { status: 502 });
      }
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const promiseA = paychanguInitHandler(makeInitRequest(ids.taskLateFail, 'PAYAUTH-LATEFAIL-A'));
    await aEnteredPromise;

    const resB = await paychanguInitHandler(makeInitRequest(ids.taskLateFail, 'PAYAUTH-LATEFAIL-B'));
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();

    releaseA();
    const resA = await promiseA;
    expect(resA.status).toBe(502);

    const lock = await adminDb.collection('payment_locks').doc(ids.taskLateFail).get();
    expect(lock.data()?.status).toBe('pending');
    expect(lock.data()?.requestId).toBe('PAYAUTH-LATEFAIL-B');
    expect(lock.data()?.txRef).toBe(bodyB.tx_ref);
  });

  it('P1/P2/P3 + 5.4/5.5/Test G: runner promotion concurrency, delayed provider, supersession, and webhook settlement', async () => {
    mockAuthUid = ids.runner;
    await seedApprovedRunner(ids.runner);

    // 5.4 Concurrent competing runner promotion requests (daily plan)
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const [compA, compB] = await Promise.all([
      paychanguInitHandler(makeInitRequest('', 'PAYAUTH-PROMO-COMP-A', 'runner_promotion', 'daily')),
      paychanguInitHandler(makeInitRequest('', 'PAYAUTH-PROMO-COMP-B', 'runner_promotion', 'daily')),
    ]);
    expect([compA.status, compB.status]).toContain(200);
    const dailyLock = await adminDb.collection('payment_locks').doc(`runner_promotion:${ids.runner}:daily`).get();
    expect(dailyLock.exists).toBe(true);
    const dailyWinReq = dailyLock.data()?.requestId as string;
    const dailyLoseReq = dailyWinReq === 'PAYAUTH-PROMO-COMP-A' ? 'PAYAUTH-PROMO-COMP-B' : 'PAYAUTH-PROMO-COMP-A';
    expect((await paychanguInitHandler(makeInitRequest('', dailyLoseReq, 'runner_promotion', 'daily'))).status).toBe(409);

    // 5.5 + Test G: Delayed provider response on weekly plan + superseded webhook rejection + valid webhook settlement
    let notifyPromoAEntered!: () => void;
    const promoAEntered = new Promise<void>((r) => { notifyPromoAEntered = r; });
    let releasePromoA!: () => void;
    const promoARelease = new Promise<void>((r) => { releasePromoA = r; });

    let promoCall = 0;
    let promoTxRefA = '';
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes('/verify-payment/')) {
        const txRef = decodeURIComponent(String(url).split('/verify-payment/')[1]);
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { tx_ref: txRef, reference: `PC-${txRef}`, amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      promoCall++;
      const payload = JSON.parse(String(init?.body || '{}'));
      if (promoCall === 1) {
        promoTxRefA = payload.tx_ref;
        notifyPromoAEntered();
        await promoARelease;
      }
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const promoPromiseA = paychanguInitHandler(makeInitRequest('', 'PAYAUTH-PROMO-LATE-A', 'runner_promotion', 'weekly'));
    await promoAEntered;

    const promoResB = await paychanguInitHandler(makeInitRequest('', 'PAYAUTH-PROMO-LATE-B', 'runner_promotion', 'weekly'));
    expect(promoResB.status).toBe(200);
    const promoBodyB = await promoResB.json();

    releasePromoA();
    const promoResA = await promoPromiseA;
    expect(promoResA.status).toBe(409);
    expect((await promoResA.json()).error).toBe('PROMOTION_INITIALIZATION_SUPERSEDED');

    // Test G: Superseded webhook for promoTxRefA arrives -> must NOT activate promotion or overwrite B's lock
    const staleWebhookRes = await paychanguWebhookHandler(
      makeWebhookRequest(promoTxRefA, 'synthetic-webhook-secret', 'evt-promo-stale-a')
    );
    expect(staleWebhookRes.status).toBe(200);
    expect((await staleWebhookRes.json()).paymentStatus).toBe('superseded');
    expect((await adminDb.collection('users').doc(ids.runner).get()).data()?.isPromoted).toBeUndefined();
    expect((await adminDb.collection('payment_locks').doc(`runner_promotion:${ids.runner}:weekly`).get()).data()?.txRef).toBe(promoBodyB.tx_ref);

    // Valid webhook for B settles cleanly
    const validWebhookRes = await paychanguWebhookHandler(
      makeWebhookRequest(promoBodyB.tx_ref, 'synthetic-webhook-secret', 'evt-promo-valid-b')
    );
    expect(validWebhookRes.status).toBe(200);
    expect((await validWebhookRes.json()).paymentStatus).toBe('verified');
    expect((await adminDb.collection('users').doc(ids.runner).get()).data()?.isPromoted).toBe(true);
    expect((await adminDb.collection('payment_locks').doc(`runner_promotion:${ids.runner}:weekly`).get()).data()?.status).toBe('verified');
  });

  it('5.6/5.7 Isolation, replay after success, in-progress 409, and retry after provider failure', async () => {
    mockAuthUid = ids.customer;
    await seedCustomerAndTask(ids.taskIso1, ids.customer);
    await seedCustomerAndTask(ids.taskIso2, ids.customer2);
    await seedCustomerAndTask(ids.taskInProgress, ids.customer);
    await seedCustomerAndTask(ids.taskRetryFail, ids.customer);
    await seedApprovedRunner(ids.runner2);

    // 5.7 Replay after success + isolation across tasks
    let providerCalls = 0;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      providerCalls++;
      const payload = JSON.parse(String(init?.body || '{}'));
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const iso1First = await paychanguInitHandler(makeInitRequest(ids.taskIso1, 'PAYAUTH-ISO-REQ'));
    const iso1Replay = await paychanguInitHandler(makeInitRequest(ids.taskIso1, 'PAYAUTH-ISO-REQ'));
    expect(iso1First.status).toBe(200);
    expect(iso1Replay.status).toBe(200);
    expect((await iso1Replay.json()).replayed).toBe(true);
    expect(providerCalls).toBe(1);

    mockAuthUid = ids.customer2;
    const iso2Res = await paychanguInitHandler(makeInitRequest(ids.taskIso2, 'PAYAUTH-ISO-REQ'));
    expect(iso2Res.status).toBe(200);
    expect((await iso2Res.json()).tx_ref).not.toBe((await iso1First.json()).tx_ref);

    // Isolation across runner2 monthly plan
    mockAuthUid = ids.runner2;
    const runner2Promo = await paychanguInitHandler(makeInitRequest('', 'PAYAUTH-ISO-REQ', 'runner_promotion', 'monthly'));
    expect(runner2Promo.status).toBe(200);

    // 5.7 Same request ID while provider initialization is pending -> 409
    mockAuthUid = ids.customer;
    let notifyPending!: () => void;
    const pendingEntered = new Promise<void>((r) => { notifyPending = r; });
    let releasePending!: () => void;
    const pendingRelease = new Promise<void>((r) => { releasePending = r; });

    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      notifyPending();
      await pendingRelease;
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const pendingPromise = paychanguInitHandler(makeInitRequest(ids.taskInProgress, 'PAYAUTH-PENDING-1'));
    await pendingEntered;
    const concurrentSameRes = await paychanguInitHandler(makeInitRequest(ids.taskInProgress, 'PAYAUTH-PENDING-1'));
    expect(concurrentSameRes.status).toBe(409);
    releasePending();
    expect((await pendingPromise).status).toBe(200);

    // 5.7 Safe retry after provider failure reuses txRef and succeeds
    let failOnce = true;
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body || '{}'));
      if (failOnce) {
        failOnce = false;
        return new Response(JSON.stringify({ message: 'Provider temporarily down' }), { status: 502 });
      }
      return new Response(
        JSON.stringify({ status: 'success', data: { checkout_url: `https://checkout.paychangu.com/${payload.tx_ref}` } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }));

    const failedAttempt = await paychanguInitHandler(makeInitRequest(ids.taskRetryFail, 'PAYAUTH-RETRY-FAIL-1'));
    expect(failedAttempt.status).toBe(502);
    const failedLock = await adminDb.collection('payment_locks').doc(ids.taskRetryFail).get();
    const failedTxRef = failedLock.data()?.txRef;

    const retryAttempt = await paychanguInitHandler(makeInitRequest(ids.taskRetryFail, 'PAYAUTH-RETRY-FAIL-1'));
    expect(retryAttempt.status).toBe(200);
    const retryBody = await retryAttempt.json();
    expect(retryBody.tx_ref).toBe(failedTxRef);
  });
});
