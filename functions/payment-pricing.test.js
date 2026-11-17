const test = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateAuthoritativeServiceFare,
  taskFareMatchesAuthoritativeFare,
} = require('./payment-pricing');

test('server pricing matches the approved MWK task service fee and runner split', () => {
  const task = {
    category: 'pickup_delivery',
    travelDistanceRange: 'short_trip',
    urgency: 'standard',
  };
  const fare = calculateAuthoritativeServiceFare(task);

  // K5,000 base + K2,500 short trip + K0 standard = K7,500 total
  // 80/20 split: K6,000 runner / K1,500 TUMA (Approved 2026-11-16)
  assert.equal(fare.serviceFeeTotalMWK, 7500);
  assert.equal(fare.runnerEarningsMWK, 6000);
  assert.equal(fare.tumaCommissionMWK, 1500);
  assert.equal(fare.serviceFeeTotalMWK, fare.runnerEarningsMWK + fare.tumaCommissionMWK);
});

test('server pricing includes approved distance and urgency fees', () => {
  const fare = calculateAuthoritativeServiceFare({
    category: 'grocery_market',
    travelDistanceRange: 'medium_trip',
    urgency: 'express',
  });

  // K5,000 base + K4,000 medium trip + K2,500 express = K11,500 total
  // 80/20 split: K9,200 runner / K2,300 TUMA (Approved 2026-11-16)
  assert.equal(fare.serviceFeeTotalMWK, 11500);
  assert.equal(fare.runnerEarningsMWK, 9200);
  assert.equal(fare.tumaCommissionMWK, 2300);
});

test('server rejects task fares changed by the browser', () => {
  const fare = calculateAuthoritativeServiceFare({
    category: 'pickup_delivery',
    travelDistanceRange: 'short_trip',
    urgency: 'standard',
  });
  const task = {
    estimatedFareMWK: 100,
    fareBreakdown: {
      baseServiceFee: 5000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 100,
      runnerEstimatedEarningsMWK: 6000,
    },
  };

  assert.equal(taskFareMatchesAuthoritativeFare(task, fare), false);
});
