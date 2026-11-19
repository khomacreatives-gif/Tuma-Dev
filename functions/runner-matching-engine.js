/**
 * TUMA Runner Matching Engine (Core Logic & Transaction Orchestration)
 * Zero external runtime dependencies so both Firebase Cloud Functions and Node test suites
 * execute the exact same dispatch logic.
 *
 * Guarantees:
 * - Initial 5 km search radius from task starting/pickup coordinates
 * - Initial 90-second response window before radius expansion
 * - Configurable radius expansion stages (default: 5 -> 10 -> 15 -> 20 km)
 * - Strict eligibility: approved, active, verified, available runner with recent finite coordinates
 * - One-active-task enforcement (excludes & blocks runners with activeTaskId)
 * - Deterministic offerEvents/{runnerId} subcollection documents preventing duplicate offers
 * - Transactional acceptance ensuring only one concurrent runner wins and task transitions to runner_assigned
 * - Location privacy: private runner lat/lng coordinates never exposed in discovery results or offer events
 */

const DEFAULT_MATCHING_CONFIG = Object.freeze({
  initialRadiusKm: 5,
  responseTimeoutSeconds: 90,
  expansionRadiusStages: [5, 10, 15, 20],
  expansionDelaySeconds: 90,
  maxExpansionRadius: 20,
  maxOfferAttempts: 10,
  maxLocationAgeMinutes: 60,
  minRunnerRating: null,
  operationalApprovalRequired: true,
});

const ADMIN_ROLES = new Set(['admin', 'operations_admin', 'super_admin']);

class DefaultDispatchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'DispatchError';
    this.code = code;
  }
}

function isValidCoordinates(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Calculate great-circle distance between two coordinates in kilometers using Haversine formula.
 * Returns NaN if any coordinate is missing or non-finite.
 */
function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if (!isValidCoordinates(lat1, lng1) || !isValidCoordinates(lat2, lng2)) {
    return NaN;
  }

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

function toMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value.toMillis === 'function') {
    const ms = value.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value.toDate === 'function') {
    const ms = value.toDate().getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value.seconds === 'number' && Number.isFinite(value.seconds)) {
    const nanos = typeof value.nanoseconds === 'number' && Number.isFinite(value.nanoseconds)
      ? value.nanoseconds
      : 0;
    return value.seconds * 1000 + Math.floor(nanos / 1e6);
  }
  return null;
}

function makeTimestamp(TimestampCtor, ms) {
  const safeMs = Number.isFinite(ms) ? ms : Date.now();
  const seconds = Math.floor(safeMs / 1000);
  const nanoseconds = (safeMs % 1000) * 1e6;
  if (TimestampCtor && typeof TimestampCtor === 'function') {
    return new TimestampCtor(seconds, nanoseconds);
  }
  return {
    seconds,
    nanoseconds,
    toDate: () => new Date(safeMs),
    toMillis: () => safeMs,
  };
}

function cleanDisplayText(value, maxLength = 60) {
  return typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLength)
    : '';
}

function sanitizeRunnerDisplayName(runner) {
  const explicitPublic = cleanDisplayText(runner?.publicDisplayName, 50);
  if (explicitPublic) return explicitPublic;

  const fullName = cleanDisplayText(runner?.fullName, 120);
  if (!fullName) return 'TUMA Runner';

  const parts = fullName.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'TUMA Runner';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function extractTaskPickupCoordinates(task) {
  if (!task || typeof task !== 'object') return null;

  const candidates = [task.pickup, task.pickupLocation];
  for (const loc of candidates) {
    if (loc && typeof loc === 'object') {
      const lat = typeof loc.lat === 'number' ? loc.lat : loc.latitude;
      const lng = typeof loc.lng === 'number' ? loc.lng : loc.longitude;
      if (isValidCoordinates(lat, lng)) {
        return { lat, lng };
      }
    }
  }
  return null;
}

function mergeMatchingConfig(city, rawConfig = null) {
  const raw = rawConfig && typeof rawConfig === 'object' ? rawConfig : {};

  const initialRadiusKm =
    typeof raw.initialRadiusKm === 'number' && Number.isFinite(raw.initialRadiusKm) && raw.initialRadiusKm > 0
      ? raw.initialRadiusKm
      : DEFAULT_MATCHING_CONFIG.initialRadiusKm;

  const responseTimeoutSeconds =
    typeof raw.responseTimeoutSeconds === 'number' &&
    Number.isFinite(raw.responseTimeoutSeconds) &&
    raw.responseTimeoutSeconds > 0
      ? raw.responseTimeoutSeconds
      : DEFAULT_MATCHING_CONFIG.responseTimeoutSeconds;

  const expansionDelaySeconds =
    typeof raw.expansionDelaySeconds === 'number' &&
    Number.isFinite(raw.expansionDelaySeconds) &&
    raw.expansionDelaySeconds > 0
      ? raw.expansionDelaySeconds
      : responseTimeoutSeconds;

  const rawStages = Array.isArray(raw.expansionRadiusStages)
    ? raw.expansionRadiusStages.filter((n) => typeof n === 'number' && Number.isFinite(n) && n > 0)
    : [];

  const stageSet = new Set(rawStages.length > 0 ? rawStages : DEFAULT_MATCHING_CONFIG.expansionRadiusStages);
  if (!stageSet.has(initialRadiusKm) && rawStages.length === 0) {
    stageSet.add(initialRadiusKm);
  }
  const expansionRadiusStages = Array.from(stageSet).sort((a, b) => a - b);

  const configuredMax =
    typeof raw.maxExpansionRadius === 'number' && Number.isFinite(raw.maxExpansionRadius) && raw.maxExpansionRadius > 0
      ? raw.maxExpansionRadius
      : expansionRadiusStages[expansionRadiusStages.length - 1];

  const maxExpansionRadius = Math.max(configuredMax, expansionRadiusStages[expansionRadiusStages.length - 1]);

  const maxOfferAttempts =
    typeof raw.maxOfferAttempts === 'number' && Number.isInteger(raw.maxOfferAttempts) && raw.maxOfferAttempts > 0
      ? raw.maxOfferAttempts
      : DEFAULT_MATCHING_CONFIG.maxOfferAttempts;

  const maxLocationAgeMinutes =
    typeof raw.maxLocationAgeMinutes === 'number' &&
    Number.isFinite(raw.maxLocationAgeMinutes) &&
    raw.maxLocationAgeMinutes > 0
      ? raw.maxLocationAgeMinutes
      : DEFAULT_MATCHING_CONFIG.maxLocationAgeMinutes;

  const minRunnerRating =
    typeof raw.minRunnerRating === 'number' && Number.isFinite(raw.minRunnerRating)
      ? raw.minRunnerRating
      : null;

  return {
    ...DEFAULT_MATCHING_CONFIG,
    ...raw,
    city,
    initialRadiusKm,
    responseTimeoutSeconds,
    expansionRadiusStages,
    expansionDelaySeconds,
    maxExpansionRadius,
    maxOfferAttempts,
    maxLocationAgeMinutes,
    minRunnerRating,
    operationalApprovalRequired:
      typeof raw.operationalApprovalRequired === 'boolean'
        ? raw.operationalApprovalRequired
        : DEFAULT_MATCHING_CONFIG.operationalApprovalRequired,
  };
}

/**
 * Pure runner eligibility check.
 * Checks approval, active status, verification statuses, city hub, strict availability,
 * one-active-task lock, minimum rating (if configured), finite coordinates, and location freshness.
 */
function evaluateRunnerEligibility(runnerId, runner, taskCity, options = {}) {
  const maxLocationAgeMinutes =
    typeof options.maxLocationAgeMinutes === 'number' && Number.isFinite(options.maxLocationAgeMinutes)
      ? options.maxLocationAgeMinutes
      : DEFAULT_MATCHING_CONFIG.maxLocationAgeMinutes;
  const minRunnerRating =
    typeof options.minRunnerRating === 'number' && Number.isFinite(options.minRunnerRating)
      ? options.minRunnerRating
      : null;
  const nowMs = typeof options.nowMs === 'number' && Number.isFinite(options.nowMs) ? options.nowMs : Date.now();

  if (!runner || typeof runner !== 'object') {
    return { eligible: false, reason: 'Runner profile not found' };
  }

  if (
    runner.role !== 'runner' ||
    runner.accountStatus !== 'active' ||
    runner.contactVerificationStatus !== 'verified' ||
    runner.identityVerificationStatus !== 'approved' ||
    runner.operationalApprovalStatus !== 'approved'
  ) {
    return { eligible: false, reason: 'Runner not fully verified/approved' };
  }

  if (taskCity && runner.cityHub !== taskCity) {
    return { eligible: false, reason: `Runner not in ${taskCity} hub` };
  }

  if (runner.availability !== 'available') {
    return {
      eligible: false,
      reason: `Runner availability is ${runner.availability || 'unset'} (must be available)`,
    };
  }

  if (runner.activeTaskId) {
    return { eligible: false, reason: 'Runner already has an active task' };
  }

  if (minRunnerRating !== null) {
    if (typeof runner.rating !== 'number' || !Number.isFinite(runner.rating) || runner.rating < minRunnerRating) {
      return { eligible: false, reason: 'Runner does not meet minimum rating threshold' };
    }
  }

  if (!runner.location || typeof runner.location !== 'object') {
    return { eligible: false, reason: 'Runner location not available' };
  }

  if (!isValidCoordinates(runner.location.lat, runner.location.lng)) {
    return { eligible: false, reason: 'Runner coordinates are missing or invalid' };
  }

  const lastUpdatedMs = toMillis(runner.location.lastUpdatedAt);
  if (lastUpdatedMs === null) {
    return { eligible: false, reason: 'Runner location timestamp missing or invalid' };
  }

  const locationAgeMs = nowMs - lastUpdatedMs;
  if (locationAgeMs < -5 * 60 * 1000) {
    return { eligible: false, reason: 'Runner location timestamp is unreasonably far in the future' };
  }

  const locationAgeMinutes = Math.max(0, locationAgeMs) / 1000 / 60;
  if (locationAgeMinutes > maxLocationAgeMinutes) {
    return {
      eligible: false,
      reason: `Location too stale (${Math.round(locationAgeMinutes)} min old)`,
    };
  }

  return {
    eligible: true,
    runner,
    locationAgeMinutes,
  };
}

function buildAcceptedTimeline(existingTimeline) {
  const timeline = Array.isArray(existingTimeline) ? existingTimeline : [];
  let hasAssignedStage = false;
  const updated = timeline.map((item) => {
    if (!item || typeof item !== 'object') return item;
    if (item.stage === 'request_received') {
      return { ...item, completed: true, current: false };
    }
    if (item.stage === 'runner_assigned') {
      hasAssignedStage = true;
      return { ...item, completed: true, current: true, time: 'Just now' };
    }
    return item;
  });

  if (!hasAssignedStage) {
    updated.push({
      stage: 'runner_assigned',
      label: 'Runner assigned',
      time: 'Just now',
      completed: true,
      current: true,
    });
  }

  return updated;
}

function createRunnerMatchingEngine({
  db,
  FieldValue,
  Timestamp,
  nowFn = () => Date.now(),
  HttpsError = DefaultDispatchError,
}) {
  if (!db) {
    throw new Error('createRunnerMatchingEngine requires a Firestore db instance.');
  }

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
        return mergeMatchingConfig(city, configSnap.docs[0].data());
      }

      return mergeMatchingConfig(city, null);
    } catch (error) {
      console.error('[MatchingConfig] Error fetching config:', error);
      return mergeMatchingConfig(city, null);
    }
  }

  async function isRunnerEligible(runnerId, taskCity, maxLocationAgeMinutes = DEFAULT_MATCHING_CONFIG.maxLocationAgeMinutes) {
    try {
      const runnerSnap = await db.collection('users').doc(runnerId).get();
      if (!runnerSnap.exists) {
        return { eligible: false, reason: 'Runner profile not found' };
      }

      const runner = runnerSnap.data();
      return evaluateRunnerEligibility(runnerId, runner, taskCity, {
        maxLocationAgeMinutes,
        nowMs: nowFn(),
      });
    } catch (error) {
      console.error('[RunnerEligibility] Error checking eligibility:', error);
      return { eligible: false, reason: 'Error checking eligibility' };
    }
  }

  async function findRunnersInRadius(
    pickupLat,
    pickupLng,
    radiusKm,
    taskCity,
    excludeRunnerIds = [],
    options = {}
  ) {
    if (!isValidCoordinates(pickupLat, pickupLng)) {
      throw new HttpsError('invalid-argument', 'Valid task pickup coordinates are required.');
    }
    if (typeof radiusKm !== 'number' || !Number.isFinite(radiusKm) || radiusKm <= 0) {
      throw new HttpsError('invalid-argument', 'A positive search radius in kilometers is required.');
    }

    const excludedSet = new Set(Array.isArray(excludeRunnerIds) ? excludeRunnerIds : []);
    const nowMs = typeof options.nowMs === 'number' ? options.nowMs : nowFn();
    const maxLocationAgeMinutes =
      typeof options.maxLocationAgeMinutes === 'number'
        ? options.maxLocationAgeMinutes
        : DEFAULT_MATCHING_CONFIG.maxLocationAgeMinutes;
    const minRunnerRating =
      typeof options.minRunnerRating === 'number' ? options.minRunnerRating : null;

    const runnersSnap = await db
      .collection('users')
      .where('role', '==', 'runner')
      .where('cityHub', '==', taskCity)
      .where('accountStatus', '==', 'active')
      .get();

    const candidates = [];

    for (const doc of runnersSnap.docs) {
      if (excludedSet.has(doc.id)) {
        continue;
      }

      const runner = doc.data();
      const eligibility = evaluateRunnerEligibility(doc.id, runner, taskCity, {
        maxLocationAgeMinutes,
        minRunnerRating,
        nowMs,
      });

      if (!eligibility.eligible) {
        continue;
      }

      const distance = calculateDistanceKm(
        pickupLat,
        pickupLng,
        runner.location.lat,
        runner.location.lng
      );

      if (!Number.isFinite(distance) || distance > radiusKm) {
        continue;
      }

      // Note: Intentionally excludes private coordinates (lat, lng), phoneNumber, email, and national ID.
      candidates.push({
        runnerId: doc.id,
        runnerName: sanitizeRunnerDisplayName(runner),
        rating: typeof runner.rating === 'number' ? runner.rating : null,
        completedTasks: Number.isSafeInteger(runner.completedTasksCount) ? runner.completedTasksCount : 0,
        distance,
        transportMethod: cleanDisplayText(runner.transportMethod, 60) || 'Not specified',
        availability: runner.availability,
        locationRecentness: eligibility.locationAgeMinutes,
        isEligible: true,
      });
    }

    candidates.sort((a, b) => a.distance - b.distance);
    return candidates;
  }

  async function updateRunnerLocation({ uid, lat, lng, availability }) {
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }
    if (!isValidCoordinates(lat, lng)) {
      throw new HttpsError('invalid-argument', 'Valid GPS latitude and longitude are required.');
    }
    if (availability !== undefined && availability !== 'available' && availability !== 'offline') {
      throw new HttpsError('invalid-argument', 'Runner availability can only be set to available or offline.');
    }

    const nowMs = nowFn();
    const nowTs = makeTimestamp(Timestamp, nowMs);
    const runnerRef = db.collection('users').doc(uid);

    return db.runTransaction(async (transaction) => {
      const runnerSnap = await transaction.get(runnerRef);
      if (!runnerSnap.exists) {
        throw new HttpsError('not-found', 'Runner profile not found.');
      }

      const runner = runnerSnap.data();
      if (runner.role !== 'runner' || ['suspended', 'disabled'].includes(runner.accountStatus)) {
        throw new HttpsError('permission-denied', 'An active Runner account is required.');
      }

      const effectiveAvailability = runner.activeTaskId
        ? 'on_task'
        : availability || runner.availability || 'available';

      transaction.update(runnerRef, {
        location: {
          lat,
          lng,
          lastUpdatedAt: nowTs,
        },
        availability: effectiveAvailability,
        updatedAt: nowTs,
      });

      return {
        success: true,
        availability: effectiveAvailability,
        locationUpdatedAtMs: nowMs,
      };
    });
  }

  async function initiateRunnerMatching({ uid, taskId }) {
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }
    if (!taskId || typeof taskId !== 'string') {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    const taskRef = db.collection('tasks').doc(taskId);
    const preTaskSnap = await taskRef.get();
    if (!preTaskSnap.exists) {
      throw new HttpsError('not-found', 'Task not found.');
    }

    const preTask = preTaskSnap.data();

    // Authorization: Customer who owns the task or active admin
    if (preTask.customerId !== uid) {
      const userSnap = await db.collection('users').doc(uid).get();
      if (
        !userSnap.exists ||
        !ADMIN_ROLES.has(userSnap.get('role')) ||
        userSnap.get('accountStatus') !== 'active'
      ) {
        throw new HttpsError('permission-denied', 'Only task customer or active admin can initiate matching.');
      }
    }

    const pickupCoords = extractTaskPickupCoordinates(preTask);
    if (!pickupCoords) {
      throw new HttpsError('invalid-argument', 'Task pickup location coordinates required.');
    }

    const config = await getMatchingConfig(preTask.cityHub);
    const nowMs = nowFn();

    // Discover initial candidates in the configured 5 km starting radius
    const initialCandidates = await findRunnersInRadius(
      pickupCoords.lat,
      pickupCoords.lng,
      config.initialRadiusKm,
      preTask.cityHub,
      preTask.matchingState?.offeredToRunnerIds || [],
      {
        nowMs,
        maxLocationAgeMinutes: config.maxLocationAgeMinutes,
        minRunnerRating: config.minRunnerRating,
      }
    );

    const limitedCandidates = initialCandidates.slice(0, config.maxOfferAttempts);

    return db.runTransaction(async (transaction) => {
      const taskSnap = await transaction.get(taskRef);
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }
      const task = taskSnap.data();

      if (task.assignedRunnerId || task.matchingState?.status === 'assigned') {
        throw new HttpsError('already-exists', 'Task already has an assigned runner.');
      }
      if (task.status !== 'request_received') {
        throw new HttpsError('failed-precondition', `Task status "${task.status}" is not open for matching.`);
      }
      if (
        task.matchingState?.status === 'offering_to_runners' ||
        task.matchingState?.status === 'awaiting_expansion'
      ) {
        throw new HttpsError(
          'already-exists',
          'Runner matching has already been initiated for this task. Use radius expansion after the response window.'
        );
      }

      const txNowMs = nowFn();
      const nowTs = makeTimestamp(Timestamp, txNowMs);
      const responseDeadlineTs = makeTimestamp(
        Timestamp,
        txNowMs + config.responseTimeoutSeconds * 1000
      );
      const nextExpansionTs = makeTimestamp(
        Timestamp,
        txNowMs + config.expansionDelaySeconds * 1000
      );

      const alreadyOfferedSet = new Set(
        Array.isArray(task.matchingState?.offeredToRunnerIds)
          ? task.matchingState.offeredToRunnerIds
          : []
      );
      const alreadyDeclinedSet = new Set(
        Array.isArray(task.matchingState?.declinedRunnerIds)
          ? task.matchingState.declinedRunnerIds
          : []
      );

      // Re-read candidates and offerEvents inside transaction for strict duplicate/eligibility safety
      const candidateChecks = await Promise.all(
        limitedCandidates.map(async (candidate) => {
          if (alreadyOfferedSet.has(candidate.runnerId) || alreadyDeclinedSet.has(candidate.runnerId)) {
            return null;
          }
          const runnerRef = db.collection('users').doc(candidate.runnerId);
          const offerRef = taskRef.collection('offerEvents').doc(candidate.runnerId);
          const [runnerSnap, offerSnap] = await Promise.all([
            transaction.get(runnerRef),
            transaction.get(offerRef),
          ]);
          if (!runnerSnap.exists || offerSnap.exists) {
            return null;
          }
          const check = evaluateRunnerEligibility(candidate.runnerId, runnerSnap.data(), task.cityHub, {
            maxLocationAgeMinutes: config.maxLocationAgeMinutes,
            minRunnerRating: config.minRunnerRating,
            nowMs: txNowMs,
          });
          if (!check.eligible) {
            return null;
          }
          return { candidate, offerRef };
        })
      );

      const validOffers = candidateChecks.filter(Boolean);
      const offeredRunnerIds = validOffers.map((item) => item.candidate.runnerId);

      for (const { candidate, offerRef } of validOffers) {
        transaction.set(offerRef, {
          taskId,
          runnerId: candidate.runnerId,
          status: 'offered',
          offeredAt: nowTs,
          responseDeadlineAt: responseDeadlineTs,
          radius: config.initialRadiusKm,
          runnerName: candidate.runnerName,
          distance: candidate.distance,
        });
      }

      if (offeredRunnerIds.length === 0) {
        transaction.update(taskRef, {
          matchingState: {
            ...(task.matchingState || {}),
            status: 'awaiting_expansion',
            offeredToRunnerIds: Array.from(alreadyOfferedSet),
            declinedRunnerIds: Array.from(alreadyDeclinedSet),
            expandedRadius: config.initialRadiusKm,
            offeredAt: nowTs,
            responseDeadlineAt: responseDeadlineTs,
            nextExpansionAt: nextExpansionTs,
            failureReason: 'No eligible runners found in initial radius',
          },
          updatedAt: nowTs,
        });

        return {
          success: false,
          message: `No eligible runners found in ${config.initialRadiusKm}km radius. Radius expansion available after ${config.responseTimeoutSeconds}s.`,
          offersInitiated: 0,
          offeredRunnerIds: [],
          responseDeadlineSeconds: config.responseTimeoutSeconds,
          radius: config.initialRadiusKm,
        };
      }

      transaction.update(taskRef, {
        matchingState: {
          ...(task.matchingState || {}),
          status: 'offering_to_runners',
          offeredToRunnerIds: Array.from(new Set([...alreadyOfferedSet, ...offeredRunnerIds])),
          declinedRunnerIds: Array.from(alreadyDeclinedSet),
          offeredAt: nowTs,
          responseDeadlineAt: responseDeadlineTs,
          nextExpansionAt: nextExpansionTs,
          expandedRadius: config.initialRadiusKm,
          failureReason: null,
        },
        updatedAt: nowTs,
      });

      return {
        success: true,
        message: `Task offered to ${offeredRunnerIds.length} runner(s) in ${config.initialRadiusKm}km radius`,
        offersInitiated: offeredRunnerIds.length,
        offeredRunnerIds,
        responseDeadlineSeconds: config.responseTimeoutSeconds,
        radius: config.initialRadiusKm,
      };
    });
  }

  async function acceptTaskOffer({ runnerId, taskId }) {
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }
    if (!taskId || typeof taskId !== 'string') {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    const taskRef = db.collection('tasks').doc(taskId);
    const runnerRef = db.collection('users').doc(runnerId);
    const offerRef = taskRef.collection('offerEvents').doc(runnerId);

    return db.runTransaction(async (transaction) => {
      const [taskSnap, runnerSnap, offerSnap] = await Promise.all([
        transaction.get(taskRef),
        transaction.get(runnerRef),
        transaction.get(offerRef),
      ]);

      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();

      // Task must still be unassigned and awaiting dispatch
      if (
        task.assignedRunnerId ||
        task.matchingState?.status === 'assigned' ||
        task.status !== 'request_received'
      ) {
        throw new HttpsError('failed-precondition', 'Task is already assigned or no longer open.');
      }

      const offeredIds = Array.isArray(task.matchingState?.offeredToRunnerIds)
        ? task.matchingState.offeredToRunnerIds
        : [];
      const declinedIds = Array.isArray(task.matchingState?.declinedRunnerIds)
        ? task.matchingState.declinedRunnerIds
        : [];

      if (!offeredIds.includes(runnerId)) {
        throw new HttpsError('permission-denied', 'This runner was not offered this task.');
      }

      if (declinedIds.includes(runnerId)) {
        throw new HttpsError('failed-precondition', 'Runner already declined this task offer.');
      }

      if (offerSnap.exists && offerSnap.data()?.status !== 'offered') {
        throw new HttpsError(
          'failed-precondition',
          `Offer status "${offerSnap.data()?.status}" cannot be accepted.`
        );
      }

      if (!runnerSnap.exists) {
        throw new HttpsError('not-found', 'Runner profile not found.');
      }

      const runner = runnerSnap.data();

      // One-active-task enforcement (check explicit error before general eligibility)
      if (runner.activeTaskId) {
        throw new HttpsError(
          'failed-precondition',
          'Runner already has an active task. Complete or cancel it first.'
        );
      }

      if (
        runner.role !== 'runner' ||
        runner.accountStatus !== 'active' ||
        runner.contactVerificationStatus !== 'verified' ||
        runner.identityVerificationStatus !== 'approved' ||
        runner.operationalApprovalStatus !== 'approved'
      ) {
        throw new HttpsError('permission-denied', 'Runner is not verified or approved to accept tasks.');
      }

      if (task.cityHub && runner.cityHub !== task.cityHub) {
        throw new HttpsError('permission-denied', `Runner must belong to ${task.cityHub} hub.`);
      }

      if (runner.availability !== 'available') {
        throw new HttpsError('failed-precondition', `Runner availability is "${runner.availability || 'unset'}".`);
      }

      const nowMs = nowFn();
      const nowTs = makeTimestamp(Timestamp, nowMs);
      const nowIso = new Date(nowMs).toISOString();

      transaction.update(taskRef, {
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        acceptedAt: nowIso,
        timeline: buildAcceptedTimeline(task.timeline),
        assignedRunnerId: runnerId,
        assignedRunnerName: runner.fullName || sanitizeRunnerDisplayName(runner),
        assignedRunnerPhone: runner.phoneNumber || null,
        assignedRunnerTransport: runner.transportMethod || 'Motorbike (Kabaza)',
        matchingState: {
          ...(task.matchingState || {}),
          status: 'assigned',
          assignedRunnerId: runnerId,
          assignmentConfirmedAt: nowTs,
        },
        updatedAt: nowTs,
      });

      transaction.update(runnerRef, {
        activeTaskId: taskId,
        availability: 'on_task',
        updatedAt: nowTs,
      });

      transaction.set(
        offerRef,
        {
          taskId,
          runnerId,
          status: 'accepted',
          responseStatus: 'accepted',
          respondedAt: nowTs,
        },
        { merge: true }
      );

      return {
        success: true,
        message: 'Task accepted successfully.',
        taskId,
        runnerId,
        status: 'runner_assigned',
      };
    });
  }

  async function declineTaskOffer({ runnerId, taskId, reason }) {
    if (!runnerId) {
      throw new HttpsError('unauthenticated', 'Runner authentication required.');
    }
    if (!taskId || typeof taskId !== 'string') {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    const taskRef = db.collection('tasks').doc(taskId);
    const offerRef = taskRef.collection('offerEvents').doc(runnerId);

    return db.runTransaction(async (transaction) => {
      const [taskSnap, offerSnap] = await Promise.all([
        transaction.get(taskRef),
        transaction.get(offerRef),
      ]);

      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }

      const task = taskSnap.data();
      if (
        task.assignedRunnerId ||
        task.matchingState?.status === 'assigned' ||
        task.status !== 'request_received'
      ) {
        throw new HttpsError('failed-precondition', 'Task is already assigned or closed.');
      }

      const offeredIds = Array.isArray(task.matchingState?.offeredToRunnerIds)
        ? task.matchingState.offeredToRunnerIds
        : [];
      if (!offeredIds.includes(runnerId)) {
        throw new HttpsError('permission-denied', 'This runner was not offered this task.');
      }

      const declinedIds = Array.isArray(task.matchingState?.declinedRunnerIds)
        ? task.matchingState.declinedRunnerIds
        : [];
      if (declinedIds.includes(runnerId) || (offerSnap.exists && offerSnap.data()?.status === 'declined')) {
        return {
          success: true,
          alreadyDeclined: true,
          message: 'Task offer already declined.',
        };
      }

      const nowTs = makeTimestamp(Timestamp, nowFn());

      transaction.set(
        offerRef,
        {
          taskId,
          runnerId,
          status: 'declined',
          responseStatus: 'declined',
          respondedAt: nowTs,
          reason: cleanDisplayText(reason, 200) || 'No reason provided',
        },
        { merge: true }
      );

      transaction.update(taskRef, {
        'matchingState.declinedRunnerIds': FieldValue.arrayUnion(runnerId),
        updatedAt: nowTs,
      });

      return {
        success: true,
        message: 'Task offer declined.',
      };
    });
  }

  async function expandMatchingRadius({ uid, taskId }) {
    if (!uid) {
      throw new HttpsError('unauthenticated', 'Authentication required.');
    }
    if (!taskId || typeof taskId !== 'string') {
      throw new HttpsError('invalid-argument', 'Task ID required.');
    }

    const taskRef = db.collection('tasks').doc(taskId);
    const preTaskSnap = await taskRef.get();
    if (!preTaskSnap.exists) {
      throw new HttpsError('not-found', 'Task not found.');
    }

    const preTask = preTaskSnap.data();

    // Authorization: Active operations admin OR the task customer
    if (preTask.customerId !== uid) {
      const actorSnap = await db.collection('users').doc(uid).get();
      if (
        !actorSnap.exists ||
        !ADMIN_ROLES.has(actorSnap.get('role')) ||
        actorSnap.get('accountStatus') !== 'active'
      ) {
        throw new HttpsError('permission-denied', 'Operations admin or task customer authorization required.');
      }
    }

    if (
      preTask.assignedRunnerId ||
      preTask.matchingState?.status === 'assigned' ||
      preTask.status !== 'request_received'
    ) {
      throw new HttpsError('failed-precondition', 'Task is already assigned or no longer open for matching.');
    }

    if (!preTask.matchingState || preTask.matchingState.expandedRadius == null) {
      throw new HttpsError('failed-precondition', 'Initial matching must be started before expanding radius.');
    }

    const config = await getMatchingConfig(preTask.cityHub);
    const nowMs = nowFn();

    const currentRadius =
      typeof preTask.matchingState.expandedRadius === 'number'
        ? preTask.matchingState.expandedRadius
        : config.initialRadiusKm;

    const offeredIds = Array.isArray(preTask.matchingState.offeredToRunnerIds)
      ? preTask.matchingState.offeredToRunnerIds
      : [];
    const declinedIds = Array.isArray(preTask.matchingState.declinedRunnerIds)
      ? preTask.matchingState.declinedRunnerIds
      : [];

    const deadlineMs = toMillis(preTask.matchingState.responseDeadlineAt);
    const allOfferedDeclined =
      offeredIds.length > 0 && offeredIds.every((id) => declinedIds.includes(id));

    if (!allOfferedDeclined && deadlineMs !== null && nowMs < deadlineMs) {
      const remainingSeconds = Math.ceil((deadlineMs - nowMs) / 1000);
      throw new HttpsError(
        'failed-precondition',
        `Initial response window has not elapsed. Expansion allowed in ${remainingSeconds}s.`
      );
    }

    const nextRadius = config.expansionRadiusStages.find((stage) => stage > currentRadius);
    if (!nextRadius || nextRadius > config.maxExpansionRadius) {
      await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(taskRef);
        if (!snap.exists) return;
        const t = snap.data();
        if (t.assignedRunnerId || t.matchingState?.status === 'assigned') return;
        const ts = makeTimestamp(Timestamp, nowFn());
        transaction.update(taskRef, {
          'matchingState.status': 'ops_escalation_required',
          'matchingState.failureReason': `Maximum expansion radius (${config.maxExpansionRadius}km) reached without acceptance.`,
          updatedAt: ts,
        });
      });

      return {
        success: false,
        escalatedToOps: true,
        currentRadius,
        offersInitiated: 0,
        offeredRunnerIds: [],
        message: `Already at maximum expansion radius (${config.maxExpansionRadius}km). Escalating to operations.`,
      };
    }

    const pickupCoords = extractTaskPickupCoordinates(preTask);
    if (!pickupCoords) {
      throw new HttpsError('invalid-argument', 'Task pickup location coordinates required.');
    }

    const excludeIds = Array.from(new Set([...offeredIds, ...declinedIds]));
    const candidates = await findRunnersInRadius(
      pickupCoords.lat,
      pickupCoords.lng,
      nextRadius,
      preTask.cityHub,
      excludeIds,
      {
        nowMs,
        maxLocationAgeMinutes: config.maxLocationAgeMinutes,
        minRunnerRating: config.minRunnerRating,
      }
    );

    const remainingOfferBudget = Math.max(0, config.maxOfferAttempts - offeredIds.length);
    const limitedCandidates =
      remainingOfferBudget > 0 ? candidates.slice(0, remainingOfferBudget) : [];

    return db.runTransaction(async (transaction) => {
      const taskSnap = await transaction.get(taskRef);
      if (!taskSnap.exists) {
        throw new HttpsError('not-found', 'Task not found.');
      }
      const task = taskSnap.data();

      if (
        task.assignedRunnerId ||
        task.matchingState?.status === 'assigned' ||
        task.status !== 'request_received'
      ) {
        throw new HttpsError('failed-precondition', 'Task was assigned before radius expansion completed.');
      }

      const txCurrentRadius =
        typeof task.matchingState?.expandedRadius === 'number'
          ? task.matchingState.expandedRadius
          : config.initialRadiusKm;
      if (txCurrentRadius !== currentRadius) {
        throw new HttpsError('aborted', 'Radius was concurrently expanded by another request.');
      }

      const txNowMs = nowFn();
      const nowTs = makeTimestamp(Timestamp, txNowMs);
      const nextDeadlineTs = makeTimestamp(
        Timestamp,
        txNowMs + config.responseTimeoutSeconds * 1000
      );
      const nextExpansionTs = makeTimestamp(
        Timestamp,
        txNowMs + config.expansionDelaySeconds * 1000
      );

      const txOfferedSet = new Set(
        Array.isArray(task.matchingState?.offeredToRunnerIds)
          ? task.matchingState.offeredToRunnerIds
          : []
      );
      const txDeclinedSet = new Set(
        Array.isArray(task.matchingState?.declinedRunnerIds)
          ? task.matchingState.declinedRunnerIds
          : []
      );

      // Re-read candidates and offerEvents inside transaction for duplicate prevention & eligibility lock
      const candidateChecks = await Promise.all(
        limitedCandidates.map(async (candidate) => {
          if (txOfferedSet.has(candidate.runnerId) || txDeclinedSet.has(candidate.runnerId)) {
            return null;
          }
          const runnerRef = db.collection('users').doc(candidate.runnerId);
          const offerRef = taskRef.collection('offerEvents').doc(candidate.runnerId);
          const [runnerSnap, offerSnap] = await Promise.all([
            transaction.get(runnerRef),
            transaction.get(offerRef),
          ]);
          if (!runnerSnap.exists || offerSnap.exists) {
            return null;
          }
          const check = evaluateRunnerEligibility(candidate.runnerId, runnerSnap.data(), task.cityHub, {
            maxLocationAgeMinutes: config.maxLocationAgeMinutes,
            minRunnerRating: config.minRunnerRating,
            nowMs: txNowMs,
          });
          if (!check.eligible) {
            return null;
          }
          return { candidate, offerRef };
        })
      );

      const validOffers = candidateChecks.filter(Boolean);
      const newRunnerIds = validOffers.map((item) => item.candidate.runnerId);

      for (const { candidate, offerRef } of validOffers) {
        transaction.set(offerRef, {
          taskId,
          runnerId: candidate.runnerId,
          status: 'offered',
          offeredAt: nowTs,
          responseDeadlineAt: nextDeadlineTs,
          radius: nextRadius,
          runnerName: candidate.runnerName,
          distance: candidate.distance,
        });
      }

      const taskUpdate = {
        'matchingState.status': newRunnerIds.length > 0 ? 'offering_to_runners' : 'awaiting_expansion',
        'matchingState.responseDeadlineAt': nextDeadlineTs,
        'matchingState.expandedRadius': nextRadius,
        'matchingState.nextExpansionAt': nextExpansionTs,
        'matchingState.failureReason':
          newRunnerIds.length > 0 ? null : `No new eligible runners found in ${nextRadius}km radius`,
        updatedAt: nowTs,
      };

      if (newRunnerIds.length > 0) {
        taskUpdate['matchingState.offeredToRunnerIds'] = FieldValue.arrayUnion(...newRunnerIds);
      }

      transaction.update(taskRef, taskUpdate);

      return {
        success: newRunnerIds.length > 0,
        message:
          newRunnerIds.length > 0
            ? `Radius expanded to ${nextRadius}km. Offers sent to ${newRunnerIds.length} new runner(s).`
            : `Radius expanded to ${nextRadius}km, but no new eligible runners were found.`,
        newRadius: nextRadius,
        offersInitiated: newRunnerIds.length,
        offeredRunnerIds: newRunnerIds,
        responseDeadlineSeconds: config.responseTimeoutSeconds,
      };
    });
  }

  return {
    getMatchingConfig,
    isRunnerEligible,
    findRunnersInRadius,
    updateRunnerLocation,
    initiateRunnerMatching,
    acceptTaskOffer,
    declineTaskOffer,
    expandMatchingRadius,
  };
}

module.exports = {
  DEFAULT_MATCHING_CONFIG,
  isValidCoordinates,
  calculateDistanceKm,
  toMillis,
  mergeMatchingConfig,
  extractTaskPickupCoordinates,
  evaluateRunnerEligibility,
  sanitizeRunnerDisplayName,
  createRunnerMatchingEngine,
};
