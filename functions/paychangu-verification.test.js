const test = require('node:test');
const assert = require('node:assert/strict');
const {
  matchesVerifiedPayment,
  normalizePayChanguWebhookMetadata,
  classifyPostVerificationEvent,
  buildSettlementEventKey,
} = require('./paychangu-verification');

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
});

