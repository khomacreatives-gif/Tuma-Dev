import { 
  PilotLaunchSettings, 
  PilotStatus, 
  PilotCapacitySetting, 
  PilotServiceHourSlot, 
  MalawiCity, 
  TaskCategory 
} from '../types';

export const PILOT_CITY_AREAS: Record<MalawiCity, string[]> = {
  Lilongwe: [
    'Lilongwe Town / City Centre',
    'Area 47',
    'Area 15',
    'Area 43',
    'Area 17',
    'Area 9',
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
  Mzuzu: [
    'Katoto & Mzuzu CBD',
    'Zolozolo & Luwinga Campus',
    'Chibavi & Mzuzu Central Hospital',
  ],
  Zomba: [
    'UNIMA / Chancellor College',
    'Zomba City Centre',
    'Chinamwali & Matawale',
    'Gymkhana & Sadzi',
  ],
  Other: [
    'Selected Peri-Urban Zone',
  ]
};

// Approved Lilongwe Pilot Scope Constants (KHOMA Creatives Approved)
export const LILONGWE_INITIAL_ACTIVE_ZONE = 'Lilongwe Town / City Centre';
export const LILONGWE_PLANNED_EXPANSION_AREAS: readonly string[] = [
  'Area 47',
  'Area 15',
  'Area 43',
  'Area 17',
  'Area 9',
];

export const OPERATIONAL_VALIDATION_PHASE_LABEL = 'Operational validation pilot';
export const OPERATIONAL_VALIDATION_DESC = 'This phase tests task flow, runner reliability, landmarks, handover, safety, and Operations procedures before TUMA handles payments.';

export const INITIAL_PILOT_CATEGORIES = [
  'Pickups & Deliveries',
  'Prepaid Grocery Pickup',
  'Documents & Office Errands',
] as const;

export const PILOT_TASK_CATEGORIES: { id: string; name: string; desc: string; isInitialPilot?: boolean }[] = [
  { id: 'Pickups & Deliveries', name: 'Pickups & Deliveries', desc: 'Sealed parcels, personal items, keys, terminal cargo', isInitialPilot: true },
  { id: 'Prepaid Grocery Pickup', name: 'Prepaid Grocery Pickup', desc: 'The customer must arrange and pay for items directly with the store before requesting collection. The runner does not buy items or carry customer funds in this pilot phase.', isInitialPilot: true },
  { id: 'Documents & Office Errands', name: 'Documents & Office Errands', desc: 'Contracts, office runs, tender submissions, stationery', isInitialPilot: true },
  { id: 'Pharmacy', name: 'Pharmacy', desc: 'Pre-ordered medicines, health supplies (Deferred post-pilot)', isInitialPilot: false },
  { id: 'Queue Standing', name: 'Queue Standing', desc: 'Immigration, utility, banking, or administrative lines (Deferred post-pilot)', isInitialPilot: false },
  { id: 'Personal Errands', name: 'Personal Errands', desc: 'Laundry handover, key returns, domestic tasks (Deferred post-pilot)', isInitialPilot: false },
  { id: 'Custom Tasks', name: 'Custom Tasks', desc: 'Hardware, spare parts, and custom errands (Deferred post-pilot)', isInitialPilot: false },
];

export const PILOT_SERVICE_HOURS_CONFIG: { id: PilotServiceHourSlot; label: string; timeRange: string; desc: string; isInitialPilot?: boolean }[] = [
  { id: 'morning', label: 'Morning Window', timeRange: '07:00–12:00', desc: 'Early market and morning courier dispatches (07:00–12:00)', isInitialPilot: true },
  { id: 'afternoon', label: 'Afternoon Window', timeRange: '12:00–17:00', desc: 'Core business, office, and shopping errands (12:00–17:00)', isInitialPilot: true },
  { id: 'evening', label: 'Evening Window (Not in initial pilot)', timeRange: '17:00–20:00', desc: 'After-work pickups — inactive for initial daylight pilot safety', isInitialPilot: false },
  { id: 'closed', label: 'Service Closed', timeRange: '00:00–24:00', desc: 'No customer errand submissions accepted', isInitialPilot: false },
];

export const DEFAULT_PILOT_SETTINGS: PilotLaunchSettings = {
  status: 'preparing',
  cityHub: 'Lilongwe',
  activeServiceAreas: [
    'Lilongwe Town / City Centre',
  ],
  serviceHours: ['morning', 'afternoon'],
  availableCategories: [
    'Pickups & Deliveries',
    'Prepaid Grocery Pickup',
    'Documents & Office Errands',
  ],
  capacity: 'normal',
  lastSaved: 'Operational validation pilot scope (07:00–17:00)',
};

const PILOT_SETTINGS_STORAGE_KEY = 'tuma_demo_pilot_settings_v13d';

type PilotListener = (settings: PilotLaunchSettings) => void;
const listeners: Set<PilotListener> = new Set();

// Map TaskCategory ID to Pilot Category Display Name
export function mapTaskCategoryToPilotName(categoryId: TaskCategory | string): string {
  switch (categoryId) {
    case 'grocery_market':
      return 'Prepaid Grocery Pickup';
    case 'pickup_delivery':
      return 'Pickups & Deliveries';
    case 'pharmacy_medical':
      return 'Pharmacy';
    case 'document_courier':
      return 'Documents & Office Errands';
    case 'queue_standing':
      return 'Queue Standing';
    case 'personal_errand':
      return 'Personal Errands';
    case 'custom_task':
    case 'custom_errand':
    case 'hardware_supplies':
    default:
      return 'Custom Tasks';
  }
}

export const PilotRegistry = {
  getSettings(): PilotLaunchSettings {
    try {
      const stored = localStorage.getItem(PILOT_SETTINGS_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return {
          ...DEFAULT_PILOT_SETTINGS,
          ...parsed,
        };
      }
    } catch {
      // fallback
    }
    return DEFAULT_PILOT_SETTINGS;
  },

  saveSettings(settings: PilotLaunchSettings): void {
    const updated: PilotLaunchSettings = {
      ...settings,
      lastSaved: 'Just now (Demo session)',
    };
    try {
      localStorage.setItem(PILOT_SETTINGS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // storage unavailable
    }
    listeners.forEach((fn) => fn(updated));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tuma_pilot_settings_updated', { detail: updated }));
    }
  },

  resetToDefaults(): PilotLaunchSettings {
    this.saveSettings(DEFAULT_PILOT_SETTINGS);
    return DEFAULT_PILOT_SETTINGS;
  },

  subscribe(listener: PilotListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /**
   * Helper to evaluate whether a customer request is permitted under the current pilot settings.
   */
  evaluateRequest(params: {
    city: MalawiCity;
    pickupArea?: string;
    dropoffArea?: string;
    category?: TaskCategory | string;
    categoryTitle?: string;
    preferredTime?: string;
  }): {
    allowed: boolean;
    isPilotOpen: boolean;
    isPaused: boolean;
    isPreparing: boolean;
    isAreaActive: boolean;
    isPlannedExpansion?: boolean;
    isCategoryAvailable: boolean;
    isHoursActive: boolean;
    isLimitedCapacity: boolean;
    isCapacityPaused: boolean;
    errorMessage?: string;
    warningMessage?: string;
  } {
    const settings = this.getSettings();

    const isPreparing = settings.status === 'preparing';
    const isPaused = settings.status === 'paused';
    const isPilotOpen = settings.status === 'open';

    const isCapacityPaused = settings.capacity === 'paused';
    const isLimitedCapacity = settings.capacity === 'limited';

    // 1. Check Pilot Status
    if (isPreparing) {
      return {
        allowed: false,
        isPilotOpen: false,
        isPaused: false,
        isPreparing: true,
        isAreaActive: false,
        isCategoryAvailable: false,
        isHoursActive: false,
        isLimitedCapacity: false,
        isCapacityPaused: false,
        errorMessage: 'TUMA is preparing for a controlled Lilongwe pilot. Current availability shown in this prototype is simulated.',
      };
    }

    if (isPaused || isCapacityPaused) {
      return {
        allowed: false,
        isPilotOpen: false,
        isPaused: true,
        isPreparing: false,
        isAreaActive: false,
        isCategoryAvailable: false,
        isHoursActive: false,
        isLimitedCapacity: false,
        isCapacityPaused: true,
        errorMessage: 'Demo pilot capacity is currently paused for new requests. Please check back later.',
      };
    }

    // 2. Check City & Service Area
    const cityMatches = params.city === settings.cityHub;

    // Helper to evaluate planned expansion areas (Lilongwe)
    const isLilongwe = settings.cityHub === 'Lilongwe';
    const checkIsPlannedExpansion = (inputArea?: string) => {
      if (!inputArea || !inputArea.trim()) return false;
      const norm = inputArea.toLowerCase().trim();
      return (LILONGWE_PLANNED_EXPANSION_AREAS as readonly string[]).some(expArea => {
        const expNorm = expArea.toLowerCase();
        return norm.includes(expNorm) || expNorm.includes(norm);
      });
    };

    // Check if area is active
    let areaActive = true;
    let isPlannedExpansion = false;

    if (!cityMatches) {
      areaActive = false;
    } else if (params.pickupArea || params.dropoffArea) {
      const activeAreasLower = settings.activeServiceAreas.map(a => a.toLowerCase());
      
      const checkAreaMatch = (inputArea?: string) => {
        if (!inputArea || !inputArea.trim()) return true;
        const norm = inputArea.toLowerCase().trim();
        return activeAreasLower.some(act => {
          if (act.includes(norm) || norm.includes(act)) return true;
          const tokens = act.split(/[,&/]/).map(t => t.trim().toLowerCase()).filter(Boolean);
          return tokens.some(t => norm.includes(t) || t.includes(norm));
        });
      };

      const pickupMatches = checkAreaMatch(params.pickupArea);
      const dropoffMatches = checkAreaMatch(params.dropoffArea);

      areaActive = pickupMatches && dropoffMatches;

      if (!areaActive && isLilongwe) {
        // Check if either pickup or dropoff is a planned expansion area
        const pickupPlanned = checkIsPlannedExpansion(params.pickupArea);
        const dropoffPlanned = checkIsPlannedExpansion(params.dropoffArea);
        if (pickupPlanned || dropoffPlanned) {
          isPlannedExpansion = true;
        }
      }
    }

    if (!cityMatches || !areaActive) {
      if (isPlannedExpansion) {
        return {
          allowed: false,
          isPilotOpen,
          isPaused: false,
          isPreparing: false,
          isAreaActive: false,
          isPlannedExpansion: true,
          isCategoryAvailable: true,
          isHoursActive: true,
          isLimitedCapacity,
          isCapacityPaused: false,
          errorMessage: 'This area is planned for TUMA’s Lilongwe pilot expansion but is not active in the current prototype setting.',
        };
      }

      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isAreaActive: false,
        isCategoryAvailable: true,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorMessage: 'TUMA is not yet available in this area. We are expanding carefully and hope to serve you in future.',
      };
    }

    // 3. Check Task Category
    const categoryName = params.categoryTitle || (params.category ? mapTaskCategoryToPilotName(params.category) : '');
    const isCategoryAvailable = !categoryName || 
      settings.availableCategories.includes(categoryName) ||
      (categoryName === 'Documents & Office Errands' && settings.availableCategories.includes('Documents & Office')) ||
      (categoryName === 'Documents & Office' && settings.availableCategories.includes('Documents & Office Errands'));

    if (!isCategoryAvailable) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isAreaActive: true,
        isCategoryAvailable: false,
        isHoursActive: true,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorMessage: 'This task category is not enabled for the initial Lilongwe pilot. TUMA is launching with Pickups & Deliveries, Shopping & Groceries, and Documents & Office Errands.',
      };
    }

    // 4. Check Service Hours (07:00–17:00 in initial pilot)
    const isHoursClosed = settings.serviceHours.includes('closed') || settings.serviceHours.length === 0;
    if (isHoursClosed) {
      return {
        allowed: false,
        isPilotOpen,
        isPaused: false,
        isPreparing: false,
        isAreaActive: true,
        isCategoryAvailable: true,
        isHoursActive: false,
        isLimitedCapacity,
        isCapacityPaused: false,
        errorMessage: 'This request falls outside the pilot operating hours (07:00–17:00 CAT).',
      };
    }

    // If preferred time provided, check if it specifies a time outside the pilot hours
    if (params.preferredTime) {
      const pTime = params.preferredTime.toLowerCase();
      const hasMorning = settings.serviceHours.includes('morning');
      const hasAfternoon = settings.serviceHours.includes('afternoon');
      const hasEvening = settings.serviceHours.includes('evening');

      const isNight = pTime.includes('night') || pTime.includes('21:') || pTime.includes('22:') || pTime.includes('23:') || pTime.includes('00:') || pTime.includes('01:') || pTime.includes('02:') || pTime.includes('03:') || pTime.includes('04:') || pTime.includes('05:') || pTime.includes('06:');
      const isEveningTime = pTime.includes('evening') || pTime.includes('17:') || pTime.includes('18:') || pTime.includes('19:') || pTime.includes('20:');
      const isMorningTime = pTime.includes('morning') || pTime.includes('07:') || pTime.includes('08:') || pTime.includes('09:') || pTime.includes('10:') || pTime.includes('11:');
      const isAfternoonTime = pTime.includes('afternoon') || pTime.includes('12:') || pTime.includes('13:') || pTime.includes('14:') || pTime.includes('15:') || pTime.includes('16:');

      if (isNight || (isEveningTime && !hasEvening) || (isMorningTime && !hasMorning) || (isAfternoonTime && !hasAfternoon)) {
        return {
          allowed: false,
          isPilotOpen,
          isPaused: false,
          isPreparing: false,
          isAreaActive: true,
          isCategoryAvailable: true,
          isHoursActive: false,
          isLimitedCapacity,
          isCapacityPaused: false,
          errorMessage: 'This request falls outside the pilot operating hours (07:00–17:00 CAT).',
        };
      }
    }

    // If limited capacity, allow request but provide warning message
    return {
      allowed: true,
      isPilotOpen,
      isPaused: false,
      isPreparing: false,
      isAreaActive: true,
      isCategoryAvailable: true,
      isHoursActive: true,
      isLimitedCapacity,
      isCapacityPaused: false,
      warningMessage: isLimitedCapacity 
        ? 'Limited pilot availability: Runner dispatch times may be longer during this pilot phase.' 
        : undefined,
    };
  }
};
