const DISTANCE_FEES_MWK = {
  same_area: 1500,
  short_trip: 2500,
  medium_trip: 4000,
  longer_trip: 6500,
  not_sure: 2500,
};

const URGENCY_FEES_MWK = {
  standard: 0,
  scheduled: 0,
  same_day: 1000,
  express: 2500,
};

const TASK_CATEGORIES = new Set([
  'grocery_market',
  'pickup_delivery',
  'pharmacy_medical',
  'document_courier',
  'queue_standing',
  'personal_errand',
  'custom_task',
  'hardware_supplies',
  'custom_errand',
]);

function calculateAuthoritativeServiceFare(task) {
  if (!task || !TASK_CATEGORIES.has(task.category)) {
    throw new Error('Unsupported task category for PayChangu service-fee checkout.');
  }

  const distanceFee = DISTANCE_FEES_MWK[task.travelDistanceRange];
  if (distanceFee === undefined) {
    throw new Error('Unsupported travel-distance range for PayChangu service-fee checkout.');
  }

  const urgencyFee = URGENCY_FEES_MWK[task.urgency];
  if (urgencyFee === undefined) {
    throw new Error('Unsupported task urgency for PayChangu service-fee checkout.');
  }

  const baseServiceFee = 5000;
  const serviceFeeTotal = baseServiceFee + distanceFee + urgencyFee;
  // Approved 2026-11-16: 80% runner / 20% TUMA split (commissionable revenue)
  const runnerEarnings = Math.round(serviceFeeTotal * 0.80);

  return {
    baseServiceFeeMWK: baseServiceFee,
    travelDistanceFeeMWK: distanceFee,
    urgencyFeeMWK: urgencyFee,
    complexityAdjustmentFeeMWK: 0,
    serviceFeeTotalMWK: serviceFeeTotal,
    runnerEarningsMWK: runnerEarnings,
    tumaCommissionMWK: serviceFeeTotal - runnerEarnings,
  };
}

function taskFareMatchesAuthoritativeFare(task, fare) {
  const breakdown = task?.fareBreakdown;
  return Number.isSafeInteger(task?.estimatedFareMWK) &&
    task.estimatedFareMWK === fare.serviceFeeTotalMWK &&
    breakdown !== null &&
    typeof breakdown === 'object' &&
    breakdown.baseServiceFee === fare.baseServiceFeeMWK &&
    breakdown.travelDistanceFee === fare.travelDistanceFeeMWK &&
    breakdown.urgencyFee === fare.urgencyFeeMWK &&
    (breakdown.complexityAdjustmentFee ?? 0) === fare.complexityAdjustmentFeeMWK &&
    breakdown.serviceFeeTotal === fare.serviceFeeTotalMWK &&
    breakdown.runnerEstimatedEarningsMWK === fare.runnerEarningsMWK;
}

module.exports = {
  calculateAuthoritativeServiceFare,
  taskFareMatchesAuthoritativeFare,
};
