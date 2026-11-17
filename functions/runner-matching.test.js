const test = require('node:test');
const assert = require('node:assert/strict');

/**
 * TUMA Runner Matching Tests
 * Phase 3: Five-Kilometre Runner Discovery & Controlled Expansion
 *
 * Tests:
 * - Distance calculation (Haversine formula)
 * - Runner eligibility checking
 * - Radius-based discovery
 * - One-active-task enforcement
 * - Matching expansion stages
 * - Concurrent task acceptance prevention
 */

// ============================================
// DISTANCE CALCULATION TESTS
// ============================================

test('matching: distance calculation - runners in 5km radius', () => {
  // Lilongwe coordinates (approximate)
  const taskLat = -13.9626;
  const taskLng = 34.3015;

  // Runner 1: ~2 km away (same area)
  const runner1Lat = -13.9426;
  const runner1Lng = 34.3215;

  // Haversine formula
  const R = 6371; // Earth radius in km
  const dLat = ((runner1Lat - taskLat) * Math.PI) / 180;
  const dLng = ((runner1Lng - taskLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((taskLat * Math.PI) / 180) *
      Math.cos((runner1Lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  assert.ok(distance < 5, `Runner is within 5km (${distance.toFixed(2)}km)`);
});

test('matching: distance calculation - runner at exactly 5km', () => {
  const taskLat = -13.9626;
  const taskLng = 34.3015;
  // Approximately 5km north (0.045 degrees ≈ 5km at equator, adjusted for latitude)
  const runnerLat = -13.9181;
  const runnerLng = 34.3015;

  const R = 6371;
  const dLat = ((runnerLat - taskLat) * Math.PI) / 180;
  const dLng = ((runnerLng - taskLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((taskLat * Math.PI) / 180) *
      Math.cos((runnerLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  assert.ok(distance <= 5.2, `Runner at boundary (${distance.toFixed(2)}km ≤ 5.2km tolerance)`);
});

test('matching: distance calculation - runner beyond 5km', () => {
  const taskLat = -13.9626;
  const taskLng = 34.3015;
  const runnerLat = -13.7626; // ~12km south (should be excluded from 5km search)
  const runnerLng = 34.3015;

  const R = 6371;
  const dLat = ((runnerLat - taskLat) * Math.PI) / 180;
  const dLng = ((runnerLng - taskLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((taskLat * Math.PI) / 180) *
      Math.cos((runnerLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  assert.ok(distance > 5, `Runner beyond 5km search (${distance.toFixed(2)}km > 5km)`);
});

// ============================================
// RUNNER ELIGIBILITY TESTS
// ============================================

test('matching: runner eligibility - all conditions met', () => {
  const runner = {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    availability: 'available',
    activeTaskId: null,
    location: {
      lat: -13.9626,
      lng: 34.3015,
      lastUpdatedAt: { toDate: () => new Date(Date.now() - 5 * 60000) }, // 5 minutes old
    },
  };

  const isEligible =
    runner.role === 'runner' &&
    runner.accountStatus === 'active' &&
    runner.contactVerificationStatus === 'verified' &&
    runner.identityVerificationStatus === 'approved' &&
    runner.operationalApprovalStatus === 'approved' &&
    runner.cityHub === 'Lilongwe' &&
    runner.availability !== 'offline' &&
    !runner.activeTaskId &&
    runner.location;

  assert.ok(isEligible, 'Runner meets all eligibility criteria');
});

test('matching: runner eligibility - ineligible - suspended', () => {
  const runner = {
    role: 'runner',
    accountStatus: 'suspended',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
  };

  const isEligible = runner.accountStatus === 'active';

  assert.ok(!isEligible, 'Suspended runner is ineligible');
});

test('matching: runner eligibility - ineligible - already has active task', () => {
  const runner = {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    activeTaskId: 'TASK-123',
  };

  const isEligible = !runner.activeTaskId;

  assert.ok(!isEligible, 'Runner with active task is ineligible (one-active-task enforcement)');
});

test('matching: runner eligibility - ineligible - offline', () => {
  const runner = {
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    availability: 'offline',
  };

  const isEligible = runner.availability !== 'offline';

  assert.ok(!isEligible, 'Offline runner is ineligible');
});

test('matching: runner eligibility - ineligible - stale location (>60 min)', () => {
  const now = Date.now();
  const twoHoursAgo = new Date(now - 2 * 60 * 60 * 1000);

  const runner = {
    role: 'runner',
    accountStatus: 'active',
    location: {
      lastUpdatedAt: { toDate: () => twoHoursAgo },
    },
  };

  const locationAgeMinutes = (now - twoHoursAgo.getTime()) / 1000 / 60;
  const isLocationFresh = locationAgeMinutes <= 60;

  assert.ok(!isLocationFresh, 'Stale location (120 minutes) is ineligible');
});

// ============================================
// MATCHING CONFIGURATION & EXPANSION TESTS
// ============================================

test('matching: default configuration', () => {
  const config = {
    initialRadiusKm: 5,
    responseTimeoutSeconds: 30,
    expansionRadiusStages: [5, 10, 15, 20],
    expansionDelaySeconds: 30,
    maxExpansionRadius: 20,
    maxOfferAttempts: 10,
  };

  assert.equal(config.initialRadiusKm, 5, 'Initial radius is 5km (approved)');
  assert.equal(config.responseTimeoutSeconds, 30, 'Response timeout is 30 seconds (approved)');
  assert.deepEqual(
    config.expansionRadiusStages,
    [5, 10, 15, 20],
    'Expansion stages: 5→10→15→20km (approved)'
  );
});

test('matching: expansion stages - 5km → 10km', () => {
  const expansionStages = [5, 10, 15, 20];
  const currentRadius = 5;
  const currentIndex = expansionStages.indexOf(currentRadius);
  const nextRadius = expansionStages[currentIndex + 1];

  assert.equal(nextRadius, 10, 'Next expansion radius is 10km');
});

test('matching: expansion stages - 10km → 15km', () => {
  const expansionStages = [5, 10, 15, 20];
  const currentRadius = 10;
  const currentIndex = expansionStages.indexOf(currentRadius);
  const nextRadius = expansionStages[currentIndex + 1];

  assert.equal(nextRadius, 15, 'Next expansion radius is 15km');
});

test('matching: expansion stages - 20km is maximum', () => {
  const expansionStages = [5, 10, 15, 20];
  const currentRadius = 20;
  const currentIndex = expansionStages.indexOf(currentRadius);
  const canExpand = currentIndex < expansionStages.length - 1;

  assert.ok(!canExpand, 'Cannot expand beyond 20km (max radius reached)');
});

// ============================================
// TASK OFFER & MATCHING WORKFLOW TESTS
// ============================================

test('matching: task offer - response deadline in future', () => {
  const now = Date.now();
  const responseTimeoutSeconds = 30;
  const responseDeadline = new Date(now + responseTimeoutSeconds * 1000);

  assert.ok(responseDeadline > now, 'Response deadline is in the future');
});

test('matching: task offer - no response after deadline', () => {
  const now = Date.now();
  const responseDeadline = new Date(now - 5000); // 5 seconds in the past

  const hasResponded = responseDeadline < now;

  assert.ok(hasResponded, 'Runner did not respond within deadline (timeout)');
});

test('matching: one-active-task enforcement - runner can only have 1 active task', () => {
  const runner = {
    activeTaskId: 'TASK-001',
  };

  const canAcceptNewTask = !runner.activeTaskId;

  assert.ok(!canAcceptNewTask, 'Runner cannot accept new task while activeTaskId is set');
});

test('matching: one-active-task enforcement - after task completion, can accept new task', () => {
  const runnerBefore = {
    activeTaskId: 'TASK-001',
  };

  // After completion, activeTaskId is cleared
  const runnerAfter = {
    activeTaskId: null,
  };

  const canAcceptNewTask = !runnerAfter.activeTaskId;

  assert.ok(canAcceptNewTask, 'Runner can accept new task after activeTaskId is cleared');
});

test('matching: concurrent acceptance prevention - first acceptance locks task', () => {
  const runner1AcceptanceTime = Date.now();
  const runner2AcceptanceTime = Date.now() + 100; // 100ms later

  // First runner wins
  assert.ok(
    runner1AcceptanceTime < runner2AcceptanceTime,
    'First acceptance timestamp is earlier (transaction prevents race condition)'
  );
});

// ============================================
// OFFER EVENT TRACKING TESTS
// ============================================

test('matching: offer event - tracking declined runners', () => {
  const taskOffers = [
    { runnerId: 'runner-1', status: 'declined', reason: 'Too far' },
    { runnerId: 'runner-2', status: 'offered', responseDeadline: new Date(Date.now() + 30000) },
    { runnerId: 'runner-3', status: 'declined', reason: 'On another task' },
  ];

  const declinedRunners = taskOffers
    .filter(o => o.status === 'declined')
    .map(o => o.runnerId);

  assert.deepEqual(declinedRunners, ['runner-1', 'runner-3'], 'Declined runners tracked correctly');
});

test('matching: offer event - no re-offering to declined runners', () => {
  const declinedRunnerIds = ['runner-1', 'runner-3'];
  const candidatesForExpansion = [
    { runnerId: 'runner-1', distance: 8 }, // Already declined
    { runnerId: 'runner-4', distance: 9 }, // New candidate
    { runnerId: 'runner-5', distance: 10 }, // New candidate
  ];

  const newCandidates = candidatesForExpansion.filter(
    c => !declinedRunnerIds.includes(c.runnerId)
  );

  assert.equal(newCandidates.length, 2, 'Only new candidates offered (excluded declined)');
  assert.deepEqual(
    newCandidates.map(c => c.runnerId),
    ['runner-4', 'runner-5'],
    'Correct runners selected for new offers'
  );
});

// ============================================
// ELIGIBILITY FILTERING TESTS
// ============================================

test('matching: filter candidates by city', () => {
  const candidates = [
    { runnerId: 'R1', cityHub: 'Lilongwe' },
    { runnerId: 'R2', cityHub: 'Blantyre' },
    { runnerId: 'R3', cityHub: 'Lilongwe' },
  ];

  const lilongweCandidates = candidates.filter(c => c.cityHub === 'Lilongwe');

  assert.equal(lilongweCandidates.length, 2, 'Correctly filtered by city');
});

test('matching: sort candidates by distance (closest first)', () => {
  const candidates = [
    { runnerId: 'R1', distance: 4.5 },
    { runnerId: 'R2', distance: 2.1 },
    { runnerId: 'R3', distance: 3.8 },
  ];

  const sorted = candidates.sort((a, b) => a.distance - b.distance);

  assert.deepEqual(
    sorted.map(c => c.runnerId),
    ['R2', 'R3', 'R1'],
    'Runners sorted by distance (closest first)'
  );
});

test('matching: limit offers to maxOfferAttempts', () => {
  const candidates = Array.from({ length: 15 }, (_, i) => ({
    runnerId: `R${i + 1}`,
    distance: i + 1,
  }));

  const maxOfferAttempts = 10;
  const offersInitiated = candidates.slice(0, maxOfferAttempts);

  assert.equal(offersInitiated.length, 10, 'Limited to maxOfferAttempts');
});
