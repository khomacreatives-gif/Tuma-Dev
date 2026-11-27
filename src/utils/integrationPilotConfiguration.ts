import { createRequire } from 'node:module';
import type { PilotLaunchSettings } from '../types';

interface BackendPilotAvailability {
  buildBootstrapOpenPilotConfiguration(): PilotLaunchSettings;
  parseStrictPilotConfiguration(raw: unknown):
    | { valid: true; config: PilotLaunchSettings }
    | { valid: false; errorCode: string; errorMessage: string; config: PilotLaunchSettings };
}

const require = createRequire(import.meta.url);
const pilotAvailability = require('../../functions/pilot-availability.js') as BackendPilotAvailability;

const TEST_CITY = 'Lilongwe' as const;
const TEST_CATEGORY = 'pickup_delivery' as const;
const TASK_AREAS = ['Area 3', 'Area 47'] as const;

/** Build a narrowly scoped emulator fixture from the backend's supported bootstrap values. */
export function createIntegrationPilotConfigurationFixture(): PilotLaunchSettings {
  const bootstrap = pilotAvailability.buildBootstrapOpenPilotConfiguration();
  const activeAreas = bootstrap.activeAreasByCity[TEST_CITY].filter((area) =>
    TASK_AREAS.includes(area as (typeof TASK_AREAS)[number])
  );
  if (activeAreas.length !== TASK_AREAS.length) {
    throw new Error(
      `[IntegrationRunner] Pilot fixture cannot use task areas ${TASK_AREAS.join(', ')}; ` +
        'they are not all present in the backend bootstrap configuration.'
    );
  }

  const categoryIndex = bootstrap.availableCategoryIds.indexOf(TEST_CATEGORY);
  const categoryName = bootstrap.availableCategories[categoryIndex];
  if (categoryIndex < 0 || typeof categoryName !== 'string') {
    throw new Error(
      `[IntegrationRunner] Pilot fixture category '${TEST_CATEGORY}' is missing from the backend bootstrap configuration.`
    );
  }

  return validateIntegrationPilotConfigurationFixture({
    ...bootstrap,
    cityHub: TEST_CITY,
    activeCities: [TEST_CITY],
    activeAreasByCity: {
      Lilongwe: activeAreas,
      Blantyre: [],
      Zomba: [],
      Mzuzu: [],
    },
    activeServiceAreas: [...activeAreas],
    availableCategoryIds: [TEST_CATEGORY],
    availableCategories: [categoryName],
  });
}

/** Validate through the authoritative backend parser and return its canonical result. */
export function validateIntegrationPilotConfigurationFixture(raw: unknown): PilotLaunchSettings {
  const parsed = pilotAvailability.parseStrictPilotConfiguration(raw);
  if (!parsed.valid) {
    throw new Error(
      `[IntegrationRunner] Pilot configuration fixture rejected (${parsed.errorCode}): ${parsed.errorMessage}`
    );
  }
  return parsed.config;
}

/** The continuation cannot run unless the fixture has passed the authoritative parser. */
export async function runAfterPilotConfigurationFixtureValidation<T>(
  fixture: unknown,
  continuation: (validated: PilotLaunchSettings) => Promise<T>
): Promise<T> {
  const validated = validateIntegrationPilotConfigurationFixture(fixture);
  return continuation(validated);
}

export interface PilotConfigurationSnapshot {
  exists: boolean;
  data?: () => unknown;
}

/** Validate before reading or writing; validate existing data and preserve it unchanged. */
export async function ensureValidIntegrationPilotConfiguration(
  fixture: unknown,
  readCurrent: () => Promise<PilotConfigurationSnapshot>,
  writeFixture: (validated: PilotLaunchSettings) => Promise<unknown>
): Promise<{ configuration: PilotLaunchSettings; seeded: boolean }> {
  const validatedFixture = validateIntegrationPilotConfigurationFixture(fixture);
  const existing = await readCurrent();
  if (existing.exists) {
    return {
      configuration: validateIntegrationPilotConfigurationFixture(existing.data?.()),
      seeded: false,
    };
  }

  await writeFixture(validatedFixture);
  return { configuration: validatedFixture, seeded: true };
}
