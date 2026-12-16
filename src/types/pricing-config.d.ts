/**
 * Type declarations for the shared fare configuration.
 *
 * The runtime file is functions/pricing-config.js — ESM `export const`
 * syntax inside the CommonJS functions/ package (consumed via Node >=22
 * require(esm) on the server and ESM named imports in the browser). This file
 * gives TypeScript a precise shape instead of the loose `any` that the
 * generic `declare module '../../functions/*.js'` wildcard would produce.
 */
declare module '../../functions/pricing-config.js' {
  export const MINIMUM_SERVICE_FEE_MWK: number;
  export const RUNNER_LABOUR_SHARE_PERCENT: number;
  export const TUMA_LABOUR_COMMISSION_PERCENT: number;
  export const LILONGWE_ZONE_TARIFFS: Record<string, Record<string, number>>;
  export const DISTANCE_FEES_MWK: Record<string, number>;
  export const URGENCY_FEES_MWK: Record<string, number>;
  export const HANDLING_SURCHARGES_MWK: {
    standardUnder5kg: number;
    medium5to15kg: number;
    heavy15to30kg: number;
    fragileCare: number;
    additionalStopPerPoint: number;
  };
  export const TASK_CATEGORIES: string[];
}
