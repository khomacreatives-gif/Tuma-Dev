import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface StoreDoc {
  [key: string]: unknown;
}

function createInMemoryFirestore() {
  const collections = new Map<string, Map<string, StoreDoc>>();
  let failCommitOnCollection: string | null = null;

  const getCol = (name: string) => {
    let col = collections.get(name);
    if (!col) {
      col = new Map<string, StoreDoc>();
      collections.set(name, col);
    }
    return col;
  };

  const makeSnap = (data: StoreDoc | undefined) => ({
    exists: Boolean(data),
    data: () => (data ? { ...data } : undefined),
    get: (field: string) => (data ? data[field] : undefined),
  });

  const makeRef = (colName: string, id: string) => ({
    _col: colName,
    _id: id,
    get: async () => makeSnap(getCol(colName).get(id)),
    update: async (patch: StoreDoc) => {
      const col = getCol(colName);
      const existing = col.get(id);
      if (!existing) throw new Error(`Missing doc ${colName}/${id}`);
      col.set(id, { ...existing, ...patch });
    },
    set: async (data: StoreDoc) => {
      getCol(colName).set(id, { ...data });
    },
  });

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => makeRef(name, id),
    }),
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const pendingOps: Array<() => void> = [];
      const touchedCollections = new Set<string>();
      const tx = {
        get: async (ref: ReturnType<typeof makeRef>) => ref.get(),
        create: (ref: ReturnType<typeof makeRef>, data: StoreDoc) => {
          touchedCollections.add(ref._col);
          pendingOps.push(() => {
            if (getCol(ref._col).has(ref._id)) {
              throw new Error(`Document already exists: ${ref._col}/${ref._id}`);
            }
            getCol(ref._col).set(ref._id, { ...data });
          });
        },
        set: (ref: ReturnType<typeof makeRef>, data: StoreDoc) => {
          touchedCollections.add(ref._col);
          pendingOps.push(() => {
            getCol(ref._col).set(ref._id, { ...data });
          });
        },
        update: (ref: ReturnType<typeof makeRef>, patch: StoreDoc) => {
          touchedCollections.add(ref._col);
          pendingOps.push(() => {
            const col = getCol(ref._col);
            const existing = col.get(ref._id);
            if (!existing) throw new Error(`Missing doc ${ref._col}/${ref._id}`);
            col.set(ref._id, { ...existing, ...patch });
          });
        },
      };
      const result = await fn(tx);
      if (failCommitOnCollection && touchedCollections.has(failCommitOnCollection)) {
        throw new Error(`Simulated Firestore commit failure on ${failCommitOnCollection}`);
      }
      for (const op of pendingOps) op();
      return result;
    },
  };

  return {
    db,
    getCol,
    setFailCommitOnCollection: (colName: string | null) => {
      failCommitOnCollection = colName;
    },
  };
}

let activeStore = createInMemoryFirestore();
const mockVerifyFirebaseToken = vi.fn();

vi.mock('@netlify-functions/utils/serverAuth.mjs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@netlify-functions/utils/serverAuth.mjs')>();
  return {
    ...actual,
    getAdminDb: () => activeStore.db,
    getAdminDbAdminSDK: async () => activeStore.db,
    verifyFirebaseToken: (...args: unknown[]) => mockVerifyFirebaseToken(...args),
  };
});

import paychanguInitHandler from '@netlify-functions/paychangu-init.js';
import paychanguWebhookHandler from '@netlify-functions/paychangu-webhook.mjs';
import paychanguCallbackHandler from '@netlify-functions/paychangu-callback.js';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';

function signWebhookBody(rawBody: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

describe('PayChangu Init & Webhook Security Verification', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    activeStore = createInMemoryFirestore();
    process.env.PAYCHANGU_SECRET_KEY = 'pc_sec_test_key';
    process.env.PAYCHANGU_WEBHOOK_SECRET = 'pc_wh_test_secret';
    process.env.CONTEXT = 'production';
    process.env.NODE_ENV = 'production';
    delete process.env.PAYCHANGU_CALLBACK_URL;
    delete process.env.PAYCHANGU_RETURN_URL;
    delete process.env.PAYCHANGU_RUNNER_RETURN_URL;
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it('replays the same task initialization request without creating a second intent or provider call', async () => {
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'cust-1',
      email: 'cust@tumamw.com',
      role: 'customer',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('cust-1', {
      uid: 'cust-1',
      role: 'customer',
      accountStatus: 'active',
      fullName: 'Chifundo Banda',
      email: 'cust@tumamw.com',
    });
    activeStore.getCol('tasks').set('task-idempotent', {
      id: 'task-idempotent',
      referenceCode: 'TUMA-IDEMPOTENT',
      customerId: 'cust-1',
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
    const providerCall = vi.fn(async () => new Response(
      JSON.stringify({ status: 'success', data: { checkout_url: 'https://checkout.paychangu.com/replay' } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    ));
    vi.stubGlobal('fetch', providerCall);

    const makeRequest = () => new Request('https://tumamw.com/api/paychangu-init', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer token',
        'Idempotency-Key': 'payment-request-synthetic-1',
      },
      body: JSON.stringify({
        paymentType: 'task_service_fee',
        taskId: 'task-idempotent',
        requestId: 'payment-request-synthetic-1',
      }),
    });

    const first = await paychanguInitHandler(makeRequest());
    const second = await paychanguInitHandler(makeRequest());
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await second.clone().json()).replayed).toBe(true);
    expect(providerCall).toHaveBeenCalledTimes(1);
  });

  it('rejects webhook requests when PAYCHANGU_WEBHOOK_SECRET is missing or signature is missing/invalid (fail-closed)', async () => {
    const rawBody = JSON.stringify({ tx_ref: 'TUMA-TASK-1' });

    delete process.env.PAYCHANGU_WEBHOOK_SECRET;
    const resNoSecret = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: 'deadbeef' },
        body: rawBody,
      })
    );
    expect(resNoSecret.status).toBe(500);

    process.env.PAYCHANGU_WEBHOOK_SECRET = 'pc_wh_test_secret';
    const resMissingSig = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        body: rawBody,
      })
    );
    expect(resMissingSig.status).toBe(401);

    const resBadSig = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: '0'.repeat(64) },
        body: rawBody,
      })
    );
    expect(resBadSig.status).toBe(401);
  });

  it('preserves task.status=request_received after verified payment so tasks remain claimable by runners', async () => {
    const txRef = 'TUMA-task-1-uuid';
    activeStore.getCol('tasks').set('task-1', {
      id: 'task-1',
      referenceCode: 'TUMA-1001',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'task_service_fee',
      taskId: 'task-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });
    activeStore.getCol('payment_locks').set('task-1', {
      txRef,
      status: 'pending',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRef,
              reference: 'PC-REF-777',
              amount: 7500,
              currency: 'MWK',
              status: 'success',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawBody = JSON.stringify({ tx_ref: txRef });
    const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');

    const res = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.paymentStatus).toBe('verified');
    expect(activeStore.getCol('tasks').get('task-1')?.status).toBe('request_received');
    expect(activeStore.getCol('tasks').get('task-1')?.paymentStatus).toBe('verified');
    expect(activeStore.getCol('payment_locks').get('task-1')?.status).toBe('verified');

    // Replay delivery returns idempotent duplicate without error
    const replayRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(replayRes.status).toBe(200);
    const replayBody = await replayRes.json();
    expect(replayBody.duplicate).toBe(true);
  });

  it('rejects a successful webhook for a superseded intent and preserves the current lock', async () => {
    const oldTxRef = 'TUMA-task-superseded-old';
    const newTxRef = 'TUMA-task-superseded-new';
    activeStore.getCol('tasks').set('task-superseded', {
      id: 'task-superseded',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_intents').set(oldTxRef, {
      txRef: oldTxRef,
      intentType: 'task_service_fee',
      taskId: 'task-superseded',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'superseded',
      supersededBy: newTxRef,
    });
    activeStore.getCol('payment_intents').set(newTxRef, {
      txRef: newTxRef,
      intentType: 'task_service_fee',
      taskId: 'task-superseded',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });
    activeStore.getCol('payment_locks').set('task-superseded', {
      txRef: newTxRef,
      status: 'pending',
      requestId: 'new-request',
    });

    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({
        status: 'success',
        data: {
          tx_ref: oldTxRef,
          amount: 7500,
          currency: 'MWK',
          status: 'success',
          event_type: 'checkout.payment',
        },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )));

    const rawBody = JSON.stringify({ tx_ref: oldTxRef });
    const res = await paychanguWebhookHandler(new Request(
      'https://tumamw.com/api/paychangu-webhook',
      {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawBody, 'pc_wh_test_secret') },
        body: rawBody,
      }
    ));
    expect(res.status).toBe(200);
    expect((await res.json()).paymentStatus).toBe('superseded');
    expect(activeStore.getCol('tasks').get('task-superseded')?.paymentStatus).toBe('pending');
    expect(activeStore.getCol('payment_locks').get('task-superseded')?.txRef).toBe(newTxRef);
    expect(activeStore.getCol('payment_intents').get(oldTxRef)?.settlementReviewRequired).toBe(true);
  });

  it('rejects amount/currency mismatches and keeps pending/failed statuses cleanly separated', async () => {
    const txRef = 'TUMA-task-2-uuid';
    activeStore.getCol('tasks').set('task-2', {
      id: 'task-2',
      referenceCode: 'TUMA-1002',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'task_service_fee',
      taskId: 'task-2',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });
    activeStore.getCol('payment_locks').set('task-2', { txRef, status: 'pending' });

    const rawBody = JSON.stringify({ tx_ref: txRef });
    const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');

    // Pending status with 0 amount should return 202 pending, NOT reject intent
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { tx_ref: txRef, amount: 0, currency: 'MWK', status: 'pending' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const pendingRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(pendingRes.status).toBe(200);
    const pendingJson = await pendingRes.json();
    expect(pendingJson.acknowledged).toBe(true);
    expect(activeStore.getCol('payment_intents').get(txRef)?.status).toBe('pending');

    // Success status with wrong amount or wrong currency must reject
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { tx_ref: txRef, amount: 5000, currency: 'MWK', status: 'success' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const mismatchRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(mismatchRes.status).toBe(200);
    const mismatchBody = await mismatchRes.json();
    expect(mismatchBody.success).toBe(false);
    expect(activeStore.getCol('payment_intents').get(txRef)?.status).toBe('rejected');
    expect(activeStore.getCol('tasks').get('task-2')?.paymentStatus).toBe('pending');
  });

  it('refuses runner promotion activation if runner became suspended/ineligible before webhook settled', async () => {
    const txRef = 'TUMA-PROMO-runner-1-uuid';
    activeStore.getCol('users').set('runner-1', {
      uid: 'runner-1',
      role: 'runner',
      accountStatus: 'suspended',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });
    activeStore.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'runner_promotion',
      runnerUid: 'runner-1',
      planKey: 'weekly',
      durationDays: 7,
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });
    activeStore.getCol('payment_locks').set('runner_promotion:runner-1:weekly', {
      txRef,
      status: 'pending',
      intentType: 'runner_promotion',
      runnerUid: 'runner-1',
      planKey: 'weekly',
      requestId: 'req-ineligible',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRef,
              amount: 7500,
              currency: 'MWK',
              status: 'success',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawBody = JSON.stringify({ tx_ref: txRef });
    const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');
    const res = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.reason).toBe('ineligible');
    expect(activeStore.getCol('users').get('runner-1')?.isPromoted).toBeUndefined();
  });

  it('rejects missing or non-checkout event_type on verify-payment and webhook payloads', async () => {
    const txRefMissing = 'TUMA-task-evt-missing';
    activeStore.getCol('tasks').set('task-evt-1', {
      id: 'task-evt-1',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_intents').set(txRefMissing, {
      txRef: txRefMissing,
      intentType: 'task_service_fee',
      taskId: 'task-evt-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: { tx_ref: txRefMissing, amount: 7500, currency: 'MWK', status: 'success' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawMissing = JSON.stringify({ tx_ref: txRefMissing });
    const resMissing = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawMissing, 'pc_wh_test_secret') },
        body: rawMissing,
      })
    );
    expect(resMissing.status).toBe(200);
    const bodyMissing = await resMissing.json();
    expect(bodyMissing.success).toBe(false);
    expect(activeStore.getCol('payment_intents').get(txRefMissing)?.status).toBe('rejected');
    expect(activeStore.getCol('tasks').get('task-evt-1')?.paymentStatus).toBe('pending');

    const txRefWrongWebhook = 'TUMA-task-evt-wrong';
    activeStore.getCol('tasks').set('task-evt-2', {
      id: 'task-evt-2',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_intents').set(txRefWrongWebhook, {
      txRef: txRefWrongWebhook,
      intentType: 'task_service_fee',
      taskId: 'task-evt-2',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRefWrongWebhook,
              amount: 7500,
              currency: 'MWK',
              status: 'success',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawWrong = JSON.stringify({ tx_ref: txRefWrongWebhook, event_type: 'transfer.payout' });
    const resWrong = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawWrong, 'pc_wh_test_secret') },
        body: rawWrong,
      })
    );
    expect(resWrong.status).toBe(200);
    const bodyWrong = await resWrong.json();
    expect(bodyWrong.success).toBe(false);
    expect(activeStore.getCol('payment_intents').get(txRefWrongWebhook)?.status).toBe('rejected');
    expect(activeStore.getCol('tasks').get('task-evt-2')?.paymentStatus).toBe('pending');
  });

  it('handles confirmed post-payment task refunds/chargebacks idempotently while preserving original verification audit fields', async () => {
    const txRef = 'TUMA-task-reversal-1';
    activeStore.getCol('tasks').set('task-rev-1', {
      id: 'task-rev-1',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'verified',
      paymentReference: 'PC-REF-ORIG',
      paymentVerifiedAt: '2026-06-01T10:00:00.000Z',
      handoverEvents: [],
    });
    activeStore.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'task_service_fee',
      taskId: 'task-rev-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-REF-ORIG',
      verifiedAt: '2026-06-01T10:00:00.000Z',
    });
    activeStore.getCol('payment_locks').set('task-rev-1', {
      txRef,
      status: 'verified',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRef,
              reference: 'PC-REF-ORIG',
              amount: 7500,
              currency: 'MWK',
              status: 'refunded',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawBody = JSON.stringify({ tx_ref: txRef, event_id: 'evt-ref-1', status: 'refunded' });
    const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');
    const res = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(res.status).toBe(200);
    const resBody = await res.json();
    expect(resBody.reversal).toBe(true);
    expect(resBody.paymentStatus).toBe('refunded');

    const intentDoc = activeStore.getCol('payment_intents').get(txRef);
    expect(intentDoc?.status).toBe('refunded');
    expect(intentDoc?.verifiedAt).toBe('2026-06-01T10:00:00.000Z');
    expect(intentDoc?.providerReference).toBe('PC-REF-ORIG');
    expect(Array.isArray(intentDoc?.reversalHistory)).toBe(true);
    expect((intentDoc?.reversalHistory as unknown[]).length).toBe(1);
    expect(activeStore.getCol('payment_audit_events').size).toBe(1);

    const taskDoc = activeStore.getCol('tasks').get('task-rev-1');
    expect(taskDoc?.paymentStatus).toBe('refunded');
    expect(taskDoc?.paymentVerifiedAt).toBe('2026-06-01T10:00:00.000Z');
    expect(taskDoc?.settlementIssueFlag).toBe(true);
    expect(taskDoc?.status).toBe('cancelled');
    expect(activeStore.getCol('payment_locks').get('task-rev-1')?.status).toBe('refunded');

    // Replay of identical reversal is idempotent and does not duplicate history
    const replayRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(replayRes.status).toBe(200);
    const replayBody = await replayRes.json();
    expect(replayBody.duplicate).toBe(true);
    expect(replayBody.reversal).toBe(true);
    expect((activeStore.getCol('payment_intents').get(txRef)?.reversalHistory as unknown[]).length).toBe(1);

    // Assigned task chargeback flags operations without erasing assignment or marking cancelled
    const txRefAssigned = 'TUMA-task-chargeback-assigned';
    activeStore.getCol('tasks').set('task-rev-2', {
      id: 'task-rev-2',
      customerId: 'cust-1',
      assignedRunnerId: 'runner-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-REF-2',
      paymentVerifiedAt: '2026-06-01T11:00:00.000Z',
      handoverEvents: [],
    });
    activeStore.getCol('payment_intents').set(txRefAssigned, {
      txRef: txRefAssigned,
      intentType: 'task_service_fee',
      taskId: 'task-rev-2',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-REF-2',
      verifiedAt: '2026-06-01T11:00:00.000Z',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRefAssigned,
              reference: 'PC-REF-2',
              amount: 7500,
              currency: 'MWK',
              status: 'chargeback',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const rawChargeback = JSON.stringify({ tx_ref: txRefAssigned, event_id: 'evt-cb-1', status: 'chargeback' });
    const resChargeback = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawChargeback, 'pc_wh_test_secret') },
        body: rawChargeback,
      })
    );
    expect(resChargeback.status).toBe(200);
    const assignedTaskDoc = activeStore.getCol('tasks').get('task-rev-2');
    expect(assignedTaskDoc?.paymentStatus).toBe('chargeback');
    expect(assignedTaskDoc?.status).toBe('in_progress');
    expect(assignedTaskDoc?.settlementIssueFlag).toBe(true);
    expect(assignedTaskDoc?.supportRequested).toBe(true);
  });

  it('revokes active runner promotion on post-payment reversal and flags unconfirmed webhook anomalies for review', async () => {
    const promoTxRef = 'TUMA-PROMO-rev-1';
    activeStore.getCol('users').set('runner-promo-1', {
      uid: 'runner-promo-1',
      role: 'runner',
      accountStatus: 'active',
      isPromoted: true,
      promotionPlan: 'weekly',
      promotedUntil: '2026-06-15T00:00:00.000Z',
      lastPromotionTxRef: promoTxRef,
    });
    activeStore.getCol('payment_intents').set(promoTxRef, {
      txRef: promoTxRef,
      intentType: 'runner_promotion',
      runnerUid: 'runner-promo-1',
      planKey: 'weekly',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-PROMO-REF',
      verifiedAt: '2026-06-08T00:00:00.000Z',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: promoTxRef,
              reference: 'PC-PROMO-REF',
              amount: 7500,
              currency: 'MWK',
              status: 'reversed',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawPromoRev = JSON.stringify({ tx_ref: promoTxRef, event_id: 'evt-rev-2', status: 'reversed' });
    const resPromoRev = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawPromoRev, 'pc_wh_test_secret') },
        body: rawPromoRev,
      })
    );
    expect(resPromoRev.status).toBe(200);
    const runnerDoc = activeStore.getCol('users').get('runner-promo-1');
    expect(runnerDoc?.isPromoted).toBe(false);
    expect(runnerDoc?.promotedUntil).toBeNull();
    expect(runnerDoc?.promotionRevocationReason).toBe('reversed');
    expect(runnerDoc?.lastPromotionTxRef).toBe(promoTxRef);

    // Unconfirmed webhook anomaly (e.g. non-checkout event_type while verify-payment returns success)
    const txRefAnomaly = 'TUMA-task-anomaly-1';
    activeStore.getCol('tasks').set('task-anom-1', {
      id: 'task-anom-1',
      customerId: 'cust-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-ANOM-1',
    });
    activeStore.getCol('payment_intents').set(txRefAnomaly, {
      txRef: txRefAnomaly,
      intentType: 'task_service_fee',
      taskId: 'task-anom-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-ANOM-1',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: txRefAnomaly,
              reference: 'PC-ANOM-1',
              amount: 7500,
              currency: 'MWK',
              status: 'success',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );
    const rawAnomaly = JSON.stringify({ tx_ref: txRefAnomaly, event_type: 'charge.dispute', status: 'disputed' });
    const resAnomaly = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawAnomaly, 'pc_wh_test_secret') },
        body: rawAnomaly,
      })
    );
    expect(resAnomaly.status).toBe(200);
    const anomBody = await resAnomaly.json();
    expect(anomBody.quarantined).toBe(true);
    expect(anomBody.reviewRequired).toBe(true);
    expect(anomBody.duplicate).toBeUndefined();
    expect(activeStore.getCol('payment_intents').get(txRefAnomaly)?.settlementReviewRequired).toBe(true);
    expect(activeStore.getCol('tasks').get('task-anom-1')?.settlementReviewRequired).toBe(true);
  });

  it('blocks callback_url injection, evil return_url redirects, and fare tampering in paychangu-init', async () => {
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'cust-1',
      email: 'cust@tumamw.com',
      role: 'customer',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('cust-1', {
      uid: 'cust-1',
      role: 'customer',
      accountStatus: 'active',
      fullName: 'Chifundo Banda',
      email: 'cust@tumamw.com',
    });

    // Tampered estimatedFareMWK or runnerEstimatedEarningsMWK must fail even if serviceFeeTotal matches
    activeStore.getCol('tasks').set('task-tampered', {
      id: 'task-tampered',
      referenceCode: 'TUMA-9999',
      customerId: 'cust-1',
      category: 'pickup_delivery',
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 100,
      fareBreakdown: {
        baseServiceFee: 5000,
        travelDistanceFee: 2500,
        urgencyFee: 0,
        complexityAdjustmentFee: 0,
        serviceFeeTotal: 7500,
        runnerEstimatedEarningsMWK: 6000,
      },
    });

    const tamperedRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token',
        },
        body: JSON.stringify({
          paymentType: 'task_service_fee',
          taskId: 'task-tampered',
        }),
      })
    );
    expect(tamperedRes.status).toBe(400);

    // Valid task ignores client callback_url and strips evil return_url back to tumamw.com
    activeStore.getCol('tasks').set('task-ok', {
      id: 'task-ok',
      referenceCode: 'TUMA-1000',
      customerId: 'cust-1',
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

    let sentPayload: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        sentPayload = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            status: 'success',
            data: { checkout_url: 'https://checkout.paychangu.com/ok' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      })
    );

    const okRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer token',
        },
        body: JSON.stringify({
          paymentType: 'task_service_fee',
          taskId: 'task-ok',
          amount: 1,
          callback_url: 'https://attacker.example/steal-webhook',
          return_url: 'https://attacker.example/phish',
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.checkout_url).toBe('https://checkout.paychangu.com/ok');
    expect(okJson.amountMWK).toBe(7500);
    expect(sentPayload.amount).toBe(7500);
    expect(sentPayload.callback_url).toBe('https://tumamw.com/api/paychangu-callback');
    expect(sentPayload.return_url).toBe('https://tumamw.com/customer?payment=returned');
  });

  it('quarantines post-payment webhooks lacking a unique event_id, records every identical ambiguous delivery without deduplicating via payload hash, and never mutates financial/task state', async () => {
    vi.useFakeTimers();
    try {
      const txRef = 'TUMA-task-quarantine-1';
      activeStore.getCol('tasks').set('task-q-1', {
        id: 'task-q-1',
        customerId: 'cust-1',
        assignedRunnerId: 'runner-9',
        status: 'in_progress',
        paymentStatus: 'verified',
        paymentReference: 'PC-Q-ORIG',
        paymentVerifiedAt: '2026-06-01T10:00:00.000Z',
        handoverEvents: [],
      });
      activeStore.getCol('payment_intents').set(txRef, {
        txRef,
        intentType: 'task_service_fee',
        taskId: 'task-q-1',
        amountMWK: 7500,
        currency: 'MWK',
        status: 'verified',
        providerReference: 'PC-Q-ORIG',
      });
      activeStore.getCol('payment_locks').set('task-q-1', {
        txRef,
        status: 'verified',
      });

      vi.stubGlobal(
        'fetch',
        vi.fn(async () =>
          new Response(
            JSON.stringify({
              status: 'success',
              data: {
                tx_ref: txRef,
                reference: 'PC-Q-ORIG',
                amount: 7500,
                currency: 'MWK',
                status: 'refunded',
                event_type: 'checkout.payment',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          )
        )
      );

      // Identical webhook payload lacking event_id or id delivered at two separate times
      const rawBody = JSON.stringify({ tx_ref: txRef, status: 'refunded' });
      const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');

      vi.setSystemTime(new Date('2026-07-01T08:00:00.000Z'));
      const res1 = await paychanguWebhookHandler(
        new Request('https://tumamw.com/api/paychangu-webhook', {
          method: 'POST',
          headers: { Signature: sig },
          body: rawBody,
        })
      );
      expect(res1.status).toBe(200);
      const body1 = await res1.json();
      expect(body1.quarantined).toBe(true);
      expect(body1.reviewRequired).toBe(true);
      expect(body1.ambiguousReceiptRecorded).toBe(true);
      expect(body1.receiptCount).toBe(1);
      expect(body1.duplicate).toBeUndefined();

      vi.setSystemTime(new Date('2026-07-01T08:05:30.000Z'));
      const res2 = await paychanguWebhookHandler(
        new Request('https://tumamw.com/api/paychangu-webhook', {
          method: 'POST',
          headers: { Signature: sig },
          body: rawBody,
        })
      );
      expect(res2.status).toBe(200);
      const body2 = await res2.json();
      expect(body2.quarantined).toBe(true);
      expect(body2.reviewRequired).toBe(true);
      expect(body2.ambiguousReceiptRecorded).toBe(true);
      expect(body2.receiptCount).toBe(2);
      expect(body2.duplicate).toBeUndefined();
      expect(body2.quarantineGroupKey).toBe(body1.quarantineGroupKey);

      // Financial, lock, and task lifecycle state remain completely unmutated
      const intentDoc = activeStore.getCol('payment_intents').get(txRef);
      expect(intentDoc?.status).toBe('verified');
      expect(intentDoc?.reversedAt).toBeUndefined();
      expect(intentDoc?.settlementReviewRequired).toBe(true);
      expect(intentDoc?.settlementReviewReason).toBe('missing_unique_event_id_for_reversal');
      expect(intentDoc?.ambiguousWebhookCount).toBe(2);
      expect(intentDoc?.lastAmbiguousWebhookAt).toBe('2026-07-01T08:05:30.000Z');
      expect(intentDoc?.processedSettlementEventKeys).toBeUndefined();

      // Bounded grouped summary on intent preserves both receipt count and timestamps without duplicate array growth
      const intentHistory = intentDoc?.reversalHistory as Array<Record<string, unknown>>;
      expect(Array.isArray(intentHistory)).toBe(true);
      expect(intentHistory).toHaveLength(1);
      expect(intentHistory[0].providerEventId).toBeNull();
      expect(intentHistory[0].hasReliableEventId).toBe(false);
      expect(intentHistory[0].receiptCount).toBe(2);
      expect(intentHistory[0].firstReceivedAt).toBe('2026-07-01T08:00:00.000Z');
      expect(intentHistory[0].lastReceivedAt).toBe('2026-07-01T08:05:30.000Z');
      expect(intentHistory[0].receiptTimestamps).toEqual([
        '2026-07-01T08:00:00.000Z',
        '2026-07-01T08:05:30.000Z',
      ]);

      // Grouped audit document preserves every receipt without unbounded duplicate documents or invented IDs
      const auditCol = activeStore.getCol('payment_audit_events');
      expect(auditCol.size).toBe(1);
      const auditDoc = auditCol.get(String(body1.quarantineGroupKey));
      expect(auditDoc).toBeDefined();
      expect(auditDoc?.auditType).toBe('ambiguous_webhook_quarantine');
      expect(auditDoc?.eventKey).toBeNull();
      expect(auditDoc?.providerEventId).toBeNull();
      expect(auditDoc?.hasReliableEventId).toBe(false);
      expect(auditDoc?.deduplicated).toBe(false);
      expect(auditDoc?.receiptCount).toBe(2);
      expect(auditDoc?.firstReceivedAt).toBe('2026-07-01T08:00:00.000Z');
      expect(auditDoc?.lastReceivedAt).toBe('2026-07-01T08:05:30.000Z');
      expect(auditDoc?.receiptTimestamps).toEqual([
        '2026-07-01T08:00:00.000Z',
        '2026-07-01T08:05:30.000Z',
      ]);
      expect(auditDoc?.omittedTimestampCount).toBe(0);

      // Task and lock financial/lifecycle state remain untouched
      const taskDoc = activeStore.getCol('tasks').get('task-q-1');
      expect(taskDoc?.paymentStatus).toBe('verified');
      expect(taskDoc?.status).toBe('in_progress');
      expect(taskDoc?.assignedRunnerId).toBe('runner-9');
      expect(taskDoc?.paymentReversedAt).toBeUndefined();
      expect(taskDoc?.cancelledAt).toBeUndefined();
      expect(taskDoc?.settlementReviewRequired).toBe(true);
      expect(activeStore.getCol('payment_locks').get('task-q-1')?.status).toBe('verified');
    } finally {
      vi.useRealTimers();
    }
  });

  it('preserves idempotent duplicate handling for verified event_id deliveries while returning HTTP 500 if audit persistence fails', async () => {
    // 1. Repeated delivery with verified event_id remains idempotent for quarantined anomaly
    const verifiedAnomalyTx = 'TUMA-task-verified-anom';
    activeStore.getCol('tasks').set('task-va-1', {
      id: 'task-va-1',
      customerId: 'cust-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-VA-1',
    });
    activeStore.getCol('payment_intents').set(verifiedAnomalyTx, {
      txRef: verifiedAnomalyTx,
      intentType: 'task_service_fee',
      taskId: 'task-va-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-VA-1',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: verifiedAnomalyTx,
              reference: 'PC-VA-1',
              amount: 7500,
              currency: 'MWK',
              status: 'success',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const verifiedEventBody = JSON.stringify({
      tx_ref: verifiedAnomalyTx,
      event_id: 'evt-anom-verified-1',
      event_type: 'charge.dispute',
      status: 'disputed',
    });
    const verifiedEventSig = signWebhookBody(verifiedEventBody, 'pc_wh_test_secret');

    const firstRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: verifiedEventSig },
        body: verifiedEventBody,
      })
    );
    expect(firstRes.status).toBe(200);
    const firstJson = await firstRes.json();
    expect(firstJson.quarantined).toBe(true);
    expect(firstJson.duplicate).toBeUndefined();

    const repeatRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: verifiedEventSig },
        body: verifiedEventBody,
      })
    );
    expect(repeatRes.status).toBe(200);
    const repeatJson = await repeatRes.json();
    expect(repeatJson.duplicate).toBe(true);
    expect(repeatJson.quarantined).toBe(true);
    expect((activeStore.getCol('payment_intents').get(verifiedAnomalyTx)?.reversalHistory as unknown[]).length).toBe(1);

    // 2. Audit persistence failure MUST return HTTP 500 and commit zero mutations
    const failTxRef = 'TUMA-task-audit-fail';
    activeStore.getCol('tasks').set('task-fail-1', {
      id: 'task-fail-1',
      customerId: 'cust-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-FAIL-1',
    });
    activeStore.getCol('payment_intents').set(failTxRef, {
      txRef: failTxRef,
      intentType: 'task_service_fee',
      taskId: 'task-fail-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-FAIL-1',
    });
    activeStore.getCol('payment_locks').set('task-fail-1', {
      txRef: failTxRef,
      status: 'verified',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: failTxRef,
              reference: 'PC-FAIL-1',
              amount: 7500,
              currency: 'MWK',
              status: 'refunded',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    activeStore.setFailCommitOnCollection('payment_audit_events');
    const failBody = JSON.stringify({ tx_ref: failTxRef, status: 'refunded' });
    const failRes = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(failBody, 'pc_wh_test_secret') },
        body: failBody,
      })
    );
    expect(failRes.status).toBe(500);
    const failJson = await failRes.json();
    expect(failJson.success).toBe(false);

    // Nothing was mutated on persistence failure
    expect(activeStore.getCol('payment_intents').get(failTxRef)?.status).toBe('verified');
    expect(activeStore.getCol('payment_intents').get(failTxRef)?.ambiguousWebhookCount).toBeUndefined();
    expect(activeStore.getCol('tasks').get('task-fail-1')?.paymentStatus).toBe('verified');
    expect(activeStore.getCol('tasks').get('task-fail-1')?.settlementReviewRequired).toBeUndefined();
  });

  it('never revokes runner promotion on ambiguous reversal webhooks lacking a unique event_id', async () => {
    const promoTxRef = 'TUMA-PROMO-ambig-1';
    activeStore.getCol('users').set('runner-promo-ambig', {
      uid: 'runner-promo-ambig',
      role: 'runner',
      accountStatus: 'active',
      isPromoted: true,
      promotionPlan: 'weekly',
      promotedUntil: '2026-07-20T00:00:00.000Z',
      lastPromotionTxRef: promoTxRef,
    });
    activeStore.getCol('payment_intents').set(promoTxRef, {
      txRef: promoTxRef,
      intentType: 'runner_promotion',
      runnerUid: 'runner-promo-ambig',
      planKey: 'weekly',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-PROMO-AMBIG',
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            status: 'success',
            data: {
              tx_ref: promoTxRef,
              reference: 'PC-PROMO-AMBIG',
              amount: 7500,
              currency: 'MWK',
              status: 'reversed',
              event_type: 'checkout.payment',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
    );

    const rawBody = JSON.stringify({ tx_ref: promoTxRef, status: 'reversed' });
    const sig = signWebhookBody(rawBody, 'pc_wh_test_secret');
    const r1 = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    const r2 = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect((await r2.json()).receiptCount).toBe(2);

    const runnerDoc = activeStore.getCol('users').get('runner-promo-ambig');
    expect(runnerDoc?.isPromoted).toBe(true);
    expect(runnerDoc?.promotedUntil).toBe('2026-07-20T00:00:00.000Z');
    expect(runnerDoc?.promotionRevocationReason).toBeUndefined();
    expect(activeStore.getCol('payment_intents').get(promoTxRef)?.status).toBe('verified');
  });

  it('rejects unsupported HTTP methods, empty/malformed/non-object JSON, v1-style event objects, and missing secret keys in paychangu-init', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    for (const method of ['GET', 'PUT', 'DELETE']) {
      const methodRes = await paychanguInitHandler(
        new Request('https://tumamw.com/api/paychangu-init', { method })
      );
      expect(methodRes.status).toBe(405);
    }

    // Legacy v1 event objects are now normalized by `withNetlifyRequest` before
    // reaching the handler, so they behave like any other request rather than
    // bouncing off the handler's `Request` guard. The security-relevant part is
    // unchanged: a bogus bearer token still fails authentication and never
    // reaches PayChangu.
    const legacyV1Res = await paychanguInitHandler({
      httpMethod: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
    } as unknown as Request);
    expect(legacyV1Res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();

    // Missing secret key fails closed before calling PayChangu
    delete process.env.PAYCHANGU_SECRET_KEY;
    const noSecretRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
      })
    );
    expect(noSecretRes.status).toBe(500);

    process.env.PAYCHANGU_SECRET_KEY = 'pc_sec_test_key';

    // Empty body
    const emptyRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: '',
      })
    );
    expect(emptyRes.status).toBe(400);

    // Malformed JSON
    const malformedRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: '{invalid-json',
      })
    );
    expect(malformedRes.status).toBe(400);

    // Non-object JSON (array)
    const arrayRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: '[]',
      })
    );
    expect(arrayRes.status).toBe(400);

    // Unsupported paymentType
    const badTypeRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: JSON.stringify({ paymentType: 'wallet_drain' }),
      })
    );
    expect(badTypeRes.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('initiates runner promotion checkouts via Fetch Request and enforces runner auth, eligibility, and plan validation', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const sent = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      expect(sent.amount).toBe(7500);
      expect(sent.currency).toBe('MWK');
      expect(sent.callback_url).toBe('https://tumamw.com/api/paychangu-callback');
      expect(sent.return_url).toBe('https://tumamw.com/runner?payment=returned');
      return new Response(
        JSON.stringify({
          status: 'success',
          data: { checkout_url: 'https://checkout.paychangu.com/promo-weekly' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    // Unapproved runner is blocked (403) and no PayChangu call is made
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'runner-unapproved',
      email: 'runner@tumamw.com',
      role: 'runner',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('runner-unapproved', {
      uid: 'runner-unapproved',
      role: 'runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'pending',
      operationalApprovalStatus: 'pending',
    });

    const unapprovedRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({
          paymentType: 'runner_promotion',
          planKey: 'weekly',
        }),
      })
    );
    expect(unapprovedRes.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();

    // Approved runner with invalid planKey is rejected (400)
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'runner-approved',
      email: 'approved-runner@tumamw.com',
      role: 'runner',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('runner-approved', {
      uid: 'runner-approved',
      role: 'runner',
      accountStatus: 'active',
      fullName: 'Kondwani Banda',
      email: 'approved-runner@tumamw.com',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });

    const badPlanRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({
          paymentType: 'runner_promotion',
          planKey: 'enterprise_free',
        }),
      })
    );
    expect(badPlanRes.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    // Valid approved runner promotion checkout succeeds (200) and records pending intent
    const validPromoRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({
          paymentType: 'runner_promotion',
          planKey: 'weekly',
          amount: 1,
          callback_url: 'https://evil.example/cb',
          return_url: 'https://evil.example/return',
        }),
      })
    );
    expect(validPromoRes.status).toBe(200);
    const promoJson = await validPromoRes.json();
    expect(promoJson.success).toBe(true);
    expect(promoJson.checkout_url).toBe('https://checkout.paychangu.com/promo-weekly');
    expect(promoJson.amountMWK).toBe(7500);
    expect(String(promoJson.tx_ref)).toMatch(/^TUMA-PROMO-runner-approved-/);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const savedIntent = activeStore.getCol('payment_intents').get(String(promoJson.tx_ref));
    expect(savedIntent?.status).toBe('pending');
    expect(savedIntent?.amountMWK).toBe(7500);
    expect(savedIntent?.runnerUid).toBe('runner-approved');
  });

  it('enforces auth failures, wrong role, task ownership, missing taskId, retry superseding, and paid-lock blocking in paychangu-init', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          status: 'success',
          data: { checkout_url: 'https://checkout.paychangu.com/task-retry' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    // 1. Missing/invalid Firebase token -> 401
    mockVerifyFirebaseToken.mockRejectedValueOnce(
      new ServerAuthError(401, 'unauthenticated', 'Missing or malformed Authorization header.')
    );
    const unauthRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // Unexpected non-ServerAuthError failure does not leak error internals
    mockVerifyFirebaseToken.mockRejectedValueOnce(new Error('secret internal stack hint'));
    const genericAuthErrRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
      })
    );
    expect(genericAuthErrRes.status).toBe(401);
    const genericErrJson = await genericAuthErrRes.json();
    expect(genericErrJson.message).toBe('Unauthorized.');

    // 2. Wrong role (runner trying task_service_fee) -> 403
    mockVerifyFirebaseToken.mockRejectedValueOnce(
      new ServerAuthError(403, 'permission-denied', 'You do not have permission to perform this operation.')
    );
    const wrongRoleRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer runner-token' },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
      })
    );
    expect(wrongRoleRes.status).toBe(403);

    // 3. Authenticated customer checks
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'cust-1',
      email: 'cust@tumamw.com',
      role: 'customer',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('cust-1', {
      uid: 'cust-1',
      role: 'customer',
      accountStatus: 'active',
      fullName: 'Chifundo Banda',
      email: 'cust@tumamw.com',
    });

    // Missing or path-traversal taskId -> 400
    for (const badTaskId of ['', 'a'.repeat(121), 'tasks/other']) {
      const badTaskRes = await paychanguInitHandler(
        new Request('https://tumamw.com/api/paychangu-init', {
          method: 'POST',
          headers: { Authorization: 'Bearer token' },
          body: JSON.stringify({ paymentType: 'task_service_fee', taskId: badTaskId }),
        })
      );
      expect(badTaskRes.status).toBe(400);
    }

    // Another customer's task -> 404
    activeStore.getCol('tasks').set('task-other', {
      id: 'task-other',
      referenceCode: 'TUMA-2000',
      customerId: 'cust-other',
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
    const otherOwnerRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-other' }),
      })
    );
    expect(otherOwnerRes.status).toBe(404);

    // Unpaid retry supersedes prior pending intent cleanly; verified lock blocks duplicate payment
    const prevTxRef = 'TUMA-task-retry-old';
    activeStore.getCol('tasks').set('task-retry', {
      id: 'task-retry',
      referenceCode: 'TUMA-2001',
      customerId: 'cust-1',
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
    activeStore.getCol('payment_intents').set(prevTxRef, {
      txRef: prevTxRef,
      intentType: 'task_service_fee',
      taskId: 'task-retry',
      status: 'pending',
    });
    activeStore.getCol('payment_locks').set('task-retry', {
      txRef: prevTxRef,
      status: 'pending',
    });

    const retryRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-retry' }),
      })
    );
    expect(retryRes.status).toBe(200);
    expect(activeStore.getCol('payment_intents').get(prevTxRef)?.status).toBe('superseded');

    // Already paid task cannot be re-initiated
    activeStore.getCol('payment_locks').set('task-retry', {
      txRef: 'TUMA-paid',
      status: 'verified',
    });
    const duplicatePaidRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-retry' }),
      })
    );
    expect(duplicatePaidRes.status).toBe(400);
  });

  it('handles PayChangu API rejections, invalid responses, and network timeouts safely without leaking secrets', async () => {
    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'cust-1',
      email: 'cust@tumamw.com',
      role: 'customer',
      accountStatus: 'active',
    });
    activeStore.getCol('users').set('cust-1', {
      uid: 'cust-1',
      role: 'customer',
      accountStatus: 'active',
      fullName: 'Chifundo Banda',
      email: 'cust@tumamw.com',
    });
    activeStore.getCol('tasks').set('task-pc-err', {
      id: 'task-pc-err',
      referenceCode: 'TUMA-3000',
      customerId: 'cust-1',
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

    const makeInitReq = () =>
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-pc-err' }),
      });

    // 1. PayChangu 422 JSON rejection
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ message: 'Invalid currency code' }), {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    const rejectedRes = await paychanguInitHandler(makeInitReq());
    expect(rejectedRes.status).toBe(422);
    const rejectedText = await rejectedRes.text();
    expect(rejectedText).toContain('Invalid currency code');
    expect(rejectedText).not.toContain('pc_sec_test_key');

    // 2. PayChangu non-JSON 503 HTML response -> safe 502
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response('<html>Bad Gateway</html>', {
          status: 503,
          headers: { 'Content-Type': 'text/html' },
        })
      )
    );
    const htmlErrRes = await paychanguInitHandler(makeInitReq());
    expect(htmlErrRes.status).toBe(502);
    const htmlErrJson = await htmlErrRes.json();
    expect(htmlErrJson.success).toBe(false);
    expect(JSON.stringify(htmlErrJson)).not.toContain('pc_sec_test_key');

    // 3. PayChangu returns missing or non-https checkout_url -> 502
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ status: 'success', data: { checkout_url: 'http://insecure.example/pay' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );
    const badUrlRes = await paychanguInitHandler(makeInitReq());
    expect(badUrlRes.status).toBe(502);

    // 4. PayChangu network timeout / AbortError -> 502
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      })
    );
    const timeoutRes = await paychanguInitHandler(makeInitReq());
    expect(timeoutRes.status).toBe(502);
    const timeoutJson = await timeoutRes.json();
    expect(timeoutJson.message).toBe('PayChangu API request failed.');
    expect(JSON.stringify(timeoutJson)).not.toContain('pc_sec_test_key');
  });

  it('requires verified email on both task_service_fee and runner_promotion paychangu-init flows and rejects 403 email-not-verified', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    mockVerifyFirebaseToken.mockRejectedValue(
      new ServerAuthError(
        403,
        'email-not-verified',
        'Please verify your email address before accessing this service.'
      )
    );

    const custRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer unverified-cust-token',
        },
        body: JSON.stringify({ paymentType: 'task_service_fee', taskId: 'task-1' }),
      })
    );
    expect(custRes.status).toBe(403);
    expect(await custRes.json()).toMatchObject({
      success: false,
      error: 'email-not-verified',
    });
    expect(mockVerifyFirebaseToken).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({
        requireVerifiedEmail: true,
        allowedRoles: ['customer'],
      })
    );

    const runnerRes = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer unverified-runner-token',
        },
        body: JSON.stringify({ paymentType: 'runner_promotion', planKey: 'weekly' }),
      })
    );
    expect(runnerRes.status).toBe(403);
    expect(await runnerRes.json()).toMatchObject({
      success: false,
      error: 'email-not-verified',
    });
    expect(mockVerifyFirebaseToken).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({
        requireVerifiedEmail: true,
        allowedRoles: ['runner'],
      })
    );

    expect(activeStore.getCol('payment_intents').size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed with 503 on PayChangu init when task specifies location fields and /pilotConfigurations/current is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    mockVerifyFirebaseToken.mockResolvedValue({
      uid: 'cust-verified-503',
      email: 'cust@example.mw',
      emailVerified: true,
      role: 'customer',
    });

    await activeStore.db.collection('users').doc('cust-verified-503').set({
      role: 'customer',
      accountStatus: 'active',
    });

    await activeStore.db.collection('tasks').doc('task-pay-failclosed').set({
      id: 'task-pay-failclosed',
      referenceCode: 'TUMA-9999',
      customerId: 'cust-verified-503',
      category: 'pickup_delivery',
      cityHub: 'Lilongwe',
      pickup: { area: 'Area 47', landmark: 'Gate 2' },
      destination: { area: 'Old Town', landmark: 'Post Office' },
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
      estimatedFareMWK: 7500,
      fareBreakdown: {
        baseServiceFee: 5000,
        travelDistanceFee: 2500,
        urgencyFee: 0,
        serviceFeeTotal: 7500,
        runnerEstimatedEarningsMWK: 6000,
      },
      paymentStatus: 'pending',
      status: 'request_received',
    });

    const res = await paychanguInitHandler(
      new Request('https://tumamw.com/api/paychangu-init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer verified-cust-token',
        },
        body: JSON.stringify({
          paymentType: 'task_service_fee',
          taskId: 'task-pay-failclosed',
          customerEmail: 'cust@example.mw',
        }),
      })
    );

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(activeStore.getCol('payment_intents').size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('PayChangu Callback Handler (/api/paychangu-callback)', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    activeStore = createInMemoryFirestore();
    process.env.PAYCHANGU_SECRET_KEY = 'pc_sec_test_key';
    process.env.PAYCHANGU_WEBHOOK_SECRET = 'pc_wh_test_secret';
    process.env.CONTEXT = 'production';
    process.env.NODE_ENV = 'production';
    delete process.env.PAYCHANGU_CALLBACK_URL;
    delete process.env.PAYCHANGU_RETURN_URL;
    delete process.env.PAYCHANGU_RUNNER_RETURN_URL;
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it('rejects non-GET methods with 405', async () => {
    const res = await paychanguCallbackHandler(
      new Request('https://tumamw.com/api/paychangu-callback?tx_ref=TX-123', { method: 'POST' })
    );
    expect(res.status).toBe(405);
  });

  it('redirects to customer workspace with payment_status=verified for successful payment', async () => {
    const txRef = 'TUMA-TASK-CB-1';
    activeStore.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'task_service_fee',
      taskId: 'task-cb-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'pending',
    });
    activeStore.getCol('tasks').set('task-cb-1', {
      id: 'task-cb-1',
      referenceCode: 'TUMA-1001',
      customerId: 'cust-1',
      status: 'request_received',
      paymentStatus: 'pending',
      estimatedFareMWK: 7500,
    });
    activeStore.getCol('payment_locks').set('task-cb-1', { txRef, status: 'pending' });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({
        status: 'success',
        data: { tx_ref: txRef, reference: 'PC-REF-1', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(
      new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}&status=success`, { method: 'GET' })
    );

    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('/customer?payment=returned');
    expect(location).toContain(`tx_ref=${txRef}`);
    expect(location).toContain('payment_status=verified');
  });

  it('redirects to customer workspace with payment_status=pending for pending payment', async () => {
    const txRef = 'TUMA-TASK-CB-2';
    activeStore.getCol('payment_intents').set(txRef, {
      txRef, intentType: 'task_service_fee', taskId: 'task-cb-2', amountMWK: 7500, currency: 'MWK', status: 'pending'
    });
    activeStore.getCol('tasks').set('task-cb-2', {
      id: 'task-cb-2', referenceCode: 'TUMA-1002', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500
    });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, amount: 7500, currency: 'MWK', status: 'pending' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('payment_status=pending');
  });

  it('redirects to customer workspace with payment_status=failed for failed payment', async () => {
    const txRef = 'TUMA-TASK-CB-3';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-cb-3', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-cb-3', { id: 'task-cb-3', referenceCode: 'TUMA-1003', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, amount: 7500, currency: 'MWK', status: 'failed' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('payment_status=failed');
  });

  it('redirects to fallback when tx_ref is missing', async () => {
    const res = await paychanguCallbackHandler(new Request('https://tumamw.com/api/paychangu-callback', { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('/customer?payment=returned');
  });

  it('redirects to fallback when tx_ref is unknown', async () => {
    const res = await paychanguCallbackHandler(new Request('https://tumamw.com/api/paychangu-callback?tx_ref=UNKNOWN-REF', { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('/customer?payment=returned');
  });

  it('redirects with payment_verification=unavailable when provider verification fails', async () => {
    const txRef = 'TUMA-TASK-CB-4';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-cb-4', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-cb-4', { id: 'task-cb-4', referenceCode: 'TUMA-1004', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () => new Response('Internal Server Error', { status: 500 })));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('payment_verification=unavailable');
  });

  it('redirects with payment_status=unknown when amount/currency mismatch', async () => {
    const txRef = 'TUMA-TASK-CB-5';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-cb-5', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-cb-5', { id: 'task-cb-5', referenceCode: 'TUMA-1005', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, amount: 5000, currency: 'MWK', status: 'success', event_type: 'checkout.payment' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('payment_status=unknown');
  });

  it('redirects with payment_duplicate=true when intent already verified', async () => {
    const txRef = 'TUMA-TASK-CB-6';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-cb-6', amountMWK: 7500, currency: 'MWK', status: 'verified' });
    activeStore.getCol('tasks').set('task-cb-6', { id: 'task-cb-6', referenceCode: 'TUMA-1006', customerId: 'cust-1', status: 'request_received', paymentStatus: 'verified', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, reference: 'PC-REF-2', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('payment_duplicate=true');
  });

  it('redirects to runner workspace for runner_promotion intent', async () => {
    const txRef = 'TUMA-PROMO-CB-1';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'runner_promotion', runnerUid: 'runner-1', amountMWK: 7500, currency: 'MWK', status: 'pending' });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, reference: 'PC-REF-3', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('/runner?payment=returned');
    expect(location).toContain('payment_status=verified');
  });

  it('does not modify payment state on callback (no Firestore writes)', async () => {
    const txRef = 'TUMA-TASK-CB-7';
    const intentRef = activeStore.db.collection('payment_intents').doc(txRef);
    await intentRef.set({ txRef, intentType: 'task_service_fee', taskId: 'task-cb-7', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-cb-7', { id: 'task-cb-7', referenceCode: 'TUMA-1007', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, reference: 'PC-REF-4', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);

    const intentSnap = await intentRef.get();
    expect(intentSnap.get('status')).toBe('pending');
  });

  it('handles unsafe redirect parameters by using fallback', async () => {
    const txRef = 'TUMA-TASK-CB-8';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-cb-8', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-cb-8', { id: 'task-cb-8', referenceCode: 'TUMA-1008', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });

    vi.stubGlobal('fetch', vi.fn(async () =>
      new Response(JSON.stringify({ status: 'success', data: { tx_ref: txRef, reference: 'PC-REF-5', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' } }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ));

    process.env.PAYCHANGU_RETURN_URL = 'https://evil.example/steal';
    const res = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    expect(res.status).toBe(302);
    const location = res.headers.get('Location');
    expect(location).toContain('tumamw.com');
    expect(location).not.toContain('evil.example');
  });

  it('concurrent callback and webhook: both verify successfully, settlement applied once', async () => {
    const txRef = 'TUMA-TASK-CONCURRENT-1';
    activeStore.getCol('payment_intents').set(txRef, { txRef, intentType: 'task_service_fee', taskId: 'task-concurrent', amountMWK: 7500, currency: 'MWK', status: 'pending' });
    activeStore.getCol('tasks').set('task-concurrent', { id: 'task-concurrent', referenceCode: 'TUMA-2001', customerId: 'cust-1', status: 'request_received', paymentStatus: 'pending', estimatedFareMWK: 7500 });
    activeStore.getCol('payment_locks').set('task-concurrent', { txRef, status: 'pending' });

    const verificationResponse = JSON.stringify({
      status: 'success',
      data: { tx_ref: txRef, reference: 'PC-CONCURRENT', amount: 7500, currency: 'MWK', status: 'success', event_type: 'checkout.payment' }
    });

    let fetchCallCount = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      fetchCallCount++;
      return new Response(verificationResponse, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }));

    // Simulate callback and webhook arriving nearly simultaneously
    const callbackRes = await paychanguCallbackHandler(new Request(`https://tumamw.com/api/paychangu-callback?tx_ref=${txRef}`, { method: 'GET' }));
    const webhookBody = JSON.stringify({ tx_ref: txRef, event_type: 'checkout.payment', status: 'success' });
    const sig = crypto.createHmac('sha256', 'pc_wh_test_secret').update(webhookBody).digest('hex');
    const webhookRes = await paychanguWebhookHandler(new Request('https://tumamw.com/api/paychangu-webhook', { method: 'POST', headers: { Signature: sig }, body: webhookBody }));

    expect(callbackRes.status).toBe(302);
    expect(webhookRes.status).toBe(200);
    const webhookJson = await webhookRes.json();
    expect(webhookJson.paymentStatus).toBe('verified');

    // Verify payment state was updated exactly once by webhook
    const intentSnap = await activeStore.db.collection('payment_intents').doc(txRef).get();
    expect(intentSnap.get('status')).toBe('verified');
    const taskSnap = await activeStore.db.collection('tasks').doc('task-concurrent').get();
    expect(taskSnap.get('paymentStatus')).toBe('verified');
  });

  describe('Runner-promotion webhook authority (Tests A-F)', () => {
    function seedApprovedRunner(uid = 'runner-auth-1') {
      activeStore.getCol('users').set(uid, {
        uid,
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
      });
    }

    function stubVerifiedPayChangu(txRef: string, amount = 7500) {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(
        JSON.stringify({
          status: 'success',
          data: {
            tx_ref: txRef,
            reference: `PC-${txRef}`,
            amount,
            currency: 'MWK',
            status: 'success',
            event_type: 'checkout.payment',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )));
    }

    async function sendPromoWebhook(txRef: string, eventId = `evt-${txRef}`) {
      const rawBody = JSON.stringify({ tx_ref: txRef, event_type: 'checkout.payment', status: 'success', event_id: eventId });
      return paychanguWebhookHandler(new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: signWebhookBody(rawBody, 'pc_wh_test_secret') },
        body: rawBody,
      }));
    }

    it('Test A: valid pending promotion intent with matching lock activates promotion once', async () => {
      const txRef = 'TUMA-PROMO-runner-auth-1-valid';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(txRef, {
        txRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      activeStore.getCol('payment_locks').set('runner_promotion:runner-auth-1:weekly', {
        txRef,
        status: 'pending',
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        requestId: 'req-promo-valid',
      });
      stubVerifiedPayChangu(txRef, 7500);

      const res = await sendPromoWebhook(txRef);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.paymentStatus).toBe('verified');
      expect(activeStore.getCol('users').get('runner-auth-1')?.isPromoted).toBe(true);
      expect(activeStore.getCol('users').get('runner-auth-1')?.promotionPlan).toBe('weekly');
      expect(activeStore.getCol('users').get('runner-auth-1')?.lastPromotionTxRef).toBe(txRef);
      expect(activeStore.getCol('payment_intents').get(txRef)?.status).toBe('verified');
      expect(activeStore.getCol('payment_locks').get('runner_promotion:runner-auth-1:weekly')?.status).toBe('verified');
    });

    it('Test B: superseded promotion intent cannot activate promotion or overwrite newer lock/intent', async () => {
      const oldTxRef = 'TUMA-PROMO-runner-auth-1-old';
      const newTxRef = 'TUMA-PROMO-runner-auth-1-new';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(oldTxRef, {
        txRef: oldTxRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'superseded',
      });
      activeStore.getCol('payment_intents').set(newTxRef, {
        txRef: newTxRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      activeStore.getCol('payment_locks').set('runner_promotion:runner-auth-1:weekly', {
        txRef: newTxRef,
        status: 'pending',
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        requestId: 'req-promo-new',
      });
      stubVerifiedPayChangu(oldTxRef, 7500);

      const res = await sendPromoWebhook(oldTxRef);
      expect(res.status).toBe(200);
      expect((await res.json()).paymentStatus).toBe('superseded');
      expect(activeStore.getCol('users').get('runner-auth-1')?.isPromoted).toBeUndefined();
      expect(activeStore.getCol('payment_locks').get('runner_promotion:runner-auth-1:weekly')?.txRef).toBe(newTxRef);
      expect(activeStore.getCol('payment_intents').get(newTxRef)?.status).toBe('pending');
      expect(activeStore.getCol('payment_intents').get(oldTxRef)?.status).toBe('superseded');
      expect(activeStore.getCol('payment_intents').get(oldTxRef)?.settlementReviewRequired).toBe(true);
    });

    it('Test C: mismatched transaction reference on lock does not activate promotion', async () => {
      const incomingTxRef = 'TUMA-PROMO-runner-auth-1-incoming';
      const lockTxRef = 'TUMA-PROMO-runner-auth-1-other';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(incomingTxRef, {
        txRef: incomingTxRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      activeStore.getCol('payment_locks').set('runner_promotion:runner-auth-1:weekly', {
        txRef: lockTxRef,
        status: 'pending',
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
      });
      stubVerifiedPayChangu(incomingTxRef, 7500);

      const res = await sendPromoWebhook(incomingTxRef);
      expect(res.status).toBe(200);
      expect((await res.json()).paymentStatus).toBe('superseded');
      expect(activeStore.getCol('users').get('runner-auth-1')?.isPromoted).toBeUndefined();
      expect(activeStore.getCol('payment_locks').get('runner_promotion:runner-auth-1:weekly')?.txRef).toBe(lockTxRef);
      expect(activeStore.getCol('payment_intents').get(incomingTxRef)?.settlementReviewRequired).toBe(true);
    });

    it('Test D: missing promotion lock rejects promotion activation and flags review', async () => {
      const txRef = 'TUMA-PROMO-runner-auth-1-nolock';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(txRef, {
        txRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      stubVerifiedPayChangu(txRef, 7500);

      const res = await sendPromoWebhook(txRef);
      expect(res.status).toBe(200);
      expect((await res.json()).paymentStatus).toBe('superseded');
      expect(activeStore.getCol('users').get('runner-auth-1')?.isPromoted).toBeUndefined();
      expect(activeStore.getCol('payment_intents').get(txRef)?.settlementReviewRequired).toBe(true);
    });

    it('Test E: wrong runner or plan on lock rejects promotion activation', async () => {
      const txRef = 'TUMA-PROMO-runner-auth-1-wrongplan';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(txRef, {
        txRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      activeStore.getCol('payment_locks').set('runner_promotion:runner-auth-1:weekly', {
        txRef,
        status: 'pending',
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-2',
        planKey: 'monthly',
      });
      stubVerifiedPayChangu(txRef, 7500);

      const res = await sendPromoWebhook(txRef);
      expect(res.status).toBe(200);
      expect((await res.json()).paymentStatus).toBe('superseded');
      expect(activeStore.getCol('users').get('runner-auth-1')?.isPromoted).toBeUndefined();
      expect(activeStore.getCol('payment_intents').get(txRef)?.settlementReviewRequired).toBe(true);
    });

    it('Test F: duplicate valid promotion webhook does not extend promotedUntil twice', async () => {
      const txRef = 'TUMA-PROMO-runner-auth-1-dup';
      seedApprovedRunner('runner-auth-1');
      activeStore.getCol('payment_intents').set(txRef, {
        txRef,
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        durationDays: 7,
        amountMWK: 7500,
        currency: 'MWK',
        status: 'pending',
      });
      activeStore.getCol('payment_locks').set('runner_promotion:runner-auth-1:weekly', {
        txRef,
        status: 'pending',
        intentType: 'runner_promotion',
        runnerUid: 'runner-auth-1',
        planKey: 'weekly',
        requestId: 'req-promo-dup',
      });
      stubVerifiedPayChangu(txRef, 7500);

      const firstRes = await sendPromoWebhook(txRef, 'evt-dup-1');
      expect(firstRes.status).toBe(200);
      expect((await firstRes.json()).paymentStatus).toBe('verified');
      const promotedUntilFirst = activeStore.getCol('users').get('runner-auth-1')?.promotedUntil;
      expect(typeof promotedUntilFirst).toBe('string');

      const secondRes = await sendPromoWebhook(txRef, 'evt-dup-1');
      expect(secondRes.status).toBe(200);
      const secondBody = await secondRes.json();
      expect(secondBody.duplicate).toBe(true);
      expect(activeStore.getCol('users').get('runner-auth-1')?.promotedUntil).toBe(promotedUntilFirst);
    });
  });
});
