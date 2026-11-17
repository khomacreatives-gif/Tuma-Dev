const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { onCall, HttpsError } = require('firebase-functions/v2/https');

const db = getFirestore();

/**
 * TUMA Runner Matching Engine
 * Phase 3: Five-Kilometre Runner Discovery & Controlled Expansion
 *
 * Implements proximity-based runner discovery with:
 * - 5 km initial radius prioritization
 * - Configurable expansion stages (5→10→15→20 km)
 * - One-active-task enforcement
 * - Location privacy controls
 * - Task offer workflow with response deadlines
 */

// ============================================
// MATCHING CONFIGURATION
// ============================================

const DEFAULT_MATCHING_CONFIG = {
  initialRadiusKm: 5,
  responseTimeoutSeconds: 30,
  expansionRadiusStages: [5, 10, 15, 20],
  expansionDelaySeconds: 30,
  maxExpansionRadius: 20,
  maxOfferAttempts: 10,
  minRunnerRating: null, // No minimum by default
  operationalApprovalRequired: false,
};

/**
 * Get matching configuration for a city
 * Returns defaults if no custom config exists
 */
async function getMatchingConfig(city) {
  try {
    const configSnap = await db
      .collection('matchingConfigurations')
      .where('city', '==', city)
      .where('status', '==', 'active')
      .orderBy('effectiveDate', 'desc')
      .limit(1)
      .get();

    if (!configSnap.empty) {
      return configSnap.docs[0].data();
    }

    return { ...DEFAULT_MATCHING_CONFIG, city };
  } catch (error) {
    console.error('[MatchingConfig] Error fetching config:', error);
    return { ...DEFAULT_MATCHING_CONFIG, city };
  }
}

// ============================================
// DISTANCE CALCULATION (Haversine Formula)
// ============================================

/**
 * Calculate distance between two coordinates in kilometers
 * Uses Haversine formula for great-circle distance
 */
function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// ============================================
// RUNNER ELIGIBILITY CHECK
// ============================================

/**
 * Determine if a runner is eligible for matching
 * Checks: approval status, availability, active task, location freshness
 */
async function isRunnerEligible(runnerId, taskCity, maxLocationAgeMinutes = 60) {
  try {
    const runnerSnap = await db.collection('users').doc(runnerId).get();

    if (!runnerSnap.exists) {
      return { eligible: false, reason: 'Runner profile not found' };
    }

    const runner = runnerSnap.data();

    // Check approval status
    if (
      runner.role !== 'runner' ||
      runner.accountStatus !== 'active' ||
      runner.contactVerificationStatus !== 'verified' ||
      runner.identityVerificationStatus !== 'approved' ||
      runner.operationalApprovalStatus !== 'approved'
    ) {
      return { eligible: false, reason: 'Runner not fully verified/approved' };
    }

    // Check city
    if (runner.cityHub !== taskCity) {
      return { eligible: false, reason: `Runner not in ${taskCity} hub` };
    }

    // Check availability
    if (runner.availability === 'on_task' || runner.availability === 'offline') {
      return { eligible: false, reason: `Runner is ${runner.availability}` };
    }

    // Check one-active-task enforcement
    if (runner.activeTaskId) {
      return { eligible: false, reason: 'Runner already has an active task' };
    }

    // Check location freshness
    if (!runner.location || !runner.location.lastUpdatedAt) {
      return { eligible: false, reason: 'Runner location not available' };
    }

    const locationAgeMs = Date.now() - runner.location.lastUpdatedAt.toDate().getTime();
    const locationAgeMinutes = locationAgeMs / 1000 / 60;

    if (locationAgeMinutes > maxLocationAgeMinutes) {
      return { eligible: false, reason: `Location too stale (${Math.round(locationAgeMinutes)} min old)` };
    }

    return { eligible: true, runner };
  } catch (error) {
    console.error('[RunnerEligibility] Error checking eligibility:', error);
    return { eligible: false, reason: 'Error checking eligibility' };
  }
}

// ============================================
// RUNNER DISCOVERY
// ============================================

/**
 * Find eligible runners within a specified radius of task pickup location
 * Returns sorted by distance (closest first)
 */
async function findRunnersInRadius(pickupLat, pickupLng, radiusKm, taskCity, excludeRunnerIds = []) {
  try {
    // Fetch all runners in the city (no geo-spatial query yet; will use client-side filtering)
    // TODO: Implement Firestore geo-spatial indexes for production
    const runnersSnap = await db
      .collection('users')
      .where('role', '==', 'runner')
      .where('cityHub', '==', taskCity)
      .where('accountStatus', '==', 'active')
      .get();

    const candidates = [];

    for (const doc of runnersSnap.docs) {
      const runner = doc.data();

      // Skip excluded runners
      if (excludeRunnerIds.includes(doc.id)) {
        continue;
      }

      // Check eligibility
      const { eligible, reason } = await isRunnerEligible(doc.id, taskCity);
      if (!eligible) {
        console.log(`[Matching] Runner ${doc.id} ineligible: ${reason}`);
        continue;
      }

      // Calculate distance
      const distance = calculateDistanceKm(
        pickupLat,
        pickupLng,
        runner.location.lat,
        runner.location.lng
      );

      // Filter by radius
      if (distance > radiusKm) {
        continue;
      }

      // Calculate location age
      const locationAgeMs = Date.now() - runner.location.lastUpdatedAt.toDate().getTime();
      const locationAgeMinutes = locationAgeMs / 1000 / 60;

      candidates.push({
        runnerId: doc.id,
        runnerName: runner.fullName || runner.publicDisplayName || 'Unknown',
        rating: runner.rating || null,
        completedTasks: runner.completedTasksCount || 0,
        distance,
        transportMethod: runner.transportMethod || 'Not specified',
        availability: runner.availability || 'available',
        locationRecentness: locationAgeMinutes,
        isEligible: true,
      });
    }

    // Sort by distance (closest first)
    candidates.sort((a, b) => a.distance - b.distance);

    console.log(`[Matching] Found ${candidates.length} eligible runners within ${radiusKm}km`);
    return candidates;
  } catch (error) {
    console.error('[RunnerDiscovery] Error discovering runners:', error);
    throw error;
  }
}

// ============================================
// TASK OFFER CREATION
// ============================================

/**
 * Cloud Function: Initiate runner matching for a task
 * Creates task offer events and sends offers to eligible runners
 * Implements controlled expansion if no runners accept
 */
exports.initiateRunnerMatching = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    // Authorization: Only task customer or operations admin can initiate matching
    const uid = request.auth?.uid;
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }

    const { taskId } = request.data;
    if (!taskId) {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    try {
      // Fetch task
      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();

      // Authorization: Customer or admin only
      if (task.customerId !== uid) {
        const userSnap = await db.collection('users').doc(uid).get();
        if (!userSnap.exists || !['admin', 'operations_admin', 'super_admin'].includes(userSnap.get('role'))) {
          throw new HttpsError('permission-denied', 'Only task customer or admin can initiate matching.');
        }
      }

      // Check if already matched
      if (task.matchingState?.status === 'assigned') {
        throw new HttpsError('already-exists', 'Task already has an assigned runner.');
      }

      // Get matching configuration for this city
      const config = await getMatchingConfig(task.cityHub);

      // Start matching process
      const now = Timestamp.now();
      const responseDeadline = new Timestamp(
        now.seconds + config.responseTimeoutSeconds,
        now.nanoseconds
      );

      // Find runners in initial radius
      const pickupLat = task.pickup?.lat || task.pickupLocation?.lat;
      const pickupLng = task.pickup?.lng || task.pickupLocation?.lng;

      if (!pickupLat || !pickupLng) {
        throw new HttpsError('invalid-argument', 'Task pickup location coordinates required.');
      }

      const candidates = await findRunnersInRadius(
        pickupLat,
        pickupLng,
        config.initialRadiusKm,
        task.cityHub
      );

      if (candidates.length === 0) {
        console.warn(`[Matching] No eligible runners found in ${config.initialRadiusKm}km radius`);
        // Update matching state: no runners found, will need ops escalation
        await db.collection('tasks').doc(taskId).update({
          'matchingState.status': 'match_failed',
          'matchingState.expandedRadius': config.initialRadiusKm,
          'matchingState.failureReason': 'No eligible runners found in initial radius',
          updatedAt: now,
        });

        return {
          success: false,
          message: 'No eligible runners found. Operations team will be notified.',
          offersInitiated: 0,
        };
      }

      // Take first N candidates (limit offer attempts)
      const offerCandidates = candidates.slice(0, config.maxOfferAttempts);

      // Create offer events and send offers
      const offerPromises = [];
      const offeredRunnerIds = [];

      for (const candidate of offerCandidates) {
        offeredRunnerIds.push(candidate.runnerId);

        // Create offer event in subcollection
        offerPromises.push(
          db
            .collection('tasks')
            .doc(taskId)
            .collection('offerEvents')
            .add({
              taskId,
              runnerId: candidate.runnerId,
              status: 'offered',
              offeredAt: now,
              responseDeadlineAt: responseDeadline,
              radius: config.initialRadiusKm,
              runnerName: candidate.runnerName,
              distance: candidate.distance,
            })
        );
      }

      await Promise.all(offerPromises);

      // Update task matching state
      await db.collection('tasks').doc(taskId).update({
        'matchingState.status': 'offering_to_runners',
        'matchingState.offeredToRunnerIds': offeredRunnerIds,
        'matchingState.offeredAt': now,
        'matchingState.responseDeadlineAt': responseDeadline,
        'matchingState.expandedRadius': config.initialRadiusKm,
        updatedAt: now,
      });

      return {
        success: true,
        message: `Task offered to ${offerCandidates.length} runner(s) in ${config.initialRadiusKm}km radius`,
        offersInitiated: offerCandidates.length,
        responseDeadlineSeconds: config.responseTimeoutSeconds,
        radius: config.initialRadiusKm,
      };
    } catch (error) {
      console.error('[RunnerMatching] Error initiating matching:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to initiate runner matching.');
    }
  }
);

/**
 * Cloud Function: Runner accepts task offer
 * Locks in the assignment, updates runner's activeTaskId, prevents one-active-task violation
 */
exports.acceptTaskOffer = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const runnerId = request.auth?.uid;
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }

    const { taskId } = request.data;
    if (!taskId) {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    try {
      const now = Timestamp.now();

      // Transactional update to prevent race conditions
      return await db.runTransaction(async (transaction) => {
        // Read task
        const taskSnap = await transaction.get(db.collection('tasks').doc(taskId));
        if (!taskSnap.exists) {
          throw new HttpsError('not-found', 'Task not found.');
        }

        const task = taskSnap.data();

        // Verify offer was sent to this runner
        if (!task.matchingState?.offeredToRunnerIds?.includes(runnerId)) {
          throw new HttpsError('permission-denied', 'This runner was not offered this task.');
        }

        // Check if already assigned
        if (task.matchingState?.status === 'assigned') {
          throw new HttpsError('failed-precondition', 'Task is already assigned.');
        }

        // Read runner
        const runnerSnap = await transaction.get(db.collection('users').doc(runnerId));
        if (!runnerSnap.exists) {
          throw new HttpsError('not-found', 'Runner profile not found.');
        }

        const runner = runnerSnap.data();

        // Enforce one-active-task
        if (runner.activeTaskId) {
          throw new HttpsError(
            'failed-precondition',
            'Runner already has an active task. Complete or cancel it first.'
          );
        }

        // Update task
        transaction.update(db.collection('tasks').doc(taskId), {
          'matchingState.status': 'assigned',
          'matchingState.assignedRunnerId': runnerId,
          'matchingState.assignmentConfirmedAt': now,
          assignedRunnerId: runnerId,
          assignedRunnerName: runner.fullName || runner.publicDisplayName,
          assignedRunnerPhone: runner.phoneNumber,
          assignedRunnerTransport: runner.transportMethod,
          updatedAt: now,
        });

        // Update runner
        transaction.update(db.collection('users').doc(runnerId), {
          activeTaskId: taskId,
          availability: 'on_task',
          updatedAt: now,
        });

        // Create offer event (acceptance record)
        transaction.set(
          db.collection('tasks').doc(taskId).collection('offerEvents').doc(),
          {
            taskId,
            runnerId,
            status: 'accepted',
            respondedAt: now,
            responseStatus: 'accepted',
          }
        );

        return {
          success: true,
          message: 'Task accepted successfully.',
          taskId,
          runnerId,
        };
      });
    } catch (error) {
      console.error('[AcceptOffer] Error accepting task:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to accept task offer.');
    }
  }
);

/**
 * Cloud Function: Runner declines task offer
 * Allows expansion to next radius if configured
 */
exports.declineTaskOffer = onCall(
  { enforceAppCheck: false, consumeAppCheckToken: false },
  async (request) => {
    const runnerId = request.auth?.uid;
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }

    const { taskId, reason } = request.data;
    if (!taskId) {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    try {
      const now = Timestamp.now();

      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();

      // Verify offer was sent to this runner
      if (!task.matchingState?.offeredToRunnerIds?.includes(runnerId)) {
        throw new HttpsError('permission-denied', 'This runner was not offered this task.');
      }

      // Record decline
      await db.collection('tasks').doc(taskId).collection('offerEvents').add({
        taskId,
        runnerId,
        status: 'declined',
        respondedAt: now,
        responseStatus: 'declined',
        reason: reason || 'No reason provided',
      });

      // Add to declinedRunnerIds
      await db.collection('tasks').doc(taskId).update({
        'matchingState.declinedRunnerIds': FieldValue.arrayUnion([runnerId]),
      });

      return {
        success: true,
        message: 'Task offer declined.',
      };
    } catch (error) {
      console.error('[DeclineOffer] Error declining task:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to decline task offer.');
    }
  }
);

/**
 * Cloud Function: Expand matching radius
 * Called by admin or scheduled function when initial offers expire
 */
exports.expandMatchingRadius = onCall(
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

    const { taskId } = request.data;
    if (!taskId) {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    try {
      const now = Timestamp.now();

      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();
      const config = await getMatchingConfig(task.cityHub);
      const currentRadius = task.matchingState?.expandedRadius || config.initialRadiusKm;

      // Find next radius stage
      const nextRadiusIndex = config.expansionRadiusStages.indexOf(currentRadius);
      if (nextRadiusIndex === -1 || nextRadiusIndex === config.expansionRadiusStages.length - 1) {
        return {
          success: false,
          message: `Already at maximum expansion radius (${config.maxExpansionRadius}km). Escalating to operations.`,
        };
      }

      const nextRadius = config.expansionRadiusStages[nextRadiusIndex + 1];

      // Find new runners in expanded radius (excluding already declined runners)
      const pickupLat = task.pickup?.lat || task.pickupLocation?.lat;
      const pickupLng = task.pickup?.lng || task.pickupLocation?.lng;
      const excludeIds = [
        ...(task.matchingState?.offeredToRunnerIds || []),
        ...(task.matchingState?.declinedRunnerIds || []),
      ];

      const candidates = await findRunnersInRadius(pickupLat, pickupLng, nextRadius, task.cityHub, excludeIds);

      if (candidates.length === 0) {
        return {
          success: false,
          message: `No new runners found in ${nextRadius}km radius.`,
        };
      }

      // Send offers to new candidates
      const responseDeadline = new Timestamp(
        now.seconds + config.responseTimeoutSeconds,
        now.nanoseconds
      );

      const offerCandidates = candidates.slice(0, config.maxOfferAttempts);
      const newRunnerIds = offerCandidates.map(c => c.runnerId);

      const offerPromises = offerCandidates.map(candidate =>
        db
          .collection('tasks')
          .doc(taskId)
          .collection('offerEvents')
          .add({
            taskId,
            runnerId: candidate.runnerId,
            status: 'offered',
            offeredAt: now,
            responseDeadlineAt: responseDeadline,
            radius: nextRadius,
            runnerName: candidate.runnerName,
            distance: candidate.distance,
          })
      );

      await Promise.all(offerPromises);

      // Update task
      await db.collection('tasks').doc(taskId).update({
        'matchingState.offeredToRunnerIds': FieldValue.arrayUnion(newRunnerIds),
        'matchingState.responseDeadlineAt': responseDeadline,
        'matchingState.expandedRadius': nextRadius,
        'matchingState.nextExpansionAt': new Timestamp(
          now.seconds + config.expansionDelaySeconds,
          now.nanoseconds
        ),
        updatedAt: now,
      });

      return {
        success: true,
        message: `Radius expanded to ${nextRadius}km. Offers sent to ${offerCandidates.length} new runner(s).`,
        newRadius: nextRadius,
        offersInitiated: offerCandidates.length,
      };
    } catch (error) {
      console.error('[ExpandRadius] Error expanding radius:', error);
      if (error.code) throw error;
      throw new HttpsError('internal', 'Failed to expand matching radius.');
    }
  }
);

module.exports = {
  calculateDistanceKm,
  getMatchingConfig,
  isRunnerEligible,
  findRunnersInRadius,
};
