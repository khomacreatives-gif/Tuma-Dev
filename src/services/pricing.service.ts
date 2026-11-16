/**
 * TUMA Centralised & Authoritative Pricing Engine
 * Platform: TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)
 * Currency: Strictly Malawian Kwacha (MWK)
 *
 * Commercial Rules (Master Blueprint V1.0):
 * 1. Base Service (Labour) Fee: Minimum MWK 5,000.
 * 2. Standard Labour Revenue Split: 70% Runner / 30% TUMA (Runner MWK 3,500 / TUMA MWK 1,500).
 * 3. Transport Allowance: 100% of transport allowance goes directly to the runner (0% TUMA commission).
 * 4. Handling Surcharges: 70% Runner / 30% TUMA split.
 *    - Ordinary items < 5 kg: Free (MWK 0).
 *    - 5 kg to 15 kg: MWK 2,500 (Runner K1,750 / TUMA K750).
 *    - 15 kg to 30 kg: MWK 6,250 (Runner K4,375 / TUMA K1,875).
 *    - Fragile Care: MWK 2,500 (Runner K1,750 / TUMA K750).
 *    - Additional Stop: MWK 3,750 per stop (Runner K2,625 / TUMA K1,125).
 * 5. Waiting Time (Approved DEC-04): First 45 mins free; MWK 1,500 per 30-min block.
 *    Split: 80% Runner (MWK 1,200) / 20% TUMA (MWK 300).
 * 6. Urgency:
 *    - Standard / Scheduled: MWK 0.
 *    - Same-Day Priority: MWK 1,000 (Runner K700 / TUMA K300).
 *    - Express (<45 mins): MWK 2,500 (Runner K1,750 / TUMA K750).
 * 7. Digital Services (70/30 split):
 *    - 1 to 4 pages: MWK 5,000.
 *    - 5 to 10 pages: MWK 9,500.
 *    - 11 to 15 pages: MWK 14,500.
 *    - 16 to 20 pages: MWK 19,500.
 *    - Above 20 pages: Custom quote.
 *
 * Reconciled Balance Invariant:
 * serviceFeeTotal === runnerEarningsMWK + tumaCommissionMWK (guaranteed exact match, zero rounding drift).
 */

import {
  TaskCategory,
  TaskUrgency,
  TravelDistanceRange,
  TransparentFareBreakdown,
  TaskPricing,
  MalawiCity,
} from '../types';
import { TaskFareBreakdown } from '../types/task';

// Minimum base labour fee for physical errands in MWK
export const MINIMUM_SERVICE_FEE_MWK = 5000;

// Standard split percentages
export const RUNNER_LABOUR_SHARE_PERCENT = 70;
export const TUMA_LABOUR_COMMISSION_PERCENT = 30;

// Approved distance band allowances (100% to runner)
export const APPROVED_DISTANCE_BANDS_MWK: Record<TravelDistanceRange, number> = {
  same_area: 1500,  // Same area / nearby (0 – 2 km)
  short_trip: 2500, // Short trip (3 – 5 km)
  medium_trip: 4000,// Medium trip (6 – 10 km)
  longer_trip: 6500,// Longer trip (11 – 20 km)
  not_sure: 2500,   // Standard estimate (~4 km)
};

// Handling tier surcharges (MWK)
export const HANDLING_SURCHARGES_MWK = {
  standardUnder5kg: 0,
  medium5to15kg: 2500,
  heavy15to30kg: 6250,
  fragileCare: 2500,
  additionalStopPerPoint: 3750,
};

// Waiting time rates (MWK)
export const WAITING_RATES_MWK = {
  freeMinutesIncluded: 45,
  blockDurationMinutes: 30,
  feePerBlockMWK: 1500,
  runnerSharePerBlockMWK: 1200, // 80%
  tumaSharePerBlockMWK: 300,    // 20%
};

// Urgency surcharges (MWK)
export const URGENCY_SURCHARGES_MWK: Record<TaskUrgency, number> = {
  standard: 0,
  scheduled: 0,
  same_day: 1000,
  express: 2500,
};

// Digital page tier pricing (MWK)
export const DIGITAL_PAGE_TIERS_MWK = [
  { minPages: 1, maxPages: 4, feeMWK: 5000 },
  { minPages: 5, maxPages: 10, feeMWK: 9500 },
  { minPages: 11, maxPages: 15, feeMWK: 14500 },
  { minPages: 16, maxPages: 20, feeMWK: 19500 },
];

export interface AuthoritativePricingParams {
  category?: TaskCategory | string;
  city?: MalawiCity | string;
  travelDistanceRange?: TravelDistanceRange;
  distanceKm?: number;
  urgency?: TaskUrgency | string;
  itemBudgetEstimateMWK?: number;
  // Handling & Cargo options
  cargoWeightKg?: number;
  isFragile?: boolean;
  additionalStopsCount?: number;
  // Waiting Time options
  waitingMinutes?: number;
  // Digital options
  isDigitalService?: boolean;
  pageCount?: number;
}

export interface ReconciledPricingResult {
  currency: 'MWK';
  // Breakdown elements
  baseServiceFeeMWK: number;
  travelDistanceFeeMWK: number;
  urgencyFeeMWK: number;
  handlingFeeMWK: number;
  waitingFeeMWK: number;
  complexityAdjustmentFeeMWK: number; // Sum of handling + waiting for legacy compatibility
  // Totals
  serviceFeeTotalMWK: number;
  // Reconciled Revenue Split
  runnerEarningsMWK: number;
  tumaCommissionMWK: number;
  // Item budget
  itemBudgetEstimateMWK: number;
  totalCustomerEstimateMWK: number;
  // Compatible view models
  transparentFareBreakdown: TransparentFareBreakdown;
  taskFareBreakdown: TaskFareBreakdown;
}

export interface LegacyPricingEngineParams {
  baseFareMWK?: number;
  distanceKm: number;
  urgency: TaskUrgency;
  itemBudgetEstimateMWK?: number;
  isPeakHour?: boolean;
  hasBulkyItems?: boolean;
}

export class PricingEngine {
  /**
   * Primary Authoritative Fare Calculation
   * Calculates complete, auditable MWK pricing with guaranteed balanced revenue split.
   */
  public static calculateAuthoritativeFare(params: AuthoritativePricingParams): ReconciledPricingResult {
    const isDigital = Boolean(params.isDigitalService || params.category === 'document_formatting' || params.category === 'digital_assistance');

    let baseLabourFee = MINIMUM_SERVICE_FEE_MWK;
    let runnerLabourShare = Math.round(baseLabourFee * (RUNNER_LABOUR_SHARE_PERCENT / 100)); // K3,500
    let tumaLabourShare = baseLabourFee - runnerLabourShare; // K1,500

    // 1. Digital Services Tier Check
    if (isDigital && typeof params.pageCount === 'number' && params.pageCount > 0) {
      const tier = DIGITAL_PAGE_TIERS_MWK.find((t) => params.pageCount! >= t.minPages && params.pageCount! <= t.maxPages);
      if (tier) {
        baseLabourFee = tier.feeMWK;
      } else if (params.pageCount > 20) {
        // Custom rate above 20 pages: K19,500 + K850 per additional page
        baseLabourFee = 19500 + (params.pageCount - 20) * 850;
      }
      runnerLabourShare = Math.round(baseLabourFee * (RUNNER_LABOUR_SHARE_PERCENT / 100));
      tumaLabourShare = baseLabourFee - runnerLabourShare;
    }

    // 2. Transport Allowance (100% to Runner, 0% to TUMA)
    let transportFee = 0;
    if (!isDigital) {
      if (params.travelDistanceRange && APPROVED_DISTANCE_BANDS_MWK[params.travelDistanceRange] !== undefined) {
        transportFee = APPROVED_DISTANCE_BANDS_MWK[params.travelDistanceRange];
      } else if (typeof params.distanceKm === 'number' && params.distanceKm > 0) {
        const km = params.distanceKm;
        if (km <= 2) transportFee = APPROVED_DISTANCE_BANDS_MWK.same_area;
        else if (km <= 5) transportFee = APPROVED_DISTANCE_BANDS_MWK.short_trip;
        else if (km <= 10) transportFee = APPROVED_DISTANCE_BANDS_MWK.medium_trip;
        else if (km <= 20) transportFee = APPROVED_DISTANCE_BANDS_MWK.longer_trip;
        else transportFee = APPROVED_DISTANCE_BANDS_MWK.longer_trip + Math.round((km - 20) * 350);
      } else {
        // Default standard estimate (~4 km)
        transportFee = APPROVED_DISTANCE_BANDS_MWK.not_sure;
      }
    }
    const runnerTransportShare = transportFee; // 100% to runner
    const tumaTransportShare = 0;

    // 3. Urgency Fee (70% Runner / 30% TUMA)
    const normalizedUrgency: TaskUrgency = (params.urgency as TaskUrgency) || 'standard';
    const urgencyFee = URGENCY_SURCHARGES_MWK[normalizedUrgency] ?? 0;
    const runnerUrgencyShare = Math.round(urgencyFee * (RUNNER_LABOUR_SHARE_PERCENT / 100));
    const tumaUrgencyShare = urgencyFee - runnerUrgencyShare;

    // 4. Handling Surcharges (70% Runner / 30% TUMA)
    let handlingFee = 0;
    if (params.cargoWeightKg) {
      if (params.cargoWeightKg >= 15) {
        handlingFee += HANDLING_SURCHARGES_MWK.heavy15to30kg;
      } else if (params.cargoWeightKg >= 5) {
        handlingFee += HANDLING_SURCHARGES_MWK.medium5to15kg;
      }
    }
    if (params.isFragile) {
      handlingFee += HANDLING_SURCHARGES_MWK.fragileCare;
    }
    if (params.additionalStopsCount && params.additionalStopsCount > 0) {
      handlingFee += params.additionalStopsCount * HANDLING_SURCHARGES_MWK.additionalStopPerPoint;
    }
    const runnerHandlingShare = Math.round(handlingFee * (RUNNER_LABOUR_SHARE_PERCENT / 100));
    const tumaHandlingShare = handlingFee - runnerHandlingShare;

    // 5. Waiting Time Fee (80% Runner / 20% TUMA per DEC-04)
    let waitingFee = 0;
    let runnerWaitingShare = 0;
    let tumaWaitingShare = 0;
    if (params.waitingMinutes && params.waitingMinutes > WAITING_RATES_MWK.freeMinutesIncluded) {
      const extraMinutes = params.waitingMinutes - WAITING_RATES_MWK.freeMinutesIncluded;
      const blocks = Math.ceil(extraMinutes / WAITING_RATES_MWK.blockDurationMinutes);
      waitingFee = blocks * WAITING_RATES_MWK.feePerBlockMWK;
      runnerWaitingShare = blocks * WAITING_RATES_MWK.runnerSharePerBlockMWK;
      tumaWaitingShare = blocks * WAITING_RATES_MWK.tumaSharePerBlockMWK;
    }

    // 6. Aggregate Totals
    const complexityFee = handlingFee + waitingFee;
    const serviceFeeTotal = baseLabourFee + transportFee + urgencyFee + complexityFee;
    const totalRunnerEarnings = runnerLabourShare + runnerTransportShare + runnerUrgencyShare + runnerHandlingShare + runnerWaitingShare;
    let totalTumaCommission = tumaLabourShare + tumaTransportShare + tumaUrgencyShare + tumaHandlingShare + tumaWaitingShare;

    // Guarantee exact mathematical balance even if future pricing rules add non-divisible values.
    const reconciledTumaCommission = serviceFeeTotal - totalRunnerEarnings;
    if (reconciledTumaCommission < 0) {
      console.warn('[PricingEngine] Negative TUMA commission detected; clamping to zero.');
    }

    if (serviceFeeTotal !== totalRunnerEarnings + totalTumaCommission || reconciledTumaCommission !== totalTumaCommission) {
      totalTumaCommission = Math.max(0, reconciledTumaCommission);
      console.warn('[PricingEngine] Invariant adjustment: total sum re-balanced.');
    }

    const itemBudget = Math.max(0, params.itemBudgetEstimateMWK || 0);
    const totalCustomerEstimate = serviceFeeTotal + itemBudget;

    const transparentFare: TransparentFareBreakdown = {
      baseServiceFee: baseLabourFee,
      travelDistanceFee: transportFee,
      urgencyFee,
      complexityAdjustmentFee: complexityFee,
      serviceFeeTotal,
      runnerEstimatedEarningsMWK: totalRunnerEarnings,
      currency: 'MWK',
      isEstimate: true,
      city: params.city,
      travelDistance: params.travelDistanceRange || 'short_trip',
    };

    const taskFare: TaskFareBreakdown = {
      ...transparentFare,
    };

    return {
      currency: 'MWK',
      baseServiceFeeMWK: baseLabourFee,
      travelDistanceFeeMWK: transportFee,
      urgencyFeeMWK: urgencyFee,
      handlingFeeMWK: handlingFee,
      waitingFeeMWK: waitingFee,
      complexityAdjustmentFeeMWK: complexityFee,
      serviceFeeTotalMWK: serviceFeeTotal,
      runnerEarningsMWK: totalRunnerEarnings,
      tumaCommissionMWK: totalTumaCommission,
      itemBudgetEstimateMWK: itemBudget,
      totalCustomerEstimateMWK: totalCustomerEstimate,
      transparentFareBreakdown: transparentFare,
      taskFareBreakdown: taskFare,
    };
  }

  /**
   * Transparent Demo Fare Bridge (replaces demo registry calculation)
   */
  public static calculateTransparentFare(options: {
    category?: TaskCategory | string;
    city?: MalawiCity | string;
    travelDistance?: TravelDistanceRange;
    urgency?: TaskUrgency | string;
    categoryBasePriceMWK?: number;
    complexityType?: 'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items';
  }): TransparentFareBreakdown {
    const isBulky = options.complexityType === 'bulky_items';
    const isFragile = options.complexityType === 'delicate_items';
    const isMultiStop = options.complexityType === 'multi_stop';

    const result = this.calculateAuthoritativeFare({
      category: options.category,
      city: options.city,
      travelDistanceRange: options.travelDistance,
      urgency: options.urgency,
      cargoWeightKg: isBulky ? 16 : undefined,
      isFragile,
      additionalStopsCount: isMultiStop ? 1 : 0,
      waitingMinutes: options.complexityType === 'queue_standing' ? 75 : 0, // 30 mins over 45 min threshold
    });

    return result.transparentFareBreakdown;
  }

  /**
   * Legacy Pricing Calculator (Maintains API compatibility with EstimateCalculatorModal)
   */
  public static calculatePricing(params: LegacyPricingEngineParams): TaskPricing {
    const distanceKm = params.distanceKm || 4;
    let travelRange: TravelDistanceRange = 'short_trip';
    if (distanceKm <= 2) travelRange = 'same_area';
    else if (distanceKm <= 5) travelRange = 'short_trip';
    else if (distanceKm <= 10) travelRange = 'medium_trip';
    else travelRange = 'longer_trip';

    const result = this.calculateAuthoritativeFare({
      distanceKm,
      travelDistanceRange: travelRange,
      urgency: params.urgency,
      itemBudgetEstimateMWK: params.itemBudgetEstimateMWK,
      cargoWeightKg: params.hasBulkyItems ? 16 : undefined,
    });

    return {
      currency: 'MWK',
      baseFareMWK: result.baseServiceFeeMWK,
      distanceKm: Math.round(distanceKm * 10) / 10,
      distanceFeeMWK: result.travelDistanceFeeMWK,
      urgencyMultiplier: params.urgency === 'express' ? 1.5 : params.urgency === 'same_day' ? 1.2 : 1.0,
      itemBudgetEstimateMWK: result.itemBudgetEstimateMWK,
      serviceFeeMWK: result.serviceFeeTotalMWK,
      runnerPayoutMWK: result.runnerEarningsMWK,
      totalCustomerEstimateMWK: result.totalCustomerEstimateMWK,
    };
  }
}
