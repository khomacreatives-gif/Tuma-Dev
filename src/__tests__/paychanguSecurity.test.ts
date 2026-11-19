import crypto from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface StoreDoc {
  [key: string]: unknown;
}

function createInMemoryFirestore() {
  const collections = new Map<string, Map<string, StoreDoc>>();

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
      const tx = {
        get: async (ref: ReturnType<typeof makeRef>) => ref.get(),
        create: (ref: ReturnType<typeof makeRef>, data: StoreDoc) => {
          pendingOps.push(() => {
            if (getCol(ref._col).has(ref._id)) {
              throw new Error(`Document already exists: ${ref._col}/${ref._id}`);
            }
            getCol(ref._col).set(ref._id, { ...data });
          });
        },
        set: (ref: ReturnType<typeof makeRef>, data: StoreDoc) => {
          pendingOps.push(() => {
            getCol(ref._col).set(ref._id, { ...data });
          });
        },
        update: (ref: ReturnType<typeof makeRef>, patch: StoreDoc) => {
          pendingOps.push(() => {
            const col = getCol(ref._col);
            const existing = col.get(ref._id);
            if (!existing) throw new Error(`Missing doc ${ref._col}/${ref._id}`);
            col.set(ref._id, { ...existing, ...patch });
          });
        },
      };
      const result = await fn(tx);
      for (const op of pendingOps) op();
      return result;
    },
  };

  return { db, getCol };
}

let activeStore = createInMemoryFirestore();
const mockVerifyFirebaseToken = vi.fn();

vi.mock('../../netlify/functions/utils/serverAuth.mjs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../netlify/functions/utils/serverAuth.mjs')>();
  return {
    ...actual,
    getAdminDb: () => activeStore.db,
    verifyFirebaseToken: (...args: unknown[]) => mockVerifyFirebaseToken(...args),
  };
});

import paychanguInitHandler from '../../netlify/functions/paychangu-init.js';
import paychanguWebhookHandler from '../../netlify/functions/paychangu-webhook.mjs';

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

    const tamperedRes = await paychanguInitHandler({
      httpMethod: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({
        paymentType: 'task_service_fee',
        taskId: 'task-tampered',
      }),
    });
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

    const okRes = await paychanguInitHandler({
      httpMethod: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({
        paymentType: 'task_service_fee',
        taskId: 'task-ok',
        callback_url: 'https://attacker.example/steal-webhook',
        return_url: 'https://attacker.example/phish',
      }),
    });
    expect(okRes.status).toBe(200);
    expect(sentPayload.callback_url).toBe('https://tumamw.com/api/paychangu-webhook');
    expect(sentPayload.return_url).toBe('https://tumamw.com/customer?payment=returned');
  });

  it('quarantines post-payment reversal webhooks lacking a unique event_id for review without applying automated reversal', async () => {
    const txRef = 'TUMA-task-quarantine-1';
    activeStore.getCol('tasks').set('task-q-1', {
      id: 'task-q-1',
      customerId: 'cust-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-Q-ORIG',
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

    // Webhook payload lacking event_id or id
    const rawBody = JSON.stringify({ tx_ref: txRef, status: 'refunded' });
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
    expect(body.quarantined).toBe(true);
    expect(body.reviewRequired).toBe(true);

    const intentDoc = activeStore.getCol('payment_intents').get(txRef);
    expect(intentDoc?.status).toBe('verified'); // Status remains verified (not reversed)
    expect(intentDoc?.settlementReviewRequired).toBe(true);

    // Test repeated delivery of quarantined event is handled safely
    const resRepeat = await paychanguWebhookHandler(
      new Request('https://tumamw.com/api/paychangu-webhook', {
        method: 'POST',
        headers: { Signature: sig },
        body: rawBody,
      })
    );
    expect(resRepeat.status).toBe(200);
    const bodyRepeat = await resRepeat.json();
    expect(bodyRepeat.quarantined).toBe(true);
    // Financial state remains untouched
    expect(activeStore.getCol('payment_intents').get(txRef)?.status).toBe('verified');
  });
});
