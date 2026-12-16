/**
 * TUMA Fare Configuration — SINGLE SOURCE OF TRUTH
 *
 * This file is the only place fare numbers are allowed to live.
 *
 * Consumers:
 *   - functions/payment-pricing.js   (CommonJS, server-side authoritative engine)
 *   - src/services/pricing.service.ts (re-exports for the browser bundle)
 *
 * Why it lives under functions/ and is CommonJS:
 *   The Netlify bundler walks functions/ and the browser bundler walks src/.
 *   A plain CJS file is readable by both, so the customer's quote and the
 *   server's charge are guaranteed to be derived from the same constants.
 *   Before this file existed, three independent fare tables disagreed and
 *   customers were quoted 300–2,200 MWK less than they were charged.
 *
 * CHANGING A PRICE: edit here, then run `npm test`. The contract test
 * (src/__tests__/pricingSingleSourceOfTruth.test.ts) asserts that the client
 * engine and the server engine produce identical figures for every
 * category × distance × urgency combination. It will fail if they diverge.
 */

/** Minimum base service fee. The server rejects any task priced below this. */
export const MINIMUM_SERVICE_FEE_MWK = 5000;

/** Runner share of commissionable revenue, in percent. */
export const RUNNER_LABOUR_SHARE_PERCENT = 80;

/** TUMA share of commissionable revenue, in percent. */
export const TUMA_LABOUR_COMMISSION_PERCENT = 20;

/**
 * Origin → destination zone tariffs, keyed `${origin}_${destination}`.
 * A matching zone tariff overrides the distance-band fee entirely.
 */
export const LILONGWE_ZONE_TARIFFS = {
  'Area 22_Lilongwe Town': {
    public_transport: 2000,
    boda_boda: 5000,
  },
  'Area 25_Lilongwe Town': {
    public_transport: 5000,
    boda_boda: 15000,
  },
};

/** Travel distance band fees (MWK). */
export const DISTANCE_FEES_MWK = {
  same_area: 1500,
  short_trip: 2500,
  medium_trip: 4000,
  longer_trip: 6500,
  not_sure: 2500,
};

/** Urgency surcharges (MWK). `scheduled` is deliberately free. */
export const URGENCY_FEES_MWK = {
  standard: 0,
  scheduled: 0,
  same_day: 1000,
  express: 2500,
};

/**
 * Handling surcharges. Charged server-side by functions/payment-pricing.js
 * from task.cargoWeightKg / task.isFragile / task.additionalStopsCount (the
 * same inputs the client engine accepts) and included in commissionable
 * revenue as complexityAdjustmentFee. Keep the threshold logic in both
 * engines in lockstep — pricingSingleSourceOfTruth.test.ts covers it.
 */
export const HANDLING_SURCHARGES_MWK = {
  standardUnder5kg: 0,
  medium5to15kg: 2500,
  heavy15to30kg: 6250,
  fragileCare: 2500,
  additionalStopPerPoint: 3750,
};

/** Categories the server will price. Anything else is rejected. */
export const TASK_CATEGORIES = [
  'grocery_market',
  'pickup_delivery',
  'pharmacy_medical',
  'document_courier',
  'queue_standing',
  'personal_errand',
  'custom_task',
  'hardware_supplies',
  'custom_errand',
];

