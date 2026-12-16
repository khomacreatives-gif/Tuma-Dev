/**
 * TUMA Netlify Serverless Function: PayChangu Webhook Listener (/api/paychangu-webhook)
 * Enforces fail-closed HMAC-SHA256 signature verification, strict event_type validation,
 * server-side API re-verification, post-verification reversal/audit lifecycle,
 * and atomic Firestore transaction updates for task fees and runner profile promotions.
 */
import crypto from 'node:crypto';
import { getAdminDbAdminSDK, jsonResponse, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

const RUNNER_PROMOTION_DURATIONS = {
  daily: 1,
  weekly: 7,
  monthly: 30,
};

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

function matchesVerifiedPayment(verification, txRef, expectedAmount) {
  const payment = verification?.data;
  return verification?.status === 'success' &&
    payment !== null &&
    typeof payment === 'object' &&
    payment.tx_ref === txRef &&
    String(payment.currency || '').toUpperCase() === 'MWK' &&
    String(payment.status || '').toLowerCase() === 'success' &&
    Number.isSafeInteger(Number(payment.amount)) &&
    Number(payment.amount) === expectedAmount &&
    payment.event_type === 'checkout.payment';
}

function normalizeWebhookMetadata(body) {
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

function isApprovedActiveRunnerData(runnerData) {
  return runnerData &&
    runnerData.role === 'runner' &&
    runnerData.accountStatus === 'active' &&
    runnerData.contactVerificationStatus === 'verified' &&
    runnerData.identityVerificationStatus === 'approved' &&
    runnerData.operationalApprovalStatus === 'approved';
}

async function handlePostVerificationSettlement({
  db,
  intentRef,
  txRef,
  intentType,
  providerReference,
  verification,
  webhookMeta,
  currentIntentStatus,
}) {
  const classification = classifyPostVerificationEvent({
    currentIntentStatus,
    verification,
    webhookMeta,
  });

  if (classification.action === 'duplicate_success') {
    return jsonResponse(200, { success: true, duplicate: true, paymentStatus: 'verified', txRef });
  }

  if (classification.action === 'ignore_stale_success') {
    return jsonResponse(200, {
      success: true,
      duplicate: true,
      ignored: true,
      paymentStatus: currentIntentStatus,
      txRef,
    });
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

  const auditRef = db.collection('payment_audit_events').doc(hasReliableEventId ? eventKey : quarantineGroupKey);

  let txOutcome;
  try {
    txOutcome = await db.runTransaction(async (transaction) => {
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

      const recordedAtIso = new Date().toISOString();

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
  } catch (err) {
    console.error('[PayChanguWebhook] Failed to persist post-verification settlement audit:', err);
    return jsonResponse(500, {
      success: false,
      message: 'Failed to persist payment settlement audit evidence.',
    });
  }

  if (txOutcome.outcome === 'missing') {
    return jsonResponse(404, { success: false, message: 'Payment attempt not found.' });
  }
  if (txOutcome.outcome === 'duplicate_event' || txOutcome.outcome === 'duplicate_reversal') {
    return jsonResponse(200, {
      success: true,
      duplicate: true,
      quarantined: !txOutcome.isReversal,
      reviewRequired: !txOutcome.isReversal,
      reversal: Boolean(txOutcome.isReversal),
      paymentStatus: txOutcome.status,
      txRef,
    });
  }
  if (txOutcome.outcome === 'ambiguous_review_required') {
    return jsonResponse(200, {
      success: true,
      quarantined: true,
      reviewRequired: true,
      ambiguousReceiptRecorded: true,
      quarantineGroupKey: txOutcome.quarantineGroupKey,
      receiptCount: txOutcome.receiptCount,
      paymentStatus: txOutcome.status,
      txRef,
    });
  }
  if (txOutcome.outcome === 'review_required') {
    return jsonResponse(200, {
      success: true,
      quarantined: true,
      reviewRequired: true,
      paymentStatus: txOutcome.status,
      txRef,
    });
  }

  return jsonResponse(200, {
    success: true,
    reversal: true,
    paymentStatus: txOutcome.status,
    txRef,
  });
}

export async function defaultHandler(req) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { success: false, message: 'Method Not Allowed' });
  }

  const secretKey = process.env.PAYCHANGU_SECRET_KEY?.trim();
  if (!secretKey) {
    return jsonResponse(500, { success: false, message: 'PAYCHANGU_SECRET_KEY is not configured.' });
  }

  const webhookSecret = process.env.PAYCHANGU_WEBHOOK_SECRET?.trim();
  if (!webhookSecret) {
    return jsonResponse(500, { success: false, message: 'PAYCHANGU_WEBHOOK_SECRET is not configured.' });
  }

  const signature = (req.headers.get('Signature') || req.headers.get('x-paychangu-signature') || '').trim();
  if (!signature) {
    return jsonResponse(401, { success: false, message: 'Missing webhook signature.' });
  }

  const rawBody = await req.text();

  try {
    const computedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody, 'utf8')
      .digest('hex');

    const sigBuf = Buffer.from(signature.toLowerCase(), 'utf8');
    const compBuf = Buffer.from(computedSignature, 'utf8');
    if (sigBuf.length !== compBuf.length || !crypto.timingSafeEqual(sigBuf, compBuf)) {
      return jsonResponse(401, { success: false, message: 'Invalid webhook signature.' });
    }
  } catch (err) {
    console.error('[PayChanguWebhook] Signature verification error:', err);
    return jsonResponse(401, { success: false, message: 'Webhook signature verification failed.' });
  }

  let body = {};
  try {
    body = JSON.parse(rawBody || '{}');
  } catch {
    return jsonResponse(400, { success: false, message: 'Invalid JSON body.' });
  }

  const webhookMeta = normalizeWebhookMetadata(body);
  const { txRef, webhookEventType } = webhookMeta;

  if (!txRef || txRef.length > 200) {
    return jsonResponse(400, { success: false, message: 'A valid tx_ref is required.' });
  }

  let db;
  try {
    db = await getAdminDbAdminSDK();
  } catch (err) {
    return jsonResponse(500, { success: false, message: 'Payment webhook transaction service unavailable.' });
  }
  const intentRef = db.collection('payment_intents').doc(txRef);
  const intentSnap = await intentRef.get();

  if (!intentSnap.exists) {
    return jsonResponse(404, { success: false, message: 'Payment attempt not found.' });
  }

  const currentIntentStatus = intentSnap.get('status');
  const expectedAmount = intentSnap.get('amountMWK');
  if (!Number.isSafeInteger(expectedAmount) || expectedAmount <= 0) {
    return jsonResponse(500, { success: false, message: 'Payment attempt has an invalid expected amount.' });
  }

  // Re-verify payment with PayChangu API (also invoked for verified/reversed intents so post-payment reversals are checked)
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
    return jsonResponse(502, { success: false, message: 'Payment verification is temporarily unavailable.' });
  }

  if (!providerResponse.ok) {
    return jsonResponse(502, { success: false, message: 'Payment verification API returned error status.' });
  }

  let verification;
  try {
    verification = await providerResponse.json();
  } catch {
    return jsonResponse(502, { success: false, message: 'Payment verification returned invalid JSON.' });
  }

  const payment = verification?.data;
  if (!payment || verification?.status !== 'success' || payment.tx_ref !== txRef) {
    return jsonResponse(502, { success: false, message: 'Payment verification response was incomplete.' });
  }

  const paymentStatus = String(payment.status || '').toLowerCase();
  const intentType = intentSnap.get('intentType') || 'task_service_fee';
  const providerReference = String(payment.reference || txRef);

  if (currentIntentStatus === 'verified' || REVERSAL_STATUSES.includes(currentIntentStatus)) {
    return handlePostVerificationSettlement({
      db,
      intentRef,
      txRef,
      intentType,
      providerReference,
      verification,
      webhookMeta,
      currentIntentStatus,
    });
  }

  const isTerminalFailure = NEGATIVE_SETTLEMENT_STATUSES.includes(paymentStatus);

  if (intentType === 'runner_promotion') {
    const runnerUid = intentSnap.get('runnerUid');
    const intentPlanKey = typeof intentSnap.get('planKey') === 'string' ? intentSnap.get('planKey').trim() : '';
    if (!runnerUid || !intentPlanKey) {
      return jsonResponse(400, { success: false, message: 'Runner promotion intent is missing runnerUid or planKey.' });
    }

    if (paymentStatus !== 'success') {
      if (isTerminalFailure) {
        await db.runTransaction(async (transaction) => {
          const currentIntentSnap = await transaction.get(intentRef);
          if (!currentIntentSnap.exists) return;
          const currentRunnerUid = currentIntentSnap.get('runnerUid');
          const currentPlanKey = currentIntentSnap.get('planKey');
          if (typeof currentRunnerUid !== 'string' || typeof currentPlanKey !== 'string') return;
          const lockRef = db.collection('payment_locks').doc(`runner_promotion:${currentRunnerUid}:${currentPlanKey}`);
          const lockSnap = await transaction.get(lockRef);
          if (currentIntentSnap.get('status') === 'pending') {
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
        return jsonResponse(200, { success: true, paymentStatus: 'failed' });
      }
      return jsonResponse(200, { success: true, acknowledged: true, paymentStatus: paymentStatus || 'pending' });
    }

    if ((webhookEventType && webhookEventType !== 'checkout.payment') || !matchesVerifiedPayment(verification, txRef, expectedAmount)) {
      await intentRef.update({
        status: 'rejected',
        rejectionReason: 'provider_details_mismatch',
        updatedAt: FieldValue.serverTimestamp(),
      });
      return jsonResponse(200, { success: false, message: 'Payment details or event type did not match expected checkout payment.' });
    }

    try {
      const outcome = await db.runTransaction(async (transaction) => {
        const currentIntentSnap = await transaction.get(intentRef);
        if (!currentIntentSnap.exists) {
          return 'missing';
        }
        if (currentIntentSnap.get('status') === 'verified') {
          return 'duplicate';
        }
        if (
          (typeof currentIntentSnap.get('txRef') === 'string' && currentIntentSnap.get('txRef') !== txRef) ||
          currentIntentSnap.get('runnerUid') !== runnerUid ||
          currentIntentSnap.get('planKey') !== intentPlanKey
        ) {
          return 'mismatched_intent';
        }
        if (currentIntentSnap.get('status') !== 'pending') {
          transaction.update(intentRef, {
            supersededWebhookReceivedAt: FieldValue.serverTimestamp(),
            settlementReviewRequired: true,
            providerReference,
            providerStatus: paymentStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return 'superseded';
        }

        const currentRunnerUid = currentIntentSnap.get('runnerUid');
        const currentPlanKey = currentIntentSnap.get('planKey');
        if (typeof currentRunnerUid !== 'string' || !currentRunnerUid ||
            typeof currentPlanKey !== 'string' || !currentPlanKey) {
          return 'mismatched_intent';
        }
        const runnerRef = db.collection('users').doc(currentRunnerUid);
        const lockRef = db.collection('payment_locks').doc(`runner_promotion:${currentRunnerUid}:${currentPlanKey}`);
        const [runnerSnap, lockSnap] = await Promise.all([
          transaction.get(runnerRef),
          transaction.get(lockRef),
        ]);
        if (!runnerSnap.exists) {
          return 'missing';
        }
        const intentRequestId = currentIntentSnap.get('requestId');
        const lockRequestId = lockSnap.get('requestId');
        if (
          !lockSnap.exists ||
          lockSnap.get('txRef') !== txRef ||
          lockSnap.get('status') !== 'pending' ||
          lockSnap.get('runnerUid') !== currentRunnerUid ||
          lockSnap.get('planKey') !== currentPlanKey ||
          (typeof lockSnap.get('intentType') === 'string' && lockSnap.get('intentType') !== 'runner_promotion') ||
          (typeof intentRequestId === 'string' && typeof lockRequestId === 'string' && intentRequestId !== lockRequestId)
        ) {
          transaction.update(intentRef, {
            supersededWebhookReceivedAt: FieldValue.serverTimestamp(),
            settlementReviewRequired: true,
            providerReference,
            providerStatus: paymentStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return 'superseded';
        }
        if (!isApprovedActiveRunnerData(runnerSnap.data())) {
          transaction.update(intentRef, {
            status: 'rejected',
            rejectionReason: 'runner_not_eligible',
            providerReference,
            providerStatus: paymentStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return 'ineligible';
        }

        const planKey = currentPlanKey;
        const durationDays = RUNNER_PROMOTION_DURATIONS[planKey];
        if (!durationDays) {
          transaction.update(intentRef, {
            status: 'rejected',
            rejectionReason: 'invalid_promotion_plan',
            providerReference,
            providerStatus: paymentStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
          return 'invalid_plan';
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
        transaction.update(lockRef, {
          status: 'verified',
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'verified';
      });

      if (outcome === 'missing') {
        return jsonResponse(404, { success: false, message: 'Runner profile or promotion payment intent not found.' });
      }
      if (outcome === 'superseded' || outcome === 'mismatched_intent') {
        return jsonResponse(200, {
          success: true,
          paymentStatus: 'superseded',
          acknowledged: true,
          txRef,
        });
      }
      if (outcome === 'ineligible' || outcome === 'invalid_plan') {
        return jsonResponse(200, { success: false, paymentStatus: 'rejected', reason: outcome });
      }
      return jsonResponse(200, {
        success: true,
        paymentStatus: 'verified',
        ...(outcome === 'duplicate' ? { duplicate: true } : {}),
        txRef,
      });
    } catch (err) {
      console.error('[PayChanguWebhook] Runner promotion transaction error:', err);
      return jsonResponse(500, { success: false, message: 'Internal transaction error activating runner promotion.' });
    }
  }

  // Task service fee webhook branch
  const taskId = intentSnap.get('taskId');
  if (!taskId || typeof taskId !== 'string') {
    return jsonResponse(400, { success: false, message: 'Task payment intent is missing taskId.' });
  }
  const taskRef = db.collection('tasks').doc(taskId);
  const lockRef = db.collection('payment_locks').doc(taskId);

  if (paymentStatus !== 'success') {
    if (isTerminalFailure) {
      await db.runTransaction(async (transaction) => {
        const [currentIntent, lockSnap] = await Promise.all([
          transaction.get(intentRef),
          transaction.get(lockRef),
        ]);
        if (currentIntent.exists && currentIntent.get('status') === 'pending') {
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
      return jsonResponse(200, { success: true, paymentStatus: 'failed' });
    }
    return jsonResponse(200, { success: true, acknowledged: true, paymentStatus: paymentStatus || 'pending' });
  }

  if ((webhookEventType && webhookEventType !== 'checkout.payment') || !matchesVerifiedPayment(verification, txRef, expectedAmount)) {
    await intentRef.update({
      status: 'rejected',
      rejectionReason: 'provider_details_mismatch',
      updatedAt: FieldValue.serverTimestamp(),
    });
    return jsonResponse(200, { success: false, message: 'Payment details or event type did not match expected checkout payment.' });
  }

  // Atomic transaction update on successful verification
  try {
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
      if (currentIntent.get('status') !== 'pending') {
        transaction.update(intentRef, {
          supersededWebhookReceivedAt: FieldValue.serverTimestamp(),
          settlementReviewRequired: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'superseded';
      }
      if (currentIntent.get('taskId') !== taskId) {
        return 'mismatched_intent';
      }
      if (!lockSnap.exists ||
          lockSnap.get('txRef') !== txRef ||
          lockSnap.get('status') !== 'pending') {
        transaction.update(intentRef, {
          supersededWebhookReceivedAt: FieldValue.serverTimestamp(),
          settlementReviewRequired: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return 'superseded';
      }

      if (taskSnap.get('paymentStatus') === 'verified' &&
        taskSnap.get('paymentReference') !== providerReference) {
        transaction.update(intentRef, {
          status: 'duplicate_payment',
          providerReference,
          providerStatus: paymentStatus,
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
      // Preserve task.status (e.g. 'request_received') so available paid tasks remain claimable by runners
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
      return jsonResponse(404, { success: false, message: 'Task or payment intent not found.' });
    }
    if (outcome === 'superseded' || outcome === 'mismatched_intent') {
      return jsonResponse(200, {
        success: true,
        paymentStatus: 'superseded',
        acknowledged: true,
        txRef,
      });
    }
    if (outcome === 'duplicate_payment') {
      return jsonResponse(200, { success: true, paymentStatus: 'duplicate_payment' });
    }
    return jsonResponse(200, {
      success: true,
      paymentStatus: 'verified',
      ...(outcome === 'duplicate' ? { duplicate: true } : {}),
      txRef,
    });
  } catch (err) {
    console.error('[PayChanguWebhook] Transaction error:', err);
    return jsonResponse(500, { success: false, message: 'Internal transaction error processing payment.' });
  }
}

export const config = { path: '/api/paychangu-webhook' };
export default withNetlifyRequest(defaultHandler);
