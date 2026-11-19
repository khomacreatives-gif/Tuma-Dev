const crypto = require('node:crypto');

const REVERSAL_STATUSES = ['reversed', 'refunded', 'chargeback', 'disputed'];
const NEGATIVE_SETTLEMENT_STATUSES = [
  'failed',
  'cancelled',
  'canceled',
  'declined',
  'reversed',
  'refunded',
  'chargeback',
  'disputed',
];

function matchesVerifiedPayment(verification, txRef, expectedAmountMWK) {
  const payment = verification?.data;
  return verification?.status === 'success' &&
    payment !== null &&
    typeof payment === 'object' &&
    payment.tx_ref === txRef &&
    String(payment.currency || '').toUpperCase() === 'MWK' &&
    String(payment.status || '').toLowerCase() === 'success' &&
    Number.isSafeInteger(Number(payment.amount)) &&
    Number(payment.amount) === expectedAmountMWK &&
    payment.event_type === 'checkout.payment';
}

function normalizePayChanguWebhookMetadata(body) {
  const txRef = typeof body?.tx_ref === 'string'
    ? body.tx_ref.trim()
    : typeof body?.data?.tx_ref === 'string'
      ? body.data.tx_ref.trim()
      : '';

  const rawEventType = typeof body?.event_type === 'string'
    ? body.event_type
    : typeof body?.data?.event_type === 'string'
      ? body.data.event_type
      : typeof body?.event === 'string'
        ? body.event
        : '';

  const rawStatus = typeof body?.status === 'string'
    ? body.status
    : typeof body?.data?.status === 'string'
      ? body.data.status
      : '';

  const rawEventId = typeof body?.event_id === 'string'
    ? body.event_id
    : typeof body?.id === 'string'
      ? body.id
      : typeof body?.data?.event_id === 'string'
        ? body.data.event_id
        : typeof body?.data?.id === 'string'
          ? body.data.id
          : '';

  const rawRef = typeof body?.reference === 'string'
    ? body.reference
    : typeof body?.data?.reference === 'string'
      ? body.data.reference
      : '';

  const eventId = rawEventId.trim();
  const webhookReference = rawRef.trim();

  return {
    txRef,
    webhookEventType: rawEventType.trim().toLowerCase(),
    webhookStatus: rawStatus.trim().toLowerCase(),
    webhookReference,
    eventId,
    hasReliableEventId: Boolean(eventId),
  };
}

function mapNegativeSettlementStatus(providerStatus) {
  const normalized = String(providerStatus || '').toLowerCase();
  if (normalized === 'refunded') return 'refunded';
  if (normalized === 'chargeback') return 'chargeback';
  if (normalized === 'disputed') return 'disputed';
  return 'reversed';
}

function classifyPostVerificationEvent({ currentIntentStatus, verification, webhookMeta }) {
  const payment = verification?.data;
  const verifiedStatus = String(payment?.status || '').toLowerCase();
  const verifiedEventType = String(payment?.event_type || '').toLowerCase();
  const webhookEventType = String(webhookMeta?.webhookEventType || '').toLowerCase();
  const webhookStatus = String(webhookMeta?.webhookStatus || '').toLowerCase();

  if (NEGATIVE_SETTLEMENT_STATUSES.includes(verifiedStatus)) {
    if (!webhookMeta?.hasReliableEventId) {
      return {
        action: 'flag_review',
        reason: 'missing_unique_event_id_for_reversal',
        verifiedStatus,
        verifiedEventType,
      };
    }
    return {
      action: 'apply_reversal',
      targetStatus: mapNegativeSettlementStatus(verifiedStatus),
      verifiedStatus,
      verifiedEventType,
    };
  }

  if (verifiedStatus === 'success' && verifiedEventType === 'checkout.payment') {
    const hasConflictingWebhookEvent = Boolean(webhookEventType && webhookEventType !== 'checkout.payment');
    const hasConflictingWebhookStatus = Boolean(webhookStatus && webhookStatus !== 'success');
    if (hasConflictingWebhookEvent || hasConflictingWebhookStatus) {
      return {
        action: 'flag_review',
        reason: 'unconfirmed_post_payment_webhook',
        verifiedStatus,
        verifiedEventType,
      };
    }

    if (REVERSAL_STATUSES.includes(currentIntentStatus)) {
      return {
        action: 'ignore_stale_success',
        verifiedStatus,
        verifiedEventType,
      };
    }

    return {
      action: 'duplicate_success',
      verifiedStatus,
      verifiedEventType,
    };
  }

  return {
    action: 'flag_review',
    reason: 'unexpected_post_verification_state',
    verifiedStatus,
    verifiedEventType,
  };
}

function buildSettlementEventKey({ txRef, actionStatus, providerReference, webhookMeta, verifiedStatus }) {
  const eventId = webhookMeta?.eventId || webhookMeta?.webhookReference || 'fallback-id';
  const raw = [
    txRef,
    actionStatus,
    providerReference || '',
    eventId,
    verifiedStatus || 'none',
  ].join('|');
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 40);
}

module.exports = {
  REVERSAL_STATUSES,
  NEGATIVE_SETTLEMENT_STATUSES,
  matchesVerifiedPayment,
  normalizePayChanguWebhookMetadata,
  mapNegativeSettlementStatus,
  classifyPostVerificationEvent,
  buildSettlementEventKey,
};
