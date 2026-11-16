import { 
  RunnerPreferences, 
  RunnerWorkingStatus, 
  RunnerTravelRangePreference, 
  RunnerWorkingTimePreference, 
  RunnerTransportOption, 
  MalawiCity,
  RunnerDashboardTask
} from '../types';

export const RUNNER_TASK_TYPE_OPTIONS = [
  'Pickups & Deliveries',
  'Shopping & Groceries',
  'Documents & Office Errands',
  'Documents & Office',
  'Pharmacy',
  'Queue Standing',
  'Personal Errands',
] as const;

export const RUNNER_TRAVEL_RANGE_OPTIONS: { id: RunnerTravelRangePreference; label: string; maxKm: number }[] = [
  { id: 'up_to_2km', label: 'Up to 2 km (Same area & nearby)', maxKm: 2 },
  { id: 'up_to_5km', label: 'Up to 5 km (Short trip)', maxKm: 5 },
  { id: 'up_to_10km', label: 'Up to 10 km (Medium trip across town)', maxKm: 10 },
  { id: 'up_to_20km', label: 'Up to 20 km (Longer cross-city trip)', maxKm: 20 },
];

export const RUNNER_WORKING_TIME_OPTIONS: RunnerWorkingTimePreference[] = [
  'Morning',
  'Afternoon',
  'Evening',
  'Weekends',
];

export const RUNNER_TRANSPORT_OPTIONS: RunnerTransportOption[] = [
  'Walking',
  'Bicycle',
  'Motorbike',
  'Car',
  'Public transport',
];

export const DEFAULT_RUNNER_PREFERENCES: RunnerPreferences = {
  runnerName: 'Blessings K. (Demo Runner)',
  workingStatus: 'available',
  taskTypes: [
    'Pickups & Deliveries',
    'Shopping & Groceries',
    'Documents & Office Errands',
  ],
  cityHub: 'Lilongwe',
  preferredAreas: [
    'Lilongwe Town / City Centre',
  ],
  maxTravelRange: 'up_to_10km',
  workingTimes: ['Morning', 'Afternoon'],
  transportType: 'Motorbike',
  lastUpdated: 'Current demo session',
};

const RUNNER_PREFS_STORAGE_KEY = 'tuma_demo_runner_preferences_v13b';

// In-memory listeners for cross-component reactive updates in the session
type PrefsListener = (prefs: RunnerPreferences) => void;
const listeners: Set<PrefsListener> = new Set();

export const RunnerPreferencesRegistry = {
  getPreferences(): RunnerPreferences {
    try {
      const stored = localStorage.getItem(RUNNER_PREFS_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_RUNNER_PREFERENCES;
  },

  savePreferences(prefs: RunnerPreferences): void {
    try {
      const updated: RunnerPreferences = {
        ...prefs,
        lastUpdated: 'Just now (Demo session)',
      };
      localStorage.setItem(RUNNER_PREFS_STORAGE_KEY, JSON.stringify(updated));
      listeners.forEach((fn) => fn(updated));
    } catch {
      listeners.forEach((fn) => fn(prefs));
    }
  },

  setWorkingStatus(status: RunnerWorkingStatus): RunnerPreferences {
    const current = this.getPreferences();
    const updated: RunnerPreferences = {
      ...current,
      workingStatus: status,
      lastUpdated: 'Just now (Demo session)',
    };
    this.savePreferences(updated);
    return updated;
  },

  subscribe(listener: PrefsListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  reset(): RunnerPreferences {
    try {
      localStorage.removeItem(RUNNER_PREFS_STORAGE_KEY);
    } catch {
      // ignore
    }
    listeners.forEach((fn) => fn(DEFAULT_RUNNER_PREFERENCES));
    return DEFAULT_RUNNER_PREFERENCES;
  },

  /**
   * Evaluates if a demo task matches the runner's preferences
   */
  evaluateMatching(task: RunnerDashboardTask, prefs: RunnerPreferences): {
    isMatch: boolean;
    matchScore: number;
    matchingReasons: string[];
    mismatchReasons: string[];
  } {
    const matchingReasons: string[] = [];
    const mismatchReasons: string[] = [];

    // 1. City Hub check
    const taskCity = task.cityHub || 'Lilongwe';
    const cityMatches = taskCity.toLowerCase() === prefs.cityHub.toLowerCase();
    if (cityMatches) {
      matchingReasons.push(`Located in your preferred city (${prefs.cityHub})`);
    } else {
      mismatchReasons.push(`City hub (${taskCity}) differs from your preferred ${prefs.cityHub}`);
    }

    // 2. Task Category check
    // Normalize categories (e.g. 'Shopping & Groceries', 'Documents & Office', 'Pharmacy')
    const categoryMatches = prefs.taskTypes.some((type) => {
      return task.category.toLowerCase().includes(type.toLowerCase()) || 
             type.toLowerCase().includes(task.category.toLowerCase());
    });

    if (categoryMatches) {
      matchingReasons.push(`Matches task type (${task.category})`);
    } else {
      mismatchReasons.push(`Category (${task.category}) is outside your active task preferences`);
    }

    // 3. Travel Distance Range check
    const maxKmMap: Record<RunnerTravelRangePreference, number> = {
      up_to_2km: 2,
      up_to_5km: 5,
      up_to_10km: 10,
      up_to_20km: 20,
    };
    const userMaxKm = maxKmMap[prefs.maxTravelRange] || 10;
    const taskKm = task.distanceKm || 5;
    const distanceMatches = taskKm <= userMaxKm;

    if (distanceMatches) {
      matchingReasons.push(`Distance (${taskKm} km) is within your max ${userMaxKm} km range`);
    } else {
      mismatchReasons.push(`Distance (${taskKm} km) exceeds your max ${userMaxKm} km preference`);
    }

    const isMatch = cityMatches && categoryMatches && distanceMatches;
    let matchScore = 0;
    if (cityMatches) matchScore += 4;
    if (categoryMatches) matchScore += 3;
    if (distanceMatches) matchScore += 3;

    return {
      isMatch,
      matchScore,
      matchingReasons,
      mismatchReasons,
    };
  }
};
