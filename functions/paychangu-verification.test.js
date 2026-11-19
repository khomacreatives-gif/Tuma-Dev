const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_AMBIGUOUS_AUDIT_TIMESTAMPS,
  MAX_INTENT_GROUP_TIMESTAMPS,
  matchesVerifiedPayment,
  normalizePayChanguWebhookMetadata,
  classifyPostVerificationEvent,
  buildSettlementEventKey,
  buildQuarantineGroupKey,
  executePostVerificationSettlement,
} = require('./paychangu-verification');

function createMockFirestore() {
  const collections = new Map();
  let failOnCollection = null;

  const getCol = (name) => {
    let col = collections.get(name);
    if (!col) {
      col = new Map();
      collections.set(name, col);
    }
    return col;
  };

  const makeSnap = (data) => ({
    exists: Boolean(data),
    data: () => (data ? { ...data } : undefined),
    get: (field) => (data ? data[field] : undefined),
  });

  const makeRef = (colName, id) => ({
    _col: colName,
    _id: id,
    get: async () => makeSnap(getCol(colName).get(id)),
  });

  const FieldValue = {
    serverTimestamp: () => 'SERVER_TIMESTAMP',
  };

  const db = {
    collection: (name) => ({
      doc: (id) => makeRef(name, id),
    }),
    runTransaction: async (fn) => {
      const pendingOps = [];
      const touched = new Set();
      const tx = {
        get: async (ref) => ref.get(),
        set: (ref, data) => {
          touched.add(ref._col);
          pendingOps.push(() => getCol(ref._col).set(ref._id, { ...data }));
        },
        update: (ref, patch) => {
          touched.add(ref._col);
          pendingOps.push(() => {
            const existing = getCol(ref._col).get(ref._id);
            if (!existing) throw new Error(`Missing doc ${ref._col}/${ref._id}`);
            getCol(ref._col).set(ref._id, { ...existing, ...patch });
          });
        },
      };
      const result = await fn(tx);
      if (failOnCollection && touched.has(failOnCollection)) {
        throw new Error(`Simulated failure persisting ${failOnCollection}`);
      }
      for (const op of pendingOps) op();
      return result;
    },
  };

  return {
    db,
    FieldValue,
    getCol,
    setFailOnCollection: (name) => {
      failOnCollection = name;
    },
  };
}

const verifiedResponse = {
  status: 'success',
  data: {
    event_type: 'checkout.payment',
    tx_ref: 'TUMA-task-1-attempt-1',
    status: 'success',
    currency: 'MWK',
    amount: 7500,
  },
};

test('verification accepts only a successful matching PayChangu checkout.payment payload', () => {
  assert.equal(
    matchesVerifiedPayment(verifiedResponse, 'TUMA-task-1-attempt-1', 7500),
    true
  );
});

test('verification rejects missing, empty, or non-checkout event_type values and non-success payment statuses', () => {
  const withoutEventType = { ...verifiedResponse, data: { ...verifiedResponse.data } };
  delete withoutEventType.data.event_type;
  assert.equal(matchesVerifiedPayment(withoutEventType, 'TUMA-task-1-attempt-1', 7500), false);

  for (const badEventType of [null, '', '   ', 'other.event', 'transfer.success', 'checkout.refund']) {
    assert.equal(
      matchesVerifiedPayment(
        { ...verifiedResponse, data: { ...verifiedResponse.data, event_type: badEventType } },
        'TUMA-task-1-attempt-1',
        7500
      ),
      false
    );
  }

  for (const badStatus of ['pending', 'failed', 'refunded', 'reversed', 'chargeback', '']) {
    assert.equal(
      matchesVerifiedPayment(
        { ...verifiedResponse, data: { ...verifiedResponse.data, status: badStatus } },
        'TUMA-task-1-attempt-1',
        7500
      ),
      false
    );
  }
});

test('verification rejects amount, currency, and reference mismatches', () => {
  assert.equal(matchesVerifiedPayment(verifiedResponse, 'wrong-reference', 7500), false);
  assert.equal(matchesVerifiedPayment(verifiedResponse, 'TUMA-task-1-attempt-1', 1), false);
  assert.equal(
    matchesVerifiedPayment(
      { ...verifiedResponse, data: { ...verifiedResponse.data, currency: 'USD' } },
      'TUMA-task-1-attempt-1',
      7500
    ),
    false
  );
});

test('normalizePayChanguWebhookMetadata extracts top-level and nested webhook fields cleanly', () => {
  const meta = normalizePayChanguWebhookMetadata({
    data: {
      tx_ref: ' TUMA-TASK-9 ',
      event_type: ' Checkout.Payment ',
      status: ' Success ',
      reference: 'PC-99',
    },
  });
  assert.deepEqual(meta, {
    txRef: 'TUMA-TASK-9',
    webhookEventType: 'checkout.payment',
    webhookStatus: 'success',
    webhookReference: 'PC-99',
    eventId: '',
    hasReliableEventId: false,
  });
});

test('classifyPostVerificationEvent handles duplicate success, confirmed reversals, stale success, and unconfirmed webhook notifications', () => {
  assert.equal(
    classifyPostVerificationEvent({
      currentIntentStatus: 'verified',
      verification: verifiedResponse,
      webhookMeta: { webhookEventType: 'checkout.payment', webhookStatus: 'success', hasReliableEventId: true },
    }).action,
    'duplicate_success'
  );

  for (const [providerStatus, expectedTarget] of [
    ['refunded', 'refunded'],
    ['reversed', 'reversed'],
    ['chargeback', 'chargeback'],
    ['disputed', 'disputed'],
    ['failed', 'reversed'],
  ]) {
    const decision = classifyPostVerificationEvent({
      currentIntentStatus: 'verified',
      verification: {
        status: 'success',
        data: { ...verifiedResponse.data, status: providerStatus },
      },
      webhookMeta: { webhookEventType: '', webhookStatus: providerStatus, eventId: 'evt-test-1', hasReliableEventId: true },
    });
    assert.equal(decision.action, 'apply_reversal');
    assert.equal(decision.targetStatus, expectedTarget);
  }

  // Missing unique event ID quarantines reversal for review
  const missingIdDecision = classifyPostVerificationEvent({
    currentIntentStatus: 'verified',
    verification: {
      status: 'success',
      data: { ...verifiedResponse.data, status: 'refunded' },
    },
    webhookMeta: { webhookEventType: '', webhookStatus: 'refunded', hasReliableEventId: false },
  });
  assert.equal(missingIdDecision.action, 'flag_review');
  assert.equal(missingIdDecision.reason, 'missing_unique_event_id_for_reversal');

  assert.equal(
    classifyPostVerificationEvent({
      currentIntentStatus: 'refunded',
      verification: verifiedResponse,
      webhookMeta: { webhookEventType: 'checkout.payment', webhookStatus: 'success', hasReliableEventId: true },
    }).action,
    'ignore_stale_success'
  );

  const reviewDecision = classifyPostVerificationEvent({
    currentIntentStatus: 'verified',
    verification: verifiedResponse,
    webhookMeta: { webhookEventType: 'charge.dispute', webhookStatus: 'disputed', hasReliableEventId: true },
  });
  assert.equal(reviewDecision.action, 'flag_review');
  assert.equal(reviewDecision.reason, 'unconfirmed_post_payment_webhook');

  const keyA = buildSettlementEventKey({
    txRef: 'TUMA-1',
    actionStatus: 'refunded',
    providerReference: 'REF-1',
    webhookMeta: { webhookEventType: 'checkout.refund', webhookStatus: 'refunded', webhookReference: 'EVT-1', eventId: 'evt-1' },
    verifiedStatus: 'refunded',
  });
  const keyB = buildSettlementEventKey({
    txRef: 'TUMA-1',
    actionStatus: 'refunded',
    providerReference: 'REF-1',
    webhookMeta: { webhookEventType: 'checkout.refund', webhookStatus: 'refunded', webhookReference: 'EVT-2', eventId: 'evt-2' },
    verifiedStatus: 'refunded',
  });
  assert.equal(keyA.length, 40);
  assert.notEqual(keyA, keyB);

  // Without a unique provider event ID, buildSettlementEventKey refuses to synthesize a key from reference/fallback
  assert.equal(
    buildSettlementEventKey({
      txRef: 'TUMA-1',
      actionStatus: 'refunded',
      providerReference: 'REF-1',
      webhookMeta: { webhookEventType: 'checkout.refund', webhookStatus: 'refunded', webhookReference: 'REF-ONLY', eventId: '', hasReliableEventId: false },
      verifiedStatus: 'refunded',
    }),
    null
  );
});

test('executePostVerificationSettlement preserves verified event_id idempotency, records every identical ambiguous receipt with bounded timestamps, never mutates financial/task state, and rejects failed audit writes', async () => {
  const store = createMockFirestore();
  const txRef = 'TUMA-cf-ambig-1';
  store.getCol('tasks').set('task-cf-1', {
    id: 'task-cf-1',
    status: 'in_progress',
    paymentStatus: 'verified',
    paymentReference: 'PC-CF-1',
  });
  store.getCol('payment_intents').set(txRef, {
    txRef,
    intentType: 'task_service_fee',
    taskId: 'task-cf-1',
    amountMWK: 7500,
    currency: 'MWK',
    status: 'verified',
    providerReference: 'PC-CF-1',
  });

  const verificationRefund = {
    status: 'success',
    data: {
      tx_ref: txRef,
      reference: 'PC-CF-1',
      amount: 7500,
      currency: 'MWK',
      status: 'refunded',
      event_type: 'checkout.payment',
    },
  };
  const ambiguousMeta = normalizePayChanguWebhookMetadata({ tx_ref: txRef, status: 'refunded' });

  const intentRef = store.db.collection('payment_intents').doc(txRef);
  let tick = 0;
  const nextIso = () => new Date(Date.UTC(2026, 6, 1, 12, 0, tick++)).toISOString();

  // Deliver two identical ambiguous payloads
  const r1 = await executePostVerificationSettlement({
    db: store.db,
    FieldValue: store.FieldValue,
    intentRef,
    txRef,
    intentType: 'task_service_fee',
    providerReference: 'PC-CF-1',
    verification: verificationRefund,
    webhookMeta: ambiguousMeta,
    currentIntentStatus: 'verified',
    nowFn: nextIso,
  });
  const r2 = await executePostVerificationSettlement({
    db: store.db,
    FieldValue: store.FieldValue,
    intentRef,
    txRef,
    intentType: 'task_service_fee',
    providerReference: 'PC-CF-1',
    verification: verificationRefund,
    webhookMeta: ambiguousMeta,
    currentIntentStatus: 'verified',
    nowFn: nextIso,
  });

  assert.equal(r1.httpStatus, 200);
  assert.equal(r1.body.quarantined, true);
  assert.equal(r1.body.receiptCount, 1);
  assert.equal(r1.body.duplicate, undefined);

  assert.equal(r2.httpStatus, 200);
  assert.equal(r2.body.quarantined, true);
  assert.equal(r2.body.receiptCount, 2);
  assert.equal(r2.body.duplicate, undefined);

  const intentAfterTwo = store.getCol('payment_intents').get(txRef);
  assert.equal(intentAfterTwo.status, 'verified');
  assert.equal(intentAfterTwo.ambiguousWebhookCount, 2);
  assert.equal(intentAfterTwo.processedSettlementEventKeys, undefined);
  assert.equal(intentAfterTwo.reversalHistory.length, 1);
  assert.equal(store.getCol('tasks').get('task-cf-1').paymentStatus, 'verified');
  assert.equal(store.getCol('tasks').get('task-cf-1').status, 'in_progress');

  // Deliver 53 more identical ambiguous payloads (55 total) -> bounded arrays without losing exact counts
  for (let i = 0; i < 53; i++) {
    await executePostVerificationSettlement({
      db: store.db,
      FieldValue: store.FieldValue,
      intentRef,
      txRef,
      intentType: 'task_service_fee',
      providerReference: 'PC-CF-1',
      verification: verificationRefund,
      webhookMeta: ambiguousMeta,
      currentIntentStatus: 'verified',
      nowFn: nextIso,
    });
  }

  const groupKey = buildQuarantineGroupKey({
    txRef,
    reason: 'missing_unique_event_id_for_reversal',
    providerReference: 'PC-CF-1',
    webhookMeta: ambiguousMeta,
    verifiedStatus: 'refunded',
    verifiedEventType: 'checkout.payment',
  });
  const auditDoc = store.getCol('payment_audit_events').get(groupKey);
  assert.equal(store.getCol('payment_audit_events').size, 1);
  assert.equal(auditDoc.receiptCount, 55);
  assert.equal(auditDoc.providerEventId, null);
  assert.equal(auditDoc.hasReliableEventId, false);
  assert.equal(auditDoc.receiptTimestamps.length, MAX_AMBIGUOUS_AUDIT_TIMESTAMPS);
  assert.equal(auditDoc.omittedTimestampCount, 55 - MAX_AMBIGUOUS_AUDIT_TIMESTAMPS);
  assert.equal(auditDoc.receiptTimestampsTruncated, true);

  const intentAfter55 = store.getCol('payment_intents').get(txRef);
  assert.equal(intentAfter55.ambiguousWebhookCount, 55);
  assert.equal(intentAfter55.reversalHistory.length, 1);
  assert.equal(intentAfter55.reversalHistory[0].receiptTimestamps.length, MAX_INTENT_GROUP_TIMESTAMPS);
  assert.equal(intentAfter55.reversalHistory[0].omittedTimestampCount, 55 - MAX_INTENT_GROUP_TIMESTAMPS);

  // Audit persistence failure must reject (so Cloud Function returns HTTP 500) without incrementing counts
  store.setFailOnCollection('payment_audit_events');
  await assert.rejects(
    executePostVerificationSettlement({
      db: store.db,
      FieldValue: store.FieldValue,
      intentRef,
      txRef,
      intentType: 'task_service_fee',
      providerReference: 'PC-CF-1',
      verification: verificationRefund,
      webhookMeta: ambiguousMeta,
      currentIntentStatus: 'verified',
      nowFn: nextIso,
    }),
    /Simulated failure persisting payment_audit_events/
  );
  assert.equal(store.getCol('payment_intents').get(txRef).ambiguousWebhookCount, 55);

  // Verified event ID later delivered processes idempotently on repeat
  store.setFailOnCollection(null);
  const verifiedMeta = normalizePayChanguWebhookMetadata({
    tx_ref: txRef,
    event_id: 'evt-cf-verified-1',
    status: 'refunded',
  });
  const rev1 = await executePostVerificationSettlement({
    db: store.db,
    FieldValue: store.FieldValue,
    intentRef,
    txRef,
    intentType: 'task_service_fee',
    providerReference: 'PC-CF-1',
    verification: verificationRefund,
    webhookMeta: verifiedMeta,
    currentIntentStatus: 'verified',
    nowFn: nextIso,
  });
  const rev2 = await executePostVerificationSettlement({
    db: store.db,
    FieldValue: store.FieldValue,
    intentRef,
    txRef,
    intentType: 'task_service_fee',
    providerReference: 'PC-CF-1',
    verification: verificationRefund,
    webhookMeta: verifiedMeta,
    currentIntentStatus: 'refunded',
    nowFn: nextIso,
  });
  assert.equal(rev1.body.reversal, true);
  assert.equal(rev1.body.duplicate, undefined);
  assert.equal(rev2.body.duplicate, true);
  assert.equal(rev2.body.reversal, true);
  assert.equal(store.getCol('payment_intents').get(txRef).processedSettlementEventKeys.length, 1);
  assert.equal(store.getCol('payment_intents').get(txRef).reversalHistory.length, 2);
});

test('functions/index.js paychanguWebhook returns HTTP 200 for durable ambiguous quarantine and HTTP 500 when audit persistence fails', async () => {
  const Module = require('node:module');
  const crypto = require('node:crypto');
  const store = createMockFirestore();

  const origLoad = Module._load;
  const origFetch = globalThis.fetch;
  const prevSecret = process.env.PAYCHANGU_SECRET_KEY;
  const prevWebhookSecret = process.env.PAYCHANGU_WEBHOOK_SECRET;

  process.env.PAYCHANGU_SECRET_KEY = 'pc_sec_cf_test';
  process.env.PAYCHANGU_WEBHOOK_SECRET = 'pc_wh_cf_test';

  Module._load = function mockedLoad(request, parent, isMain) {
    if (request === 'firebase-admin/app') {
      return { initializeApp: () => ({}) };
    }
    if (request === 'firebase-admin/auth') {
      return { getAuth: () => ({}) };
    }
    if (request === 'firebase-admin/firestore') {
      return { getFirestore: () => store.db, FieldValue: store.FieldValue };
    }
    if (request === 'firebase-functions/v2/https') {
      return {
        onCall: (_optsOrFn, maybeFn) => (typeof maybeFn === 'function' ? maybeFn : _optsOrFn),
        onRequest: (_optsOrFn, maybeFn) => (typeof maybeFn === 'function' ? maybeFn : _optsOrFn),
        HttpsError: class HttpsError extends Error {
          constructor(code, message) {
            super(message);
            this.code = code;
          }
        },
      };
    }
    if (request === 'firebase-functions/params') {
      return { defineSecret: (name) => ({ value: () => process.env[name] || '' }) };
    }
    return origLoad.apply(this, arguments);
  };

  let webhookFn;
  try {
    delete require.cache[require.resolve('./index.js')];
    const functionsIndex = require('./index.js');
    webhookFn = functionsIndex.paychanguWebhook;
  } finally {
    Module._load = origLoad;
  }

  try {
    const txRef = 'TUMA-cf-http-1';
    store.getCol('tasks').set('task-http-1', {
      id: 'task-http-1',
      status: 'in_progress',
      paymentStatus: 'verified',
      paymentReference: 'PC-HTTP-1',
    });
    store.getCol('payment_intents').set(txRef, {
      txRef,
      intentType: 'task_service_fee',
      taskId: 'task-http-1',
      amountMWK: 7500,
      currency: 'MWK',
      status: 'verified',
      providerReference: 'PC-HTTP-1',
    });

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          status: 'success',
          data: {
            tx_ref: txRef,
            reference: 'PC-HTTP-1',
            amount: 7500,
            currency: 'MWK',
            status: 'refunded',
            event_type: 'checkout.payment',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const invokeWebhook = async (payloadObj) => {
      const raw = JSON.stringify(payloadObj);
      const sig = crypto.createHmac('sha256', 'pc_wh_cf_test').update(raw, 'utf8').digest('hex');
      const resState = { statusCode: 200, body: null };
      const req = {
        method: 'POST',
        rawBody: Buffer.from(raw, 'utf8'),
        body: payloadObj,
        get: (headerName) => (headerName.toLowerCase() === 'signature' ? sig : ''),
      };
      const res = {
        set: () => res,
        status: (code) => {
          resState.statusCode = code;
          return res;
        },
        json: (jsonBody) => {
          resState.body = jsonBody;
          return res;
        },
      };
      await webhookFn(req, res);
      return resState;
    };

    const r1 = await invokeWebhook({ tx_ref: txRef, status: 'refunded' });
    const r2 = await invokeWebhook({ tx_ref: txRef, status: 'refunded' });
    assert.equal(r1.statusCode, 200);
    assert.equal(r1.body.quarantined, true);
    assert.equal(r1.body.receiptCount, 1);
    assert.equal(r1.body.duplicate, undefined);

    assert.equal(r2.statusCode, 200);
    assert.equal(r2.body.quarantined, true);
    assert.equal(r2.body.receiptCount, 2);
    assert.equal(r2.body.duplicate, undefined);
    assert.equal(store.getCol('payment_intents').get(txRef).status, 'verified');
    assert.equal(store.getCol('tasks').get('task-http-1').paymentStatus, 'verified');

    // Audit persistence failure returns HTTP 500
    store.setFailOnCollection('payment_audit_events');
    const rFail = await invokeWebhook({ tx_ref: txRef, status: 'refunded' });
    assert.equal(rFail.statusCode, 500);
    assert.equal(rFail.body.success, false);
    assert.equal(store.getCol('payment_intents').get(txRef).ambiguousWebhookCount, 2);
  } finally {
    delete require.cache[require.resolve('./index.js')];
    globalThis.fetch = origFetch;
    if (prevSecret === undefined) delete process.env.PAYCHANGU_SECRET_KEY;
    else process.env.PAYCHANGU_SECRET_KEY = prevSecret;
    if (prevWebhookSecret === undefined) delete process.env.PAYCHANGU_WEBHOOK_SECRET;
    else process.env.PAYCHANGU_WEBHOOK_SECRET = prevWebhookSecret;
  }
});

