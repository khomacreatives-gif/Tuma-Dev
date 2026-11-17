import { describe, it, expect } from 'vitest';
import { PricingEngine, MINIMUM_SERVICE_FEE_MWK } from '../services/pricing.service';
import { TaskService } from '../services/task.service';

describe('TUMA Final Pricing, Transport Tariffs and Revenue Split Tests', () => {
  it('enforces minimum service fee of K5,000 for standard tasks', () => {
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'grocery_market',
      city: 'Lilongwe',
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
    });

    expect(result.baseServiceFeeMWK).toBeGreaterThanOrEqual(MINIMUM_SERVICE_FEE_MWK);
    expect(result.serviceFeeTotalMWK).toBeGreaterThanOrEqual(MINIMUM_SERVICE_FEE_MWK);
    expect(result.currency).toBe('MWK');
  });

  it('correctly calculates explicit Lilongwe origin-destination transport tariffs', () => {
    // Area 22 to Lilongwe Town - Public transport (K2,000)
    const t1 = PricingEngine.calculateAuthoritativeFare({
      originArea: 'Area 22',
      destinationArea: 'Lilongwe Town',
      transportMode: 'public_transport',
    });
    expect(t1.travelDistanceFeeMWK).toBe(2000);

    // Area 22 to Lilongwe Town - Boda boda (K5,000)
    const t2 = PricingEngine.calculateAuthoritativeFare({
      originArea: 'Area 22',
      destinationArea: 'Lilongwe Town',
      transportMode: 'boda_boda',
    });
    expect(t2.travelDistanceFeeMWK).toBe(5000);

    // Area 25 to Lilongwe Town - Public transport (K5,000)
    const t3 = PricingEngine.calculateAuthoritativeFare({
      originArea: 'Area 25',
      destinationArea: 'Lilongwe Town',
      transportMode: 'public_transport',
    });
    expect(t3.travelDistanceFeeMWK).toBe(5000);

    // Area 25 to Lilongwe Town - Boda boda (K15,000)
    const t4 = PricingEngine.calculateAuthoritativeFare({
      originArea: 'Area 25',
      destinationArea: 'Lilongwe Town',
      transportMode: 'boda_boda',
    });
    expect(t4.travelDistanceFeeMWK).toBe(15000);
  });

  it('keeps item budget separate from TUMA service fee and runner commission', () => {
    const itemBudget = 30000;
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'grocery_market',
      city: 'Lilongwe',
      travelDistanceRange: 'medium_trip',
      urgency: 'same_day',
      itemBudgetEstimateMWK: itemBudget,
    });

    expect(result.itemBudgetEstimateMWK).toBe(itemBudget);
    expect(result.totalCustomerEstimateMWK).toBe(result.serviceFeeTotalMWK + itemBudget);
    expect(result.serviceFeeTotalMWK).toBeLessThan(result.totalCustomerEstimateMWK);
  });

  it('ensures balanced 80/20 revenue split (runner earnings + tuma commission === service fee total)', () => {
    const result = PricingEngine.calculateAuthoritativeFare({
      category: 'pharmacy_medical',
      city: 'Blantyre',
      travelDistanceRange: 'longer_trip',
      urgency: 'express',
      cargoWeightKg: 8,
      isFragile: true,
      waitingMinutes: 60,
    });

    expect(result.serviceFeeTotalMWK).toBe(result.runnerEarningsMWK + result.tumaCommissionMWK);
    expect(result.runnerEarningsMWK).toBe(Math.round(result.serviceFeeTotalMWK * 0.80));
    expect(result.tumaCommissionMWK).toBe(result.serviceFeeTotalMWK - result.runnerEarningsMWK);
  });

  it('builds canonical task with correct initial state and validation', () => {
    const task = TaskService.buildCanonicalTask({
      customerId: 'cust_123',
      customerName: 'Thandiwe Phiri',
      customerPhone: '+265991234567',
      category: 'grocery_market',
      categoryTitle: 'Grocery & Market Pickup',
      title: 'Weekend Grocery Run',
      description: 'Buy maize flour, tomatoes and cooking oil from local market.',
      cityHub: 'Lilongwe',
      pickup: {
        area: 'Area 18 Market',
        specificAddress: 'Stall 42',
      },
      destination: {
        area: 'Area 10',
        specificAddress: 'Plot 10/215',
      },
      travelDistanceRange: 'short_trip',
      travelDistanceLabel: 'Short trip (3-5 km)',
      preferredTime: 'Today, ASAP',
      urgency: 'standard',
      fareBreakdown: {
        baseServiceFee: 5000,
        travelDistanceFee: 2500,
        urgencyFee: 0,
        complexityAdjustmentFee: 0,
        serviceFeeTotal: 7500,
        runnerEstimatedEarningsMWK: 6000,
        currency: 'MWK',
        city: 'Lilongwe',
        travelDistance: 'short_trip',
      },
      estimatedFareMWK: 7500,
      paymentPreference: 'mobile_money',
      hasItemBudget: true,
      itemBudgetMWK: 25000,
      itemBudgetNote: 'Strictly keep receipt.',
    });

    expect(task.id).toBeDefined();
    expect(task.customerId).toBe('cust_123');
    expect(task.status).toBe('request_received');
    expect(task.fareBreakdown.serviceFeeTotal).toBe(7500);
    expect(task.itemBudgetMWK).toBe(25000);
    expect(Array.isArray(task.timeline)).toBe(true);
    expect(task.timeline.length).toBeGreaterThan(0);
  });
});
