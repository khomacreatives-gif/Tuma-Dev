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

  assert.equal(fare.serviceFeeTotalMWK, 11500);
  assert.equal(fare.runnerEarningsMWK, 9250);
  assert.equal(fare.tumaCommissionMWK, 2250);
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
