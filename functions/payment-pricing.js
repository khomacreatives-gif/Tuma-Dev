/**
 * TUMA Authoritative Cloud Functions Pricing & Transport Engine
 * Enforces minimum K5,000 base service fee and 80/20 runner/TUMA split.
 */

const LILONGWE_ZONE_TARIFFS = {
  'Area 22_Lilongwe Town': {
    'public_transport': 2000,
    'boda_boda': 5000,
  },
  'Area 25_Lilongwe Town': {
    'public_transport': 5000,
    'boda_boda': 15000,
  },
};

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

function getOriginDestinationTariff(origin, destination, transportMode = 'public_transport') {
  if (!origin || !destination) return null;
  const key = `${origin.trim()}_${destination.trim()}`;
  const tariff = LILONGWE_ZONE_TARIFFS[key];
  if (!tariff) return null;
  return tariff[transportMode] !== undefined ? tariff[transportMode] : tariff['public_transport'];
}

function calculateAuthoritativeServiceFare(task) {
  if (!task || !TASK_CATEGORIES.has(task.category)) {
    throw new Error('Unsupported task category for authoritative pricing.');
  }

  let transportFee = 0;
  const origin = task.pickup?.area;
  const destination = task.destination?.area;
  const transportMode = task.transportMode || 'public_transport';

  const tariffFare = getOriginDestinationTariff(origin, destination, transportMode);
  if (tariffFare !== null) {
    transportFee = tariffFare;
  } else {
    transportFee = DISTANCE_FEES_MWK[task.travelDistanceRange] !== undefined 
      ? DISTANCE_FEES_MWK[task.travelDistanceRange] 
      : 2500;
  }

  const urgencyFee = URGENCY_FEES_MWK[task.urgency] !== undefined ? URGENCY_FEES_MWK[task.urgency] : 0;
  const rawBase = task.baseServiceFee;
  const parsedBase = rawBase === undefined || rawBase === null ? 5000 : Number(rawBase);
  if (!Number.isSafeInteger(parsedBase) || parsedBase < 5000) {
    throw new Error('Invalid base service fee on task.');
  }
  const baseServiceFee = parsedBase;
  
  // Commissionable revenue: base service fee + express fee + transport fee
  const commissionableRevenue = baseServiceFee + urgencyFee + transportFee;
  
  // 80/20 Runner / TUMA split
  const runnerEarnings = Math.round(commissionableRevenue * 0.80);
  const tumaCommission = commissionableRevenue - runnerEarnings;

  return {
    baseServiceFeeMWK: baseServiceFee,
    travelDistanceFeeMWK: transportFee,
    urgencyFeeMWK: urgencyFee,
    complexityAdjustmentFeeMWK: 0,
    serviceFeeTotalMWK: commissionableRevenue,
    runnerEarningsMWK: runnerEarnings,
    tumaCommissionMWK: tumaCommission,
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
    breakdown.serviceFeeTotal === fare.serviceFeeTotalMWK &&
    breakdown.runnerEstimatedEarningsMWK === fare.runnerEarningsMWK;
}

module.exports = {
  calculateAuthoritativeServiceFare,
  taskFareMatchesAuthoritativeFare,
  getOriginDestinationTariff,
};
