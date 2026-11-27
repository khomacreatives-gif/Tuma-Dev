import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import {
  createIntegrationPilotConfigurationFixture,
  ensureValidIntegrationPilotConfiguration,
  runAfterPilotConfigurationFixtureValidation,
  validateIntegrationPilotConfigurationFixture,
} from '../utils/integrationPilotConfiguration';
import type { PilotLaunchSettings } from '../types';

const require = createRequire(import.meta.url);
const backendPilot = require('../../functions/pilot-availability.js');
const pricing = require('../../functions/payment-pricing.js');

function cloneFixture(): PilotLaunchSettings {
  return structuredClone(createIntegrationPilotConfigurationFixture());
}

describe('integration pilot configuration fixture', () => {
  it('uses the authoritative parser and contains the minimal supported task configuration', () => {
    const fixture = createIntegrationPilotConfigurationFixture();
    const parsed = backendPilot.parseStrictPilotConfiguration(fixture);

    expect(parsed.valid).toBe(true);
    expect(fixture.status).toBe('open');
    expect(fixture.cityHub).toBe('Lilongwe');
    expect(fixture.activeCities).toEqual(['Lilongwe']);
    expect(fixture.activeAreasByCity).toEqual({
      Lilongwe: ['Area 3', 'Area 47'],
      Blantyre: [],
      Zomba: [],
      Mzuzu: [],
    });
    expect(fixture.availableCategoryIds).toEqual(['pickup_delivery']);
    expect(fixture.serviceHours).toEqual(['morning', 'afternoon']);
    expect(fixture.capacity).toBe('normal');
  });

  it('uses existing authoritative pricing without a separate Firestore pricing configuration', () => {
    const fare = pricing.calculateAuthoritativeServiceFare({
      category: 'pickup_delivery',
      pickup: { area: 'Area 3' },
      destination: { area: 'Area 47' },
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
    });

    expect(fare).toEqual({
      baseServiceFeeMWK: 5000,
      travelDistanceFeeMWK: 2500,
      urgencyFeeMWK: 0,
      complexityAdjustmentFeeMWK: 0,
      serviceFeeTotalMWK: 7500,
      runnerEarningsMWK: 6000,
      tumaCommissionMWK: 1500,
    });
  });

  it('rejects missing mandatory fields', () => {
    for (const field of [
      'status',
      'capacity',
      'cityHub',
      'activeCities',
      'activeAreasByCity',
      'availableCategoryIds',
      'serviceHours',
    ]) {
      const fixture = cloneFixture() as unknown as Record<string, unknown>;
      delete fixture[field];
      expect(() => validateIntegrationPilotConfigurationFixture(fixture), field).toThrow(
        'Pilot configuration fixture rejected'
      );
    }
  });

  it.each([
    ['unsupported status', { status: 'enabled' }],
    ['unsupported capacity', { capacity: 'unlimited' }],
    ['unsupported city hub', { cityHub: 'Salima' }],
    ['unsupported active city', { activeCities: ['Salima'] }],
    ['unsupported area', { activeAreasByCity: { ...cloneFixture().activeAreasByCity, Lilongwe: ['Area 15'] } }],
    ['unsupported category', { availableCategoryIds: ['arbitrary_category'] }],
    ['invalid service hours', { serviceHours: ['morning', 'closed'] }],
  ])('rejects %s', (_name, override) => {
    const fixture = { ...cloneFixture(), ...override };
    expect(() => validateIntegrationPilotConfigurationFixture(fixture)).toThrow(
      'Pilot configuration fixture rejected'
    );
  });

  it('rejects an invalid fixture before Firestore reads, writes, or service startup', async () => {
    const fixture = { ...cloneFixture(), status: undefined };
    const readCurrent = vi.fn(async () => ({ exists: false }));
    const writeFixture = vi.fn(async () => undefined);
    const startServices = vi.fn(async () => 'started');

    await expect(
      runAfterPilotConfigurationFixtureValidation(fixture, async (validated) => {
        await ensureValidIntegrationPilotConfiguration(validated, readCurrent, writeFixture);
        return startServices();
      })
    ).rejects.toThrow('Pilot configuration fixture rejected');

    expect(readCurrent).not.toHaveBeenCalled();
    expect(writeFixture).not.toHaveBeenCalled();
    expect(startServices).not.toHaveBeenCalled();
  });

  it('does not write when a mandatory field is missing', async () => {
    const fixture = { ...cloneFixture(), serviceHours: undefined };
    const readCurrent = vi.fn(async () => ({ exists: false }));
    const writeFixture = vi.fn(async () => undefined);

    await expect(
      ensureValidIntegrationPilotConfiguration(fixture, readCurrent, writeFixture)
    ).rejects.toThrow('Pilot configuration fixture rejected');
    expect(readCurrent).not.toHaveBeenCalled();
    expect(writeFixture).not.toHaveBeenCalled();
  });

  it.each([
    ['unsupported city', { cityHub: 'Salima' }],
    ['unsupported category', { availableCategoryIds: ['arbitrary_category'] }],
    ['invalid service hours', { serviceHours: ['closed', 'morning'] }],
  ])('does not seed after %s', async (_name, override) => {
    const fixture = { ...cloneFixture(), ...override };
    const readCurrent = vi.fn(async () => ({ exists: false }));
    const writeFixture = vi.fn(async () => undefined);

    await expect(
      ensureValidIntegrationPilotConfiguration(fixture, readCurrent, writeFixture)
    ).rejects.toThrow('Pilot configuration fixture rejected');
    expect(readCurrent).not.toHaveBeenCalled();
    expect(writeFixture).not.toHaveBeenCalled();
  });

  it('seeds a valid fixture once when the emulator document is absent', async () => {
    const fixture = createIntegrationPilotConfigurationFixture();
    const readCurrent = vi.fn(async () => ({ exists: false }));
    const writeFixture = vi.fn(async () => undefined);

    const result = await ensureValidIntegrationPilotConfiguration(fixture, readCurrent, writeFixture);

    expect(result.seeded).toBe(true);
    expect(writeFixture).toHaveBeenCalledTimes(1);
    expect(writeFixture).toHaveBeenCalledWith(fixture);
  });

  it('preserves and validates an existing configuration without overwriting it', async () => {
    const existing = createIntegrationPilotConfigurationFixture();
    const readCurrent = vi.fn(async () => ({ exists: true, data: () => existing }));
    const writeFixture = vi.fn(async () => undefined);

    const result = await ensureValidIntegrationPilotConfiguration(
      createIntegrationPilotConfigurationFixture(),
      readCurrent,
      writeFixture
    );

    expect(result.seeded).toBe(false);
    expect(result.configuration.activeCities).toEqual(['Lilongwe']);
    expect(writeFixture).not.toHaveBeenCalled();
  });

  it('refuses an invalid existing configuration without replacing it', async () => {
    const existing = { ...cloneFixture(), capacity: 'unlimited' };
    const readCurrent = vi.fn(async () => ({ exists: true, data: () => existing }));
    const writeFixture = vi.fn(async () => undefined);

    await expect(
      ensureValidIntegrationPilotConfiguration(
        createIntegrationPilotConfigurationFixture(),
        readCurrent,
        writeFixture
      )
    ).rejects.toThrow('Pilot configuration fixture rejected');
    expect(writeFixture).not.toHaveBeenCalled();
  });
});
