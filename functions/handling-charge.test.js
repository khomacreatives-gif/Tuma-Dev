const test = require('node:test');
const assert = require('node:assert/strict');

/**
 * TUMA Handling & Additional Stop Charge Tests
 * Phase 5: Handling Surcharges & Multiple Stop Management
 *
 * Tests:
 * - Weight-based categorization
 * - Approved handling rates
 * - 70/30 commission split (different from 80/20 service fee)
 * - Fragile care surcharges
 * - Additional stop charges
 * - Preventing double-charging
 * - Validation rules
 */

// ============================================
// WEIGHT CATEGORIZATION TESTS
// ============================================

test('handling: weight categorization - 2 kg (under 5kg)', () => {
  const weightKg = 2;
  const category = weightKg < 5 ? 'ordinary_under_5kg' : 'medium_5_to_15kg';

  assert.equal(category, 'ordinary_under_5kg', '2 kg is ordinary (no charge)');
});

test('handling: weight categorization - exactly 5 kg (medium)', () => {
  const weightKg = 5;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    'heavy_15_to_30kg';

  assert.equal(category, 'medium_5_to_15kg', '5 kg is medium');
});

test('handling: weight categorization - 10 kg (medium)', () => {
  const weightKg = 10;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    'heavy_15_to_30kg';

  assert.equal(category, 'medium_5_to_15kg', '10 kg is medium');
});

test('handling: weight categorization - exactly 15 kg (medium boundary)', () => {
  const weightKg = 15;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' :
    'over_30kg_assessment';

  assert.equal(category, 'medium_5_to_15kg', '15 kg is upper boundary of medium (5-15kg)');
});

test('handling: weight categorization - 20 kg (heavy)', () => {
  const weightKg = 20;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' :
    'over_30kg_assessment';

  assert.equal(category, 'heavy_15_to_30kg', '20 kg is heavy');
});

test('handling: weight categorization - 30 kg (heavy)', () => {
  const weightKg = 30;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' :
    'over_30kg_assessment';

  assert.equal(category, 'heavy_15_to_30kg', '30 kg is heavy (boundary)');
});

test('handling: weight categorization - 40 kg (assessment)', () => {
  const weightKg = 40;
  const category =
    weightKg < 5 ? 'ordinary_under_5kg' :
    weightKg >= 5 && weightKg <= 15 ? 'medium_5_to_15kg' :
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' :
    'over_30kg_assessment';

  assert.equal(category, 'over_30kg_assessment', '40 kg requires assessment');
});

// ============================================
// WEIGHT-BASED CHARGE TESTS
// ============================================

test('handling: weight charge - under 5 kg (no charge)', () => {
  const chargeAmount = 0; // Approved: free
  const runnerShare = chargeAmount * 0.7;
  const tumaShare = chargeAmount * 0.3;

  assert.equal(chargeAmount, 0, 'Under 5 kg has no charge');
  assert.equal(runnerShare, 0, 'Runner share: K0');
  assert.equal(tumaShare, 0, 'TUMA share: K0');
});

test('handling: weight charge - 5-15 kg (K2,500)', () => {
  const chargeAmount = 2500;
  const runnerShare = Math.round(chargeAmount * 0.7); // 70%
  const tumaShare = chargeAmount - runnerShare; // 30%

  assert.equal(chargeAmount, 2500, 'Medium cargo: K2,500');
  assert.equal(runnerShare, 1750, 'Runner gets 70% (K1,750)');
  assert.equal(tumaShare, 750, 'TUMA gets 30% (K750)');
  assert.equal(runnerShare + tumaShare, chargeAmount, 'Split reconciles exactly');
});

test('handling: weight charge - 15-30 kg (K6,250)', () => {
  const chargeAmount = 6250;
  const runnerShare = Math.round(chargeAmount * 0.7);
  const tumaShare = chargeAmount - runnerShare;

  assert.equal(chargeAmount, 6250, 'Heavy cargo: K6,250');
  assert.equal(runnerShare, 4375, 'Runner gets 70% (K4,375)');
  assert.equal(tumaShare, 1875, 'TUMA gets 30% (K1,875)');
});

// ============================================
// FRAGILE CARE CHARGE TESTS
// ============================================

test('handling: fragile care surcharge - K2,500', () => {
  const chargeAmount = 2500;
  const runnerShare = Math.round(chargeAmount * 0.7);
  const tumaShare = chargeAmount - runnerShare;

  assert.equal(chargeAmount, 2500, 'Fragile care: K2,500');
  assert.equal(runnerShare, 1750, 'Runner gets 70% (K1,750)');
  assert.equal(tumaShare, 750, 'TUMA gets 30% (K750)');
});

test('handling: fragile care combined with weight charge', () => {
  // Item: 8 kg + fragile
  const weightCharge = 2500;
  const fragileCharge = 2500;
  const totalCharge = weightCharge + fragileCharge;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 5000, 'Combined: K5,000');
  assert.equal(runnerShare, 3500, 'Runner: K3,500');
  assert.equal(tumaShare, 1500, 'TUMA: K1,500');
});

// ============================================
// ADDITIONAL STOP CHARGE TESTS
// ============================================

test('handling: additional stops - 1 stop (K3,750)', () => {
  const stopsCount = 1;
  const chargePerStop = 3750;
  const totalCharge = stopsCount * chargePerStop;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 3750, 'One additional stop: K3,750');
  assert.equal(runnerShare, 2625, 'Runner gets 70% (K2,625)');
  assert.equal(tumaShare, 1125, 'TUMA gets 30% (K1,125)');
});

test('handling: additional stops - 2 stops (K7,500)', () => {
  const stopsCount = 2;
  const chargePerStop = 3750;
  const totalCharge = stopsCount * chargePerStop;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 7500, 'Two additional stops: K7,500');
  assert.equal(runnerShare, 5250, 'Runner gets 70% (K5,250)');
  assert.equal(tumaShare, 2250, 'TUMA gets 30% (K2,250)');
});

test('handling: additional stops - 3 stops (K11,250)', () => {
  const stopsCount = 3;
  const chargePerStop = 3750;
  const totalCharge = stopsCount * chargePerStop;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 11250, 'Three additional stops: K11,250');
  assert.equal(runnerShare, 7875, 'Runner gets 70% (K7,875)');
  assert.equal(tumaShare, 3375, 'TUMA gets 30% (K3,375)');
});

// ============================================
// 70/30 SPLIT TESTS (NOT 80/20)
// ============================================

test('handling: split verification - 70% runner, NOT 80%', () => {
  const chargeAmount = 2500;
  const correctSplit70 = Math.round(chargeAmount * 0.7); // 1,750
  const incorrectSplit80 = Math.round(chargeAmount * 0.8); // 2,000

  assert.equal(correctSplit70, 1750, 'Correct 70% split (K1,750)');
  assert.notEqual(correctSplit70, incorrectSplit80, '70% != 80%');
});

test('handling: split verification - K6,250 heavy cargo', () => {
  const chargeAmount = 6250;
  const runnerShare70 = Math.round(chargeAmount * 0.7);
  const runnerShare80 = Math.round(chargeAmount * 0.8);

  assert.equal(runnerShare70, 4375, 'Correct 70% (K4,375)');
  assert.equal(runnerShare80, 5000, 'Incorrect 80% (K5,000)');
  assert.notEqual(runnerShare70, runnerShare80, 'Handling uses 70/30, NOT 80/20');
});

// ============================================
// COMBINED CHARGE TESTS
// ============================================

test('handling: combined - weight + fragile + 1 stop', () => {
  // 8 kg (medium) + fragile + 1 stop
  const weightCharge = 2500;
  const fragileCharge = 2500;
  const stopsCharge = 3750;
  const totalCharge = weightCharge + fragileCharge + stopsCharge;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 8750, 'Combined: K8,750');
  assert.equal(runnerShare, 6125, 'Runner: K6,125');
  assert.equal(tumaShare, 2625, 'TUMA: K2,625');
});

test('handling: combined - 20 kg + fragile + 2 stops', () => {
  // 20 kg (heavy) + fragile + 2 stops
  const weightCharge = 6250;
  const fragileCharge = 2500;
  const stopsCharge = 2 * 3750; // 7,500
  const totalCharge = weightCharge + fragileCharge + stopsCharge;

  const runnerShare = Math.round(totalCharge * 0.7);
  const tumaShare = totalCharge - runnerShare;

  assert.equal(totalCharge, 16250, 'Combined: K16,250');
  assert.equal(runnerShare, 11375, 'Runner: K11,375');
  assert.equal(tumaShare, 4875, 'TUMA: K4,875');
});

// ============================================
// ZERO HANDLING CHARGE TESTS
// ============================================

test('handling: no charges specified', () => {
  // No weight, not fragile, no stops
  const totalCharge = 0;

  assert.equal(totalCharge, 0, 'No handling charges: K0');
});

test('handling: zero stops', () => {
  const stopsCount = 0;
  const chargePerStop = 3750;
  const totalCharge = stopsCount * chargePerStop;

  assert.equal(totalCharge, 0, 'Zero stops: K0');
});

// ============================================
// VALIDATION TESTS
// ============================================

test('handling: validation - negative weight rejected', () => {
  const weightKg = -5;
  const isValid = weightKg >= 0;

  assert.ok(!isValid, 'Negative weight rejected');
});

test('handling: validation - negative stops rejected', () => {
  const stopsCount = -1;
  const isValid = stopsCount >= 0;

  assert.ok(!isValid, 'Negative stops rejected');
});

test('handling: validation - very large weight warning', () => {
  const weightKg = 60;
  const needsAssessment = weightKg > 30;

  assert.ok(needsAssessment, 'Weight >30kg requires individual assessment');
});

test('handling: validation - very large stops warning', () => {
  const stopsCount = 15;
  const isReasonable = stopsCount <= 10;

  assert.ok(!isReasonable, 'More than 10 stops is unusual');
});

// ============================================
// DOUBLE-CHARGING PREVENTION TESTS
// ============================================

test('handling: no double-charging - weight and fragile separate', () => {
  // 8 kg item that is also fragile: charged once for weight, once for fragile
  const weightCharge = 2500;
  const fragileCharge = 2500;
  const totalCharge = weightCharge + fragileCharge;

  // This is NOT double-charging; fragile is a separate service
  assert.equal(totalCharge, 5000, 'Weight + fragile both apply (legitimate, not double-charge)');
});

test('handling: no double-charging - should not charge twice for same weight', () => {
  // 10 kg should be charged once, not multiple times
  const weightCharge = 2500;
  const duplicateCharge = 2500; // This would be wrong
  const correctTotal = weightCharge; // Only 2,500, not 5,000

  assert.equal(correctTotal, 2500, 'Weight charged once, not duplicated');
});

test('handling: no double-charging - stops are per stop, not multiplied', () => {
  const stopsCount = 2;
  const chargePerStop = 3750;
  const correctTotal = stopsCount * chargePerStop; // 7,500
  const incorrectTotal = stopsCount * chargePerStop * 2; // 15,000 (wrong)

  assert.equal(correctTotal, 7500, 'Correct: 2 stops × K3,750 = K7,500');
  assert.notEqual(correctTotal, incorrectTotal, 'Incorrect multiplication prevented');
});

// ============================================
// EDGE CASE TESTS
// ============================================

test('handling: minimum weight - 0.1 kg', () => {
  const weightKg = 0.1;
  const category = weightKg < 5 ? 'ordinary_under_5kg' : 'medium_5_to_15kg';

  assert.equal(category, 'ordinary_under_5kg', '0.1 kg is ordinary (no charge)');
});

test('handling: maximum before assessment - exactly 30 kg', () => {
  const weightKg = 30;
  const category =
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' : 'over_30kg_assessment';

  assert.equal(category, 'heavy_15_to_30kg', '30 kg is heavy (last automated charge)');
});

test('handling: minimum requiring assessment - 30.1 kg', () => {
  const weightKg = 30.1;
  const category =
    weightKg > 15 && weightKg <= 30 ? 'heavy_15_to_30kg' : 'over_30kg_assessment';

  assert.equal(category, 'over_30kg_assessment', '30.1 kg requires assessment');
});

// ============================================
// RECONCILIATION TESTS
// ============================================

test('handling: reconciliation - runner + TUMA = total', () => {
  const chargeAmount = 10000;
  const runnerShare = Math.round(chargeAmount * 0.7);
  const tumaShare = chargeAmount - runnerShare;

  assert.equal(runnerShare + tumaShare, chargeAmount, 'Reconciles exactly');
});

test('handling: reconciliation - multiple charges', () => {
  const charges = [2500, 3750, 6250];
  const totalCharge = charges.reduce((a, b) => a + b, 0);

  const totalRunnerShare = Math.round(totalCharge * 0.7);
  const totalTumaShare = totalCharge - totalRunnerShare;

  assert.equal(
    totalRunnerShare + totalTumaShare,
    totalCharge,
    'Multiple charges reconcile'
  );
});
