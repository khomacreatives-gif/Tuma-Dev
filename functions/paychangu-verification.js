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

const MAX_AMBIGUOUS_AUDIT_TIMESTAMPS = 50;
const MAX_INTENT_GROUP_TIMESTAMPS = 20;
const MAX_REVERSAL_HISTORY_ENTRIES = 100;

function buildSettlementEventKey({ txRef, actionStatus, providerReference, webhookMeta, verifiedStatus }) {
  const eventId = typeof webhookMeta?.eventId === 'string' ? webhookMeta.eventId.trim() : '';
  const hasReliableEventId = webhookMeta?.hasReliableEventId !== false && Boolean(eventId);
  if (!hasReliableEventId) {
    return null;
  }

  const raw = [
    txRef,
    actionStatus,
    providerReference || '',
    eventId,
    verifiedStatus || 'none',
  ].join('|');
  return crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 40);
}

function buildQuarantineGroupKey({
  txRef,
  reason,
  providerReference,
  webhookMeta,
  verifiedStatus,
  verifiedEventType,
}) {
  const raw = [
    'ambiguous-quarantine',
    txRef,
    reason || 'unknown',
    providerReference || '',
    webhookMeta?.webhookEventType || '',
    webhookMeta?.webhookStatus || '',
    webhookMeta?.webhookReference || '',
    verifiedStatus || 'none',
    verifiedEventType || 'none',
  ].join('|');
  return `ambig_${crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 32)}`;
}

function appendBoundedTimestamps(existingTimestamps, previousOmittedCount, newTimestamp, maxLen) {
  const prior = Array.isArray(existingTimestamps) ? existingTimestamps : [];
  const combined = [...prior, newTimestamp];
  const overflowCount = Math.max(0, combined.length - maxLen);
  const receiptTimestamps = overflowCount > 0 ? combined.slice(-maxLen) : combined;
  const baseOmitted =
    Number.isSafeInteger(previousOmittedCount) && previousOmittedCount > 0 ? previousOmittedCount : 0;
  return {
    receiptTimestamps,
    omittedTimestampCount: baseOmitted + overflowCount,
  };
}

function buildBoundedQuarantineAuditState({
  existingAudit,
  recordedAtIso,
  maxAuditTimestamps = MAX_AMBIGUOUS_AUDIT_TIMESTAMPS,
  maxIntentTimestamps = MAX_INTENT_GROUP_TIMESTAMPS,
}) {
  const priorCount =
    Number.isSafeInteger(existingAudit?.receiptCount) && existingAudit.receiptCount > 0
      ? existingAudit.receiptCount
      : 0;
  const receiptCount = priorCount + 1;
  const firstReceivedAt =
    typeof existingAudit?.firstReceivedAt === 'string' && existingAudit.firstReceivedAt
      ? existingAudit.firstReceivedAt
      : recordedAtIso;

  const auditWindow = appendBoundedTimestamps(
    existingAudit?.receiptTimestamps,
    existingAudit?.omittedTimestampCount,
    recordedAtIso,
    maxAuditTimestamps
  );

  const intentWindow = appendBoundedTimestamps(
    existingAudit?.receiptTimestamps,
    existingAudit?.omittedTimestampCount,
    recordedAtIso,
    maxIntentTimestamps
  );

  return {
    receiptCount,
    firstReceivedAt,
    lastReceivedAt: recordedAtIso,
    auditTimestamps: auditWindow.receiptTimestamps,
    auditOmittedTimestampCount: auditWindow.omittedTimestampCount,
    intentTimestamps: intentWindow.receiptTimestamps,
    intentOmittedTimestampCount: intentWindow.omittedTimestampCount,
  };
}

function upsertIntentQuarantineHistory(priorHistory, groupEntry, quarantineGroupKey) {
  const history = Array.isArray(priorHistory) ? [...priorHistory] : [];
  const existingIndex = history.findIndex(
    (entry) => entry && typeof entry === 'object' && entry.quarantineGroupKey === quarantineGroupKey
  );
  if (existingIndex >= 0) {
    history[existingIndex] = groupEntry;
  } else {
    history.push(groupEntry);
  }
  return history.length > MAX_REVERSAL_HISTORY_ENTRIES
    ? history.slice(-MAX_REVERSAL_HISTORY_ENTRIES)
    : history;
}

async function executePostVerificationSettlement({
  db,
  FieldValue,
  intentRef,
  txRef,
  intentType,
  providerReference,
  verification,
  webhookMeta,
  currentIntentStatus,
  nowFn = () => new Date().toISOString(),
}) {
  const classification = classifyPostVerificationEvent({
    currentIntentStatus,
    verification,
    webhookMeta,
  });

  if (classification.action === 'duplicate_success') {
    return {
      httpStatus: 200,
      body: { success: true, duplicate: true, paymentStatus: 'verified', txRef },
    };
  }

  if (classification.action === 'ignore_stale_success') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        duplicate: true,
        ignored: true,
        paymentStatus: currentIntentStatus,
        txRef,
      },
    };
  }

  const hasReliableEventId = Boolean(webhookMeta?.hasReliableEventId && webhookMeta?.eventId);
  const isReversal = classification.action === 'apply_reversal' && hasReliableEventId;
  const targetStatus = isReversal ? classification.targetStatus : currentIntentStatus;

  const eventKey = hasReliableEventId
    ? buildSettlementEventKey({
        txRef,
        actionStatus: isReversal ? targetStatus : classification.reason,
        providerReference,
        webhookMeta,
        verifiedStatus: classification.verifiedStatus,
      })
    : null;

  const quarantineGroupKey = !hasReliableEventId
    ? buildQuarantineGroupKey({
        txRef,
        reason: classification.reason,
        providerReference,
        webhookMeta,
        verifiedStatus: classification.verifiedStatus,
        verifiedEventType: classification.verifiedEventType,
      })
    : null;

  const auditDocId = hasReliableEventId ? eventKey : quarantineGroupKey;
  const auditRef = db.collection('payment_audit_events').doc(auditDocId);

  const txOutcome = await db.runTransaction(async (transaction) => {
    const currentIntent = await transaction.get(intentRef);
    if (!currentIntent.exists) {
      return { outcome: 'missing' };
    }

    const latestStatus = currentIntent.get('status');
    const priorKeys = Array.isArray(currentIntent.get('processedSettlementEventKeys'))
      ? currentIntent.get('processedSettlementEventKeys')
      : [];
    const priorHistory = Array.isArray(currentIntent.get('reversalHistory'))
      ? currentIntent.get('reversalHistory')
      : [];

    // Idempotent deduplication is ONLY permitted when a verified unique provider event ID exists.
    if (
      hasReliableEventId &&
      eventKey &&
      (priorKeys.includes(eventKey) ||
        (isReversal && REVERSAL_STATUSES.includes(latestStatus) && latestStatus === targetStatus))
    ) {
      return { outcome: 'duplicate_event', status: latestStatus, isReversal };
    }

    const runnerUid = currentIntent.get('runnerUid');
    const taskId = currentIntent.get('taskId');
    const runnerRef = intentType === 'runner_promotion' && runnerUid ? db.collection('users').doc(runnerUid) : null;
    const taskRef = intentType !== 'runner_promotion' && taskId ? db.collection('tasks').doc(taskId) : null;
    const lockRef = intentType !== 'runner_promotion' && taskId ? db.collection('payment_locks').doc(taskId) : null;

    const [runnerSnap, taskSnap, lockSnap, existingAuditSnap] = await Promise.all([
      runnerRef ? transaction.get(runnerRef) : Promise.resolve(null),
      taskRef ? transaction.get(taskRef) : Promise.resolve(null),
      lockRef ? transaction.get(lockRef) : Promise.resolve(null),
      !hasReliableEventId ? transaction.get(auditRef) : Promise.resolve(null),
    ]);

    const recordedAtIso = nowFn();

    if (!hasReliableEventId) {
      const existingAudit = existingAuditSnap?.exists ? existingAuditSnap.data() || {} : null;
      const bounded = buildBoundedQuarantineAuditState({
        existingAudit,
        recordedAtIso,
      });

      const groupSummaryBase = {
        auditType: 'ambiguous_webhook_quarantine',
        quarantineGroupKey,
        eventKey: null,
        providerEventId: null,
        hasReliableEventId: false,
        deduplicated: false,
        action: 'settlement_review_required',
        previousIntentStatus: latestStatus,
        newIntentStatus: latestStatus,
        providerStatus: classification.verifiedStatus || null,
        providerEventType: classification.verifiedEventType || null,
        webhookEventType: webhookMeta.webhookEventType || null,
        webhookStatus: webhookMeta.webhookStatus || null,
        webhookReference: webhookMeta.webhookReference || null,
        providerReference,
        reason: classification.reason,
        receiptCount: bounded.receiptCount,
        firstReceivedAt: bounded.firstReceivedAt,
        lastReceivedAt: bounded.lastReceivedAt,
        recordedAt: recordedAtIso,
      };

      const intentGroupEntry = {
        ...groupSummaryBase,
        receiptTimestamps: bounded.intentTimestamps,
        omittedTimestampCount: bounded.intentOmittedTimestampCount,
        receiptTimestampsTruncated: bounded.intentOmittedTimestampCount > 0,
      };

      const priorAmbiguousCount =
        Number.isSafeInteger(currentIntent.get('ambiguousWebhookCount')) &&
        currentIntent.get('ambiguousWebhookCount') > 0
          ? currentIntent.get('ambiguousWebhookCount')
          : 0;

      // Never add ambiguous deliveries to processedSettlementEventKeys and never alter financial status.
      transaction.update(intentRef, {
        lastProviderStatus: classification.verifiedStatus || null,
        lastWebhookEventType: webhookMeta.webhookEventType || null,
        settlementReviewRequired: true,
        settlementReviewReason: classification.reason,
        ambiguousWebhookCount: priorAmbiguousCount + 1,
        lastAmbiguousWebhookAt: recordedAtIso,
        reversalHistory: upsertIntentQuarantineHistory(priorHistory, intentGroupEntry, quarantineGroupKey),
        updatedAt: FieldValue.serverTimestamp(),
      });

      transaction.set(auditRef, {
        ...groupSummaryBase,
        txRef,
        intentType,
        ...(taskId ? { taskId } : {}),
        ...(runnerUid ? { runnerUid } : {}),
        receiptTimestamps: bounded.auditTimestamps,
        omittedTimestampCount: bounded.auditOmittedTimestampCount,
        receiptTimestampsTruncated: bounded.auditOmittedTimestampCount > 0,
        createdAt: existingAudit?.createdAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (taskSnap?.exists) {
        transaction.update(taskRef, {
          settlementReviewRequired: true,
          supportRequested: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      return {
        outcome: 'ambiguous_review_required',
        status: latestStatus,
        receiptCount: bounded.receiptCount,
        quarantineGroupKey,
      };
    }

    const auditEntry = {
      eventKey,
      providerEventId: webhookMeta.eventId,
      hasReliableEventId: true,
      action: isReversal ? 'settlement_reversal' : 'settlement_review_required',
      previousIntentStatus: latestStatus,
      newIntentStatus: isReversal ? targetStatus : latestStatus,
      providerStatus: classification.verifiedStatus || null,
      providerEventType: classification.verifiedEventType || null,
      webhookEventType: webhookMeta.webhookEventType || null,
      webhookStatus: webhookMeta.webhookStatus || null,
      webhookReference: webhookMeta.webhookReference || null,
      providerReference,
      reason: isReversal ? targetStatus : classification.reason,
      recordedAt: recordedAtIso,
    };

    const nextHistory = [...priorHistory, auditEntry];
    const boundedHistory =
      nextHistory.length > MAX_REVERSAL_HISTORY_ENTRIES
        ? nextHistory.slice(-MAX_REVERSAL_HISTORY_ENTRIES)
        : nextHistory;

    const intentPatch = {
      lastProviderStatus: classification.verifiedStatus || null,
      lastWebhookEventType: webhookMeta.webhookEventType || null,
      reversalHistory: boundedHistory,
      processedSettlementEventKeys: [...priorKeys, eventKey],
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (isReversal) {
      intentPatch.status = targetStatus;
      intentPatch.reversedAt = currentIntent.get('reversedAt') || FieldValue.serverTimestamp();
    } else {
      intentPatch.settlementReviewRequired = true;
      intentPatch.settlementReviewReason = classification.reason;
    }

    transaction.update(intentRef, intentPatch);
    transaction.set(auditRef, {
      eventKey,
      txRef,
      intentType,
      ...(taskId ? { taskId } : {}),
      ...(runnerUid ? { runnerUid } : {}),
      ...auditEntry,
      createdAt: FieldValue.serverTimestamp(),
    });

    if (isReversal) {
      if (intentType === 'runner_promotion' && runnerSnap?.exists) {
        const runnerPatch = {
          promotionRevocationReason: targetStatus,
          promotionRevokedTxRef: txRef,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (runnerSnap.get('lastPromotionTxRef') === txRef) {
          runnerPatch.isPromoted = false;
          runnerPatch.promotedUntil = null;
          runnerPatch.promotionPlan = null;
        }
        transaction.update(runnerRef, runnerPatch);
      }

      if (intentType !== 'runner_promotion') {
        if (lockSnap?.exists && lockSnap.get('txRef') === txRef) {
          transaction.update(lockRef, {
            status: targetStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
        }
        if (taskSnap?.exists) {
          const priorHandoverEvents = Array.isArray(taskSnap.get('handoverEvents'))
            ? taskSnap.get('handoverEvents')
            : [];
          const taskPatch = {
            paymentStatus: targetStatus,
            paymentReversedAt: taskSnap.get('paymentReversedAt') || FieldValue.serverTimestamp(),
            settlementIssueFlag: true,
            supportRequested: true,
            handoverEvents: [
              ...priorHandoverEvents,
              {
                time: recordedAtIso,
                label: `Payment ${targetStatus}`,
                actor: 'System',
                detail: `PayChangu reported "${classification.verifiedStatus || targetStatus}" for ${txRef}.`,
              },
            ],
            updatedAt: FieldValue.serverTimestamp(),
          };
          if (taskSnap.get('status') === 'request_received' && !taskSnap.get('assignedRunnerId')) {
            taskPatch.status = 'cancelled';
            taskPatch.statusLabel = 'Cancelled (Payment Reversed)';
            taskPatch.cancellationReason = `Payment ${targetStatus}`;
            taskPatch.cancelledAt = taskSnap.get('cancelledAt') || FieldValue.serverTimestamp();
          }
          transaction.update(taskRef, taskPatch);
        }
      }
    } else if (taskSnap?.exists) {
      transaction.update(taskRef, {
        settlementReviewRequired: true,
        supportRequested: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return { outcome: isReversal ? 'reversed' : 'review_required', status: isReversal ? targetStatus : latestStatus };
  });

  if (txOutcome.outcome === 'missing') {
    return {
      httpStatus: 404,
      body: { success: false, message: 'Payment attempt not found.' },
    };
  }
  if (txOutcome.outcome === 'duplicate_event' || txOutcome.outcome === 'duplicate_reversal') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        duplicate: true,
        quarantined: !txOutcome.isReversal,
        reviewRequired: !txOutcome.isReversal,
        reversal: Boolean(txOutcome.isReversal),
        paymentStatus: txOutcome.status,
        txRef,
      },
    };
  }
  if (txOutcome.outcome === 'ambiguous_review_required') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        quarantined: true,
        reviewRequired: true,
        ambiguousReceiptRecorded: true,
        quarantineGroupKey: txOutcome.quarantineGroupKey,
        receiptCount: txOutcome.receiptCount,
        paymentStatus: txOutcome.status,
        txRef,
      },
    };
  }
  if (txOutcome.outcome === 'review_required') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        quarantined: true,
        reviewRequired: true,
        paymentStatus: txOutcome.status,
        txRef,
      },
    };
  }
  return {
    httpStatus: 200,
    body: {
      success: true,
      reversal: true,
      paymentStatus: txOutcome.status,
      txRef,
    },
  };
}

module.exports = {
  REVERSAL_STATUSES,
  NEGATIVE_SETTLEMENT_STATUSES,
  MAX_AMBIGUOUS_AUDIT_TIMESTAMPS,
  MAX_INTENT_GROUP_TIMESTAMPS,
  MAX_REVERSAL_HISTORY_ENTRIES,
  matchesVerifiedPayment,
  normalizePayChanguWebhookMetadata,
  mapNegativeSettlementStatus,
  classifyPostVerificationEvent,
  buildSettlementEventKey,
  buildQuarantineGroupKey,
  buildBoundedQuarantineAuditState,
  upsertIntentQuarantineHistory,
  executePostVerificationSettlement,
};
