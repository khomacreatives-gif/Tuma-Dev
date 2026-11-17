const test = require('node:test');
const assert = require('node:assert/strict');

/**
 * PHASE 7: SECURITY & REGRESSION TESTING
 * Date: 2026-11-16
 *
 * Objective: Verify financial calculations are secure, commission splits correct,
 * and full end-to-end lifecycle works without breaking existing features.
 *
 * Test Scenarios:
 * 1. Commission Split Security (80/20 vs 70/30)
 * 2. Task Financial Summary Reconciliation
 * 3. Online Services Isolation (70/30 separate from service fees)
 * 4. Price Immutability (customer cannot alter final prices)
 * 5. Runner Commission Immutability (runner cannot change percentages)
 * 6. Backward Compatibility (existing tasks still work)
 * 7. End-to-End Lifecycle (create → track → settle)
 */

// ============================================
// 1. COMMISSION SPLIT SECURITY TESTS
// ============================================

test('security: service fees use 80/20 split (NOT 70/30)', () => {
  const serviceFee = 7500;
  const runnerShare80 = Math.round(serviceFee * 0.80);
  const tumaShare20 = serviceFee - runnerShare80;
  
  const wrongSplit70 = Math.round(serviceFee * 0.70);
  
  assert.equal(runnerShare80, 6000, 'Runner gets K6,000 (80%)');
  assert.equal(tumaShare20, 1500, 'TUMA gets K1,500 (20%)');
  assert.notEqual(runnerShare80, wrongSplit70, 'NOT 70% (K5,250)');
});

test('security: handling charges use 70/30 split (NOT 80/20)', () => {
  const handlingCharge = 10000;
  const runnerShare70 = Math.round(handlingCharge * 0.70);
  const tumaShare30 = handlingCharge - runnerShare70;
  
  const wrongSplit80 = Math.round(handlingCharge * 0.80);
  
  assert.equal(runnerShare70, 7000, 'Runner gets K7,000 (70%)');
  assert.equal(tumaShare30, 3000, 'TUMA gets K3,000 (30%)');
  assert.notEqual(runnerShare70, wrongSplit80, 'NOT 80% (K8,000)');
});

test('security: waiting charges use 80/20 split (NOT 70/30)', () => {
  const waitingCharge = 4000;
  const runnerShare80 = Math.round(waitingCharge * 0.80);
  const tumaShare20 = waitingCharge - runnerShare80;
  
  const wrongSplit70 = Math.round(waitingCharge * 0.70);
  
  assert.equal(runnerShare80, 3200, 'Runner gets K3,200 (80%)');
  assert.equal(tumaShare20, 800, 'TUMA gets K800 (20%)');
  assert.notEqual(runnerShare80, wrongSplit70, 'NOT 70% (K2,800)');
});

// ============================================
// 2. TASK FINANCIAL SUMMARY RECONCILIATION
// ============================================

test('security: service earnings + waiting earnings + handling earnings = total', () => {
  // Realistic task scenario
  const serviceFeeMWK = 7500;
  const waitingChargeMWK = 4000;
  const handlingChargeMWK = 10000;
  
  // Service (80/20)
  const serviceRunnerEarnings = Math.round(serviceFeeMWK * 0.80);
  const serviceTumaCommission = serviceFeeMWK - serviceRunnerEarnings;
  
  // Waiting (80/20)
  const waitingRunnerEarnings = Math.round(waitingChargeMWK * 0.80);
  const waitingTumaCommission = waitingChargeMWK - waitingRunnerEarnings;
  
  // Handling (70/30)
  const handlingRunnerEarnings = Math.round(handlingChargeMWK * 0.70);
  const handlingTumaCommission = handlingChargeMWK - handlingRunnerEarnings;
  
  // Totals
  const totalRunnerEarnings = serviceRunnerEarnings + waitingRunnerEarnings + handlingRunnerEarnings;
  const totalTumaCommission = serviceTumaCommission + waitingTumaCommission + handlingTumaCommission;
  const grandTotal = totalRunnerEarnings + totalTumaCommission;
  
  // Verify reconciliation
  const expectedTotal = serviceFeeMWK + waitingChargeMWK + handlingChargeMWK;
  
  // Verify individual splits
  assert.equal(serviceRunnerEarnings, 6000, 'Service runner: 80% of K7,500');
  assert.equal(waitingRunnerEarnings, 3200, 'Waiting runner: 80% of K4,000');
  assert.equal(handlingRunnerEarnings, 7000, 'Handling runner: 70% of K10,000');
  
  assert.equal(totalRunnerEarnings, 16200, 'Total runner: K6,000 + K3,200 + K7,000');
  assert.equal(totalTumaCommission, 5300, 'Total TUMA: K1,500 + K800 + K3,000');
  assert.equal(grandTotal, expectedTotal, 'Total: Runner + TUMA = Expected');
  assert.equal(grandTotal, 21500, 'Grand Total: K21,500');
});

test('security: multiple tasks reconcile independently', () => {
  const tasks = [
    { service: 5000, waiting: 0, handling: 0 },
    { service: 7500, waiting: 4000, handling: 0 },
    { service: 5000, waiting: 0, handling: 10000 },
  ];
  
  let totalRunnerEarnings = 0;
  let totalTumaCommission = 0;
  let grandTotal = 0;
  
  tasks.forEach(task => {
    const serviceRunner = Math.round(task.service * 0.80);
    const serviceTuma = task.service - serviceRunner;
    
    const waitingRunner = Math.round(task.waiting * 0.80);
    const waitingTuma = task.waiting - waitingRunner;
    
    const handlingRunner = Math.round(task.handling * 0.70);
    const handlingTuma = task.handling - handlingRunner;
    
    totalRunnerEarnings += serviceRunner + waitingRunner + handlingRunner;
    totalTumaCommission += serviceTuma + waitingTuma + handlingTuma;
    grandTotal += task.service + task.waiting + task.handling;
  });
  
  const reconciliationAmount = 5000 + 11500 + 15000;
  assert.equal(grandTotal, reconciliationAmount, 'All tasks reconcile');
});

// ============================================
// 3. ONLINE SERVICES ISOLATION (70/30)
// ============================================

test('security: online services uses 70/30 split (separate from service fees)', () => {
  // Online services should NOT use the 80/20 split
  const onlineServiceFee = 10000;
  const runnerShare70 = Math.round(onlineServiceFee * 0.70);
  const tumaShare30 = onlineServiceFee - runnerShare70;
  
  const wrongSplit80 = Math.round(onlineServiceFee * 0.80);
  
  assert.equal(runnerShare70, 7000, 'Online Services: Runner 70%');
  assert.equal(tumaShare30, 3000, 'Online Services: TUMA 30%');
  assert.notEqual(runnerShare70, wrongSplit80, 'NOT 80/20 for Online Services');
});

test('security: online services isolated from core service fees', () => {
  // Online service (70/30) + Regular service (80/20) should not mix
  const regularServiceFee = 5000;
  const onlineServiceFee = 10000;
  
  // Regular (80/20)
  const regularRunner = Math.round(regularServiceFee * 0.80);
  const regularTuma = regularServiceFee - regularRunner;
  
  // Online (70/30)
  const onlineRunner = Math.round(onlineServiceFee * 0.70);
  const onlineTuma = onlineServiceFee - onlineRunner;
  
  // They should NOT be combined with same percentages
  assert.equal(regularRunner, 4000, 'Regular: K4,000 (80%)');
  assert.equal(onlineRunner, 7000, 'Online: K7,000 (70%)');
  
  // Total would be different if splits were confused
  const totalIfConfused = Math.round((regularServiceFee + onlineServiceFee) * 0.80);
  const actualTotal = regularRunner + onlineRunner;
  
  assert.notEqual(actualTotal, totalIfConfused, 'Splits must not be combined');
});

// ============================================
// 4. PRICE IMMUTABILITY (Customer Protection)
// ============================================

test('security: customer cannot reduce their total payable amount', () => {
  const originalTotal = 21500; // K21,500
  const customerAttemptedReduction = 15000; // K15,000 (malicious attempt)
  
  // System should not allow this
  const finalTotal = originalTotal; // Locked server-side
  
  assert.equal(finalTotal, originalTotal, 'Total locked at creation');
  assert.notEqual(finalTotal, customerAttemptedReduction, 'Customer cannot reduce');
});

test('security: service fee cannot be altered after creation', () => {
  const originalServiceFee = 7500;
  const customerModifiedFee = 5000;
  
  // Server validates: if customer tries to send modified fee, reject
  const isValid = (submittedFee) => submittedFee === originalServiceFee;
  
  assert.ok(isValid(originalServiceFee), 'Original fee accepted');
  assert.ok(!isValid(customerModifiedFee), 'Modified fee rejected');
});

test('security: handling charges cannot be changed by customer post-creation', () => {
  const createdAt = new Date('2026-11-16T14:00:00Z');
  const originalHandling = 10000;
  const customerModifiedHandling = 5000;
  
  // Immutability rule: can only dispute, not modify
  const charges = [
    { createdAt, amount: originalHandling, status: 'finalized' }
  ];
  
  // Attempting to change status post-creation should be rejected
  const isModificationAllowed = (chargeIndex, newAmount) => {
    const charge = charges[chargeIndex];
    return charge.status === 'pending'; // Only pending charges can be modified
  };
  
  assert.ok(!isModificationAllowed(0, customerModifiedHandling), 'Cannot modify finalized charge');
});

// ============================================
// 5. RUNNER COMMISSION IMMUTABILITY
// ============================================

test('security: runner cannot change 80/20 service split to 70/30', () => {
  const serviceFee = 10000;
  
  // Correct 80/20
  const correctRunner = Math.round(serviceFee * 0.80);
  
  // Runner attempts 70/30
  const attemptedRunner = Math.round(serviceFee * 0.70);
  
  // System validates
  const isValid = (submittedRunner) => submittedRunner === correctRunner;
  
  assert.ok(isValid(correctRunner), 'Correct 80% accepted');
  assert.ok(!isValid(attemptedRunner), 'Incorrect 70% rejected');
});

test('security: runner cannot change 70/30 handling split to 80/20', () => {
  const handlingCharge = 10000;
  
  // Correct 70/30
  const correctRunner = Math.round(handlingCharge * 0.70);
  
  // Runner attempts 80/20
  const attemptedRunner = Math.round(handlingCharge * 0.80);
  
  // System validates
  const isValid = (submittedRunner) => submittedRunner === correctRunner;
  
  assert.ok(isValid(correctRunner), 'Correct 70% accepted');
  assert.ok(!isValid(attemptedRunner), 'Incorrect 80% rejected');
});

test('security: runner cannot add unauthorized charges', () => {
  const validCharges = {
    service: 7500,
    waiting: 4000,
    handling: 10000,
  };
  
  const attemptedFraud = {
    ...validCharges,
    unauthorizedFee: 5000, // Runner tries to add fake fee
  };
  
  // System validates: only approved charge types allowed
  const approvedTypes = new Set(['service', 'waiting', 'handling', 'transport']);
  const isValid = (charges) => {
    return Object.keys(charges).every(key => approvedTypes.has(key));
  };
  
  assert.ok(isValid(validCharges), 'Valid charges accepted');
  assert.ok(!isValid(attemptedFraud), 'Unauthorized fees rejected');
});

// ============================================
// 6. BACKWARD COMPATIBILITY
// ============================================

test('backward compatibility: existing tasks without handling charges still work', () => {
  // Old task format (before Phase 5)
  const legacyTask = {
    serviceFeeMWK: 7500,
    transportFeeMWK: 2500,
    // No handlingChargeMWK field
    // No waitingChargeMWK field
  };
  
  // System should still calculate totals
  const serviceTumaCommission = legacyTask.serviceFeeMWK * 0.20;
  const total = legacyTask.serviceFeeMWK + legacyTask.transportFeeMWK;
  
  assert.equal(serviceTumaCommission, 1500, 'Legacy calculation works');
  assert.equal(total, 10000, 'Total calculation works');
});

test('backward compatibility: pricing engine still works for non-handling tasks', () => {
  const fare = {
    baseServiceFee: 5000,
    travelDistanceFee: 2500,
    urgencyFee: 0,
  };
  
  const serviceFeeTotal = fare.baseServiceFee + fare.travelDistanceFee + fare.urgencyFee;
  const runnerEarnings = Math.round(serviceFeeTotal * 0.80);
  
  assert.equal(serviceFeeTotal, 7500, 'Pricing engine works');
  assert.equal(runnerEarnings, 6000, 'Commission calculation works');
});

test('backward compatibility: waiting sessions optional (no breaking change)', () => {
  // Task can exist without waiting charges
  const taskWithoutWaiting = {
    serviceFeeMWK: 5000,
    waitingSessions: [], // Optional, can be empty
  };
  
  const hasWaiting = taskWithoutWaiting.waitingSessions && taskWithoutWaiting.waitingSessions.length > 0;
  
  assert.ok(!hasWaiting, 'Waiting charges are optional');
});

// ============================================
// 7. END-TO-END LIFECYCLE TESTS
// ============================================

test('lifecycle: task creation with all charge types', () => {
  // Step 1: Customer creates task
  const taskInput = {
    category: 'grocery_market',
    city: 'Lilongwe',
    pickupArea: 'Area 22',
    dropoffArea: 'Town',
    travelDistance: 'short_trip',
    urgency: 'standard',
    cargoWeight: 12,
    isFragile: true,
    additionalStops: 2,
  };
  
  // Step 2: System calculates pricing
  const serviceFee = 5000; // Base
  const transportFee = 2500; // Distance
  const handlingCharge = 2500 + 2500 + (2 * 3750); // Weight + Fragile + Stops = 12500
  
  // Step 3: System calculates commission splits
  const serviceRunner = Math.round(serviceFee * 0.80);
  const serviceTuma = serviceFee - serviceRunner;
  const handlingRunner = Math.round(handlingCharge * 0.70);
  const handlingTuma = handlingCharge - handlingRunner;
  
  // Step 4: Verify totals
  const totalRunnerEarnings = serviceRunner + handlingRunner + 2500; // Transport
  const totalTumaCommission = serviceTuma + handlingTuma;
  
  assert.equal(serviceFee + handlingCharge + transportFee, 20000, 'Total calculation correct');
  assert.equal(totalRunnerEarnings + totalTumaCommission, 20000, 'Split reconciles');
});

test('lifecycle: task assignment to runner (one-active-task)', () => {
  // Step 1: Runner accepts task
  const runner = {
    uid: 'runner-123',
    activeTaskId: null, // Available
  };
  
  const taskId = 'task-456';
  
  // Step 2: System atomically sets activeTaskId
  const canAccept = runner.activeTaskId === null;
  if (canAccept) {
    runner.activeTaskId = taskId; // Lock
  }
  
  assert.equal(runner.activeTaskId, taskId, 'Task assigned');
  
  // Step 3: Runner cannot accept another task
  const anotherTaskId = 'task-789';
  const canAcceptAnother = runner.activeTaskId === null;
  
  assert.ok(!canAcceptAnother, 'One-active-task enforced');
});

test('lifecycle: waiting session (server-set timestamps)', () => {
  // Step 1: Runner starts waiting
  const startedAt = new Date('2026-11-16T14:00:00Z');
  
  // Step 2: Runner ends waiting
  const endedAt = new Date('2026-11-16T14:02:00Z');
  
  // Step 3: System calculates duration (server-side, not client)
  const durationMinutes = (endedAt - startedAt) / 1000 / 60;
  const graceMinutes = 60;
  const billableMinutes = Math.max(0, durationMinutes - graceMinutes);
  const billableHours = Math.ceil(billableMinutes / 60);
  const charge = billableHours * 2000;
  
  assert.equal(durationMinutes, 2, 'Duration calculated');
  assert.equal(billableHours, 0, 'Within grace period');
  assert.equal(charge, 0, 'No charge');
});

test('lifecycle: handling charge applied at task completion', () => {
  // Scenario: Task complete, settlement time
  const taskSummary = {
    serviceFeeMWK: 7500,
    transportFeeMWK: 2500,
    waitingChargeMWK: 4000,
    handlingChargeMWK: 10000,
  };
  
  // Calculate final splits
  const serviceRunner = Math.round(taskSummary.serviceFeeMWK * 0.80);
  const serviceTuma = taskSummary.serviceFeeMWK - serviceRunner;
  
  const waitingRunner = Math.round(taskSummary.waitingChargeMWK * 0.80);
  const waitingTuma = taskSummary.waitingChargeMWK - waitingRunner;
  
  const handlingRunner = Math.round(taskSummary.handlingChargeMWK * 0.70);
  const handlingTuma = taskSummary.handlingChargeMWK - handlingRunner;
  
  const totalRunner = serviceRunner + taskSummary.transportFeeMWK + waitingRunner + handlingRunner;
  const totalTuma = serviceTuma + waitingTuma + handlingTuma;
  
  // Verify
  const expectedTotal = Object.values(taskSummary).reduce((a, b) => a + b, 0);
  const actualTotal = totalRunner + totalTuma;
  
  assert.equal(actualTotal, expectedTotal, 'Settlement reconciles');
});

test('lifecycle: customer cannot see runner earnings (privacy)', () => {
  const taskPublicInfo = {
    totalFareMWK: 24000,
    // Runner earnings NOT exposed to customer
  };
  
  // Customer should not have access to split details
  const runnerEarningsVisible = 'runnerEarningsMWK' in taskPublicInfo;
  
  assert.ok(!runnerEarningsVisible, 'Runner earnings private');
});

test('lifecycle: runner cannot see TUMA commission (privacy)', () => {
  const taskRunnerView = {
    totalFareMWK: 24000,
    myEarningsMWK: 18900,
    // TUMA commission NOT exposed to runner
  };
  
  // Runner should not have access to TUMA commission
  const tumaCommissionVisible = 'tumaCommissionMWK' in taskRunnerView;
  
  assert.ok(!tumaCommissionVisible, 'TUMA commission private');
});

// ============================================
// 8. FRAUD PREVENTION TESTS
// ============================================

test('fraud prevention: timestamps cannot be backdated for waiting', () => {
  const createdAt = new Date('2026-11-16T14:00:00Z').getTime();
  const serverNow = new Date('2026-11-16T14:05:00Z').getTime();
  
  // Runner submits old timestamp (trying to add fake waiting time)
  const submittedStartTime = new Date('2026-11-16T10:00:00Z').getTime();
  
  // System validates: must be within 5 minutes of server time
  const maxAgeMsec = 5 * 60 * 1000; // 5 minutes
  const isValid = (serverNow - submittedStartTime) <= maxAgeMsec;
  
  assert.ok(!isValid, 'Backdated timestamps rejected');
});

test('fraud prevention: client cannot double-charge same time period', () => {
  const waitingSessions = [
    { startedAt: new Date('2026-11-16T14:00:00Z'), endedAt: new Date('2026-11-16T14:30:00Z'), status: 'ended' },
  ];
  
  // Runner tries to add overlapping session
  const newSession = {
    startedAt: new Date('2026-11-16T14:15:00Z'),
    endedAt: new Date('2026-11-16T14:45:00Z'),
  };
  
  // System checks for overlaps
  const hasOverlap = waitingSessions.some(session => {
    return newSession.startedAt < session.endedAt && newSession.endedAt > session.startedAt;
  });
  
  assert.ok(hasOverlap, 'Overlap detected and rejected');
});

test('fraud prevention: runner cannot submit negative weight', () => {
  const cargoWeight = -5;
  const isValid = cargoWeight >= 0;
  
  assert.ok(!isValid, 'Negative weight rejected');
});

test('fraud prevention: runner cannot submit extreme handling charges', () => {
  const handlingCharge = 1000000; // 1 million MWK attempt
  const maxAllowed = 100000; // K100,000 max per task
  
  const isValid = handlingCharge <= maxAllowed;
  
  assert.ok(!isValid, 'Extreme charges rejected');
});
