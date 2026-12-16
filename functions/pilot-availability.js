/**
 * TUMA Central Pilot Availability & Ordering Access Specification
 * Shared pure validation module used by Firebase Cloud Functions, Netlify Functions,
 * and mirrored in TypeScript on the frontend.
 *
 * Enforces:
 * - Approved pilot cities (Lilongwe, Blantyre, Zomba, Mzuzu)
 * - Exact approved operating areas per city (10 in Lilongwe, 7 Blantyre, 4 Zomba, 3 Mzuzu)
 * - All 7 end-to-end service categories
 * - Boundary-safe area matching (no substring spoofing or silent cross-area mapping)
 * - No automatic opening of disabled cities/areas/categories when status === 'open'
 * - Malawi (+265) phone validation and scheduled date/time validation
 */

const APPROVED_PILOT_CITIES = Object.freeze([
  'Lilongwe',
  'Blantyre',
  'Zomba',
  'Mzuzu',
]);

const PILOT_CITY_AREAS = Object.freeze({
  Lilongwe: Object.freeze([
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
  ]),
  Blantyre: Object.freeze([
    'Central Business District (CBD)',
    'Limbe Commercial District',
    'Namiwawa & Sunnyside',
    'Chichiri & Masauko Chipembere Hwy',
    'Nyambadwe & BCA Hill',
    'Mandala & Ginnery Corner',
    'Kameza & Chileka Area',
  ]),
  Zomba: Object.freeze([
    'UNIMA / Chancellor College',
    'Zomba City Centre',
    'Chinamwali & Matawale',
    'Gymkhana & Sadzi',
  ]),
  Mzuzu: Object.freeze([
    'Katoto & Mzuzu CBD',
    'Zolozolo & Luwinga Campus',
    'Chibavi & Mzuzu Central Hospital',
  ]),
});

const APPROVED_CATEGORY_IDS = Object.freeze([
  'grocery_market',
  'pickup_delivery',
  'pharmacy_medical',
  'document_courier',
  'queue_standing',
  'personal_errand',
  'custom_errand',
]);

const CATEGORY_CATALOGUE = Object.freeze([
  {
    id: 'grocery_market',
    name: 'Prepaid Grocery Pickup',
    desc: 'Collection of pre-ordered and prepaid grocery items directly from stores.',
  },
  {
    id: 'pickup_delivery',
    name: 'Pickups & Deliveries',
    desc: 'Sealed parcels, personal items, keys, terminal cargo, and point-to-point handovers.',
  },
  {
    id: 'pharmacy_medical',
    name: 'Pharmacy',
    desc: 'Prescription pickups, essential medication, clinic test drops, and medical supplies.',
  },
  {
    id: 'document_courier',
    name: 'Documents & Office',
    desc: 'Contracts, office runs, tender submissions, passports, and stationery.',
  },
  {
    id: 'queue_standing',
    name: 'Queue Standing',
    desc: 'Immigration, DRTSS, MRA, ESCOM, Water Board, banking, or administrative lines.',
  },
  {
    id: 'personal_errand',
    name: 'Personal Errand',
    desc: 'Laundry handover, dry cleaning, utility payments, and personal domestic tasks.',
  },
  {
    id: 'custom_errand',
    name: 'Custom Task',
    desc: 'Forgotten items, special gifts, hardware supplies, and tailored local errands.',
  },
]);

const CATEGORY_ALIASES = Object.freeze({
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
});

const VALID_PILOT_STATUSES = new Set(['preparing', 'open', 'paused']);
const VALID_CAPACITY_SETTINGS = new Set(['normal', 'limited', 'paused']);
const VALID_SERVICE_HOURS = new Set(['morning', 'afternoon', 'evening', 'closed']);

function buildAllApprovedAreasByCity() {
  return {
    Lilongwe: [...PILOT_CITY_AREAS.Lilongwe],
    Blantyre: [...PILOT_CITY_AREAS.Blantyre],
    Zomba: [...PILOT_CITY_AREAS.Zomba],
    Mzuzu: [...PILOT_CITY_AREAS.Mzuzu],
  };
}

function buildEmptyAreasByCity() {
  return {
    Lilongwe: [],
    Blantyre: [],
    Zomba: [],
    Mzuzu: [],
  };
}

/**
 * Safe fail-closed configuration used when `/pilotConfigurations/current` is missing,
 * unreadable, timed out, or malformed. Never permits customer task creation.
 */
function buildFailClosedPilotConfiguration(reason = 'Central pilot configuration is unavailable.') {
  return {
    status: 'paused',
    cityHub: 'Lilongwe',
    activeCities: [],
    activeAreasByCity: buildEmptyAreasByCity(),
    activeServiceAreas: [],
    availableCategoryIds: [],
    availableCategories: [],
    serviceHours: ['closed'],
    capacity: 'paused',
    lastSaved: reason,
  };
}

/**
 * Explicit bootstrap open 4-city pilot configuration.
 * Reserved strictly for explicit administrator initialization and explicit test fixtures.
 */
function buildBootstrapOpenPilotConfiguration() {
  const activeAreasByCity = buildAllApprovedAreasByCity();
  return {
    status: 'open',
    cityHub: 'Lilongwe',
    activeCities: [...APPROVED_PILOT_CITIES],
    activeAreasByCity,
    activeServiceAreas: [...activeAreasByCity.Lilongwe],
    availableCategoryIds: [...APPROVED_CATEGORY_IDS],
    availableCategories: CATEGORY_CATALOGUE.map((c) => c.name),
    serviceHours: ['morning', 'afternoon'],
    capacity: 'normal',
    lastSaved: 'Central TUMA pilot configuration',
  };
}

const FAIL_CLOSED_PILOT_CONFIGURATION = buildFailClosedPilotConfiguration();
const BOOTSTRAP_OPEN_PILOT_CONFIGURATION = buildBootstrapOpenPilotConfiguration();
const DEFAULT_PILOT_CONFIGURATION = FAIL_CLOSED_PILOT_CONFIGURATION;

function buildDefaultPilotConfiguration() {
  return buildFailClosedPilotConfiguration();
}

function normalizeCategoryId(rawCategory) {
  if (typeof rawCategory !== 'string') return null;
  const cleaned = rawCategory.trim().toLowerCase();
  if (!cleaned) return null;
  return CATEGORY_ALIASES[cleaned] || null;
}

function mapCategoryIdToDisplayName(categoryId) {
  const normalized = normalizeCategoryId(categoryId);
  const found = CATEGORY_CATALOGUE.find((item) => item.id === normalized);
  return found ? found.name : 'Custom Task';
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildAreaAliases(canonicalArea) {
  const lower = canonicalArea.toLowerCase().trim();
  const aliases = new Set([lower]);

  // Extract explicit parenthetical acronym/short label e.g. "(CBD)"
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

  // Split only on explicit slash "/" separators (e.g. "Lilongwe Town / City Centre", "UNIMA / Chancellor College")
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
 * Boundary-aware resolution of a customer-provided area string against the approved
 * operating areas for a specific city.
 *
 * Rules:
 * - Never matches across cities (must belong to PILOT_CITY_AREAS[city]).
 * - Exact canonical or explicit slash/acronym alias match passes.
 * - Sub-location suffix allowed with strict word boundary and no trailing digit
 *   continuation (e.g. "Area 47 Sector 3" -> "Area 47"; "Area 18 Market" -> "Area 18").
 * - Rejects unapproved/ambiguous substrings ("Area 1" will NOT match "Area 10";
 *   "Area 15", "Area 17", "Area 4" return null).
 */
function resolveCanonicalAreaForCity(city, inputArea) {
  if (!APPROVED_PILOT_CITIES.includes(city)) return null;
  if (typeof inputArea !== 'string') return null;

  const cleaned = inputArea.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;
  const lowerInput = cleaned.toLowerCase();
  const approvedAreas = PILOT_CITY_AREAS[city] || [];

  // Pass 1: exact canonical or exact alias match
  for (const canonical of approvedAreas) {
    const aliases = buildAreaAliases(canonical);
    if (aliases.includes(lowerInput)) {
      return canonical;
    }
  }

  // Pass 2: boundary-safe prefix match (e.g. "Area 47 Sector 3" or "City Centre, Capital Hill")
  // Sort longest aliases first so more specific prefixes match before shorter ones.
  const aliasPairs = [];
  for (const canonical of approvedAreas) {
    for (const alias of buildAreaAliases(canonical)) {
      aliasPairs.push({ canonical, alias });
    }
  }
  aliasPairs.sort((a, b) => b.alias.length - a.alias.length);

  for (const { canonical, alias } of aliasPairs) {
    const pattern = new RegExp(
      `^${escapeRegExp(alias)}(?:\\s*(?:,|/|-)\\s*|\\s+(?![0-9]+\\b|$)|$)(.*)$`,
      'i'
    );
    // Reject cases where an Area number is immediately followed by another bare number
    // e.g. "Area 1 0" or "Area 470".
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

    if (pattern.test(cleaned)) {
      return canonical;
    }
  }

  return null;
}

/**
 * Strictly parses a central pilot configuration document.
 * Rejects missing, corrupted, or malformed fields by failing closed without
 * silently repairing invalid status/capacity values or opening cities/areas/categories.
 */
function parseStrictPilotConfiguration(raw) {
  if (raw === null || raw === undefined) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MISSING',
      errorMessage:
        'Central TUMA pilot configuration is not initialized. Ordering is paused until Operations initializes service availability.',
      config: buildFailClosedPilotConfiguration('Central pilot configuration is not initialized.'),
    };
  }

  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage:
        'Central TUMA pilot configuration is invalid. Ordering is paused until Operations restores a valid configuration.',
      config: buildFailClosedPilotConfiguration('Central pilot configuration is malformed.'),
    };
  }

  if (!VALID_PILOT_STATUSES.has(raw.status)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid status and ordering has been paused safely.',
      config: buildFailClosedPilotConfiguration('Invalid pilot status.'),
    };
  }

  if (!VALID_CAPACITY_SETTINGS.has(raw.capacity)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid capacity setting and ordering has been paused safely.',
      config: buildFailClosedPilotConfiguration('Invalid pilot capacity.'),
    };
  }

  if (!APPROVED_PILOT_CITIES.includes(raw.cityHub)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration has an invalid city hub and ordering has been paused safely.',
      config: buildFailClosedPilotConfiguration('Invalid cityHub.'),
    };
  }

  if (!Array.isArray(raw.activeCities)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration activeCities must be a list of approved cities.',
      config: buildFailClosedPilotConfiguration('Invalid activeCities.'),
    };
  }

  const activeCitiesSet = new Set();
  for (const city of raw.activeCities) {
    if (!APPROVED_PILOT_CITIES.includes(city)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported city "${String(city)}".`,
        config: buildFailClosedPilotConfiguration('Unsupported city in activeCities.'),
      };
    }
    activeCitiesSet.add(city);
  }
  const activeCities = Array.from(activeCitiesSet);

  if (!raw.activeAreasByCity || typeof raw.activeAreasByCity !== 'object' || Array.isArray(raw.activeAreasByCity)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration activeAreasByCity is missing or malformed.',
      config: buildFailClosedPilotConfiguration('Malformed activeAreasByCity.'),
    };
  }

  for (const key of Object.keys(raw.activeAreasByCity)) {
    if (!APPROVED_PILOT_CITIES.includes(key)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported city key "${key}".`,
        config: buildFailClosedPilotConfiguration('Unsupported city key in activeAreasByCity.'),
      };
    }
  }

  const activeAreasByCity = buildEmptyAreasByCity();
  for (const city of APPROVED_PILOT_CITIES) {
    const rawCityAreas = raw.activeAreasByCity[city];
    if (rawCityAreas === undefined) {
      activeAreasByCity[city] = [];
      continue;
    }
    if (!Array.isArray(rawCityAreas)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Active areas for ${city} must be a list.`,
        config: buildFailClosedPilotConfiguration(`Malformed activeAreasByCity.${city}.`),
      };
    }
    const allowedSet = new Set(PILOT_CITY_AREAS[city]);
    const cleanCityAreas = new Set();
    for (const area of rawCityAreas) {
      if (typeof area !== 'string' || !allowedSet.has(area)) {
        return {
          valid: false,
          errorCode: 'PILOT_CONFIG_MALFORMED',
          errorMessage: `Central pilot configuration contains unapproved area "${String(area)}" for ${city}.`,
          config: buildFailClosedPilotConfiguration(`Unapproved area in ${city}.`),
        };
      }
      cleanCityAreas.add(area);
    }
    activeAreasByCity[city] = Array.from(cleanCityAreas);
  }

  if (!Array.isArray(raw.availableCategoryIds)) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration availableCategoryIds must be a list.',
      config: buildFailClosedPilotConfiguration('Malformed availableCategoryIds.'),
    };
  }

  const categorySet = new Set();
  for (const cat of raw.availableCategoryIds) {
    const normalizedCat = normalizeCategoryId(cat);
    if (!normalizedCat || !APPROVED_CATEGORY_IDS.includes(normalizedCat)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains unsupported category "${String(cat)}".`,
        config: buildFailClosedPilotConfiguration('Unsupported category in configuration.'),
      };
    }
    categorySet.add(normalizedCat);
  }
  const availableCategoryIds = Array.from(categorySet);
  const availableCategories = availableCategoryIds.map((id) => mapCategoryIdToDisplayName(id));

  if (!Array.isArray(raw.serviceHours) || raw.serviceHours.length === 0) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration serviceHours must specify operating windows or "closed".',
      config: buildFailClosedPilotConfiguration('Malformed serviceHours.'),
    };
  }

  const hoursSet = new Set();
  for (const slot of raw.serviceHours) {
    if (typeof slot !== 'string' || !VALID_SERVICE_HOURS.has(slot)) {
      return {
        valid: false,
        errorCode: 'PILOT_CONFIG_MALFORMED',
        errorMessage: `Central pilot configuration contains invalid service hour "${String(slot)}".`,
        config: buildFailClosedPilotConfiguration('Invalid serviceHours slot.'),
      };
    }
    hoursSet.add(slot);
  }
  if (hoursSet.has('closed') && hoursSet.size > 1) {
    return {
      valid: false,
      errorCode: 'PILOT_CONFIG_MALFORMED',
      errorMessage: 'Central pilot configuration serviceHours cannot combine "closed" with active windows.',
      config: buildFailClosedPilotConfiguration('Conflicting serviceHours values.'),
    };
  }
  const serviceHours = Array.from(hoursSet);

  let updatedAt;
  if (typeof raw.updatedAt === 'string') {
    updatedAt = raw.updatedAt;
  } else if (raw.updatedAt && typeof raw.updatedAt.toDate === 'function') {
    updatedAt = raw.updatedAt.toDate().toISOString();
  }

  return {
    valid: true,
    config: {
      status: raw.status,
      cityHub: raw.cityHub,
      activeCities,
      activeAreasByCity,
      activeServiceAreas: [...(activeAreasByCity[raw.cityHub] || [])],
      availableCategoryIds,
      availableCategories,
      serviceHours,
      capacity: raw.capacity,
      lastSaved:
        typeof raw.lastSaved === 'string' && raw.lastSaved.trim()
          ? raw.lastSaved
          : 'Central TUMA pilot configuration',
      ...(updatedAt ? { updatedAt } : {}),
      ...(typeof raw.updatedByUid === 'string' ? { updatedByUid: raw.updatedByUid } : {}),
    },
  };
}

/**
 * Hydrates a stored pilot configuration safely.
 * Returns fail-closed paused settings if input is missing or malformed;
 * never silently auto-opens cities, areas, categories, or statuses.
 */
function normalizePilotConfiguration(raw) {
  const parsed = parseStrictPilotConfiguration(raw);
  return parsed.config;
}

/**
 * Validates an admin configuration write payload strictly before saving to Firestore.
 */
function validatePilotConfigurationUpdate(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, message: 'Pilot configuration payload must be an object.' };
  }

  if (!VALID_PILOT_STATUSES.has(payload.status)) {
    return { valid: false, message: 'Pilot status must be open, preparing, or paused.' };
  }

  if (!VALID_CAPACITY_SETTINGS.has(payload.capacity)) {
    return { valid: false, message: 'Pilot capacity must be normal, limited, or paused.' };
  }

  if (!APPROVED_PILOT_CITIES.includes(payload.cityHub)) {
    return {
      valid: false,
      message: `Unsupported primary city hub "${String(payload.cityHub || '')}". Supported cities: Lilongwe, Blantyre, Zomba, Mzuzu.`,
    };
  }

  if (!Array.isArray(payload.activeCities)) {
    return { valid: false, message: 'activeCities must be an array of supported pilot cities.' };
  }
  for (const city of payload.activeCities) {
    if (!APPROVED_PILOT_CITIES.includes(city)) {
      return {
        valid: false,
        message: `Unsupported pilot city "${String(city)}". Only Lilongwe, Blantyre, Zomba, and Mzuzu are permitted.`,
      };
    }
  }

  if (!payload.activeAreasByCity || typeof payload.activeAreasByCity !== 'object' || Array.isArray(payload.activeAreasByCity)) {
    return { valid: false, message: 'activeAreasByCity must map each approved city to its active areas.' };
  }

  for (const [city, areas] of Object.entries(payload.activeAreasByCity)) {
    if (!APPROVED_PILOT_CITIES.includes(city)) {
      return { valid: false, message: `Unsupported city key "${city}" in activeAreasByCity.` };
    }
    if (!Array.isArray(areas)) {
      return { valid: false, message: `Active areas for ${city} must be an array.` };
    }
    const allowedSet = new Set(PILOT_CITY_AREAS[city]);
    for (const area of areas) {
      if (!allowedSet.has(area)) {
        return {
          valid: false,
          message: `Area "${String(area)}" is not an approved TUMA operating area in ${city}.`,
        };
      }
    }
  }

  const rawCategories = Array.isArray(payload.availableCategoryIds)
    ? payload.availableCategoryIds
    : payload.availableCategories;
  if (!Array.isArray(rawCategories)) {
    return { valid: false, message: 'availableCategoryIds must be an array of approved categories.' };
  }
  for (const cat of rawCategories) {
    if (!normalizeCategoryId(cat)) {
      return { valid: false, message: `Unsupported errand category "${String(cat)}".` };
    }
  }

  if (!Array.isArray(payload.serviceHours) || payload.serviceHours.length === 0) {
    return { valid: false, message: 'serviceHours must include at least one operating window or "closed".' };
  }
  for (const slot of payload.serviceHours) {
    if (!VALID_SERVICE_HOURS.has(slot)) {
      return { valid: false, message: `Invalid service hour slot "${String(slot)}".` };
    }
  }
  if (payload.serviceHours.includes('closed') && payload.serviceHours.length > 1) {
    return { valid: false, message: 'serviceHours cannot mix "closed" with active operating windows.' };
  }

  const candidate = {
    ...payload,
    availableCategoryIds: rawCategories.map((cat) => normalizeCategoryId(cat)).filter(Boolean),
  };
  const parsed = parseStrictPilotConfiguration(candidate);
  if (!parsed.valid) {
    return { valid: false, message: parsed.errorMessage };
  }

  return {
    valid: true,
    normalized: parsed.config,
  };
}

/**
 * Validates Malawi mobile/landline phone format (+265 or leading 0 + 7..9 digits).
 */
function isValidMalawiPhone(phone) {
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

  // Malawi mobile numbers: 9 digits (88/89/98/99/31/21 + 7 digits)
  // Malawi landlines: 7 to 9 digits starting with 1 (e.g. 01 755 123)
  if (/^(?:8[89]|9[89]|31|21)\d{7}$/.test(national)) {
    return true;
  }
  if (/^1\d{6,8}$/.test(national)) {
    return true;
  }
  return false;
}

/**
 * Weekdays the pilot operates, as `Date#getDay()` values (0 = Sunday).
 *
 * The approved pilot window is Monday–Saturday, 07:00–17:00 CAT — see
 * `docs/tuma-runner-pilot-operations-playbook.md`. `serviceHours` only models
 * *time of day*, so without this gate a Sunday order was accepted and a runner
 * was expected to turn up. The playbook is the commitment; this enforces it.
 *
 * Sunday is closed. If the pilot ever runs seven days, change this constant
 * **and** the playbook in the same commit — the two must not disagree.
 */
const PILOT_OPERATING_WEEKDAYS = Object.freeze([1, 2, 3, 4, 5, 6]);

function isPilotOperatingDay(dateObj) {
  return PILOT_OPERATING_WEEKDAYS.includes(dateObj.getDay());
}

const CLOSED_DAY_MESSAGE =
  'TUMA does not take orders on Sundays. The pilot operates Monday to Saturday, 07:00–17:00 CAT.';

function getLocalYYYYMMDD(dateObj = new Date()) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseScheduledHour(rawTime) {
  if (typeof rawTime !== 'string') return null;
  const trimmed = rawTime.trim().toLowerCase();
  if (!trimmed || trimmed === 'as soon as possible' || trimmed === 'today, asap') {
    return null;
  }

  // Check explicit HH:MM (24h) or H:MM AM/PM
  const match = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (match) {
    let hour = parseInt(match[1], 10);
    const minute = match[2] !== undefined ? parseInt(match[2], 10) : 0;
    const meridiem = match[3]?.toLowerCase();
    if (minute < 0 || minute > 59) return null;

    if (meridiem) {
      if (hour < 1 || hour > 12) return null;
      if (meridiem === 'pm' && hour < 12) hour += 12;
      if (meridiem === 'am' && hour === 12) hour = 0;
    } else {
      if (hour < 0 || hour > 23) return null;
    }
    return { hour, minute };
  }

  if (trimmed.includes('morning')) return { hour: 9, minute: 0 };
  if (trimmed.includes('afternoon')) return { hour: 14, minute: 0 };
  if (trimmed.includes('evening')) return { hour: 18, minute: 0 };
  if (trimmed.includes('night')) return { hour: 22, minute: 0 };
  return 'INVALID';
}

function classifyHourToSlot(hour) {
  if (hour >= 7 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour <= 20) return 'evening';
  return 'night';
}

function formatHoursRangeMessage(serviceHours) {
  const active = serviceHours.filter((s) => s !== 'closed');
  if (active.length === 0) return 'Service is currently closed.';
  const ranges = [];
  if (active.includes('morning')) ranges.push('07:00–12:00');
  if (active.includes('afternoon')) ranges.push('12:00–17:00');
  if (active.includes('evening')) ranges.push('17:00–20:00');
  return ranges.join(', ');
}

/**
 * Validates scheduled date/time when a customer schedules for later (or provides explicit time).
 */
function validateScheduledTiming({ isScheduled, preferredDate, preferredTime, serviceHours, referenceDate }) {
  const refNow = referenceDate instanceof Date ? referenceDate : new Date();
  const todayStr = getLocalYYYYMMDD(refNow);
  const hoursList = Array.isArray(serviceHours) ? serviceHours : ['morning', 'afternoon'];

  if (hoursList.includes('closed') || hoursList.length === 0) {
    return {
      valid: false,
      errorCode: 'SERVICE_HOURS_CLOSED',
      errorMessage: 'TUMA service hours are currently closed for new errand submissions.',
    };
  }

  // ASAP orders have no date to check, so the reference day stands in for it.
  // Scheduled orders are checked against their own date below.
  if (!isScheduled && !isPilotOperatingDay(refNow)) {
    return {
      valid: false,
      errorCode: 'OUTSIDE_OPERATING_DAYS',
      errorMessage: CLOSED_DAY_MESSAGE,
    };
  }

  const rawTime = typeof preferredTime === 'string' ? preferredTime.trim() : '';
  const timeIsExplicit = Boolean(
    rawTime &&
    rawTime.toLowerCase() !== 'as soon as possible' &&
    rawTime.toLowerCase() !== 'today, asap'
  );

  if (isScheduled) {
    if (typeof preferredDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(preferredDate.trim())) {
      return {
        valid: false,
        errorCode: 'INVALID_SCHEDULE_DATE',
        errorMessage: 'Please select a valid scheduled date (YYYY-MM-DD).',
      };
    }

    const cleanDate = preferredDate.trim();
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

    if (isScheduled && typeof preferredDate === 'string' && preferredDate.trim() === todayStr) {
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

/**
 * Authoritative availability evaluation against central pilot configuration.
 * Fails closed when rawConfig is missing or malformed.
 */
function evaluatePilotAvailability(rawConfig, params = {}) {
  const parsed = parseStrictPilotConfiguration(rawConfig);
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

  // 1. Validate city
  const city = typeof params.city === 'string' ? params.city.trim() : '';
  if (!APPROVED_PILOT_CITIES.includes(city)) {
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

  // 2. Validate Category
  let canonicalCategoryId = null;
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
        errorMessage: `The "${mapCategoryIdToDisplayName(canonicalCategoryId)}" category is currently unavailable in this operating configuration.`,
      };
    }
  }

  // 3. Validate Pickup & Dropoff Areas in selected city
  const cityActiveAreas = settings.activeAreasByCity[city] || [];
  let canonicalPickupArea = null;
  let canonicalDropoffArea = null;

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

  // 4. Validate Service Hours & Scheduling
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

const ALLOWED_TRAVEL_DISTANCE_RANGES = new Set([
  'same_area',
  'short_trip',
  'medium_trip',
  'longer_trip',
  'not_sure',
]);

const TRAVEL_DISTANCE_LABELS = Object.freeze({
  same_area: 'Same area — under 2 km',
  short_trip: 'Short trip — 3 to 5 km',
  medium_trip: 'Medium trip — 6 to 10 km',
  longer_trip: 'Longer trip — 10+ km',
  not_sure: 'I am not sure — approximately 4 km default',
});

const ALLOWED_URGENCY_VALUES = new Set(['standard', 'express', 'same_day', 'scheduled']);
const ALLOWED_PAYMENT_PREFERENCES = new Set(['mobile_money', 'cash_on_completion', 'payment_link']);

function buildCanonicalTaskTimeline({ cityHub, pickupArea }) {
  return [
    {
      stage: 'request_received',
      label: 'Request received',
      time: 'Just now',
      description: `Task logged in ${cityHub} dispatch queue`,
      completed: true,
      current: true,
    },
    {
      stage: 'runner_assigned',
      label: 'Runner assigned',
      time: 'Estimated 5-10m',
      description: 'A vetted local runner will claim and be dispatched',
      completed: false,
      current: false,
    },
    {
      stage: 'heading_to_pickup',
      label: 'Heading to pickup',
      time: 'Pending',
      description: `Runner en route to ${pickupArea}`,
      completed: false,
      current: false,
    },
    {
      stage: 'in_progress',
      label: 'In progress',
      time: 'Pending',
      description: 'Runner at store or executing errand',
      completed: false,
      current: false,
    },
    {
      stage: 'ready_for_handover',
      label: 'Ready for handover',
      time: 'Pending',
      description: 'Runner arrived at dropoff point; 4-digit PIN verification',
      completed: false,
      current: false,
    },
    {
      stage: 'completed',
      label: 'Completed',
      time: 'Pending',
      description: 'Handover confirmed; runner payout processed',
      completed: false,
      current: false,
    },
  ];
}

function buildCanonicalServerTask({
  taskId,
  referenceCode,
  customerId,
  customerName,
  customerPhone,
  canonicalCategory,
  canonicalCategoryTitle,
  title,
  description,
  cityHub,
  canonicalPickupArea,
  pickupLandmark,
  pickupNote,
  pickupSpecificAddress,
  canonicalDropoffArea,
  dropoffLandmark,
  dropoffNote,
  dropoffSpecificAddress,
  travelDistanceRange,
  preferredTime,
  isScheduled,
  preferredDate,
  urgency,
  authoritativeFare,
  paymentPreference,
  hasItemBudget,
  itemBudgetMWK,
  itemBudgetNote,
  cargoWeightKg,
  isFragile,
  additionalStopsCount,
  nowIso,
}) {
  return {
    id: taskId,
    referenceCode,
    customerId,
    customerName,
    customerPhone,
    category: canonicalCategory,
    categoryTitle: canonicalCategoryTitle,
    title,
    description,
    cityHub,
    pickup: {
      area: canonicalPickupArea,
      landmark: pickupLandmark,
      ...(pickupNote ? { note: pickupNote } : {}),
      ...(pickupSpecificAddress ? { specificAddress: pickupSpecificAddress } : {}),
    },
    destination: {
      area: canonicalDropoffArea,
      landmark: dropoffLandmark,
      ...(dropoffNote ? { note: dropoffNote } : {}),
      ...(dropoffSpecificAddress ? { specificAddress: dropoffSpecificAddress } : {}),
    },
    travelDistanceRange,
    travelDistanceLabel: TRAVEL_DISTANCE_LABELS[travelDistanceRange] || TRAVEL_DISTANCE_LABELS.short_trip,
    preferredTime,
    ...(isScheduled ? { isScheduled: true } : {}),
    ...(isScheduled && preferredDate ? { preferredDate } : {}),
    urgency,
    estimatedFareMWK: authoritativeFare.serviceFeeTotalMWK,
    fareBreakdown: {
      baseServiceFee: authoritativeFare.baseServiceFeeMWK,
      travelDistanceFee: authoritativeFare.travelDistanceFeeMWK,
      urgencyFee: authoritativeFare.urgencyFeeMWK,
      complexityAdjustmentFee: authoritativeFare.complexityAdjustmentFeeMWK || 0,
      serviceFeeTotal: authoritativeFare.serviceFeeTotalMWK,
      runnerEstimatedEarningsMWK: authoritativeFare.runnerEarningsMWK,
      currency: 'MWK',
    },
    paymentPreference,
    // Handling inputs are persisted so payment init can reproduce the
    // authoritative fare (including complexityAdjustmentFee) from the task.
    ...(cargoWeightKg !== undefined && cargoWeightKg !== null ? { cargoWeightKg } : {}),
    ...(isFragile ? { isFragile: true } : {}),
    ...(additionalStopsCount ? { additionalStopsCount } : {}),
    paymentStatus: 'pending',
    hasItemBudget,
    ...(hasItemBudget && itemBudgetMWK ? { itemBudgetMWK } : {}),
    ...(hasItemBudget && itemBudgetNote ? { itemBudgetNote } : {}),
    reconciliationStatus: hasItemBudget ? 'awaiting_runner_record' : 'not_required',
    assignedRunnerId: null,
    status: 'request_received',
    statusLabel: 'Request received',
    timeline: buildCanonicalTaskTimeline({ cityHub, pickupArea: canonicalPickupArea }),
    handoverStatus: 'awaiting_customer_review',
    handoverEvents: [
      {
        time: nowIso,
        label: 'Task created',
        actor: 'Customer',
        detail: `Server-validated request created for ${canonicalPickupArea} to ${canonicalDropoffArea}`,
      },
    ],
    failedPinAttempts: 0,
    createdAtIso: nowIso,
  };
}

module.exports = {
  APPROVED_PILOT_CITIES,
  PILOT_CITY_AREAS,
  APPROVED_CATEGORY_IDS,
  CATEGORY_CATALOGUE,
  FAIL_CLOSED_PILOT_CONFIGURATION,
  BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
  DEFAULT_PILOT_CONFIGURATION,
  ALLOWED_TRAVEL_DISTANCE_RANGES,
  TRAVEL_DISTANCE_LABELS,
  ALLOWED_URGENCY_VALUES,
  ALLOWED_PAYMENT_PREFERENCES,
  buildFailClosedPilotConfiguration,
  buildBootstrapOpenPilotConfiguration,
  buildDefaultPilotConfiguration,
  normalizeCategoryId,
  mapCategoryIdToDisplayName,
  resolveCanonicalAreaForCity,
  parseStrictPilotConfiguration,
  normalizePilotConfiguration,
  validatePilotConfigurationUpdate,
  isValidMalawiPhone,
  validateScheduledTiming,
  evaluatePilotAvailability,
  buildCanonicalTaskTimeline,
  buildCanonicalServerTask,
};
