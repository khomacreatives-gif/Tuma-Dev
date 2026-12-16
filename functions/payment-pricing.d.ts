export interface ServerPricingTask {
  category: string;
  travelDistanceRange: string;
  urgency: string;
  baseServiceFee?: number;
  transportMode?: string;
  pickup?: { area?: string };
  destination?: { area?: string };
}

export interface ServerFareResult {
  baseServiceFeeMWK: number;
  travelDistanceFeeMWK: number;
  urgencyFeeMWK: number;
  complexityAdjustmentFeeMWK: number;
  serviceFeeTotalMWK: number;
  runnerEarningsMWK: number;
  tumaCommissionMWK: number;
}

export interface QuotedFareCheck {
  matches: boolean;
  authoritativeFareMWK: number;
  quotedFareMWK: number | null;
}

export function calculateAuthoritativeServiceFare(task: ServerPricingTask): ServerFareResult;
export function taskFareMatchesAuthoritativeFare(task: unknown, fare: ServerFareResult): boolean;
export function getOriginDestinationTariff(
  origin?: string,
  destination?: string,
  transportMode?: string
): number | null;
export function checkQuotedFareAgainstAuthoritative(
  quotedFareMWK: unknown,
  fare: ServerFareResult
): QuotedFareCheck;

export const MINIMUM_SERVICE_FEE_MWK: number;
export const DISTANCE_FEES_MWK: Record<string, number>;
export const URGENCY_FEES_MWK: Record<string, number>;
