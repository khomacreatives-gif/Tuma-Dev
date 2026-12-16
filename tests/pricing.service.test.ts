import { describe, expect, it } from 'vitest';

import { calculateAuthoritativeServiceFare } from '../functions/payment-pricing.js';
import { PricingEngine } from '../src/services/pricing.service';

describe('authoritative pricing', () => {
  it('physical errand uses minimum fare and preserves exact MWK split', () => {
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'pickup_delivery',
      city: 'Lilongwe',
      distanceKm: 5,
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
    });

    expect(result.baseServiceFeeMWK).toBe(5000);
    expect(result.travelDistanceFeeMWK).toBe(2500);
    expect(result.serviceFeeTotalMWK).toBe(7500);
    expect(result.runnerEarningsMWK).toBe(6000);
    expect(result.tumaCommissionMWK).toBe(1500);
    expect(result.serviceFeeTotalMWK).toBe(result.runnerEarningsMWK + result.tumaCommissionMWK);
  });

  it('heavy cargo and express urgency remain in balance and reflect approved pricing', () => {
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'grocery_market',
      city: 'Blantyre',
      distanceKm: 9,
      travelDistanceRange: 'medium_trip',
      urgency: 'express',
      cargoWeightKg: 16,
      additionalStopsCount: 1,
    });

    expect(result.travelDistanceFeeMWK).toBe(4000);
    expect(result.urgencyFeeMWK).toBe(2500);
    expect(result.handlingFeeMWK).toBe(6250 + 3750);
    expect(result.serviceFeeTotalMWK).toBe(5000 + 4000 + 2500 + 10000);
    expect(result.serviceFeeTotalMWK).toBe(result.runnerEarningsMWK + result.tumaCommissionMWK);
  });

  it('digital service pricing follows the approved MWK page tiers', () => {
    // Current approved regime (functions/pricing-config.js): digital tasks
    // price at the K5,000 minimum base with no transport fee, 80/20 split.
    // (This previously expected a superseded K9,500 / 70-30 regime that
    // exists nowhere in pricing-config.js.)
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'document_formatting',
      city: 'Lilongwe',
      isDigitalService: true,
      pageCount: 8,
    });

    expect(result.baseServiceFeeMWK).toBe(5000);
    expect(result.runnerEarningsMWK).toBe(4000);
    expect(result.tumaCommissionMWK).toBe(1000);
    expect(result.serviceFeeTotalMWK).toBe(5000);
    expect(result.serviceFeeTotalMWK).toBe(result.runnerEarningsMWK + result.tumaCommissionMWK);
  });

  it('server engine charges handling surcharges identically to the client', () => {
    const task = {
      category: 'grocery_market',
      travelDistanceRange: 'medium_trip' as const,
      urgency: 'express' as const,
      cargoWeightKg: 16,
      additionalStopsCount: 1,
    };
    const clientFare = PricingEngine.calculateAuthoritativeFare(task);
    const serverFare = calculateAuthoritativeServiceFare(task);

    expect(serverFare.complexityAdjustmentFeeMWK).toBe(6250 + 3750);
    expect(serverFare.serviceFeeTotalMWK).toBe(clientFare.serviceFeeTotalMWK);
    expect(serverFare.runnerEarningsMWK).toBe(clientFare.runnerEarningsMWK);
  });

  it('Firebase payment pricing stays aligned with the client pricing engine', () => {
    const distanceRanges = ['same_area', 'short_trip', 'medium_trip', 'longer_trip', 'not_sure'] as const;
    const urgencies = ['standard', 'scheduled', 'same_day', 'express'] as const;

    for (const travelDistanceRange of distanceRanges) {
      for (const urgency of urgencies) {
        const task = { category: 'pickup_delivery', travelDistanceRange, urgency };
        const clientFare = PricingEngine.calculateAuthoritativeFare(task);
        const serverFare = calculateAuthoritativeServiceFare(task);

        expect(serverFare.serviceFeeTotalMWK).toBe(clientFare.serviceFeeTotalMWK);
        expect(serverFare.runnerEarningsMWK).toBe(clientFare.runnerEarningsMWK);
        expect(serverFare.tumaCommissionMWK).toBe(clientFare.tumaCommissionMWK);
      }
    }
  });
});
