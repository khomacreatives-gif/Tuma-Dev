/**
 * TUMA Centralised & Authoritative Pricing Engine
 * Platform: TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)
 * Currency: Strictly Malawian Kwacha (MWK)
 *
 * Commercial Rules:
 * 1. Base Service Fee: Minimum MWK 5,000.
 * 2. Standard 80/20 Runner / TUMA split applied to commissionable revenue:
 *    Commissionable Revenue = Base Service Fee + Express Fee + Transport Fee.
 * 3. Shopping budgets and third-party expenses are strictly excluded.
 * 4. Waiting charges: Hourly structure, separate from the 80/20 commission split, unconfigured by default (0) until admin setup.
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
// Named imports, not a default import: the source is a CommonJS module, which
// Rollup cannot synthesise a default export from. Named imports work under
// both the Vite/Rollup browser build and the Netlify esbuild bundler.
import {
  MINIMUM_SERVICE_FEE_MWK as SHARED_MINIMUM_SERVICE_FEE_MWK,
  RUNNER_LABOUR_SHARE_PERCENT as SHARED_RUNNER_LABOUR_SHARE_PERCENT,
  TUMA_LABOUR_COMMISSION_PERCENT as SHARED_TUMA_LABOUR_COMMISSION_PERCENT,
  LILONGWE_ZONE_TARIFFS as SHARED_LILONGWE_ZONE_TARIFFS,
  DISTANCE_FEES_MWK as SHARED_DISTANCE_FEES_MWK,
  URGENCY_FEES_MWK as SHARED_URGENCY_FEES_MWK,
  HANDLING_SURCHARGES_MWK as SHARED_HANDLING_SURCHARGES_MWK,
} from '../../functions/pricing-config.js';

/**
 * SINGLE SOURCE OF TRUTH
 *
 * Every fare number below is re-exported from functions/pricing-config.js,
 * which the server engine (functions/payment-pricing.js) also reads. Do not
 * hardcode a fare in this file — a second table is exactly how the customer
 * came to be quoted 300–2,200 MWK less than the server charged.
 *
 * src/__tests__/pricingSingleSourceOfTruth.test.ts asserts that this engine
 * and the server engine agree for every category × distance × urgency.
 */
export const MINIMUM_SERVICE_FEE_MWK: number = SHARED_MINIMUM_SERVICE_FEE_MWK;
export const RUNNER_LABOUR_SHARE_PERCENT: number = SHARED_RUNNER_LABOUR_SHARE_PERCENT;
export const TUMA_LABOUR_COMMISSION_PERCENT: number = SHARED_TUMA_LABOUR_COMMISSION_PERCENT;

export const LILONGWE_ZONE_TARIFFS: Record<string, Record<string, number>> = SHARED_LILONGWE_ZONE_TARIFFS;

export const APPROVED_DISTANCE_BANDS_MWK: Record<TravelDistanceRange, number> = SHARED_DISTANCE_FEES_MWK;

export const HANDLING_SURCHARGES_MWK = SHARED_HANDLING_SURCHARGES_MWK;

export const URGENCY_SURCHARGES_MWK: Record<TaskUrgency, number> = SHARED_URGENCY_FEES_MWK;

export interface AuthoritativePricingParams {
  category?: TaskCategory | string;
  city?: MalawiCity | string;
  travelDistanceRange?: TravelDistanceRange;
  distanceKm?: number;
  urgency?: TaskUrgency | string;
  itemBudgetEstimateMWK?: number;
  originArea?: string;
  destinationArea?: string;
  transportMode?: 'public_transport' | 'boda_boda' | 'walking' | 'bicycle' | 'car';
  cargoWeightKg?: number;
  isFragile?: boolean;
  additionalStopsCount?: number;
  // Waiting Time options (Hourly, separate from 80/20 split)
  waitingMinutes?: number;
  waitingHourlyRateMWK?: number; // Unconfigured by default (0)
  isDigitalService?: boolean;
  pageCount?: number;
}

export interface LegacyPricingEngineParams {
  baseFareMWK?: number;
  distanceKm: number;
  urgency: TaskUrgency;
  itemBudgetEstimateMWK?: number;
  isPeakHour?: boolean;
  hasBulkyItems?: boolean;
}

export interface ReconciledPricingResult {
  currency: 'MWK';
  baseServiceFeeMWK: number;
  travelDistanceFeeMWK: number;
  urgencyFeeMWK: number;
  handlingFeeMWK: number;
  waitingFeeMWK: number;
  commissionableRevenueMWK: number;
  serviceFeeTotalMWK: number;
  runnerEarningsMWK: number;
  tumaCommissionMWK: number;
  itemBudgetEstimateMWK: number;
  totalCustomerEstimateMWK: number;
  transparentFareBreakdown: TransparentFareBreakdown;
  taskFareBreakdown: TaskFareBreakdown;
}

export class PricingEngine {
  public static getOriginDestinationTariff(origin?: string, destination?: string, mode: string = 'public_transport'): number | null {
    if (!origin || !destination) return null;
    const key = `${origin.trim()}_${destination.trim()}`;
    const tariff = LILONGWE_ZONE_TARIFFS[key];
    if (!tariff) return null;
    return tariff[mode] !== undefined ? tariff[mode] : tariff['public_transport'];
  }

  public static calculateAuthoritativeFare(params: AuthoritativePricingParams): ReconciledPricingResult {
    const isDigital = Boolean(params.isDigitalService || params.category === 'document_formatting' || params.category === 'digital_assistance');

    let baseLabourFee = Math.max(MINIMUM_SERVICE_FEE_MWK, 5000);

    // 1. Transport Allowance
    let transportFee = 0;
    if (!isDigital) {
      const zoneTariff = this.getOriginDestinationTariff(params.originArea, params.destinationArea, params.transportMode);
      if (zoneTariff !== null) {
        transportFee = zoneTariff;
      } else if (params.travelDistanceRange && APPROVED_DISTANCE_BANDS_MWK[params.travelDistanceRange] !== undefined) {
        transportFee = APPROVED_DISTANCE_BANDS_MWK[params.travelDistanceRange];
      } else if (typeof params.distanceKm === 'number' && params.distanceKm > 0) {
        const km = params.distanceKm;
        if (km <= 2) transportFee = APPROVED_DISTANCE_BANDS_MWK.same_area;
        else if (km <= 5) transportFee = APPROVED_DISTANCE_BANDS_MWK.short_trip;
        else if (km <= 10) transportFee = APPROVED_DISTANCE_BANDS_MWK.medium_trip;
        else transportFee = APPROVED_DISTANCE_BANDS_MWK.longer_trip;
      } else {
        transportFee = APPROVED_DISTANCE_BANDS_MWK.not_sure;
      }
    }

    // 2. Urgency Fee
    const normalizedUrgency: TaskUrgency = (params.urgency as TaskUrgency) || 'standard';
    const urgencyFee = URGENCY_SURCHARGES_MWK[normalizedUrgency] ?? 0;

    // 3. Handling Surcharges
    let handlingFee = 0;
    if (params.cargoWeightKg) {
      if (params.cargoWeightKg >= 15) handlingFee += HANDLING_SURCHARGES_MWK.heavy15to30kg;
      else if (params.cargoWeightKg >= 5) handlingFee += HANDLING_SURCHARGES_MWK.medium5to15kg;
    }
    if (params.isFragile) handlingFee += HANDLING_SURCHARGES_MWK.fragileCare;
    if (params.additionalStopsCount && params.additionalStopsCount > 0) {
      handlingFee += params.additionalStopsCount * HANDLING_SURCHARGES_MWK.additionalStopPerPoint;
    }

    // 4. Commissionable Revenue (Base Service Fee + Express/Urgency Fee + Transport Fee)
    const commissionableRevenueMWK = baseLabourFee + transportFee + urgencyFee + handlingFee;
    
    // 5. Approved 80/20 Runner / TUMA split on commissionable revenue
    const totalRunnerEarnings = Math.round(commissionableRevenueMWK * (RUNNER_LABOUR_SHARE_PERCENT / 100));
    let totalTumaCommission = commissionableRevenueMWK - totalRunnerEarnings;
    if (totalTumaCommission < 0) totalTumaCommission = 0;

    // 6. Waiting Charge (Hourly, separate from 80/20 split, unconfigured by default = 0)
    const waitingHours = params.waitingMinutes ? params.waitingMinutes / 60 : 0;
    const hourlyWaitingRate = params.waitingHourlyRateMWK || 0;
    const waitingFeeMWK = Math.round(waitingHours * hourlyWaitingRate);

    // Total service fee total
    const serviceFeeTotal = commissionableRevenueMWK + waitingFeeMWK;

    const itemBudget = Math.max(0, params.itemBudgetEstimateMWK || 0);
    const totalCustomerEstimate = serviceFeeTotal + itemBudget;

    const transparentFare: TransparentFareBreakdown = {
      baseServiceFee: baseLabourFee,
      travelDistanceFee: transportFee,
      urgencyFee,
      complexityAdjustmentFee: handlingFee,
      serviceFeeTotal,
      runnerEstimatedEarningsMWK: totalRunnerEarnings,
      currency: 'MWK',
      isEstimate: true,
      city: params.city,
      travelDistance: params.travelDistanceRange || 'short_trip',
    };

    return {
      currency: 'MWK',
      baseServiceFeeMWK: baseLabourFee,
      travelDistanceFeeMWK: transportFee,
      urgencyFeeMWK: urgencyFee,
      handlingFeeMWK: handlingFee,
      waitingFeeMWK,
      commissionableRevenueMWK,
      serviceFeeTotalMWK: serviceFeeTotal,
      runnerEarningsMWK: totalRunnerEarnings,
      tumaCommissionMWK: totalTumaCommission,
      itemBudgetEstimateMWK: itemBudget,
      totalCustomerEstimateMWK: totalCustomerEstimate,
      transparentFareBreakdown: transparentFare,
      taskFareBreakdown: transparentFare,
    };
  }

  public static calculateTransparentFare(options: {
    category?: TaskCategory | string;
    city?: MalawiCity | string;
    travelDistance?: TravelDistanceRange;
    urgency?: TaskUrgency | string;
    originArea?: string;
    destinationArea?: string;
    transportMode?: 'public_transport' | 'boda_boda';
    /**
     * IGNORED — retained only for call-site compatibility.
     *
     * The server prices the base service fee at MINIMUM_SERVICE_FEE_MWK and
     * does not accept a per-category base from the client. Passing a category
     * base here is what made the quote differ from the charge, so it is
     * deliberately dropped. Remove it from call sites when convenient.
     */
    categoryBasePriceMWK?: number;
    complexityType?: 'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items';
  }): TransparentFareBreakdown {
    const isBulky = options.complexityType === 'bulky_items';
    const isFragile = options.complexityType === 'delicate_items';
    const isMultiStop = options.complexityType === 'multi_stop';

    // Note: options.categoryBasePriceMWK is intentionally not forwarded.
    // See the doc comment on this method.
    const result = this.calculateAuthoritativeFare({
      category: options.category,
      city: options.city,
      travelDistanceRange: options.travelDistance,
      urgency: options.urgency,
      originArea: options.originArea,
      destinationArea: options.destinationArea,
      transportMode: options.transportMode,
      cargoWeightKg: isBulky ? 16 : undefined,
      isFragile,
      additionalStopsCount: isMultiStop ? 1 : 0,
    });

    return result.transparentFareBreakdown;
  }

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
