const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

const db = getFirestore();

/**
 * TUMA Waiting Session Management
 * Phase 4: Waiting Time Tracking & Charge Calculation
 *
 * Prevents:
 * - Fabricated waiting times (server-set timestamps)
 * - Overlapping sessions
 * - Sessions after task completion/cancellation
 * - Double-charging
 *
 * Approved rates (2026-11-16):
 * - First 1 hour: FREE (grace period)
 * - After 1 hour: K2,000+ per hour (rounded up)
 * - Split: 80% runner / 20% TUMA (tracked separately from service fee split)
 */

// ============================================
// WAITING CHARGE CALCULATION
// ============================================

/**
 * Calculate waiting charge based on duration
 * Approved: 1 hour free, then K2,000+/hour (rounded up)
 */
function calculateWaitingCharge(durationMinutes) {
  const GRACE_PERIOD_MINUTES = 60;      // 1 hour free (approved)
  const HOURLY_RATE_MWK = 2000;         // K2,000+/hour (approved)
  const RUNNER_SHARE_PERCENT = 80;      // 80% runner
  const TUMA_SHARE_PERCENT = 20;        // 20% TUMA

  if (durationMinutes <= GRACE_PERIOD_MINUTES) {
    return {
      freeGraceMinutes: GRACE_PERIOD_MINUTES,
      billableMinutes: 0,
      billableHours: 0,
      chargeAmount: 0,
      runnerShare: 0,
      tumaShare: 0,
    };
  }

  const billableMinutes = durationMinutes - GRACE_PERIOD_MINUTES;
  const billableHours = Math.ceil(billableMinutes / 60);
  const chargeAmount = billableHours * HOURLY_RATE_MWK;
  const runnerShare = Math.round(chargeAmount * (RUNNER_SHARE_PERCENT / 100));
  const tumaShare = chargeAmount - runnerShare;

  return {
    freeGraceMinutes: GRACE_PERIOD_MINUTES,
    billableMinutes,
    billableHours,
    hourlyRateMWK: HOURLY_RATE_MWK,
    chargeAmount,
    runnerShare,
    tumaShare,
  };
}

// ============================================
// WAITING SESSION VALIDATION
// ============================================

/**
 * Validate waiting session data before creation
 * Checks: overlapping sessions, stale timestamps, task status
 */
async function validateWaitingSession(taskId, runnerId, reason, startedAt) {
  const errors = [];
  const warnings = [];

  try {
    // Check task exists and is active
    const taskSnap = await db.collection('tasks').doc(taskId).get();
    if (!taskSnap.exists) {
      errors.push('Task not found.');
      return { isValid: false, errors, warnings };
    }

    const task = taskSnap.data();

    if (task.status === 'completed') {
      errors.push('Cannot record waiting time for completed task.');
    }
    if (task.status === 'cancelled') {
      errors.push('Cannot record waiting time for cancelled task.');
    }
    if (task.assignedRunnerId !== runnerId) {
      errors.push('Runner is not assigned to this task.');
    }

    // Check runner exists
    const runnerSnap = await db.collection('users').doc(runnerId).get();
    if (!runnerSnap.exists) {
      errors.push('Runner profile not found.');
      return { isValid: false, errors, warnings };
    }

    // Check for overlapping sessions
    const overlappingSnap = await db
      .collection('tasks')
      .doc(taskId)
      .collection('waitingSessions')
      .where('runnerId', '==', runnerId)
      .where('status', '==', 'active')
      .get();

    if (!overlappingSnap.empty) {
      errors.push('Runner already has an active waiting session for this task.');
    }

    // Validate reason
    const validReasons = ['queue', 'shop_preparation', 'recipient_unavailable', 'customer_delay', 'document_collection', 'other'];
    if (!validReasons.includes(reason)) {
      errors.push(`Invalid waiting reason. Must be one of: ${validReasons.join(', ')}`);
    }

    // Validate timestamp (should be recent, within last 5 minutes)
    const now = Date.now();
    const startedTime = startedAt.toDate ? startedAt.toDate().getTime() : startedAt.getTime();
    const timeDiff = now - startedTime;

    if (timeDiff < 0) {
      errors.push('Start time cannot be in the future.');
    }
    if (timeDiff > 5 * 60 * 1000) {
      warnings.push('Start time is older than 5 minutes (may indicate data entry delay).');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  } catch (error) {
    console.error('[WaitingValidation] Error validating session:', error);
    errors.push('Error validating waiting session.');
    return { isValid: false, errors, warnings };
  }
}

// ============================================
// WAITING SESSION LIFECYCLE
// ============================================

/**
 * Cloud Function: Start a waiting session
 * Only runner can initiate; server sets the timestamp
 */
exports.startWaitingSession = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const runnerId = request.auth?.uid;
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }

    const { taskId, reason, notes } = request.data;
    if (!taskId || !reason) {
      throw new HttpsError('invalid-argument', 'Task ID and waiting reason required.');
    }

    try {
      const now = Timestamp.now();

      // Validate before creating
      const validation = await validateWaitingSession(taskId, runnerId, reason, now);
      if (!validation.isValid) {
        throw new HttpsError('failed-precondition', validation.errors.join(' '));
      }

      // Create waiting session
      const sessionRef = await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .add({
          taskId,
          runnerId,
          startedAt: now,  // Server-set, not client-provided
          reason: String(reason),
          status: 'active',
          ...(notes && { notes: String(notes) }),
          createdAt: now,
          updatedAt: now,
        });

      return {
        success: true,
        message: 'Waiting session started.',
        sessionId: sessionRef.id,
        startedAt: now,
      };
    } catch (error) {
      console.error('[StartWaitingSession] Error:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to start waiting session.');
    }
  }
);

/**
 * Cloud Function: End a waiting session & calculate charge
 * Runner initiates; server calculates duration and charge
 */
exports.endWaitingSession = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const runnerId = request.auth?.uid;
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }

    const { taskId, sessionId, customerNotes } = request.data;
    if (!taskId || !sessionId) {
      throw new HttpsError('invalid-argument', 'Task ID and session ID required.');
    }

    try {
      const now = Timestamp.now();

      // Fetch session
      const sessionSnap = await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .doc(sessionId)
        .get();

      if (!sessionSnap.exists) {
        throw new HttpsError('not-found', 'Waiting session not found.');
      }

      const session = sessionSnap.data();

      // Verify runner & status
      if (session.runnerId !== runnerId) {
        throw new HttpsError('permission-denied', 'Only the runner who started this session can end it.');
      }

      if (session.status !== 'active') {
        throw new HttpsError('failed-precondition', `Session is ${session.status}, not active.`);
      }

      // Calculate duration & charge
      const durationMs = now.toDate().getTime() - session.startedAt.toDate().getTime();
      const durationMinutes = Math.round(durationMs / 1000 / 60);

      if (durationMinutes < 1) {
        throw new HttpsError('invalid-argument', 'Session must be at least 1 minute long.');
      }

      const chargeBreakdown = calculateWaitingCharge(durationMinutes);

      // Update session
      await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .doc(sessionId)
        .update({
          endedAt: now,
          durationMinutes,
          status: 'ended',
          chargeAmount: chargeBreakdown.chargeAmount,
          runnerShare: chargeBreakdown.runnerShare,
          tumaShare: chargeBreakdown.tumaShare,
          ...(customerNotes && { customerNotes: String(customerNotes) }),
          updatedAt: now,
        });

      return {
        success: true,
        message: 'Waiting session ended.',
        durationMinutes,
        chargeAmount: chargeBreakdown.chargeAmount,
        runnerEarnings: chargeBreakdown.runnerShare,
        tumaCommission: chargeBreakdown.tumaShare,
        billableHours: chargeBreakdown.billableHours,
        graceMinutesUsed: Math.min(durationMinutes, chargeBreakdown.freeGraceMinutes),
      };
    } catch (error) {
      console.error('[EndWaitingSession] Error:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to end waiting session.');
    }
  }
);

/**
 * Cloud Function: Get task waiting metrics
 * Returns aggregated waiting time & charge data for a task
 */
exports.getTaskWaitingMetrics = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const { taskId } = request.data;
    if (!taskId) {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    try {
      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();

      // Only customer, assigned runner, or admin can view
      const uid = request.auth?.uid;
      if (!uid) {
        throw new HttpsError('unauthenticated', 'Authentication required.');
      }

      if (
        task.customerId !== uid &&
        task.assignedRunnerId !== uid
      ) {
        const userSnap = await db.collection('users').doc(uid).get();
        if (
          !userSnap.exists ||
          !['admin', 'operations_admin', 'super_admin'].includes(userSnap.get('role'))
        ) {
          throw new HttpsError('permission-denied', 'Not authorized to view these metrics.');
        }
      }

      // Fetch all waiting sessions for task
      const sessionsSnap = await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .orderBy('startedAt', 'asc')
        .get();

      const sessions = sessionsSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
      }));

      // Calculate totals
      let totalWaitingMinutes = 0;
      let totalWaitingChargeMWK = 0;
      let totalRunnerEarnings = 0;
      let totalTumaCommission = 0;

      for (const session of sessions) {
        if (session.durationMinutes) {
          totalWaitingMinutes += session.durationMinutes;
        }
        if (session.chargeAmount) {
          totalWaitingChargeMWK += session.chargeAmount;
          totalRunnerEarnings += session.runnerShare || 0;
          totalTumaCommission += session.tumaShare || 0;
        }
      }

      return {
        taskId,
        totalWaitingSessions: sessions.length,
        totalWaitingMinutes,
        totalWaitingChargeMWK,
        totalRunnerEarnings,
        totalTumaCommission,
        sessions,
      };
    } catch (error) {
      console.error('[GetWaitingMetrics] Error:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to fetch waiting metrics.');
    }
  }
);

/**
 * Cloud Function: Dispute waiting charge
 * Customer can dispute a waiting charge; ops reviews
 */
exports.disputeWaitingCharge = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }

    const { taskId, sessionId, reason } = request.data;
    if (!taskId || !sessionId || !reason) {
      throw new HttpsError('invalid-argument', 'Task ID, session ID, and dispute reason required.');
    }

    try {
      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();

      // Only customer can dispute
      if (task.customerId !== uid) {
        throw new HttpsError('permission-denied', 'Only task customer can dispute charges.');
      }

      const now = Timestamp.now();

      // Update session status
      await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .doc(sessionId)
        .update({
          status: 'disputed',
          disputeReason: String(reason),
          disputedAt: now,
          updatedAt: now,
        });

      return {
        success: true,
        message: 'Charge disputed. Operations team will review.',
        sessionId,
      };
    } catch (error) {
      console.error('[DisputeCharge] Error:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to dispute charge.');
    }
  }
);

/**
 * Cloud Function: Approve waiting charge (ops/admin only)
 * Locks in the charge for financial settlement
 */
exports.approveWaitingCharge = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Admin authentication required.');
    }

    const adminSnap = await db.collection('users').doc(uid).get();
    if (
      !adminSnap.exists ||
      !['admin', 'operations_admin', 'super_admin'].includes(adminSnap.get('role'))
    ) {
      throw new HttpsError('permission-denied', 'Admin authorization required.');
    }

    const { taskId, sessionId, opsNotes } = request.data;
    if (!taskId || !sessionId) {
      throw new HttpsError('invalid-argument', 'Task ID and session ID required.');
    }

    try {
      const now = Timestamp.now();

      await db
        .collection('tasks')
        .doc(taskId)
        .collection('waitingSessions')
        .doc(sessionId)
        .update({
          status: 'approved',
          opsReviewedAt: now,
          opsReviewedBy: uid,
          ...(opsNotes && { opsNotes: String(opsNotes) }),
          updatedAt: now,
        });

      return {
        success: true,
        message: 'Waiting charge approved.',
        sessionId,
      };
    } catch (error) {
      console.error('[ApproveCharge] Error:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to approve charge.');
    }
  }
);

module.exports = {
  calculateWaitingCharge,
  validateWaitingSession,
};
