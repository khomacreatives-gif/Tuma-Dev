export interface ServerPricingTask {
  category: string;
  travelDistanceRange: string;
  urgency: string;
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

export function calculateAuthoritativeServiceFare(task: ServerPricingTask): ServerFareResult;
export function taskFareMatchesAuthoritativeFare(task: unknown, fare: ServerFareResult): boolean;
