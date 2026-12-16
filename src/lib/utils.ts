import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { MalawiCity, TaskCategory, TaskUrgency, TravelDistanceRange, TransparentFareBreakdown } from '../types';
import { PricingRulesRegistry } from '../data/demoPricingRulesRegistry';
import { APPROVED_DISTANCE_BANDS_MWK } from '../services/pricing.service';
export { MINIMUM_SERVICE_FEE_MWK } from '../services/pricing.service';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format numerical amounts in Malawi Kwacha (MWK)
 * Example: 10500 -> "K10,500"
 */
export function formatMWK(amount: number): string {
  const formatted = new Intl.NumberFormat('en-MW', {
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
  
  return `K${formatted}`;
}

/**
 * Format Malawian phone numbers
 * Example: "0999123456" -> "+265 999 123 456"
 */
export function formatMalawiPhone(phone: string): string {
  const cleaned = phone.replace(/\D/g, '');
  if (cleaned.startsWith('265')) {
    const num = cleaned.slice(3);
    return `+265 ${num.slice(0, 3)} ${num.slice(3, 6)} ${num.slice(6)}`;
  }
  if (cleaned.startsWith('0')) {
    const num = cleaned.slice(1);
    return `+265 ${num.slice(0, 3)} ${num.slice(3, 6)} ${num.slice(6)}`;
  }
  return phone;
}

export interface TravelDistanceOption {
  id: TravelDistanceRange;
  label: string;
  distanceDesc: string;
  fullTitle: string;
  rangeKm: string;
  feeMWK: number;
  isDefault?: boolean;
}

export const TRAVEL_DISTANCE_OPTIONS: TravelDistanceOption[] = [
  {
    id: 'same_area',
    label: 'Same area / nearby',
    distanceDesc: 'up to 2 km',
    fullTitle: 'Same area / nearby — up to 2 km',
    rangeKm: '0 – 2 km',
    feeMWK: APPROVED_DISTANCE_BANDS_MWK.same_area,
  },
  {
    id: 'short_trip',
    label: 'Short trip',
    distanceDesc: '3 to 5 km',
    fullTitle: 'Short trip — 3 to 5 km',
    rangeKm: '3 – 5 km',
    feeMWK: APPROVED_DISTANCE_BANDS_MWK.short_trip,
  },
  {
    id: 'medium_trip',
    label: 'Medium trip',
    distanceDesc: '6 to 10 km',
    fullTitle: 'Medium trip — 6 to 10 km',
    rangeKm: '6 – 10 km',
    feeMWK: APPROVED_DISTANCE_BANDS_MWK.medium_trip,
  },
  {
    id: 'longer_trip',
    label: 'Longer trip',
    distanceDesc: '11 to 20 km',
    fullTitle: 'Longer trip — 11 to 20 km',
    rangeKm: '11 – 20 km',
    feeMWK: APPROVED_DISTANCE_BANDS_MWK.longer_trip,
  },
  {
    id: 'not_sure',
    label: 'I am not sure',
    distanceDesc: 'Standard demo estimate (approx. 4 km)',
    fullTitle: 'I am not sure (default ~4 km estimate)',
    rangeKm: 'Default estimate (~4 km)',
    feeMWK: APPROVED_DISTANCE_BANDS_MWK.not_sure,
    isDefault: true,
  },
];

export function getTravelDistanceOption(range?: TravelDistanceRange): TravelDistanceOption {
  const active = PricingRulesRegistry.getActiveRules();
  const baseOpt = TRAVEL_DISTANCE_OPTIONS.find((opt) => opt.id === range) || TRAVEL_DISTANCE_OPTIONS[4];
  const activeFee = active.distanceBands[baseOpt.id] ?? baseOpt.feeMWK;
  return {
    ...baseOpt,
    feeMWK: activeFee,
  };
}

/**
 * Transparent demo fare calculator for TUMA V0.1
 * Produces a clear, explainable breakdown:
 * - Base Service Fee (by Category / City from Active Pricing Rules)
 * - Travel Distance Fee (from Active Pricing Rules)
 * - Urgency Fee (from Active Pricing Rules)
 * - Task Complexity Adjustment (from Active Pricing Rules)
 * - Estimated TUMA Service Fee
 * - Estimated Runner Earnings (Display in MWK only)
 */
export function calculateTransparentDemoFare({
  category = 'grocery_market',
  city = 'Lilongwe',
  travelDistance = 'short_trip',
  urgency = 'standard',
  categoryBasePriceMWK,
  complexityType,
}: {
  category?: TaskCategory | string;
  city?: MalawiCity | string;
  travelDistance?: TravelDistanceRange;
  urgency?: TaskUrgency | string;
  categoryBasePriceMWK?: number;
  complexityType?: 'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items';
}): TransparentFareBreakdown {
  return PricingRulesRegistry.calculateTransparentDemoFare({
    category,
    city: String(city),
    travelDistance,
    urgency,
    categoryBasePriceMWK,
    complexityType,
  });
}


/**
 * Legacy wrapper for backwards compatibility
 */
export function calculateTaskPricingMWK({
  baseFareMWK = 3500,
  distanceKm = 4,
  urgency = 'standard',
  itemBudgetEstimateMWK = 0,
}: {
  baseFareMWK?: number;
  distanceKm?: number;
  urgency?: 'standard' | 'express' | 'same_day' | 'scheduled';
  itemBudgetEstimateMWK?: number;
}) {
  const perKmRateMWK = 650;
  const distanceFeeMWK = Math.round(distanceKm * perKmRateMWK);

  let urgencyMultiplier = 1.0;
  if (urgency === 'scheduled') urgencyMultiplier = 0.95;
  if (urgency === 'standard') urgencyMultiplier = 1.0;
  if (urgency === 'same_day') urgencyMultiplier = 1.2;
  if (urgency === 'express') urgencyMultiplier = 1.5;

  const runnerFare = Math.round((baseFareMWK + distanceFeeMWK) * urgencyMultiplier);
  const platformFeeMWK = Math.round(runnerFare * 0.12);
  const runnerPayoutMWK = runnerFare;
  const serviceFeeMWK = runnerFare + platformFeeMWK;
  const totalCustomerEstimateMWK = serviceFeeMWK + itemBudgetEstimateMWK;

  return {
    currency: 'MWK' as const,
    baseFareMWK,
    distanceKm,
    distanceFeeMWK,
    urgencyMultiplier,
    itemBudgetEstimateMWK,
    serviceFeeMWK,
    runnerPayoutMWK,
    totalCustomerEstimateMWK,
  };
}
