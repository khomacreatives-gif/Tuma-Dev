/**
 * Fare contract: the client's quote and the server's charge must be identical.
 *
 * History: three independent fare tables once disagreed (src/data/tumaData.ts
 * category basePriceMWK, src/data/demoPricingRulesRegistry.ts fallback bands,
 * and functions/payment-pricing.js). The wizard showed the client figure on the
 * review screen while the server charged its own, so every customer was quoted
 * 300–2,200 MWK less than they were charged.
 *
 * These tests fail if that ever happens again. They exercise the real engines
 * on both sides over the full input space, not fixtures.
 */

import { describe, it, expect } from 'vitest';
import { PricingEngine } from '../services/pricing.service';
import {
  INITIAL_BASE_FEES_MWK,
  INITIAL_DISTANCE_BANDS_MWK,
  INITIAL_URGENCY_FEES_MWK,
} from '../data/demoPricingRulesRegistry';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const serverPricing = require('../../functions/payment-pricing.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const fareConfig = require('../../functions/pricing-config.js');

const CATEGORIES = fareConfig.TASK_CATEGORIES as string[];
const DISTANCES = Object.keys(fareConfig.DISTANCE_FEES_MWK);
const URGENCIES = Object.keys(fareConfig.URGENCY_FEES_MWK);

describe('pricing single source of truth', () => {
  it('client and server read the same distance bands', () => {
    expect(fareConfig.DISTANCE_FEES_MWK).toEqual({
      same_area: 1500,
      short_trip: 2500,
      medium_trip: 4000,
      longer_trip: 6500,
      not_sure: 2500,
    });
  });

  it('client and server read the same urgency fees', () => {
    expect(fareConfig.URGENCY_FEES_MWK).toEqual({
      standard: 0,
      scheduled: 0,
      same_day: 1000,
      express: 2500,
    });
  });

  it('server rejects a base service fee below the minimum', () => {
    expect(() =>
      serverPricing.calculateAuthoritativeServiceFare({
        category: 'grocery_market',
        travelDistanceRange: 'short_trip',
        urgency: 'standard',
        baseServiceFee: 4999,
      })
    ).toThrow(/Invalid base service fee/);
  });

  it('server rejects an unknown category', () => {
    expect(() =>
      serverPricing.calculateAuthoritativeServiceFare({
        category: 'not_a_real_category',
        travelDistanceRange: 'short_trip',
        urgency: 'standard',
      })
    ).toThrow(/Unsupported task category/);
  });

  describe('client quote equals server charge for every combination', () => {
    const cases: Array<{ category: string; distance: string; urgency: string }> = [];
    for (const category of CATEGORIES) {
      for (const distance of DISTANCES) {
        for (const urgency of URGENCIES) {
          cases.push({ category, distance, urgency });
        }
      }
    }

    it.each(cases)(
      'category=$category distance=$distance urgency=$urgency',
      ({ category, distance, urgency }) => {
        const client = PricingEngine.calculateTransparentFare({
          category,
          travelDistance: distance as never,
          urgency,
        });

        const server = serverPricing.calculateAuthoritativeServiceFare({
          category,
          travelDistanceRange: distance,
          urgency,
        });

        expect(client.serviceFeeTotal).toBe(server.serviceFeeTotalMWK);
        expect(client.baseServiceFee).toBe(server.baseServiceFeeMWK);
        expect(client.travelDistanceFee).toBe(server.travelDistanceFeeMWK);
        expect(client.urgencyFee).toBe(server.urgencyFeeMWK);
        // Runner earnings must match exactly — the client used to round to the
        // nearest 100 MWK while the server used the exact 80/20 split.
        expect(client.runnerEstimatedEarningsMWK).toBe(server.runnerEarningsMWK);
      }
    );
  });

  it('ignores a categoryBasePriceMWK passed by an older call site', () => {
    const withBase = PricingEngine.calculateTransparentFare({
      category: 'grocery_market',
      travelDistance: 'short_trip',
      urgency: 'standard',
      categoryBasePriceMWK: 5500,
    });
    const withoutBase = PricingEngine.calculateTransparentFare({
      category: 'grocery_market',
      travelDistance: 'short_trip',
      urgency: 'standard',
    });
    expect(withBase.serviceFeeTotal).toBe(withoutBase.serviceFeeTotal);
    expect(withBase.serviceFeeTotal).toBe(5000 + 2500);
  });

  it('zone tariff overrides the distance band identically on both sides', () => {
    const client = PricingEngine.calculateTransparentFare({
      category: 'pickup_delivery',
      travelDistance: 'same_area',
      urgency: 'standard',
      originArea: 'Area 25',
      destinationArea: 'Lilongwe Town',
    });
    const server = serverPricing.calculateAuthoritativeServiceFare({
      category: 'pickup_delivery',
      travelDistanceRange: 'same_area',
      urgency: 'standard',
      pickup: { area: 'Area 25' },
      destination: { area: 'Lilongwe Town' },
    });
    expect(client.travelDistanceFee).toBe(5000);
    expect(client.serviceFeeTotal).toBe(server.serviceFeeTotalMWK);
  });
});

describe('admin pricing simulator mirrors the real table', () => {
  // The admin "Pricing Rules" screen seeds from demoPricingRulesRegistry. If it
  // drifts from functions/pricing-config.js, an operator tunes numbers that
  // have no effect and the screen contradicts what customers are billed.
  it('base fees equal the platform minimum', () => {
    for (const [category, fee] of Object.entries(INITIAL_BASE_FEES_MWK)) {
      expect({ category, fee }).toEqual({ category, fee: fareConfig.MINIMUM_SERVICE_FEE_MWK });
    }
  });

  it('distance bands equal the authoritative bands', () => {
    expect(INITIAL_DISTANCE_BANDS_MWK).toEqual(fareConfig.DISTANCE_FEES_MWK);
  });

  it('urgency fees equal the authoritative fees', () => {
    expect(INITIAL_URGENCY_FEES_MWK).toEqual({
      standardMWK: fareConfig.URGENCY_FEES_MWK.standard,
      sameDayMWK: fareConfig.URGENCY_FEES_MWK.same_day,
      expressMWK: fareConfig.URGENCY_FEES_MWK.express,
    });
  });
});

describe('price drift guard', () => {
  const fare = serverPricing.calculateAuthoritativeServiceFare({
    category: 'pickup_delivery',
    travelDistanceRange: 'short_trip',
    urgency: 'standard',
  });

  it('accepts an exact match', () => {
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(fare.serviceFeeTotalMWK, fare).matches).toBe(true);
  });

  it('accepts an absent quote (older clients and API consumers)', () => {
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(undefined, fare).matches).toBe(true);
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(null, fare).matches).toBe(true);
  });

  it('rejects a quote one kwacha low', () => {
    const result = serverPricing.checkQuotedFareAgainstAuthoritative(fare.serviceFeeTotalMWK - 1, fare);
    expect(result.matches).toBe(false);
    expect(result.authoritativeFareMWK).toBe(fare.serviceFeeTotalMWK);
  });

  it('rejects a quote one kwacha high', () => {
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(fare.serviceFeeTotalMWK + 1, fare).matches).toBe(false);
  });

  it('rejects a non-integer or non-numeric quote', () => {
    expect(serverPricing.checkQuotedFareAgainstAuthoritative('7500', fare).matches).toBe(false);
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(7500.5, fare).matches).toBe(false);
    expect(serverPricing.checkQuotedFareAgainstAuthoritative(NaN, fare).matches).toBe(false);
  });
});
