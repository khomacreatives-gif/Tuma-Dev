import {
  ApprovedPilotCity,
  PilotLaunchSettings,
  PilotStatus,
  PilotCapacitySetting,
  PilotServiceHourSlot,
  MalawiCity,
  TaskCategory,
} from '../types';

export const APPROVED_PILOT_CITIES: readonly ApprovedPilotCity[] = [
  'Lilongwe',
  'Blantyre',
  'Zomba',
  'Mzuzu',
] as const;

export const PILOT_CITY_AREAS: Record<MalawiCity, string[]> = {
  Lilongwe: [
    'Lilongwe Town / City Centre',
    'Area 3',
    'Area 9',
    'Area 10',
    'Area 18',
    'Area 25',
    'Area 43',
    'Area 47',
    'Old Town',
    'Kanengo',
  ],
  Blantyre: [
    'Central Business District (CBD)',
    'Limbe Commercial District',
    'Namiwawa & Sunnyside',
    'Chichiri & Masauko Chipembere Hwy',
    'Nyambadwe & BCA Hill',
    'Mandala & Ginnery Corner',
    'Kameza & Chileka Area',
  ],
  Zomba: [
    'UNIMA / Chancellor College',
    'Zomba City Centre',
    'Chinamwali & Matawale',
    'Gymkhana & Sadzi',
  ],
  Mzuzu: [
    'Katoto & Mzuzu CBD',
    'Zolozolo & Luwinga Campus',
    'Chibavi & Mzuzu Central Hospital',
  ],
  Other: [],
};

export const LILONGWE_INITIAL_ACTIVE_ZONE = 'Lilongwe Town / City Centre';
export const LILONGWE_PLANNED_EXPANSION_AREAS: readonly string[] = [];

export const OPERATIONAL_VALIDATION_PHASE_LABEL = 'Central Pilot Operations';
export const OPERATIONAL_VALIDATION_DESC =
  'Live TUMA ordering availability across approved Malawi cities, areas, operating hours, and supported errand categories.';

export const APPROVED_CATEGORY_IDS: readonly TaskCategory[] = [
  'grocery_market',
  'pickup_delivery',
  'pharmacy_medical',
  'document_courier',
  'queue_standing',
  'personal_errand',
  'custom_errand',
] as const;

export const INITIAL_PILOT_CATEGORIES = [
  'Prepaid Grocery Pickup',
  'Pickups & Deliveries',
  'Pharmacy',
  'Documents & Office',
  'Queue Standing',
  'Personal Errand',
  'Custom Task',
] as const;

export const PILOT_TASK_CATEGORIES: {
  id: TaskCategory;
  name: string;
  desc: string;
  isInitialPilot?: boolean;
}[] = [
  {
    id: 'grocery_market',
    name: 'Prepaid Grocery Pickup',
    desc: 'The customer arranges and pays for items directly with the store before requesting collection.',
    isInitialPilot: true,
  },
  {
    id: 'pickup_delivery',
    name: 'Pickups & Deliveries',
    desc: 'Sealed parcels, personal items, keys, terminal cargo, and point-to-point handovers.',
    isInitialPilot: true,
  },
  {
    id: 'pharmacy_medical',
    name: 'Pharmacy',
    desc: 'Prescription pickups, essential medication, clinic test drops, and medical supplies.',
    isInitialPilot: true,
  },
  {
    id: 'document_courier',
    name: 'Documents & Office',
    desc: 'Contracts, office runs, tender submissions, passports, and stationery.',
    isInitialPilot: true,
  },
  {
    id: 'queue_standing',
    name: 'Queue Standing',
    desc: 'Immigration, DRTSS, MRA, ESCOM, Water Board, banking, or administrative lines.',
    isInitialPilot: true,
  },
  {
    id: 'personal_errand',
    name: 'Personal Errand',
    desc: 'Laundry handover, dry cleaning, utility payments, and personal domestic tasks.',
    isInitialPilot: true,
  },
  {
    id: 'custom_errand',
    name: 'Custom Task',
    desc: 'Forgotten items, special gifts, hardware supplies, and tailored local errands.',
    isInitialPilot: true,
  },
];

export const PILOT_SERVICE_HOURS_CONFIG: {
  id: PilotServiceHourSlot;
  label: string;
  timeRange: string;
  desc: string;
  isInitialPilot?: boolean;
}[] = [
  {
    id: 'morning',
    label: 'Morning Window',
    timeRange: '07:00–12:00',
    desc: 'Early market and morning courier dispatches (07:00–12:00 CAT)',
    isInitialPilot: true,
  },
  {
    id: 'afternoon',
    label: 'Afternoon Window',
    timeRange: '12:00–17:00',
    desc: 'Core business, office, and shopping errands (12:00–17:00 CAT)',
    isInitialPilot: true,
  },
  {
    id: 'evening',
    label: 'Evening Window',
    timeRange: '17:00–20:00',
    desc: 'Extended after-work pickups (17:00–20:00 CAT when enabled by Operations)',
    isInitialPilot: false,
  },
  {
    id: 'closed',
    label: 'Service Closed',
    timeRange: '00:00–24:00',
    desc: 'No customer errand submissions accepted',
    isInitialPilot: false,
  },
];

const CATEGORY_ALIASES: Record<string, TaskCategory> = {
  grocery_market: 'grocery_market',
  'prepaid grocery pickup': 'grocery_market',
  'shopping & groceries': 'grocery_market',
  pickup_delivery: 'pickup_delivery',
  'pickups & deliveries': 'pickup_delivery',
  pharmacy_medical: 'pharmacy_medical',
  pharmacy: 'pharmacy_medical',
  document_courier: 'document_courier',
  'documents & office': 'document_courier',
  'documents & office errands': 'document_courier',
  queue_standing: 'queue_standing',
  'queue standing': 'queue_standing',
  personal_errand: 'personal_errand',
  'personal errand': 'personal_errand',
  'personal errands': 'personal_errand',
  custom_errand: 'custom_errand',
  custom_task: 'custom_errand',
  hardware_supplies: 'custom_errand',
  'custom task': 'custom_errand',
  'custom tasks': 'custom_errand',
};

const VALID_STATUSES = new Set<PilotStatus>(['preparing', 'open', 'paused']);
const VALID_CAPACITIES = new Set<PilotCapacitySetting>(['normal', 'limited', 'paused']);
const VALID_HOURS = new Set<PilotServiceHourSlot>(['morning', 'afternoon', 'evening', 'closed']);

export function isApprovedPilotCity(city: string): city is ApprovedPilotCity {
  return (APPROVED_PILOT_CITIES as readonly string[]).includes(city);
}

export function normalizeCategoryId(rawCategory?: string | null): TaskCategory | null {
  if (typeof rawCategory !== 'string') return null;
  const cleaned = rawCategory.trim().toLowerCase();
  if (!cleaned) return null;
  return CATEGORY_ALIASES[cleaned] || null;
}

export function mapTaskCategoryToPilotName(categoryId: TaskCategory | string): string {
  const normalized = normalizeCategoryId(categoryId);
  const match = PILOT_TASK_CATEGORIES.find((cat) => cat.id === normalized);
  return match ? match.name : 'Custom Task';
}

export function buildDefaultActiveAreasByCity(): Record<ApprovedPilotCity, string[]> {
  return {
    Lilongwe: [...PILOT_CITY_AREAS.Lilongwe],
    Blantyre: [...PILOT_CITY_AREAS.Blantyre],
    Zomba: [...PILOT_CITY_AREAS.Zomba],
    Mzuzu: [...PILOT_CITY_AREAS.Mzuzu],
  };
}

export function buildEmptyActiveAreasByCity(): Record<ApprovedPilotCity, string[]> {
  return {
    Lilongwe: [],
    Blantyre: [],
    Zomba: [],
    Mzuzu: [],
  };
}

/**
 * Fail-closed fallback used whenever central `/pilotConfigurations/current` is missing,
 * unreadable, timed out, or malformed. Customer ordering is always blocked.
 */
export function createFailClosedPilotSettings(
  reason = 'Central pilot availability is currently paused or unavailable.'
): PilotLaunchSettings {
  return {
    status: 'paused',
    cityHub: 'Lilongwe',
    activeCities: [],
    activeAreasByCity: buildEmptyActiveAreasByCity(),
    activeServiceAreas: [],
    serviceHours: ['closed'],
    availableCategoryIds: [],
    availableCategories: [],
    capacity: 'paused',
    lastSaved: reason,
  };
}

/**
 * Explicit bootstrap open 4-city configuration template.
 * Reserved ONLY for explicit administrator initialization and explicit test fixtures.
 */
export function createBootstrapOpenPilotSettings(): PilotLaunchSettings {
  const activeAreasByCity = buildDefaultActiveAreasByCity();
  return {
    status: 'open',
    cityHub: 'Lilongwe',
    activeCities: [...APPROVED_PILOT_CITIES],
    activeAreasByCity,
    activeServiceAreas: [...activeAreasByCity.Lilongwe],
    serviceHours: ['morning', 'afternoon'],
    availableCategoryIds: [...APPROVED_CATEGORY_IDS],
    availableCategories: PILOT_TASK_CATEGORIES.map((c) => c.name),
    capacity: 'normal',
    lastSaved: 'Central TUMA pilot configuration',
  };
}

export const FAIL_CLOSED_PILOT_SETTINGS: PilotLaunchSettings = createFailClosedPilotSettings();
export const BOOTSTRAP_OPEN_PILOT_SETTINGS: PilotLaunchSettings = createBootstrapOpenPilotSettings();

export function createDefaultPilotSettings(): PilotLaunchSettings {
  return createFailClosedPilotSettings();
}

export const DEFAULT_PILOT_SETTINGS: PilotLaunchSettings = FAIL_CLOSED_PILOT_SETTINGS;

const LEGACY_PILOT_SETTINGS_STORAGE_KEY = 'tuma_demo_pilot_settings_v13d';

function clearLegacyLocalPilotStorage(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_PILOT_SETTINGS_STORAGE_KEY);
    }
  } catch {
    // ignore storage access issues
  }
}

clearLegacyLocalPilotStorage();

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAreaAliases(canonicalArea: string): string[] {
  const lower = canonicalArea.toLowerCase().trim();
  const aliases = new Set<string>([lower]);

  const parenMatch = lower.match(/\(([^)]+)\)/);
  if (parenMatch && parenMatch[1]) {
    const inner = parenMatch[1].trim();
    if (inner.length >= 3) {
      aliases.add(inner);
    }
    const withoutParen = lower.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
    if (withoutParen.length >= 4) {
      aliases.add(withoutParen);
    }
  }

  if (lower.includes('/')) {
    for (const part of lower.split('/')) {
      const trimmed = part.trim();
      if (trimmed.length >= 4) {
        aliases.add(trimmed);
      }
    }
  }

  return Array.from(aliases);
}

/**
 * Boundary-safe resolution of a customer-provided area string against approved areas for a city.
 * Rejects substring spoofing (e.g. "Area 1" -> "Area 10"), unapproved areas ("Area 15", "Area 17"),
 * and cross-city areas.
 */
export function resolveCanonicalAreaForCity(city: string, inputArea?: string): string | null {
  if (!isApprovedPilotCity(city)) return null;
  if (typeof inputArea !== 'string') return null;

  const cleaned = inputArea.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  const lowerInput = cleaned.toLowerCase();
  const approvedAreas = PILOT_CITY_AREAS[city] || [];

  for (const canonical of approvedAreas) {
    const aliases = buildAreaAliases(canonical);
    if (aliases.includes(lowerInput)) {
      return canonical;
    }
  }

  const aliasPairs: { canonical: string; alias: string }[] = [];
  for (const canonical of approvedAreas) {
    for (const alias of buildAreaAliases(canonical)) {
      aliasPairs.push({ canonical, alias });
    }
  }
  aliasPairs.sort((a, b) => b.alias.length - a.alias.length);

  for (const { canonical, alias } of aliasPairs) {
    const areaNumberMatch = alias.match(/^area\s+(\d+)$/i);
    if (areaNumberMatch) {
      const areaPrefixRegex = new RegExp(
        `^area\\s+${areaNumberMatch[1]}(?:$|\\s*(?:,|/|-)\\s*.*|\\s+(?:sector|phase|market|plot|ext|extension|mall|centre|center|junction|stage|shops?|puma|total)\\b.*|\\s+[a-z][a-z\\s,0-9-]*)$`,
        'i'
      );
      if (areaPrefixRegex.test(cleaned)) {
        return canonical;
      }
      continue;
    }

    const pattern = new RegExp(
      `^${escapeRegExp(alias)}(?:\\s*(?:,|/|-)\\s*|\\s+(?![0-9]+\\b|$)|$)(.*)$`,
      'i'
    );
    if (pattern.test(cleaned)) {
      return canonical;
    }
  }

  return null;
}

export type PilotConfigReadState = 'unloaded' | 'loaded' | 'missing' | 'malformed' | 'error';

export interface PilotConfigStatusMeta {
  state: PilotConfigReadState;
  errorCode?: string;
  errorMessage?: string;
}

export type StrictPilotParseResult =
  | { valid: true; config: PilotLaunchSettings }
  | { valid: false; errorCode: 'PILOT_CONFIG_MISSING' | 'PILOT_CONFIG_MALFORMED'; errorMessage: string; config: PilotLaunchSettings };

/**
 * Strictly parses a central pilot configuration document.
 * Fails closed on missing, corrupted, or unapproved data without auto-repairing
 * invalid statuses, capacities, cities, areas, categories, or hours.
 */
export function parseStrictPilotConfiguration(raw: unknown): StrictPilotParseResult {
  if (raw === null || raw === undefined) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MISSING',
      errorMessage:
        'Central TUMA pilot configuration is not initialized. Ordering is paused until Operations initializes service availability.',
      config: createFailClosedPilotSettings('Central pilot configuration is not initialized.'),
    };
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage:
        'Central TUMA pilot configuration is invalid. Ordering is paused until Operations restores a valid configuration.',
      config: createFailClosedPilotSettings('Central pilot configuration is malformed.'),
    };
  }

  const obj = raw as Record<string, unknown>;

  if (typeof obj.status !== 'string' || !VALID_STATUSES.has(obj.status as PilotStatus)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid status and ordering has been paused safely.',
      config: createFailClosedPilotSettings('Invalid pilot status.'),
    };
  }

  if (typeof obj.capacity !== 'string' || !VALID_CAPACITIES.has(obj.capacity as PilotCapacitySetting)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid capacity setting and ordering has been paused safely.',
      config: createFailClosedPilotSettings('Invalid pilot capacity.'),
    };
  }

  if (typeof obj.cityHub !== 'string' || !isApprovedPilotCity(obj.cityHub)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid primary city hub and ordering has been paused safely.',
      config: createFailClosedPilotSettings('Invalid cityHub.'),
    };
  }

  if (!Array.isArray(obj.activeCities)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration activeCities must be a list of approved cities.',
      config: createFailClosedPilotSettings('Invalid activeCities.'),
    };
  }

  const activeCitiesSet = new Set<ApprovedPilotCity>();
  for (const city of obj.activeCities) {
    if (typeof city !== 'string' || !isApprovedPilotCity(city)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported city "${String(city)}".`,
        config: createFailClosedPilotSettings('Unsupported city in activeCities.'),
      };
    }
    activeCitiesSet.add(city);
  }
  const activeCities = Array.from(activeCitiesSet);

  if (!obj.activeAreasByCity || typeof obj.activeAreasByCity !== 'object' || Array.isArray(obj.activeAreasByCity)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration activeAreasByCity is missing or malformed.',
      config: createFailClosedPilotSettings('Malformed activeAreasByCity.'),
    };
  }

  const areasMap = obj.activeAreasByCity as Record<string, unknown>;
  for (const key of Object.keys(areasMap)) {
    if (!isApprovedPilotCity(key)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported city key "${key}".`,
        config: createFailClosedPilotSettings('Unsupported city key in activeAreasByCity.'),
      };
    }
  }

  const activeAreasByCity = buildEmptyActiveAreasByCity();
  for (const city of APPROVED_PILOT_CITIES) {
    const rawAreas = areasMap[city];
    if (rawAreas === undefined) {
      activeAreasByCity[city] = [];
      continue;
    }
    if (!Array.isArray(rawAreas)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Active areas for ${city} must be a list.`,
        config: createFailClosedPilotSettings(`Malformed activeAreasByCity.${city}.`),
      };
    }
    const allowedSet = new Set(PILOT_CITY_AREAS[city]);
    const cleanCityAreas = new Set<string>();
    for (const area of rawAreas) {
      if (typeof area !== 'string' || !allowedSet.has(area)) {
        return {
          valid: false,
          errorCode: 'PILOT_CONFIG_MALFORMED',
          errorMessage: `Central pilot configuration contains unapproved area "${String(area)}" for ${city}.`,
          config: createFailClosedPilotSettings(`Unapproved area in ${city}.`),
        };
      }
      cleanCityAreas.add(area);
    }
    activeAreasByCity[city] = Array.from(cleanCityAreas);
  }

  if (!Array.isArray(obj.availableCategoryIds)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration availableCategoryIds must be a list.',
      config: createFailClosedPilotSettings('Malformed availableCategoryIds.'),
    };
  }

  const categorySet = new Set<TaskCategory>();
  for (const cat of obj.availableCategoryIds) {
    const normalizedCat = typeof cat === 'string' ? normalizeCategoryId(cat) : null;
    if (!normalizedCat || !APPROVED_CATEGORY_IDS.includes(normalizedCat)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported category "${String(cat)}".`,
        config: createFailClosedPilotSettings('Unsupported category in configuration.'),
      };
    }
    categorySet.add(normalizedCat);
  }
  const availableCategoryIds = Array.from(categorySet);
  const availableCategories = availableCategoryIds.map((id) => mapTaskCategoryToPilotName(id));

  if (!Array.isArray(obj.serviceHours) || obj.serviceHours.length === 0) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration serviceHours must specify operating windows or "closed".',
      config: createFailClosedPilotSettings('Malformed serviceHours.'),
    };
  }

  const hoursSet = new Set<PilotServiceHourSlot>();
  for (const slot of obj.serviceHours) {
    if (typeof slot !== 'string' || !VALID_HOURS.has(slot as PilotServiceHourSlot)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains invalid service hour "${String(slot)}".`,
        config: createFailClosedPilotSettings('Invalid serviceHours slot.'),
      };
    }
    hoursSet.add(slot as PilotServiceHourSlot);
  }
  if (hoursSet.has('closed') && hoursSet.size > 1) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration serviceHours cannot combine "closed" with active windows.',
      config: createFailClosedPilotSettings('Conflicting serviceHours values.'),
    };
  }
  const serviceHours = Array.from(hoursSet);

  let updatedAt: string | undefined;
  if (typeof obj.updatedAt === 'string') {
    updatedAt = obj.updatedAt;
  } else if (obj.updatedAt && typeof (obj.updatedAt as { toDate?: () => Date }).toDate === 'function') {
    updatedAt = (obj.updatedAt as { toDate: () => Date }).toDate().toISOString();
  }

  return {
    valid: true,
    config: {
      status: obj.status as PilotStatus,
      cityHub: obj.cityHub,
      activeCities,
      activeAreasByCity,
      activeServiceAreas: [...(activeAreasByCity[obj.cityHub] || [])],
      availableCategoryIds,
      availableCategories,
      serviceHours,
      capacity: obj.capacity as PilotCapacitySetting,
      lastSaved:
        typeof obj.lastSaved === 'string' && obj.lastSaved.trim()
          ? obj.lastSaved
          : 'Central TUMA pilot configuration',
      ...(updatedAt ? { updatedAt } : {}),
      ...(typeof obj.updatedByUid === 'string' ? { updatedByUid: obj.updatedByUid } : {}),
    },
  };
}

/**
 * Hydrates central pilot settings safely, failing closed on missing or malformed input.
 */
export function normalizePilotConfiguration(raw: unknown): PilotLaunchSettings {
  return parseStrictPilotConfiguration(raw).config;
}

export function validatePilotConfigurationUpdate(
  payload: PilotLaunchSettings
): { valid: true; normalized: PilotLaunchSettings } | { valid: false; message: string } {
  if (!VALID_STATUSES.has(payload.status)) {
    return { valid: false, message: 'Pilot status must be open, preparing, or paused.' };
  }
  if (!VALID_CAPACITIES.has(payload.capacity)) {
    return { valid: false, message: 'Pilot capacity must be normal, limited, or paused.' };
  }
  if (!isApprovedPilotCity(payload.cityHub)) {
    return {
      valid: false,
      message: 'Primary hub must be one of Lilongwe, Blantyre, Zomba, or Mzuzu.',
    };
  }
  if (!Array.isArray(payload.activeCities) || payload.activeCities.some((c) => !isApprovedPilotCity(c))) {
    return {
      valid: false,
      message: 'Active cities may only include Lilongwe, Blantyre, Zomba, and Mzuzu.',
    };
  }

  for (const city of APPROVED_PILOT_CITIES) {
    const allowedSet = new Set(PILOT_CITY_AREAS[city]);
    const list = payload.activeAreasByCity?.[city] || [];
    for (const area of list) {
      if (!allowedSet.has(area)) {
        return {
          valid: false,
          message: `Area "${area}" is not an approved operating area in ${city}.`,
        };
      }
    }
  }

  if (
    !Array.isArray(payload.availableCategoryIds) ||
    payload.availableCategoryIds.some((c) => !normalizeCategoryId(c))
  ) {
    return { valid: false, message: 'All selected categories must be supported TUMA categories.' };
  }

  if (!Array.isArray(payload.serviceHours) || payload.serviceHours.length === 0) {
    return { valid: false, message: 'Select at least one operating hour window or Service Closed.' };
  }
  if (payload.serviceHours.includes('closed') && payload.serviceHours.length > 1) {
    return { valid: false, message: 'Service Closed cannot be combined with active operating hour windows.' };
  }

  const parsed = parseStrictPilotConfiguration(payload);
  if (!parsed.valid) {
    return { valid: false, message: parsed.errorMessage };
  }

  return {
    valid: true,
    normalized: parsed.config,
  };
}

export function isValidMalawiPhone(phone?: string | null): boolean {
  if (typeof phone !== 'string') return false;
  const trimmed = phone.trim();
  if (!trimmed) return false;
  if (!/^\+?[0-9\s()-]+$/.test(trimmed)) return false;

  const digits = trimmed.replace(/\D/g, '');
  let national = '';
  if (digits.startsWith('265')) {
    national = digits.slice(3);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    return false;
  }

  if (/^(?:8[89]|9[89]|31|21)\d{7}$/.test(national)) {
    return true;
  }
  if (/^1\d{6,8}$/.test(national)) {
    return true;
  }
  return false;
}

function getLocalYYYYMMDD(dateObj = new Date()): string {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseScheduledHour(rawTime?: string): { hour: number; minute: number } | null | 'INVALID' {
  if (typeof rawTime !== 'string') return null;
  const trimmed = rawTime.trim().toLowerCase();
  if (!trimmed || trimmed === 'as soon as possible' || trimmed === 'today, asap') {
    return null;
  }

  const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (match) {
    let hour = parseInt(match[1], 10);
    const minute = match[2] !== undefined ? parseInt(match[2], 10) : 0;
    const meridiem = match[3]?.toLowerCase();
    if (minute < 0 || minute > 59) return 'INVALID';

    if (meridiem) {
      if (hour < 1 || hour > 12) return 'INVALID';
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
    } else if (hour < 0 || hour > 23) {
      return 'INVALID';
    }
    return { hour, minute };
  }

  if (trimmed.includes('morning')) return { hour: 9, minute: 0 };
  if (trimmed.includes('afternoon')) return { hour: 14, minute: 0 };
  if (trimmed.includes('evening')) return { hour: 18, minute: 0 };
  if (trimmed.includes('night')) return { hour: 22, minute: 0 };
  return 'INVALID';
}

function classifyHourToSlot(hour: number): PilotServiceHourSlot | 'night' {
  if (hour >= 7 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour <= 20) return 'evening';
  return 'night';
}

function formatHoursRangeMessage(serviceHours: PilotServiceHourSlot[]): string {
  const active = serviceHours.filter((s) => s !== 'closed');
  if (active.length === 0) return 'Service is currently closed.';
  const ranges: string[] = [];
  if (active.includes('morning')) ranges.push('07:00–12:00');
  if (active.includes('afternoon')) ranges.push('12:00–17:00');
  if (active.includes('evening')) ranges.push('17:00–20:00');
  return ranges.join(', ');
}

// Mirror of functions/pilot-availability.js: Monday–Saturday operating
// days. Sunday is closed (playbook commitment); keep both in lockstep.
const PILOT_OPERATING_WEEKDAYS = [1, 2, 3, 4, 5, 6];

function isPilotOperatingDay(dateObj: Date): boolean {
  return PILOT_OPERATING_WEEKDAYS.includes(dateObj.getDay());
}

const CLOSED_DAY_MESSAGE =
  'TUMA does not take orders on Sundays. The pilot operates Monday to Saturday, 07:00–17:00 CAT.';

export function validateScheduledTiming(params: {
  isScheduled?: boolean;
  preferredDate?: string;
  preferredTime?: string;
  serviceHours: PilotServiceHourSlot[];
  referenceDate?: Date;
}): { valid: true } | { valid: false; errorCode: string; errorMessage: string } {
  const refNow = params.referenceDate instanceof Date ? params.referenceDate : new Date();
  const todayStr = getLocalYYYYMMDD(refNow);
  const hoursList = params.serviceHours || ['morning', 'afternoon'];

  if (hoursList.includes('closed') || hoursList.length === 0) {
    return {
      valid: false,
      errorCode: 'SERVICE_HOURS_CLOSED',
      errorMessage: 'TUMA service hours are currently closed for new errand submissions.',
    };
  }

  // ASAP orders have no date to check, so the reference day stands in.
  if (!params.isScheduled && !isPilotOperatingDay(refNow)) {
    return {
      valid: false,
      errorCode: 'OUTSIDE_OPERATING_DAYS',
      errorMessage: CLOSED_DAY_MESSAGE,
    };
  }

  const rawTime = typeof params.preferredTime === 'string' ? params.preferredTime.trim() : '';
  const timeIsExplicit = Boolean(
    rawTime &&
      rawTime.toLowerCase() !== 'as soon as possible' &&
      rawTime.toLowerCase() !== 'today, asap'
  );

  if (params.isScheduled) {
    if (typeof params.preferredDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(params.preferredDate.trim())) {
      return {
        valid: false,
        errorCode: 'INVALID_SCHEDULE_DATE',
        errorMessage: 'Please select a valid scheduled date (YYYY-MM-DD).',
      };
    }

    const cleanDate = params.preferredDate.trim();
    const [y, m, d] = cleanDate.split('-').map(Number);
    const parsedDate = new Date(y, m - 1, d);
    if (
      parsedDate.getFullYear() !== y ||
      parsedDate.getMonth() !== m - 1 ||
      parsedDate.getDate() !== d
    ) {
      return {
        valid: false,
        errorCode: 'INVALID_SCHEDULE_DATE',
        errorMessage: 'The selected scheduled date is not a valid calendar date.',
      };
    }

    if (cleanDate < todayStr) {
      return {
        valid: false,
        errorCode: 'PAST_SCHEDULE_DATE',
        errorMessage: 'Scheduled date cannot be in the past. Please choose today or a future date.',
      };
    }

    if (!isPilotOperatingDay(parsedDate)) {
      return {
        valid: false,
        errorCode: 'OUTSIDE_OPERATING_DAYS',
        errorMessage: CLOSED_DAY_MESSAGE,
      };
    }

    if (!timeIsExplicit) {
      return {
        valid: false,
        errorCode: 'MISSING_SCHEDULE_TIME',
        errorMessage: 'Please specify a scheduled pickup time (e.g. 10:00 or 14:30).',
      };
    }
  }

  if (timeIsExplicit) {
    const parsedTime = parseScheduledHour(rawTime);
    if (parsedTime === 'INVALID' || parsedTime === null) {
      return {
        valid: false,
        errorCode: 'INVALID_SCHEDULE_TIME',
        errorMessage: 'Please enter a valid time such as 09:30 or 2:30 PM.',
      };
    }

    const slot = classifyHourToSlot(parsedTime.hour);
    if (slot === 'night' || !hoursList.includes(slot)) {
      return {
        valid: false,
        errorCode: 'OUTSIDE_SERVICE_HOURS',
        errorMessage: `Selected time falls outside TUMA operating hours (${formatHoursRangeMessage(hoursList)} CAT).`,
      };
    }

    if (params.isScheduled && typeof params.preferredDate === 'string' && params.preferredDate.trim() === todayStr) {
      const scheduledMinutes = parsedTime.hour * 60 + parsedTime.minute;
      const currentMinutes = refNow.getHours() * 60 + refNow.getMinutes();
      if (scheduledMinutes < currentMinutes - 5) {
        return {
          valid: false,
          errorCode: 'PAST_SCHEDULE_TIME',
          errorMessage: 'Selected time today has already passed. Choose a later time or tomorrow.',
        };
      }
    }
  }

  return { valid: true };
}

type PilotListener = (settings: PilotLaunchSettings) => void;
const listeners: Set<PilotListener> = new Set();

// Central authoritative in-memory snapshot populated from Firestore `/pilotConfigurations/current`.
// Starts fail-closed (`unloaded` / `paused`) until authoritative Firestore configuration loads.
let currentCentralSettings: PilotLaunchSettings = createFailClosedPilotSettings(
  'Checking central TUMA pilot configuration...'
);
let currentConfigState: PilotConfigReadState = 'unloaded';
let currentConfigErrorCode: string | undefined = 'PILOT_CONFIG_UNLOADED';
let currentConfigErrorMessage: string | undefined =
  'Checking TUMA service availability. Customer ordering stays paused until the central configuration loads.';
let hasLoadedFromServer = false;

export interface PilotEvaluationResult {
  allowed: boolean;
  isPilotOpen: boolean;
  isPaused: boolean;
  isPreparing: boolean;
  isCityActive: boolean;
  isAreaActive: boolean;
  isPlannedExpansion?: boolean;
  isCategoryAvailable: boolean;
  isHoursActive: boolean;
  isLimitedCapacity: boolean;
  isCapacityPaused: boolean;
  canonicalCategoryId?: TaskCategory | null;
  canonicalPickupArea?: string | null;
  canonicalDropoffArea?: string | null;
  errorCode?: string;
  errorMessage?: string;
  warningMessage?: string;
}

export function evaluatePilotSettings(
  settingsInput: PilotLaunchSettings,
  params: {
    city: MalawiCity | string;
    pickupArea?: string;
    dropoffArea?: string;
    category?: TaskCategory | string;
    categoryTitle?: string;
    preferredTime?: string;
    preferredDate?: string;
    isScheduled?: boolean;
    referenceDate?: Date;
  }
): PilotEvaluationResult {
  const parsed = parseStrictPilotConfiguration(settingsInput);
  if (!parsed.valid) {
    return {
      allowed: false,
      isPilotOpen: false,
      isPaused: true,
      isPreparing: false,
      isCityActive: false,
      isAreaActive: false,
      isCategoryAvailable: false,
      isHoursActive: false,
      isLimitedCapacity: false,
      isCapacityPaused: true,
      errorCode: parsed.errorCode,
      errorMessage: parsed.errorMessage,
    };
  }
  const settings = parsed.config;

  const isPreparing = settings.status === 'preparing';
  const isPaused = settings.status === 'paused';
  const isPilotOpen = settings.status === 'open';
  const isCapacityPaused = settings.capacity === 'paused';
  const isLimitedCapacity = settings.capacity === 'limited';

  if (isPreparing) {
    return {
      allowed: false,
      isPilotOpen: false,
      isPaused: false,
      isPreparing: true,
      isCityActive: false,
      isAreaActive: false,
      isCategoryAvailable: false,
      isHoursActive: false,
      isLimitedCapacity: false,
      isCapacityPaused: false,
      errorCode: 'PILOT_PREPARING',
      errorMessage: 'TUMA ordering is currently paused for operational preparation. Please check back shortly.',
    };
  }

  if (isPaused || isCapacityPaused) {
    return {
      allowed: false,
      isPilotOpen: false,
      isPaused: true,
      isPreparing: false,
      isCityActive: false,
      isAreaActive: false,
      isCategoryAvailable: false,
      isHoursActive: false,
      isLimitedCapacity: false,
      isCapacityPaused: true,
      errorCode: 'PILOT_PAUSED',
      errorMessage: 'TUMA errand requests are currently paused due to operational capacity limits. Please check back later.',
    };
  }

  const city = typeof params.city === 'string' ? params.city.trim() : '';
  if (!isApprovedPilotCity(city)) {
    return {
      allowed: false,
      isPilotOpen,
      isPaused: false,
      isPreparing: false,
      isCityActive: false,
      isAreaActive: false,
      isCategoryAvailable: false,
      isHoursActive: true,
      isLimitedCapacity,
      isCapacityPaused: false,
      errorCode: 'UNSUPPORTED_CITY',
      errorMessage: `TUMA currently operates only in Lilongwe, Blantyre, Zomba, and Mzuzu. "${city || 'Selected city'}" is not supported.`,
    };
  }

  if (!settings.activeCities.includes(city)) {
    return {
      allowed: false,
      isPilotOpen,
      isPaused: false,
      isPreparing: false,
      isCityActive: false,
      isAreaActive: false,
      isCategoryAvailable: false,
      isHoursActive: true,
      isLimitedCapacity,
      isCapacityPaused: false,
      errorCode: 'CITY_DISABLED',
      errorMessage: `TUMA service in ${city} is currently closed by Operations.`,
    };
  }

  let canonicalCategoryId: TaskCategory | null = null;
  if (params.category || params.categoryTitle) {
    canonicalCategoryId = normalizeCategoryId(params.category) || normalizeCategoryId(params.categoryTitle);
    if (!canonicalCategoryId) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: true,
        isCategoryAvailable: false,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'UNSUPPORTED_CATEGORY',
        errorMessage: 'Selected errand category is not recognized by TUMA.',
      };
    }
    if (!settings.availableCategoryIds.includes(canonicalCategoryId)) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: true,
        isCategoryAvailable: false,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'CATEGORY_DISABLED',
        errorMessage: `The "${mapTaskCategoryToPilotName(canonicalCategoryId)}" category is currently unavailable in this operating configuration.`,
      };
    }
  }

  const cityActiveAreas = settings.activeAreasByCity[city] || [];
  let canonicalPickupArea: string | null = null;
  let canonicalDropoffArea: string | null = null;

  if (typeof params.pickupArea === 'string' && params.pickupArea.trim()) {
    canonicalPickupArea = resolveCanonicalAreaForCity(city, params.pickupArea);
    if (!canonicalPickupArea) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: false,
        isCategoryAvailable: true,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'UNAPPROVED_PICKUP_AREA',
        errorMessage: `Pickup area "${params.pickupArea.trim()}" is not an approved TUMA operating area in ${city}.`,
      };
    }
    if (!cityActiveAreas.includes(canonicalPickupArea)) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: false,
        isCategoryAvailable: true,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'PICKUP_AREA_DISABLED',
        errorMessage: `Pickup coverage in "${canonicalPickupArea}" (${city}) is currently paused by Operations.`,
      };
    }
  }

  if (typeof params.dropoffArea === 'string' && params.dropoffArea.trim()) {
    canonicalDropoffArea = resolveCanonicalAreaForCity(city, params.dropoffArea);
    if (!canonicalDropoffArea) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: false,
        isCategoryAvailable: true,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'UNAPPROVED_DROPOFF_AREA',
        errorMessage: `Destination area "${params.dropoffArea.trim()}" is not an approved TUMA operating area in ${city}.`,
      };
    }
    if (!cityActiveAreas.includes(canonicalDropoffArea)) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isCityActive: true,
        isAreaActive: false,
        isCategoryAvailable: true,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorCode: 'DROPOFF_AREA_DISABLED',
        errorMessage: `Delivery coverage in "${canonicalDropoffArea}" (${city}) is currently paused by Operations.`,
      };
    }
  }

  const timingCheck = validateScheduledTiming({
    isScheduled: Boolean(params.isScheduled),
    preferredDate: params.preferredDate,
    preferredTime: params.preferredTime,
    serviceHours: settings.serviceHours,
    referenceDate: params.referenceDate,
  });

  if (!timingCheck.valid) {
    return {
      allowed: false,
      isPilotOpen,
      isPaused: false,
      isPreparing: false,
      isCityActive: true,
      isAreaActive: true,
      isCategoryAvailable: true,
      isHoursActive: false,
      isLimitedCapacity,
      isCapacityPaused: false,
      errorCode: timingCheck.errorCode,
      errorMessage: timingCheck.errorMessage,
    };
  }

  return {
    allowed: true,
    isPilotOpen,
    isPaused: false,
    isPreparing: false,
    isCityActive: true,
    isAreaActive: true,
    isCategoryAvailable: true,
    isHoursActive: true,
    isLimitedCapacity,
    isCapacityPaused: false,
    canonicalCategoryId,
    canonicalPickupArea,
    canonicalDropoffArea,
    warningMessage: isLimitedCapacity
      ? 'Limited runner availability: Dispatch times may be slightly longer.'
      : undefined,
  };
}

function broadcastSettings(updated: PilotLaunchSettings): void {
  listeners.forEach((fn) => fn(updated));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tuma_pilot_settings_updated', { detail: updated }));
  }
}

export const PilotRegistry = {
  getSettings(): PilotLaunchSettings {
    clearLegacyLocalPilotStorage();
    return currentCentralSettings;
  },

  getStatusMeta(): PilotConfigStatusMeta {
    return {
      state: currentConfigState,
      errorCode: currentConfigErrorCode,
      errorMessage: currentConfigErrorMessage,
    };
  },

  hasServerSnapshot(): boolean {
    return hasLoadedFromServer && currentConfigState === 'loaded';
  },

  /**
   * Applies a central configuration received from Firestore `/pilotConfigurations/current`.
   * Fails closed if the payload is missing or malformed.
   */
  setCentralSettings(rawSettings: unknown, fromServer = true): PilotLaunchSettings {
    clearLegacyLocalPilotStorage();
    const parsed = parseStrictPilotConfiguration(rawSettings);
    if (!parsed.valid) {
      currentCentralSettings = parsed.config;
      currentConfigState = parsed.errorCode === 'PILOT_CONFIG_MISSING' ? 'missing' : 'malformed';
      currentConfigErrorCode = parsed.errorCode;
      currentConfigErrorMessage = parsed.errorMessage;
      hasLoadedFromServer = false;
      broadcastSettings(parsed.config);
      return parsed.config;
    }

    currentCentralSettings = parsed.config;
    currentConfigState = 'loaded';
    currentConfigErrorCode = undefined;
    currentConfigErrorMessage = undefined;
    hasLoadedFromServer = fromServer;
    broadcastSettings(parsed.config);
    return parsed.config;
  },

  /**
   * Transitions central availability to a fail-closed unavailable state when
   * `/pilotConfigurations/current` is missing, malformed, permission-denied, or timed out.
   */
  setConfigUnavailable(
    state: 'missing' | 'malformed' | 'error',
    errorMessage: string,
    errorCode?: string
  ): PilotLaunchSettings {
    clearLegacyLocalPilotStorage();
    const failClosed = createFailClosedPilotSettings(errorMessage);
    currentCentralSettings = failClosed;
    currentConfigState = state;
    currentConfigErrorCode =
      errorCode ||
      (state === 'missing'
        ? 'PILOT_CONFIG_MISSING'
        : state === 'malformed'
          ? 'PILOT_CONFIG_MALFORMED'
          : 'PILOT_CONFIG_UNAVAILABLE');
    currentConfigErrorMessage = errorMessage;
    hasLoadedFromServer = false;
    broadcastSettings(failClosed);
    return failClosed;
  },

  /**
   * Updates the central in-memory configuration snapshot after strict validation.
   * Persistence to Firestore is performed via PilotConfigService.saveSettings().
   */
  saveSettings(settings: PilotLaunchSettings): void {
    this.setCentralSettings(
      {
        ...settings,
        lastSaved: settings.lastSaved || 'Updated by Operations',
      },
      true
    );
  },

  resetToDefaults(): PilotLaunchSettings {
    clearLegacyLocalPilotStorage();
    const failClosed = createFailClosedPilotSettings('Checking central TUMA pilot configuration...');
    currentCentralSettings = failClosed;
    currentConfigState = 'unloaded';
    currentConfigErrorCode = 'PILOT_CONFIG_UNLOADED';
    currentConfigErrorMessage =
      'Checking TUMA service availability. Customer ordering stays paused until the central configuration loads.';
    hasLoadedFromServer = false;
    broadcastSettings(failClosed);
    return failClosed;
  },

  subscribe(listener: PilotListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  evaluateRequest(params: {
    city: MalawiCity | string;
    pickupArea?: string;
    dropoffArea?: string;
    category?: TaskCategory | string;
    categoryTitle?: string;
    preferredTime?: string;
    preferredDate?: string;
    isScheduled?: boolean;
    referenceDate?: Date;
  }): PilotEvaluationResult {
    if (currentConfigState !== 'loaded') {
      return {
        allowed: false,
        isPilotOpen: false,
        isPaused: true,
        isPreparing: false,
        isCityActive: false,
        isAreaActive: false,
        isCategoryAvailable: false,
        isHoursActive: false,
        isLimitedCapacity: false,
        isCapacityPaused: true,
        errorCode: currentConfigErrorCode || 'PILOT_CONFIG_UNAVAILABLE',
        errorMessage:
          currentConfigErrorMessage ||
          'TUMA service availability could not be confirmed. Ordering is temporarily paused for safety.',
      };
    }
    return evaluatePilotSettings(this.getSettings(), params);
  },
};
