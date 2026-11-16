import { 
  PilotValidationTask, 
  PilotSummaryStats, 
  TravelDistanceRange, 
  MalawiCity, 
  VarianceClassification 
} from '../types';
import { TRAVEL_DISTANCE_OPTIONS, getTravelDistanceOption } from '../lib/utils';

const STORAGE_KEY = 'tuma_pilot_validation_tasks_v1';

/**
 * Determine variance classification for distance based on selected range
 */
export function classifyDistanceVariance(range: TravelDistanceRange, actualKm: number): VarianceClassification {
  switch (range) {
    case 'same_area': // 0-2km
      if (actualKm > 2.5) return 'higher';
      return 'aligned';
    case 'short_trip': // 3-5km
      if (actualKm > 5.5) return 'higher';
      if (actualKm < 2.5) return 'lower';
      return 'aligned';
    case 'medium_trip': // 6-10km
      if (actualKm > 11) return 'higher';
      if (actualKm < 5.5) return 'lower';
      return 'aligned';
    case 'longer_trip': // 11-20km
      if (actualKm > 21) return 'higher';
      if (actualKm < 10) return 'lower';
      return 'aligned';
    case 'not_sure': // ~4km
    default:
      if (actualKm > 6.5) return 'higher';
      if (actualKm < 2.5) return 'lower';
      return 'aligned';
  }
}

/**
 * Determine variance classification for duration
 */
export function classifyDurationVariance(estMins: number, actualMins: number): VarianceClassification {
  const diff = actualMins - estMins;
  if (diff > 12) return 'higher';
  if (diff < -12) return 'lower';
  return 'aligned';
}

/**
 * Generate a neutral, balanced variance explanation
 */
export function generateVarianceExplanation(
  distanceVar: VarianceClassification,
  durationVar: VarianceClassification,
  estDistanceLabel: string,
  actualKm: number,
  estMins: number,
  actualMins: number
): string {
  if (distanceVar === 'aligned' && durationVar === 'aligned') {
    return 'Actual result aligned with the estimate.';
  }
  if (distanceVar === 'higher' && durationVar === 'higher') {
    return 'Actual distance was higher than the selected estimate and task took longer than expected due to route conditions.';
  }
  if (distanceVar === 'higher') {
    return 'Actual distance was higher than the selected estimate.';
  }
  if (durationVar === 'higher') {
    return 'Task took longer than expected.';
  }
  if (distanceVar === 'lower' && durationVar === 'lower') {
    return 'Actual travel distance and duration were lower than estimated.';
  }
  if (distanceVar === 'lower') {
    return 'Actual road distance was lower than the selected range.';
  }
  if (durationVar === 'lower') {
    return 'Task was completed faster than the standard time estimate.';
  }
  return 'Actual result aligned with the estimate.';
}

/**
 * Initial fictional completed pilot validation dataset
 * No real names, addresses, or personal data.
 */
export const INITIAL_PILOT_VALIDATION_TASKS: PilotValidationTask[] = [
  {
    id: 'TUMA-PLT-101',
    taskRef: 'TUMA-PLT-101',
    cityHub: 'Lilongwe',
    pickupArea: 'Old Town Market',
    destinationArea: 'Area 10 (Residential)',
    category: 'Shopping & Groceries',
    categoryLabel: 'Shopping & Groceries',
    estimatedDistanceRange: 'medium_trip',
    estimatedDistanceLabel: 'Medium trip (6 to 10 km)',
    estimatedFeeMWK: 6000,
    estimatedDurationMins: 45,
    estimatedItemBudgetMWK: 25000,
    actualDistanceKm: 7.8,
    actualDurationMins: 52,
    actualFeeMWK: 6000,
    actualItemSpendMWK: 24200,
    runnerNote: 'Market vendor had all produce available. Rain shower along Chilambula road slowed transit slightly.',
    customerRating: 5.0,
    customerFeedback: 'Very fresh vegetables and runner phoned before substituting herbs.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-09-01 16:30',
    dateCompleted: '2026-09-01',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-102',
    taskRef: 'TUMA-PLT-102',
    cityHub: 'Lilongwe',
    pickupArea: 'City Centre & Capital Hill',
    destinationArea: 'Area 43',
    category: 'Documents & Office',
    categoryLabel: 'Documents & Office',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4800,
    estimatedDurationMins: 30,
    actualDistanceKm: 4.6,
    actualDurationMins: 28,
    actualFeeMWK: 4800,
    runnerNote: 'Signed tender envelope picked up from reception and delivered directly with PIN verification.',
    customerRating: 5.0,
    customerFeedback: 'Extremely quick and professional document handover.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-09-01 14:15',
    dateCompleted: '2026-09-01',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-103',
    taskRef: 'TUMA-PLT-103',
    cityHub: 'Lilongwe',
    pickupArea: 'Tsoka Flea Market',
    destinationArea: 'Area 49 Sector 2',
    category: 'Shopping & Groceries',
    categoryLabel: 'Shopping & Groceries',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4800,
    estimatedDurationMins: 40,
    estimatedItemBudgetMWK: 15000,
    actualDistanceKm: 8.4,
    actualDurationMins: 65,
    actualFeeMWK: 6000,
    actualItemSpendMWK: 14800,
    runnerNote: 'Customer selected short trip, but actual route from Tsoka to Area 49 Sector 2 via Kaunda road was 8.4 km. Long market checkout queue.',
    customerRating: 4.8,
    customerFeedback: 'Runner was courteous and communicated the road distance clearly.',
    status: 'needs_review',
    reviewedBy: undefined,
    reviewedAt: undefined,
    dateCompleted: '2026-09-01',
    varianceExplanation: 'Actual distance was higher than the selected estimate and task took longer than expected due to route conditions.',
    distanceVariance: 'higher',
    durationVariance: 'higher',
    feeVarianceMWK: 1200,
  },
  {
    id: 'TUMA-PLT-104',
    taskRef: 'TUMA-PLT-104',
    cityHub: 'Blantyre',
    pickupArea: 'Central Business District (CBD)',
    destinationArea: 'Limbe Commercial District',
    category: 'Pickups & Deliveries',
    categoryLabel: 'Pickups & Deliveries',
    estimatedDistanceRange: 'medium_trip',
    estimatedDistanceLabel: 'Medium trip (6 to 10 km)',
    estimatedFeeMWK: 5800,
    estimatedDurationMins: 40,
    actualDistanceKm: 7.2,
    actualDurationMins: 44,
    actualFeeMWK: 5800,
    runnerNote: 'Spare machinery parts package collected from Victoria Avenue and delivered to Limbe store.',
    customerRating: 4.9,
    customerFeedback: 'Smooth transit along Masauko Chipembere Highway.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-31 18:00',
    dateCompleted: '2026-08-31',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-105',
    taskRef: 'TUMA-PLT-105',
    cityHub: 'Lilongwe',
    pickupArea: 'Area 3 Community Chemist',
    destinationArea: 'Area 11',
    category: 'Pharmacy',
    categoryLabel: 'Pharmacy',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 5000,
    estimatedDurationMins: 35,
    estimatedItemBudgetMWK: 18000,
    actualDistanceKm: 3.9,
    actualDurationMins: 32,
    actualFeeMWK: 5000,
    actualItemSpendMWK: 17500,
    runnerNote: 'Prescription sealed package collected directly from dispensary counter.',
    customerRating: 5.0,
    customerFeedback: 'Fast and saved me leaving home while sick.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-31 12:40',
    dateCompleted: '2026-08-31',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-106',
    taskRef: 'TUMA-PLT-106',
    cityHub: 'Lilongwe',
    pickupArea: 'Immigration Office (Capital Hill)',
    destinationArea: 'Area 12',
    category: 'Queue Standing',
    categoryLabel: 'Queue Standing',
    estimatedDistanceRange: 'same_area',
    estimatedDistanceLabel: 'Same area / nearby (up to 2 km)',
    estimatedFeeMWK: 4500,
    estimatedDurationMins: 90,
    actualDistanceKm: 1.8,
    actualDurationMins: 115,
    actualFeeMWK: 5500,
    runnerNote: 'Immigration server network outage caused line delay. Runner waited extra 25 mins and notified client when ticket was 3 spots away.',
    customerRating: 4.7,
    customerFeedback: 'Saved my entire morning. Arrived just in time for biometric capture.',
    status: 'needs_review',
    dateCompleted: '2026-08-30',
    varianceExplanation: 'Task took longer than expected.',
    distanceVariance: 'aligned',
    durationVariance: 'higher',
    feeVarianceMWK: 1000,
  },
  {
    id: 'TUMA-PLT-107',
    taskRef: 'TUMA-PLT-107',
    cityHub: 'Blantyre',
    pickupArea: 'Chichiri Shopping Mall',
    destinationArea: 'Namiwawa',
    category: 'Shopping & Groceries',
    categoryLabel: 'Shopping & Groceries',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4800,
    estimatedDurationMins: 40,
    estimatedItemBudgetMWK: 30000,
    actualDistanceKm: 4.1,
    actualDurationMins: 38,
    actualFeeMWK: 4800,
    actualItemSpendMWK: 28900,
    runnerNote: 'Shoprite bakery and pantry items collected with receipt enclosed in package.',
    customerRating: 5.0,
    customerFeedback: 'All items accounted for and prompt delivery.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-30 17:10',
    dateCompleted: '2026-08-30',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-108',
    taskRef: 'TUMA-PLT-108',
    cityHub: 'Lilongwe',
    pickupArea: 'Kanengo Industrial Zone',
    destinationArea: 'Area 47 Sector 4',
    category: 'Pickups & Deliveries',
    categoryLabel: 'Pickups & Deliveries',
    estimatedDistanceRange: 'longer_trip',
    estimatedDistanceLabel: 'Longer trip (11 to 20 km)',
    estimatedFeeMWK: 7600,
    estimatedDurationMins: 55,
    actualDistanceKm: 14.5,
    actualDurationMins: 48,
    actualFeeMWK: 7600,
    runnerNote: 'Hardware carton picked up from warehouse and brought directly to residential building site.',
    customerRating: 5.0,
    customerFeedback: 'Handled fragile solar battery box with care.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-29 15:00',
    dateCompleted: '2026-08-29',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-109',
    taskRef: 'TUMA-PLT-109',
    cityHub: 'Mzuzu',
    pickupArea: 'Katoto & Mzuzu CBD',
    destinationArea: 'Luwinga Campus Area',
    category: 'Documents & Office',
    categoryLabel: 'Documents & Office',
    estimatedDistanceRange: 'medium_trip',
    estimatedDistanceLabel: 'Medium trip (6 to 10 km)',
    estimatedFeeMWK: 5800,
    estimatedDurationMins: 35,
    actualDistanceKm: 6.9,
    actualDurationMins: 32,
    actualFeeMWK: 5800,
    runnerNote: 'Academic certificates delivered in sealed plastic sleeve.',
    customerRating: 4.8,
    customerFeedback: 'Timely delivery despite rainy weather in Mzuzu.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-29 11:20',
    dateCompleted: '2026-08-29',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-110',
    taskRef: 'TUMA-PLT-110',
    cityHub: 'Zomba',
    pickupArea: 'Zomba City Centre',
    destinationArea: 'UNIMA / Chancellor College',
    category: 'Personal Errands',
    categoryLabel: 'Personal Errands',
    estimatedDistanceRange: 'same_area',
    estimatedDistanceLabel: 'Same area / nearby (up to 2 km)',
    estimatedFeeMWK: 4000,
    estimatedDurationMins: 25,
    actualDistanceKm: 1.9,
    actualDurationMins: 22,
    actualFeeMWK: 4000,
    runnerNote: 'Dry cleaning laundry returned to staff residence.',
    customerRating: 5.0,
    customerFeedback: 'Clean garments returned on hangers properly.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-28 16:45',
    dateCompleted: '2026-08-28',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-111',
    taskRef: 'TUMA-PLT-111',
    cityHub: 'Lilongwe',
    pickupArea: 'Area 18 Filling Station',
    destinationArea: 'Area 25 Sector B',
    category: 'Custom Tasks',
    categoryLabel: 'Custom Tasks',
    estimatedDistanceRange: 'not_sure',
    estimatedDistanceLabel: 'Default estimate (~4 km)',
    estimatedFeeMWK: 5500,
    estimatedDurationMins: 35,
    actualDistanceKm: 4.4,
    actualDurationMins: 30,
    actualFeeMWK: 5500,
    runnerNote: 'Spare tyre tube pickup and delivery to mechanic workshop.',
    customerRating: 4.9,
    customerFeedback: 'Fast and helpful runner.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-28 10:15',
    dateCompleted: '2026-08-28',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-112',
    taskRef: 'TUMA-PLT-112',
    cityHub: 'Blantyre',
    pickupArea: 'Mandala & Ginnery Corner',
    destinationArea: 'Nyambadwe',
    category: 'Pickups & Deliveries',
    categoryLabel: 'Pickups & Deliveries',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4600,
    estimatedDurationMins: 30,
    actualDistanceKm: 4.8,
    actualDurationMins: 34,
    actualFeeMWK: 4600,
    runnerNote: 'Architectural blueprints transferred between design studio and client home.',
    customerRating: 5.0,
    customerFeedback: 'Safe roll tube delivery with zero moisture damage.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-27 15:30',
    dateCompleted: '2026-08-27',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-113',
    taskRef: 'TUMA-PLT-113',
    cityHub: 'Lilongwe',
    pickupArea: 'Chipiku Plus (City Centre)',
    destinationArea: 'Area 9',
    category: 'Shopping & Groceries',
    categoryLabel: 'Shopping & Groceries',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4800,
    estimatedDurationMins: 35,
    estimatedItemBudgetMWK: 20000,
    actualDistanceKm: 3.8,
    actualDurationMins: 33,
    actualFeeMWK: 4800,
    actualItemSpendMWK: 19400,
    runnerNote: 'Packaged dairy, cereal, and cleaning detergents collected.',
    customerRating: 4.9,
    customerFeedback: 'Clear communication and exact receipts provided.',
    status: 'reviewed',
    reviewedBy: 'TUMA Operations',
    reviewedAt: '2026-08-27 11:00',
    dateCompleted: '2026-08-27',
    varianceExplanation: 'Actual result aligned with the estimate.',
    distanceVariance: 'aligned',
    durationVariance: 'aligned',
    feeVarianceMWK: 0,
  },
  {
    id: 'TUMA-PLT-114',
    taskRef: 'TUMA-PLT-114',
    cityHub: 'Lilongwe',
    pickupArea: 'Area 47 Sector 3',
    destinationArea: 'Kanengo Industrial Zone',
    category: 'Documents & Office',
    categoryLabel: 'Documents & Office',
    estimatedDistanceRange: 'short_trip',
    estimatedDistanceLabel: 'Short trip (3 to 5 km)',
    estimatedFeeMWK: 4600,
    estimatedDurationMins: 30,
    actualDistanceKm: 12.2,
    actualDurationMins: 50,
    actualFeeMWK: 7400,
    runnerNote: 'Customer selected short trip, but actual distance from Area 47 to Kanengo northern depot was 12.2 km. Fare adjusted to match long distance rate.',
    customerRating: 4.5,
    customerFeedback: 'Understood the distance adjustment. Prompt delivery.',
    status: 'needs_review',
    dateCompleted: '2026-08-26',
    varianceExplanation: 'Actual distance was higher than the selected estimate and task took longer than expected due to route conditions.',
    distanceVariance: 'higher',
    durationVariance: 'higher',
    feeVarianceMWK: 2800,
  }
];

export class PilotValidationRegistry {
  private static tasks: PilotValidationTask[] = [];
  private static subscribers: Array<(tasks: PilotValidationTask[]) => void> = [];
  private static isInitialized = false;

  private static init(): void {
    if (this.isInitialized) return;

    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.tasks = JSON.parse(stored);
      } else {
        this.tasks = [...INITIAL_PILOT_VALIDATION_TASKS];
        this.save();
      }
    } catch {
      this.tasks = [...INITIAL_PILOT_VALIDATION_TASKS];
    }
    this.isInitialized = true;
  }

  private static save(): void {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(this.tasks));
    } catch (e) {
      console.warn('Unable to persist pilot validation tasks to sessionStorage:', e);
    }
    this.notifySubscribers();
  }

  private static notifySubscribers(): void {
    this.subscribers.forEach((sub) => {
      try {
        sub(this.tasks);
      } catch (e) {
        console.error('Error notifying pilot validation subscriber:', e);
      }
    });
  }

  public static subscribe(callback: (tasks: PilotValidationTask[]) => void): () => void {
    this.init();
    this.subscribers.push(callback);
    callback(this.tasks);
    return () => {
      this.subscribers = this.subscribers.filter((s) => s !== callback);
    };
  }

  public static getAllTasks(): PilotValidationTask[] {
    this.init();
    return [...this.tasks];
  }

  public static getTasks(): PilotValidationTask[] {
    return this.getAllTasks();
  }

  public static getTaskById(id: string): PilotValidationTask | undefined {
    this.init();
    return this.tasks.find((t) => t.id.toUpperCase() === id.toUpperCase() || t.taskRef.toUpperCase() === id.toUpperCase());
  }

  public static addPilotResult(params: {
    taskRef?: string;
    cityHub: MalawiCity;
    pickupArea: string;
    destinationArea: string;
    category: string;
    estimatedDistanceRange: TravelDistanceRange;
    estimatedFeeMWK?: number;
    estimatedDurationMins?: number;
    estimatedItemBudgetMWK?: number;
    actualDistanceKm: number;
    actualDurationMins: number;
    actualItemSpendMWK?: number;
    runnerNote?: string;
    customerRating?: number;
    customerFeedback?: string;
    isReviewed?: boolean;
  }): PilotValidationTask {
    this.init();

    const distanceOpt = getTravelDistanceOption(params.estimatedDistanceRange);
    const estFee = params.estimatedFeeMWK || (3000 + distanceOpt.feeMWK);
    const estDuration = params.estimatedDurationMins || (params.estimatedDistanceRange === 'longer_trip' ? 50 : params.estimatedDistanceRange === 'medium_trip' ? 40 : 30);
    
    const distanceVariance = classifyDistanceVariance(params.estimatedDistanceRange, params.actualDistanceKm);
    const durationVariance = classifyDurationVariance(estDuration, params.actualDurationMins);
    const varianceExplanation = generateVarianceExplanation(
      distanceVariance,
      durationVariance,
      distanceOpt.label,
      params.actualDistanceKm,
      estDuration,
      params.actualDurationMins
    );

    // Calculate actual fee based on actual distance for comparison
    let actualCalculatedFee = estFee;
    if (distanceVariance === 'higher') {
      actualCalculatedFee = estFee + Math.round((params.actualDistanceKm - 5) * 400);
    } else if (distanceVariance === 'lower') {
      actualCalculatedFee = Math.max(3000, estFee - 500);
    }

    const newTaskRef = params.taskRef?.trim() || `TUMA-PLT-${Math.floor(100 + Math.random() * 900)}`;
    const newTask: PilotValidationTask = {
      id: newTaskRef,
      taskRef: newTaskRef,
      cityHub: params.cityHub,
      pickupArea: params.pickupArea.trim() || 'Central Zone',
      destinationArea: params.destinationArea.trim() || 'Delivery Area',
      category: params.category,
      categoryLabel: params.category,
      estimatedDistanceRange: params.estimatedDistanceRange,
      estimatedDistanceLabel: distanceOpt.fullTitle,
      estimatedFeeMWK: estFee,
      estimatedDurationMins: estDuration,
      estimatedItemBudgetMWK: params.estimatedItemBudgetMWK,
      actualDistanceKm: Number(params.actualDistanceKm),
      actualDurationMins: Number(params.actualDurationMins),
      actualFeeMWK: actualCalculatedFee,
      actualItemSpendMWK: params.actualItemSpendMWK ? Number(params.actualItemSpendMWK) : undefined,
      runnerNote: params.runnerNote?.trim() || 'Manual operational pilot entry logged.',
      customerRating: params.customerRating ? Number(params.customerRating) : undefined,
      customerFeedback: params.customerFeedback?.trim(),
      status: params.isReviewed ? 'reviewed' : 'needs_review',
      reviewedBy: params.isReviewed ? 'TUMA Operations' : undefined,
      reviewedAt: params.isReviewed ? new Date().toISOString().slice(0, 16).replace('T', ' ') : undefined,
      dateCompleted: new Date().toISOString().slice(0, 10),
      varianceExplanation,
      distanceVariance,
      durationVariance,
      feeVarianceMWK: actualCalculatedFee - estFee,
    };

    // Prepend to list
    this.tasks = [newTask, ...this.tasks];
    this.save();
    return newTask;
  }

  public static toggleReviewStatus(taskId: string): PilotValidationTask | undefined {
    this.init();
    const index = this.tasks.findIndex((t) => t.id === taskId);
    if (index === -1) return undefined;

    const current = this.tasks[index];
    const isNowReviewed = current.status !== 'reviewed';
    const updated: PilotValidationTask = {
      ...current,
      status: isNowReviewed ? 'reviewed' : 'needs_review',
      reviewedBy: isNowReviewed ? 'TUMA Operations' : undefined,
      reviewedAt: isNowReviewed ? new Date().toISOString().slice(0, 16).replace('T', ' ') : undefined,
    };

    this.tasks[index] = updated;
    this.save();
    return updated;
  }

  public static updateTaskNote(taskId: string, newNote: string): PilotValidationTask | undefined {
    this.init();
    const index = this.tasks.findIndex((t) => t.id === taskId);
    if (index === -1) return undefined;

    const current = this.tasks[index];
    const updated: PilotValidationTask = {
      ...current,
      runnerNote: newNote,
    };

    this.tasks[index] = updated;
    this.save();
    return updated;
  }

  public static resetToDefault(): void {
    this.tasks = [...INITIAL_PILOT_VALIDATION_TASKS];
    this.save();
  }
}

/**
 * Compute aggregate statistics for the pilot performance overview
 */
export function calculatePilotSummaryStats(tasks: PilotValidationTask[]): PilotSummaryStats {
  if (tasks.length === 0) {
    return {
      completedTasksCount: 0,
      avgEstimatedFeeMWK: 0,
      avgActualFeeMWK: 0,
      avgActualDistanceKm: 0,
      avgActualDurationMins: 0,
      avgEstimatedDurationMins: 0,
      avgQuoteVariancePercent: 0,
      avgQuoteVarianceMWK: 0,
      avgCustomerRating: 0,
      totalRatedTasks: 0,
      reviewedCount: 0,
      needsReviewCount: 0,
    };
  }

  const count = tasks.length;
  const totalEstFee = tasks.reduce((sum, t) => sum + t.estimatedFeeMWK, 0);
  const totalActFee = tasks.reduce((sum, t) => sum + t.actualFeeMWK, 0);
  const totalActDist = tasks.reduce((sum, t) => sum + t.actualDistanceKm, 0);
  const totalActDur = tasks.reduce((sum, t) => sum + t.actualDurationMins, 0);
  const totalEstDur = tasks.reduce((sum, t) => sum + t.estimatedDurationMins, 0);
  
  const ratedTasks = tasks.filter((t) => typeof t.customerRating === 'number' && t.customerRating > 0);
  const totalRating = ratedTasks.reduce((sum, t) => sum + (t.customerRating || 0), 0);

  const totalVarianceMWK = tasks.reduce((sum, t) => sum + t.feeVarianceMWK, 0);
  const avgQuoteVariancePercent = totalEstFee > 0 ? (totalVarianceMWK / totalEstFee) * 100 : 0;

  const reviewedCount = tasks.filter((t) => t.status === 'reviewed').length;
  const needsReviewCount = count - reviewedCount;

  return {
    completedTasksCount: count,
    avgEstimatedFeeMWK: Math.round(totalEstFee / count),
    avgActualFeeMWK: Math.round(totalActFee / count),
    avgActualDistanceKm: Number((totalActDist / count).toFixed(1)),
    avgActualDurationMins: Math.round(totalActDur / count),
    avgEstimatedDurationMins: Math.round(totalEstDur / count),
    avgQuoteVariancePercent: Number(avgQuoteVariancePercent.toFixed(1)),
    avgQuoteVarianceMWK: Math.round(totalVarianceMWK / count),
    avgCustomerRating: ratedTasks.length > 0 ? Number((totalRating / ratedTasks.length).toFixed(2)) : 0,
    totalRatedTasks: ratedTasks.length,
    reviewedCount,
    needsReviewCount,
  };
}

/**
 * Breakdown calculations for pricing insight charts / meters
 */
export function calculatePricingInsights(tasks: PilotValidationTask[]) {
  const total = tasks.length || 1;

  // 1. Distance Variance Breakdown
  const distAligned = tasks.filter((t) => t.distanceVariance === 'aligned').length;
  const distHigher = tasks.filter((t) => t.distanceVariance === 'higher').length;
  const distLower = tasks.filter((t) => t.distanceVariance === 'lower').length;

  // 2. Duration Variance Breakdown
  const durAligned = tasks.filter((t) => t.durationVariance === 'aligned').length;
  const durHigher = tasks.filter((t) => t.durationVariance === 'higher').length;
  const durLower = tasks.filter((t) => t.durationVariance === 'lower').length;

  // 3. Category Breakdown with Average Fees
  const categoryMap = new Map<string, { count: number; totalFee: number; totalDuration: number }>();
  tasks.forEach((t) => {
    const existing = categoryMap.get(t.category) || { count: 0, totalFee: 0, totalDuration: 0 };
    categoryMap.set(t.category, {
      count: existing.count + 1,
      totalFee: existing.totalFee + t.actualFeeMWK,
      totalDuration: existing.totalDuration + t.actualDurationMins,
    });
  });

  const categoryDistribution = Array.from(categoryMap.entries())
    .map(([category, data]) => ({
      category,
      count: data.count,
      percentage: Math.round((data.count / total) * 100),
      avgFeeMWK: Math.round(data.totalFee / data.count),
      avgDurationMins: Math.round(data.totalDuration / data.count),
    }))
    .sort((a, b) => b.count - a.count);

  // 4. Area Breakdown (Top pilot areas)
  const areaMap = new Map<string, number>();
  tasks.forEach((t) => {
    const key = `${t.cityHub} — ${t.pickupArea}`;
    areaMap.set(key, (areaMap.get(key) || 0) + 1);
  });

  const topAreas = Array.from(areaMap.entries())
    .map(([area, count]) => ({
      area,
      count,
      percentage: Math.round((count / total) * 100),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  // 5. Tasks needing price review
  const tasksNeedingReview = tasks.filter((t) => t.status === 'needs_review' || Math.abs(t.feeVarianceMWK) > 1000);

  return {
    distanceBreakdown: {
      aligned: distAligned,
      alignedPct: Math.round((distAligned / total) * 100),
      higher: distHigher,
      higherPct: Math.round((distHigher / total) * 100),
      lower: distLower,
      lowerPct: Math.round((distLower / total) * 100),
    },
    durationBreakdown: {
      aligned: durAligned,
      alignedPct: Math.round((durAligned / total) * 100),
      higher: durHigher,
      higherPct: Math.round((durHigher / total) * 100),
      lower: durLower,
      lowerPct: Math.round((durLower / total) * 100),
    },
    categoryDistribution,
    topAreas,
    tasksNeedingReviewCount: tasksNeedingReview.length,
  };
}
