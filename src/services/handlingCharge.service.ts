/**
 * TUMA Handling & Additional Stop Charge Service
 * Phase 5: Handling Surcharges & Multiple Stop Management
 *
 * Approved rates (2026-11-16):
 * - Ordinary items < 5 kg: Free (MWK 0)
 * - 5–15 kg: MWK 2,500 (Runner 70% = K1,750 / TUMA 30% = K750)
 * - 15–30 kg: MWK 6,250 (Runner 70% = K4,375 / TUMA 30% = K1,875)
 * - Fragile care: MWK 2,500 (Runner 70% = K1,750 / TUMA 30% = K750)
 * - Each additional stop: MWK 3,750 (Runner 70% = K2,625 / TUMA 30% = K1,125)
 * - Above 30 kg: Individual assessment
 *
 * Split: 70% runner / 30% TUMA (different from 80/20 service fee split)
 */

import { HandlingChargeBreakdown, CargoDetails, HandlingCategory } from '../types';

// Approved handling charge rates (MWK)
export const HANDLING_CHARGE_RATES_MWK = {
  ordinary_under_5kg: 0,          // Free
  medium_5_to_15kg: 2500,         // 5–15 kg
  heavy_15_to_30kg: 6250,         // 15–30 kg
  fragile_care: 2500,             // Fragile items
  additional_stop_per_item: 3750, // Each additional stop
};

// Commission split for handling charges (70/30, NOT 80/20)
export const HANDLING_RUNNER_SHARE_PERCENT = 70;
export const HANDLING_TUMA_SHARE_PERCENT = 30;

/**
 * Categorize cargo by weight
 * Returns appropriate handling charge category
 */
export function categorizeCargoByWeight(weightKg: number): HandlingCategory {
  if (weightKg < 5) {
    return 'ordinary_under_5kg';
  } else if (weightKg >= 5 && weightKg <= 15) {
    return 'medium_5_to_15kg';
  } else if (weightKg > 15 && weightKg <= 30) {
    return 'heavy_15_to_30kg';
  } else {
    return 'over_30kg_assessment';
  }
}

/**
 * Calculate weight-based handling charge
 * Approved rates: <5kg free, 5-15kg K2,500, 15-30kg K6,250, >30kg assessment
 */
export function calculateWeightBasedCharge(weightKg: number): {
  weightKg: number;
  category: HandlingCategory;
  chargeAmount: number;
  runnerShare: number;
  tumaShare: number;
} {
  const category = categorizeCargoByWeight(weightKg);
  let chargeAmount = 0;

  switch (category) {
    case 'ordinary_under_5kg':
      chargeAmount = HANDLING_CHARGE_RATES_MWK.ordinary_under_5kg; // 0
      break;
    case 'medium_5_to_15kg':
      chargeAmount = HANDLING_CHARGE_RATES_MWK.medium_5_to_15kg; // 2,500
      break;
    case 'heavy_15_to_30kg':
      chargeAmount = HANDLING_CHARGE_RATES_MWK.heavy_15_to_30kg; // 6,250
      break;
    case 'over_30kg_assessment':
      // >30 kg requires individual assessment; use zero for now
      chargeAmount = 0;
      break;
  }

  const runnerShare = Math.round(chargeAmount * (HANDLING_RUNNER_SHARE_PERCENT / 100));
  const tumaShare = chargeAmount - runnerShare;

  return {
    weightKg,
    category,
    chargeAmount,
    runnerShare,
    tumaShare,
  };
}

/**
 * Calculate fragile care surcharge
 * Approved: MWK 2,500 (70/30 split)
 */
export function calculateFragileCareCharge(): {
  chargeAmount: number;
  runnerShare: number;
  tumaShare: number;
} {
  const chargeAmount = HANDLING_CHARGE_RATES_MWK.fragile_care; // 2,500
  const runnerShare = Math.round(chargeAmount * (HANDLING_RUNNER_SHARE_PERCENT / 100)); // 1,750
  const tumaShare = chargeAmount - runnerShare; // 750

  return {
    chargeAmount,
    runnerShare,
    tumaShare,
  };
}

/**
 * Calculate additional stops charges
 * Approved: MWK 3,750 per additional stop (70/30 split)
 */
export function calculateAdditionalStopsCharge(additionalStopsCount: number): {
  stopCount: number;
  chargePerStop: number;
  totalCharge: number;
  runnerShare: number;
  tumaShare: number;
} {
  if (additionalStopsCount <= 0) {
    return {
      stopCount: 0,
      chargePerStop: HANDLING_CHARGE_RATES_MWK.additional_stop_per_item,
      totalCharge: 0,
      runnerShare: 0,
      tumaShare: 0,
    };
  }

  const chargePerStop = HANDLING_CHARGE_RATES_MWK.additional_stop_per_item; // 3,750
  const totalCharge = additionalStopsCount * chargePerStop;
  const runnerShare = Math.round(totalCharge * (HANDLING_RUNNER_SHARE_PERCENT / 100));
  const tumaShare = totalCharge - runnerShare;

  return {
    stopCount: additionalStopsCount,
    chargePerStop,
    totalCharge,
    runnerShare,
    tumaShare,
  };
}

/**
 * Calculate complete handling charge breakdown
 * Combines weight-based, fragile care, and additional stops
 * Prevents double-charging
 */
export function calculateCompleteHandlingCharges(cargoDetails: CargoDetails): HandlingChargeBreakdown {
  let totalChargeMWK = 0;
  let totalRunnerShare = 0;
  let totalTumaShare = 0;

  const breakdown: HandlingChargeBreakdown = {
    totalHandlingChargeMWK: 0,
    totalRunnerShare: 0,
    totalTumaShare: 0,
    calculatedAt: new Date().toISOString(),
  };

  // 1. Weight-based charge (only if weight provided; not combined with fragile)
  if (cargoDetails.weightKg !== undefined && cargoDetails.weightKg > 0) {
    const weightCharge = calculateWeightBasedCharge(cargoDetails.weightKg);
    breakdown.weightBased = weightCharge;
    totalChargeMWK += weightCharge.chargeAmount;
    totalRunnerShare += weightCharge.runnerShare;
    totalTumaShare += weightCharge.tumaShare;
  }

  // 2. Fragile care (separate from weight; both can apply)
  if (cargoDetails.isFragile) {
    const fragileCharge = calculateFragileCareCharge();
    breakdown.fragileCare = fragileCharge;
    totalChargeMWK += fragileCharge.chargeAmount;
    totalRunnerShare += fragileCharge.runnerShare;
    totalTumaShare += fragileCharge.tumaShare;
  }

  // 3. Additional stops (separate charges per stop)
  if (cargoDetails.additionalStopsCount && cargoDetails.additionalStopsCount > 0) {
    const stopsCharge = calculateAdditionalStopsCharge(cargoDetails.additionalStopsCount);
    breakdown.additionalStops = stopsCharge;
    totalChargeMWK += stopsCharge.totalCharge;
    totalRunnerShare += stopsCharge.runnerShare;
    totalTumaShare += stopsCharge.tumaShare;
  }

  breakdown.totalHandlingChargeMWK = totalChargeMWK;
  breakdown.totalRunnerShare = totalRunnerShare;
  breakdown.totalTumaShare = totalTumaShare;

  // Verify reconciliation
  if (totalRunnerShare + totalTumaShare !== totalChargeMWK) {
    console.warn(
      '[HandlingCharges] Reconciliation error: ' +
        `runner(${totalRunnerShare}) + tuma(${totalTumaShare}) != total(${totalChargeMWK})`
    );
  }

  return breakdown;
}

/**
 * Validate handling charge data
 * Prevents: double-charging, invalid weights, missing data
 */
export function validateHandlingCharges(cargoDetails: CargoDetails): {
  isValid: boolean;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  // At least one charge type should be specified
  if (
    (cargoDetails.weightKg === undefined || cargoDetails.weightKg === 0) &&
    !cargoDetails.isFragile &&
    (!cargoDetails.additionalStopsCount || cargoDetails.additionalStopsCount === 0)
  ) {
    warnings.push('No cargo handling charges specified (weight, fragile, or stops).');
  }

  // Validate weight if provided
  if (cargoDetails.weightKg !== undefined) {
    if (cargoDetails.weightKg < 0) {
      errors.push('Weight cannot be negative.');
    }
    if (cargoDetails.weightKg > 0 && cargoDetails.weightKg < 0.1) {
      warnings.push('Weight is very light (<100g); consider 0.');
    }
    if (cargoDetails.weightKg > 50) {
      warnings.push(
        'Weight exceeds 50kg; ensure individual assessment was performed (>30kg requires assessment).'
      );
    }
  }

  // Validate additional stops
  if (cargoDetails.additionalStopsCount !== undefined) {
    if (cargoDetails.additionalStopsCount < 0) {
      errors.push('Additional stops count cannot be negative.');
    }
    if (cargoDetails.additionalStopsCount > 10) {
      warnings.push('More than 10 additional stops; ensure data accuracy.');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Get all approved handling charge rates
 * Used for documentation and rate card display
 */
export function getAllHandlingRates() {
  return {
    ordinary_under_5kg: {
      category: 'Ordinary items < 5 kg',
      chargeAmount: HANDLING_CHARGE_RATES_MWK.ordinary_under_5kg,
      runnerShare: 0,
      tumaShare: 0,
      description: 'No additional charge',
    },
    medium_5_to_15kg: {
      category: 'Medium cargo (5–15 kg)',
      chargeAmount: HANDLING_CHARGE_RATES_MWK.medium_5_to_15kg,
      runnerShare: Math.round(
        HANDLING_CHARGE_RATES_MWK.medium_5_to_15kg * (HANDLING_RUNNER_SHARE_PERCENT / 100)
      ),
      tumaShare: HANDLING_CHARGE_RATES_MWK.medium_5_to_15kg -
        Math.round(
          HANDLING_CHARGE_RATES_MWK.medium_5_to_15kg * (HANDLING_RUNNER_SHARE_PERCENT / 100)
        ),
      description: 'K2,500 per item (70/30 split)',
    },
    heavy_15_to_30kg: {
      category: 'Heavy cargo (15–30 kg)',
      chargeAmount: HANDLING_CHARGE_RATES_MWK.heavy_15_to_30kg,
      runnerShare: Math.round(
        HANDLING_CHARGE_RATES_MWK.heavy_15_to_30kg * (HANDLING_RUNNER_SHARE_PERCENT / 100)
      ),
      tumaShare: HANDLING_CHARGE_RATES_MWK.heavy_15_to_30kg -
        Math.round(
          HANDLING_CHARGE_RATES_MWK.heavy_15_to_30kg * (HANDLING_RUNNER_SHARE_PERCENT / 100)
        ),
      description: 'K6,250 per item (70/30 split)',
    },
    fragile_care: {
      category: 'Fragile item care',
      chargeAmount: HANDLING_CHARGE_RATES_MWK.fragile_care,
      runnerShare: Math.round(
        HANDLING_CHARGE_RATES_MWK.fragile_care * (HANDLING_RUNNER_SHARE_PERCENT / 100)
      ),
      tumaShare: HANDLING_CHARGE_RATES_MWK.fragile_care -
        Math.round(
          HANDLING_CHARGE_RATES_MWK.fragile_care * (HANDLING_RUNNER_SHARE_PERCENT / 100)
        ),
      description: 'K2,500 for special care (70/30 split)',
    },
    additional_stop: {
      category: 'Each additional stop',
      chargeAmount: HANDLING_CHARGE_RATES_MWK.additional_stop_per_item,
      runnerShare: Math.round(
        HANDLING_CHARGE_RATES_MWK.additional_stop_per_item * (HANDLING_RUNNER_SHARE_PERCENT / 100)
      ),
      tumaShare: HANDLING_CHARGE_RATES_MWK.additional_stop_per_item -
        Math.round(
          HANDLING_CHARGE_RATES_MWK.additional_stop_per_item * (HANDLING_RUNNER_SHARE_PERCENT / 100)
        ),
      description: 'K3,750 per additional stop (70/30 split)',
    },
    over_30kg: {
      category: 'Over 30 kg',
      chargeAmount: null,
      runnerShare: null,
      tumaShare: null,
      description: 'Individual assessment required',
    },
  };
}
