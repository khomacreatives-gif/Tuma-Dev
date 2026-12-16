/**
 * TUMA Authoritative Cloud Functions Pricing & Transport Engine
 * Enforces minimum K5,000 base service fee and 80/20 runner/TUMA split.
 *
 * All fare numbers come from ./pricing-config.js, which the browser bundle
 * also reads. Do not hardcode a fare here — add it to pricing-config.js.
 */

const {
  MINIMUM_SERVICE_FEE_MWK,
  RUNNER_LABOUR_SHARE_PERCENT,
  LILONGWE_ZONE_TARIFFS,
  DISTANCE_FEES_MWK,
  URGENCY_FEES_MWK,
  HANDLING_SURCHARGES_MWK,
  TASK_CATEGORIES: TASK_CATEGORY_LIST,
} = require('./pricing-config');

const TASK_CATEGORIES = new Set(TASK_CATEGORY_LIST);

/** Fee applied when no distance band and no zone tariff is supplied. */
const DEFAULT_DISTANCE_FEE_MWK = DISTANCE_FEES_MWK.not_sure;

function getOriginDestinationTariff(origin, destination, transportMode = 'public_transport') {
  if (!origin || !destination) return null;
  const key = `${origin.trim()}_${destination.trim()}`;
  const tariff = LILONGWE_ZONE_TARIFFS[key];
  if (!tariff) return null;
  return tariff[transportMode] !== undefined ? tariff[transportMode] : tariff['public_transport'];
}

/**
 * Handling surcharge from cargo inputs, mirroring PricingEngine thresholds
 * in src/services/pricing.service.ts exactly (>=15kg heavy, >=5kg medium,
 * fragile flat, per additional stop). Absent inputs price at 0, which keeps
 * every pre-handling task/quote unchanged. Invalid inputs are rejected so a
 * malformed body cannot silently under-quote.
 */
function computeHandlingFeeMWK(task) {
  let handlingFee = 0;

  const cargoWeightKg = task.cargoWeightKg;
  if (cargoWeightKg !== undefined && cargoWeightKg !== null) {
    if (typeof cargoWeightKg !== 'number' || !Number.isFinite(cargoWeightKg) || cargoWeightKg < 0) {
      throw new Error('Invalid cargo weight for authoritative pricing.');
    }
    if (cargoWeightKg >= 15) handlingFee += HANDLING_SURCHARGES_MWK.heavy15to30kg;
    else if (cargoWeightKg >= 5) handlingFee += HANDLING_SURCHARGES_MWK.medium5to15kg;
  }

  if (task.isFragile) {
    handlingFee += HANDLING_SURCHARGES_MWK.fragileCare;
  }

  const additionalStopsCount = task.additionalStopsCount;
  if (additionalStopsCount !== undefined && additionalStopsCount !== null) {
    if (!Number.isSafeInteger(additionalStopsCount) || additionalStopsCount < 0) {
      throw new Error('Invalid additional stops count for authoritative pricing.');
    }
    handlingFee += additionalStopsCount * HANDLING_SURCHARGES_MWK.additionalStopPerPoint;
  }

  return handlingFee;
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
      : DEFAULT_DISTANCE_FEE_MWK;
  }

  const urgencyFee = URGENCY_FEES_MWK[task.urgency] !== undefined ? URGENCY_FEES_MWK[task.urgency] : 0;
  const rawBase = task.baseServiceFee;
  const parsedBase = rawBase === undefined || rawBase === null ? MINIMUM_SERVICE_FEE_MWK : Number(rawBase);
  if (!Number.isSafeInteger(parsedBase) || parsedBase < MINIMUM_SERVICE_FEE_MWK) {
    throw new Error('Invalid base service fee on task.');
  }
  const baseServiceFee = parsedBase;

  const handlingFee = computeHandlingFeeMWK(task);

  // Commissionable revenue: base service fee + express fee + transport fee +
  // handling surcharge (complexityAdjustmentFee).
  const commissionableRevenue = baseServiceFee + urgencyFee + transportFee + handlingFee;

  // 80/20 Runner / TUMA split
  const runnerEarnings = Math.round(commissionableRevenue * (RUNNER_LABOUR_SHARE_PERCENT / 100));
  const tumaCommission = commissionableRevenue - runnerEarnings;

  return {
    baseServiceFeeMWK: baseServiceFee,
    travelDistanceFeeMWK: transportFee,
    urgencyFeeMWK: urgencyFee,
    complexityAdjustmentFeeMWK: handlingFee,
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

/**
 * Price-drift guard.
 *
 * The customer is shown a quote in the wizard. If the server's authoritative
 * figure differs from the figure the customer saw, we must not charge it
 * silently — that is precisely the defect this guard exists to prevent.
 *
 * `quotedFareMWK` is optional. When absent (older clients, API consumers) the
 * booking proceeds on the authoritative figure. When present it must match
 * exactly, otherwise the caller should reject the request with PRICE_CHANGED.
 */
function checkQuotedFareAgainstAuthoritative(quotedFareMWK, fare) {
  if (quotedFareMWK === undefined || quotedFareMWK === null) {
    return { matches: true, authoritativeFareMWK: fare.serviceFeeTotalMWK, quotedFareMWK: null };
  }
  // Strict: only a real integer is a quote. A string or float means the caller
  // sent something we did not produce, so treat it as drift rather than
  // coercing it and silently accepting a possibly-tampered figure.
  const isStrictInteger = typeof quotedFareMWK === 'number' && Number.isSafeInteger(quotedFareMWK);
  const matches = isStrictInteger && quotedFareMWK === fare.serviceFeeTotalMWK;
  return {
    matches,
    authoritativeFareMWK: fare.serviceFeeTotalMWK,
    quotedFareMWK: typeof quotedFareMWK === 'number' && Number.isFinite(quotedFareMWK) ? quotedFareMWK : null,
  };
}

module.exports = {
  calculateAuthoritativeServiceFare,
  computeHandlingFeeMWK,
  taskFareMatchesAuthoritativeFare,
  getOriginDestinationTariff,
  checkQuotedFareAgainstAuthoritative,
  MINIMUM_SERVICE_FEE_MWK,
  DISTANCE_FEES_MWK,
  URGENCY_FEES_MWK,
};
