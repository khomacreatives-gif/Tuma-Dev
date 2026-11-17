/**
 * TUMA Platform Types - V0.1 Foundation
 * Brand: TUMA ("Send" in Chichewa)
 * Parent Company: KHOMA Creatives
 * Market: Malawi (MWK, +265)
 */

export type UserRole = 'customer' | 'runner' | 'admin' | 'operations_admin' | 'super_admin';

export type AccountStatus = 'pending' | 'active' | 'suspended' | 'disabled';

export interface UserProfile {
  uid: string;
  role: UserRole;
  fullName: string;
  email: string;
  phoneNumber?: string;
  accountStatus: AccountStatus;
  contactVerificationStatus?: 'pending' | 'verified';
  identityVerificationStatus?: RunnerIdentityStatus;
  operationalApprovalStatus?: 'pending' | 'approved' | 'rejected';
  emailVerified: boolean;
  cityHub?: MalawiCity | string;
  preferredArea?: string;
  transportMethod?: TransportMethod | string;
  publicDisplayName?: string;
  publicBio?: string;
  avatarUrl?: string;
  rating?: number;
  completedTasksCount?: number;
  language?: 'English' | 'Chichewa';
  // Phase 3: Runner location & matching
  location?: {
    lat: number;
    lng: number;
    lastUpdatedAt: any;  // Firestore Timestamp
  };
  locationPrivacy?: 'ops_only' | 'customer_assigned' | 'private';  // Location sharing control
  availability?: 'available' | 'on_task' | 'offline';  // Runner working status
  activeTaskId?: string;  // Current task (enforce one-active-task)
  createdAt?: any;
  updatedAt?: any;
}

export type MalawiCity = 'Lilongwe' | 'Blantyre' | 'Zomba' | 'Mzuzu' | 'Other';

export type TaskCategory = 
  | 'grocery_market'
  | 'pickup_delivery'
  | 'pharmacy_medical'
  | 'document_courier'
  | 'queue_standing'
  | 'personal_errand'
  | 'custom_task'
  | 'hardware_supplies'
  | 'custom_errand';

export type TaskUrgency = 'standard' | 'express' | 'same_day' | 'scheduled';

export type TaskStatus = 
  | 'draft'
  | 'open'
  | 'assigned'
  | 'in_progress'
  | 'under_review'
  | 'completed'
  | 'cancelled';

export type TransportMethod = 'Motorbike (Kabaza)' | 'Bicycle' | 'Vehicle / Car' | 'On Foot' | 'Public Minibus';

export type VerificationStatus = 'unverified' | 'pending_review' | 'verified' | 'rejected' | 'suspended';

export type PaymentMethod = 'paychangu' | 'airtel_money' | 'tnm_mpamba' | 'bank_transfer' | 'cash_escrow';

export type PaymentStatus = 'pending' | 'verified' | 'escrow_held' | 'released' | 'refunded' | 'failed';

export interface MalawiLocation {
  city: MalawiCity;
  area: string;
  landmark?: string;
  specificAddress?: string;
  notes?: string;
}

export type CustomerPaymentPreference = 'mobile_money' | 'cash_on_completion' | 'payment_link';

export type TravelDistanceRange = 
  | 'same_area'    // Same area / nearby — up to 2 km
  | 'short_trip'   // Short trip — 3 to 5 km
  | 'medium_trip'  // Medium trip — 6 to 10 km
  | 'longer_trip'  // Longer trip — 11 to 20 km
  | 'not_sure';    // I am not sure

export interface TransparentFareBreakdown {
  baseServiceFee: number;
  travelDistanceFee: number;
  urgencyFee: number;
  complexityAdjustmentFee: number;
  serviceFeeTotal: number;
  runnerEstimatedEarningsMWK: number;
  currency?: 'MWK';
  isEstimate?: boolean;
  city?: MalawiCity | string;
  travelDistance?: TravelDistanceRange;
}

export interface TaskItem {
  id: string;
  name: string;
  quantity?: number | string;
  estimatedPriceMWK?: number;
  completed?: boolean;
  notes?: string;
}

export interface TaskMilestone {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'active' | 'completed';
  timestamp?: string;
  locationNote?: string;
}

export interface TaskPricing {
  currency: 'MWK';
  baseFareMWK: number;
  distanceKm: number;
  distanceFeeMWK: number;
  urgencyMultiplier: number;
  itemBudgetEstimateMWK: number;
  serviceFeeMWK: number;
  runnerPayoutMWK: number;
  totalCustomerEstimateMWK: number;
}

export interface Task {
  id: string;
  title: string;
  category: TaskCategory;
  description: string;
  pickupLocation: MalawiLocation;
  dropoffLocation: MalawiLocation;
  urgency: TaskUrgency;
  status: TaskStatus;
  items?: TaskItem[];
  pricing: TaskPricing;
  securityPin: string; // 4-digit handover verification
  customerId: string;
  customerName: string;
  customerPhone: string;
  assignedRunnerId?: string;
  assignedRunnerName?: string;
  assignedRunnerPhone?: string;
  assignedRunnerRating?: number;
  createdAt: string;
  scheduledFor?: string;
  milestones: TaskMilestone[];
}

export interface RunnerProfile {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  city: MalawiCity;
  homeArea: string;
  nationalIdNumber: string; // Malawi NRB ID
  verificationStatus: VerificationStatus;
  transportMethod: TransportMethod;
  rating: number;
  completedTasksCount: number;
  avatarUrl?: string;
  bio: string;
  policeClearanceProvided: boolean;
  activeNow: boolean;
  joinedDate: string;
  totalEarningsMWK?: number;
  availableBalanceMWK?: number;
}

export interface PublicRunnerProfile {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  isVerified: boolean;
  rating: number | null;
  completedTasksCount: number | null;
  transportMethod: string;
  cityHub: string;
}

export interface CustomerProfile {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  primaryCity: MalawiCity;
  primaryArea: string;
  totalTasksPosted: number;
  rating: number;
  memberSince: string;
  savedLocations: MalawiLocation[];
}

export interface AdminStats {
  totalTasksCount: number;
  activeTasksCount: number;
  verifiedRunnersCount: number;
  pendingVerificationsCount: number;
  totalVolumeMWK: number;
  averageCompletionTimeMinutes: number;
  customerSatisfactionRate: number;
}

export interface ServiceCategoryDefinition {
  id: TaskCategory;
  title: string;
  shortDesc: string;
  fullDesc: string;
  iconName: string;
  basePriceMWK: number;
  typicalDuration: string;
  popularExamples: string[];
  tips: string[];
}

export type RunnerTransportOption = 'Walking' | 'Bicycle' | 'Motorbike' | 'Car' | 'Public transport';
export type RunnerAvailabilityOption = 'Weekdays' | 'Evenings' | 'Weekends' | 'Flexible';
export type RunnerLanguageOption = 'English' | 'Chichewa' | 'Both';
export type RunnerIdTypeOption = 'Malawi National ID' | 'Passport' | "Driver's licence" | 'Other';

export type RunnerWorkingStatus = 'available' | 'taking_break' | 'offline';
export type RunnerTravelRangePreference = 'up_to_2km' | 'up_to_5km' | 'up_to_10km' | 'up_to_20km';
export type RunnerWorkingTimePreference = 'Morning' | 'Afternoon' | 'Evening' | 'Weekends';

export interface RunnerPreferences {
  runnerName: string;
  workingStatus: RunnerWorkingStatus;
  taskTypes: string[];
  cityHub: MalawiCity;
  preferredAreas: string[];
  maxTravelRange: RunnerTravelRangePreference;
  workingTimes: RunnerWorkingTimePreference[];
  transportType: RunnerTransportOption;
  lastUpdated: string;
}

export type RunnerTaskProgressStatus = 'accepted' | 'on_the_way' | 'in_progress' | 'ready_for_handover' | 'completed';

export type HandoverStatus = 
  | 'awaiting_customer_review' 
  | 'awaiting_runner_pin' 
  | 'handover_confirmed' 
  | 'needs_ops_review'
  | 'customer_confirmed';

export interface HandoverEvent {
  time: string;
  label: string;
  actor: 'Customer' | 'Runner' | 'Operations' | 'System';
  detail?: string;
  description?: string;
}

// ==========================================
// ITEM SPEND & RECONCILIATION (STEP 12A)
// ==========================================

export type ItemSpendReconciliationStatus = 
  | 'not_required'
  | 'awaiting_runner_record'
  | 'awaiting_customer_review'
  | 'reconciled'
  | 'budget_issue_reported';

export interface ItemSpendRecord {
  actualSpendMWK: number;
  storeOrMarketArea?: string;
  receiptReferenceNote?: string;
  recordedAt?: string;
  budgetRemainingMWK: number;
  budgetUsedPercent: number;
}

// ==========================================
// TASK CLARIFICATIONS (STEP 12C)
// ==========================================

export type TaskClarificationCategory =
  | 'confirm_pickup_landmark'
  | 'clarify_delivery_landmark'
  | 'item_alternative'
  | 'clarify_item_quantity_brand'
  | 'confirm_delivery_time'
  | 'other_detail';

export interface TaskClarificationCategoryDef {
  id: TaskClarificationCategory;
  label: string;
}

export const TASK_CLARIFICATION_CATEGORIES: TaskClarificationCategoryDef[] = [
  { id: 'confirm_pickup_landmark', label: 'Please confirm the pickup landmark' },
  { id: 'clarify_delivery_landmark', label: 'Please clarify the delivery landmark' },
  { id: 'item_alternative', label: 'Which item alternative is acceptable?' },
  { id: 'clarify_item_quantity_brand', label: 'Please clarify the item quantity or brand' },
  { id: 'confirm_delivery_time', label: 'Please confirm the preferred delivery time' },
  { id: 'other_detail', label: 'Other task detail' },
];

// Canonical clarification status (Phase 7C-4)
export type CanonicalClarificationStatus = 'pending' | 'resolved';
export type TaskClarificationStatus = CanonicalClarificationStatus;

export interface TaskClarification {
  id: string; // e.g. CLR-1042-01
  taskId: string;
  category: TaskClarificationCategory;
  categoryLabel: string;
  runnerNote?: string;
  requestedAt: string;
  status: TaskClarificationStatus;
  customerResponse?: string;
  customerResponseChoice?: string;
  customerRespondedAt?: string;
  resolvedAt?: string;
  resolvedBy?: 'Operations' | 'Runner' | 'System';
  resolutionNote?: string;
  ticketId?: string;
  isLocalDraft?: boolean;
  draftSavedAt?: string;
}

export interface RunnerDashboardTask {
  id: string;
  referenceCode?: string;
  securityPinHash?: string;
  title: string;
  category: string;
  description: string;
  pickup: string;
  destination: string;
  pickupArea?: string;
  pickupLandmark?: string;
  pickupNote?: string;
  destinationArea?: string;
  destinationLandmark?: string;
  destinationNote?: string;
  distanceKm: number;
  cityHub?: MalawiCity | string;
  travelDistanceRange?: TravelDistanceRange;
  travelDistanceLabel?: string;
  earningsMWK: number;
  estimatedCustomerServiceFeeMWK?: number;
  transparentFareBreakdown?: TransparentFareBreakdown;
  time: string;
  urgency?: string;
  progressStatus?: RunnerTaskProgressStatus;
  acceptedAt?: string;
  completedAt?: string;
  customerNote?: string;
  handoverStatus?: HandoverStatus;
  handoverEvents?: HandoverEvent[];
  handoverCustomerConfirmed?: boolean;
  failedPinAttempts?: number;
  needsAttention?: boolean;
  issueReported?: RunnerIssueReport;
  clarification?: TaskClarification;
  clarificationStatus?: TaskClarificationStatus;
  hasItemBudget?: boolean;
  itemBudgetMWK?: number;
  itemBudgetNote?: string;
  paymentPreference?: CustomerPaymentPreference;
  paymentStatus?: string;
  itemSpendRecord?: ItemSpendRecord;
  reconciliationStatus?: ItemSpendReconciliationStatus;
  budgetIssueReported?: boolean;
}

export interface RunnerApplication {
  id: string;
  fullName: string;
  phone: string;
  email?: string;
  city: MalawiCity;
  homeArea: string;
  preferredLanguage: RunnerLanguageOption;
  selectedTaskTypes: string[];
  transportMethod: RunnerTransportOption;
  availability: RunnerAvailabilityOption;
  experienceMotivation: string;
  confirmedAccurate: boolean;
  understandsNoGuarantee: boolean;
  status: 'pending_review';
  submittedAt?: string;
}

export type RunnerIdentityStatus =
  | 'not_started'
  | 'in_progress'
  | 'approved'
  | 'declined'
  | 'in_review'
  | 'awaiting_user'
  | 'resubmitted'
  | 'expired'
  | 'abandoned'
  | 'kyc_expired'
  | 'unknown';

export interface DiditSession {
  sessionId: string;
  url: string;
  providerStatus: string;
  expiresAt: string;
}

// ==========================================
// TUMA OPERATIONS DASHBOARD (DEMO TYPES)
// ==========================================

export type OpsCustomerRequestStatus = 'New' | 'Awaiting runner' | 'Assigned' | 'In progress' | 'Ready for handover' | 'Completed' | 'Cancelled';

export interface OpsCustomerRequest {
  id: string;
  category: string;
  cityHub?: MalawiCity | string;
  travelDistanceRange?: TravelDistanceRange;
  travelDistanceLabel?: string;
  pickupArea: string;
  pickupLandmark?: string;
  pickupNote?: string;
  destinationArea: string;
  destinationLandmark?: string;
  destinationNote?: string;
  urgency: 'Standard' | 'Express' | 'Urgent' | 'Scheduled';
  estimatedFareMWK: number;
  status: OpsCustomerRequestStatus;
  submittedTime: string;
  description: string;
  assignedRunnerName?: string;
  hasItemBudget?: boolean;
  itemBudgetMWK?: number;
  itemBudgetNote?: string;
  itemSpendRecord?: ItemSpendRecord;
  reconciliationStatus?: ItemSpendReconciliationStatus;
  budgetRemainingMWK?: number;
  paymentPreference?: CustomerPaymentPreference;
  paymentStatus?: string;
  handoverStatus?: HandoverStatus;
  handoverEvents?: HandoverEvent[];
  failedPinAttempts?: number;
  clarification?: TaskClarification;
  clarificationStatus?: TaskClarificationStatus;
  fareBreakdown: {
    baseFare: number;
    distanceCharge: number;
    serviceFee: number;
    total: number;
  };
  transparentFareBreakdown?: TransparentFareBreakdown;
  statusHistory: {
    time: string;
    status: string;
    note: string;
  }[];
}

export type OpsRunnerApplicationStatus = 'Pending review' | 'Approved' | 'Needs follow-up' | 'Declined';

export interface OpsRunnerApplication {
  id: string;
  runnerUid?: string;
  applicantName: string;
  email?: string;
  phone?: string;
  cityHub: string;
  contactArea?: string;
  transportMethod: string;
  preferredTaskTypes: string[];
  submittedDate: string;
  status: OpsRunnerApplicationStatus;
  experienceSummary: string;
  availability: string;
  idType: string;
  languages: string;
  identityStatus?: RunnerIdentityStatus;
  contactVerificationStatus?: 'pending' | 'verified';
  operationalApprovalStatus?: 'pending' | 'approved' | 'rejected';
}

export type OpsActiveTaskStatus = 'Assigned' | 'Runner heading to pickup' | 'In progress' | 'Ready for handover' | 'Completed' | 'Needs attention' | 'Clarification requested';

export interface OpsActiveTask {
  id: string;
  category: string;
  routeAreas: string;
  pickupArea: string;
  pickupLandmark?: string;
  pickupNote?: string;
  destinationArea: string;
  destinationLandmark?: string;
  destinationNote?: string;
  assignedRunner: string;
  estimatedRunnerEarningsMWK: number;
  status: OpsActiveTaskStatus;
  lastUpdateTime: string;
  hasItemBudget?: boolean;
  itemBudgetMWK?: number;
  itemBudgetNote?: string;
  itemSpendRecord?: ItemSpendRecord;
  reconciliationStatus?: ItemSpendReconciliationStatus;
  budgetRemainingMWK?: number;
  handoverStatus?: HandoverStatus;
  handoverEvents?: HandoverEvent[];
  failedPinAttempts?: number;
  timeline: {
    time: string;
    label: string;
    done: boolean;
  }[];
  clarification?: TaskClarification;
  clarificationStatus?: TaskClarificationStatus;
  flaggedForSupport?: boolean;
  supportNote?: string;
}

export type OpsSupportPriority = 'Low' | 'Medium' | 'High';
export type OpsSupportStatus = 'Open' | 'In review' | 'Resolved';

export interface OpsSupportItem {
  id: string;
  title: string;
  description: string;
  priority: OpsSupportPriority;
  status: OpsSupportStatus;
  relatedTaskRef?: string;
  category: string;
  reportedAt: string;
  source?: 'Customer' | 'Runner' | 'Operations' | 'System';
  issueType?: string;
  isCancellationRequest?: boolean;
  cancellationReason?: string;
  submittedByNote?: string;
  resolutionNote?: string;
  internalNotes?: string[];
}

export interface OpsActivityEvent {
  id: string;
  time: string;
  text: string;
  type: 'request' | 'application' | 'task' | 'support';
}

// ==========================================
// CUSTOMER TASK TRACKING (STEP 6E & 6F DEMO TYPES)
// ==========================================

export type CustomerTrackingStage = 
  | 'request_received'
  | 'runner_assigned'
  | 'heading_to_pickup'
  | 'in_progress'
  | 'ready_for_handover'
  | 'completed'
  | 'cancellation_requested'
  | 'cancelled';

export interface CustomerTrackingTimelineItem {
  stage: CustomerTrackingStage;
  label: string;
  time: string;
  description: string;
  completed: boolean;
  current: boolean;
}

export interface CustomerTrackingTask {
  id: string; // e.g. TUMA-DEMO-1042
  referenceCode?: string; // e.g. TUMA-1042 or 1042
  customerId?: string;
  assignedRunnerId?: string | null;
  pin: string; // e.g. 4821
  securityPinHash?: string;
  category: string;
  title: string;
  description: string;
  cityHub?: MalawiCity | string;
  travelDistanceRange?: TravelDistanceRange;
  travelDistanceLabel?: string;
  pickupArea: string;
  pickupLandmark?: string;
  pickupNote?: string;
  destinationArea: string;
  destinationLandmark?: string;
  destinationNote?: string;
  preferredTime: string;
  estimatedFareMWK: number;
  transparentFareBreakdown?: TransparentFareBreakdown;
  hasItemBudget?: boolean;
  itemBudgetMWK?: number;
  itemBudgetNote?: string;
  itemSpendRecord?: ItemSpendRecord;
  reconciliationStatus?: ItemSpendReconciliationStatus;
  customerReviewedSpend?: boolean;
  customerReviewedChange?: boolean;
  budgetIssueReported?: boolean;
  budgetIssueNote?: string;
  paymentPreference?: CustomerPaymentPreference;
  paymentStatus?: string;
  status: CustomerTrackingStage;
  statusLabel: string;
  submittedAt: string;
  handoverStatus?: HandoverStatus;
  handoverEvents?: HandoverEvent[];
  handoverCustomerConfirmed?: boolean;
  customerHandoverConfirmed?: boolean;
  failedPinAttempts?: number;
  clarification?: TaskClarification;
  clarificationStatus?: TaskClarificationStatus;
  runner?: {
    firstName: string;
    transportType: string;
    note?: string;
  };
  timeline: CustomerTrackingTimelineItem[];
  rating?: number;
  feedbackText?: string;
  feedbackSubmitted?: boolean;
  cancellationReason?: string;
  cancellationRequestedAt?: string;
  cancelledAt?: string;
  supportRequested?: boolean;
  supportTicketId?: string;
}

export interface RunnerIssueReport {
  reason: string;
  details?: string;
  reportedAt: string;
}

// ==========================================
// PILOT LAUNCH & SERVICE AVAILABILITY (STEP 9A)
// ==========================================

export type PilotStatus = 'preparing' | 'open' | 'paused';

export type PilotCapacitySetting = 'normal' | 'limited' | 'paused';

export type PilotServiceHourSlot = 'morning' | 'afternoon' | 'evening' | 'closed';

export interface PilotLaunchSettings {
  status: PilotStatus;
  cityHub: MalawiCity;
  activeServiceAreas: string[];
  serviceHours: PilotServiceHourSlot[];
  availableCategories: string[];
  capacity: PilotCapacitySetting;
  lastSaved?: string;
}

// ==========================================
// IN-APP UPDATES & NOTIFICATIONS (STEP 9C)
// ==========================================

export type DemoUpdateRole = 'customer' | 'runner' | 'ops';

export type DemoUpdateCategory = 'requests' | 'runners' | 'support' | 'pilot' | 'tasks' | 'general';

export interface DemoUpdate {
  id: string;
  role: DemoUpdateRole;
  category: DemoUpdateCategory;
  title: string;
  message: string;
  relatedTaskRef?: string;
  relatedId?: string;
  timestamp: string;
  createdAt: number;
  read: boolean;
  priority?: 'normal' | 'high' | 'urgent';
  actionTab?: string;
  metadata?: {
    city?: string;
    area?: string;
    fareMWK?: number;
    runnerName?: string;
    statusLabel?: string;
  };
}

// ==========================================
// PILOT PERFORMANCE & PRICING VALIDATION (STEP 10A)
// ==========================================

export type PilotValidationStatus = 'reviewed' | 'needs_review';

export type VarianceClassification = 'aligned' | 'higher' | 'lower';

export interface PilotValidationTask {
  id: string; // e.g. TUMA-PLT-101
  taskRef: string; // e.g. TUMA-PLT-101 or TUMA-DEMO-1046
  cityHub: MalawiCity;
  pickupArea: string;
  destinationArea: string;
  category: string;
  categoryLabel: string;
  
  // Estimates
  estimatedDistanceRange: TravelDistanceRange;
  estimatedDistanceLabel: string;
  estimatedFeeMWK: number;
  estimatedDurationMins: number;
  estimatedItemBudgetMWK?: number;
  
  // Actual Recorded Outcomes (Manually entered)
  actualDistanceKm: number;
  actualDurationMins: number;
  actualFeeMWK: number;
  actualItemSpendMWK?: number;
  
  // Qualitative & Feedback
  runnerNote?: string;
  customerRating?: number; // e.g. 4.8
  customerFeedback?: string;
  
  // Review Status
  status: PilotValidationStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  dateCompleted: string;
  
  // Computed / Analytical flags
  varianceExplanation: string;
  distanceVariance: VarianceClassification;
  durationVariance: VarianceClassification;
  feeVarianceMWK: number; // actual - estimated
}

export interface PilotSummaryStats {
  completedTasksCount: number;
  avgEstimatedFeeMWK: number;
  avgActualFeeMWK: number;
  avgActualDistanceKm: number;
  avgActualDurationMins: number;
  avgEstimatedDurationMins: number;
  avgQuoteVariancePercent: number;
  avgQuoteVarianceMWK: number;
  avgCustomerRating: number;
  totalRatedTasks: number;
  reviewedCount: number;
  needsReviewCount: number;
}

// ============================================================================
// STEP 10B: PRICING RULES AND APPROVAL CENTRE TYPES
// ============================================================================

export interface DemoCategoryPricingRule {
  id: TaskCategory | string;
  title: string;
  baseFeeMWK: number;
  description: string;
}

export interface DemoDistanceBandPricingRule {
  id: TravelDistanceRange;
  label: string;
  distanceDesc: string;
  rangeKm: string;
  feeMWK: number;
}

export interface DemoUrgencyPricingRule {
  standardMWK: number;
  sameDayMWK: number;
  expressMWK: number;
}

export interface DemoComplexityPricingRule {
  queueStandingMWK: number;
  bulkyHardwareMWK: number;
  delicateItemsMWK: number;
  multiStopMWK: number;
}

export interface DemoPricingConfig {
  version: string; // e.g. "Demo Pricing v1.0"
  status: 'active_prototype_rules' | 'draft' | 'archived';
  lastUpdated: string; // e.g. "Today, 09:00 AM"
  updatedBy: string;
  categories: Record<string, number>; // categoryId -> baseFeeMWK
  distanceBands: Record<TravelDistanceRange, number>; // rangeId -> feeMWK
  urgencyFees: DemoUrgencyPricingRule;
  complexityFees: DemoComplexityPricingRule;
  maxItemBudgetNote: string; // e.g. "Standard runners: up to K50,000. Verified high-tier runners: up to K100,000 item purchase allowance."
  runnerEarningsDisplayRule: string; // purely in MWK rule, e.g. "Runner estimated earnings calculated in MWK based on task scope and distance band allocation (~80% of service fee rounded to nearest 100 MWK). No platform commission percentages or payout percentages displayed."
  internalReason?: string;
}

export interface DemoPricingDraft {
  version: string; // e.g. "Demo Pricing v1.1 (Draft)"
  lastEdited: string;
  categories: Record<string, number>;
  distanceBands: Record<TravelDistanceRange, number>;
  urgencyFees: DemoUrgencyPricingRule;
  complexityFees: DemoComplexityPricingRule;
  internalReason: string;
}

export interface PricingVersionHistoryItem {
  id: string;
  version: string;
  approvedAt: string;
  approvedBy: string;
  reason: string;
  summaryChanges: string[];
  configSnapshot: DemoPricingConfig;
}

export interface PricingScenarioParams {
  cityHub: MalawiCity;
  category: TaskCategory;
  travelDistanceRange: TravelDistanceRange;
  urgency: 'standard' | 'same_day' | 'express';
  complexityOption: 'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items';
  itemBudgetMWK: number;
}

export interface PricingScenarioResult {
  baseServiceFee: number;
  travelDistanceFee: number;
  urgencyFee: number;
  complexityFee: number;
  serviceFeeTotal: number;
  itemBudgetMWK: number;
  totalCustomerOutlayMWK: number;
  runnerEstimatedEarningsMWK: number;
}

// ==========================================
// LOW-DATA & DRAFT MANAGEMENT (STEP 12B)
// ==========================================

export interface CustomerRequestDraft {
  category: TaskCategory;
  city: MalawiCity;
  title: string;
  description: string;
  pickupArea: string;
  pickupLandmark: string;
  pickupNote?: string;
  dropoffArea: string;
  dropoffLandmark: string;
  dropoffNote?: string;
  travelDistance: TravelDistanceRange;
  preferredDate: string;
  preferredTime: string;
  urgency: TaskUrgency;
  additionalInstructions?: string;
  customerName?: string;
  customerPhone?: string;
  itemBudgetAmount: string;
  itemBudgetNote: string;
  noPurchaseNeeded: boolean;
  requiresRunnerToPay: boolean;
  paymentPreference: CustomerPaymentPreference;
  savedAt: string;
  isDraft: true;
}

export interface RunnerTaskNoteDraft {
  taskId: string;
  actualSpendMWK?: string;
  storeOrMarketArea?: string;
  receiptReferenceNote?: string;
  issueReason?: string;
  issueDetails?: string;
  savedAt: string;
  isDraft: true;
}

// ==========================================
// TUMA ONLINE SERVICES (STAGE 5)
// ==========================================

export type OnlineProviderApplicationStatus = 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'suspended';

export type OnlineServiceCategoryType = 
  | 'business_corporate'
  | 'career_services'
  | 'design_creative'
  | 'admin_data'
  | 'research_learning';

export interface OnlineServiceProviderProfile {
  id: string; // uid
  uid: string;
  fullName: string;
  professionalDisplayName: string;
  avatarUrl?: string;
  bio: string;
  city: MalawiCity | string;
  country: string;
  expertiseAreas: string[];
  servicesOffered: string[];
  experienceSummary: string;
  portfolioSamples: { title: string; url: string; description?: string }[];
  preferredLanguage: 'English' | 'Chichewa' | 'Both';
  availability: string;
  contactEmail: string;
  contactPhone: string;
  status: OnlineProviderApplicationStatus;
  rejectionReason?: string;
  adminNotes?: string;
  rating: number;
  completedProjectsCount: number;
  createdAt: any;
  updatedAt: any;
}

export interface OnlineServiceCategory {
  id: OnlineServiceCategoryType;
  title: string;
  shortDescription: string;
  fullDescription: string;
  iconName: string;
  basePriceMWK: number;
  popularExamples: string[];
}

export interface OnlineServicePackage {
  name: string;
  description: string;
  priceMWK: number;
  deliveryDays: number;
  revisionsIncluded: number;
}

export interface OnlineServiceListing {
  id: string;
  providerId: string;
  providerName: string;
  providerAvatarUrl?: string;
  providerRating?: number;
  categoryId: OnlineServiceCategoryType;
  categoryTitle: string;
  title: string;
  description: string;
  scopeOfWork: string;
  deliverables: string[];
  turnaroundTime: string;
  startingPriceMWK: number; // min K5,000
  revisionsIncluded: number;
  packages?: OnlineServicePackage[];
  portfolioSamples?: { title: string; url: string }[];
  customerRequirements: string;
  status: 'active' | 'paused' | 'suspended' | 'pending_approval';
  createdAt: any;
  updatedAt: any;
}

// ==========================================
// TUMA ONLINE PROJECTS & WORKFLOW (STAGE 6)
// ==========================================

export type OnlineProjectRequestStatus = 'request_submitted' | 'awaiting_provider_response' | 'quotation_pending' | 'declined' | 'cancelled';

export type OnlineQuotationStatus = 'pending' | 'accepted' | 'declined' | 'expired' | 'revision_requested';

export type OnlineProjectStatus = 
  | 'quotation_accepted'
  | 'project_approved'
  | 'in_progress'
  | 'submitted_for_review'
  | 'revision_requested'
  | 'completed'
  | 'cancelled'
  | 'disputed';

export interface OnlineProjectRequest {
  id: string;
  listingId?: string;
  providerId: string;
  providerName?: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  title: string;
  description: string;
  deliverables: string[];
  customerRequirements: string;
  deadline?: string;
  preferredLanguage?: 'English' | 'Chichewa' | 'Both';
  budgetRangeMWK?: number;
  status: OnlineProjectRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OnlineQuotation {
  id: string;
  requestId: string;
  providerId: string;
  providerName: string;
  customerId: string;
  professionalFeeMWK: number;
  tumaServiceFeeMWK: number; // min K5,000
  totalAmountMWK: number;
  scopeOfWork: string;
  deliverables: string[];
  estimatedCompletionDays: number;
  includedRevisions: number;
  validityExpiryDate: string;
  termsAndConditions: string;
  status: OnlineQuotationStatus;
  versionNumber: number;
  createdAt: string;
  updatedAt: string;
}

export interface OnlineProjectDelivery {
  id: string;
  projectId: string;
  providerId: string;
  description: string;
  fileUrls: string[];
  submittedAt: string;
  status: 'pending_review' | 'revision_requested' | 'accepted';
  customerFeedback?: string;
  version: number;
}

export interface OnlineProjectReview {
  id: string;
  projectId: string;
  providerId: string;
  customerId: string;
  customerName: string;
  rating: number; // 1-5
  feedbackText: string;
  createdAt: string;
}

export interface OnlineProject {
  id: string;
  requestId: string;
  quotationId: string;
  providerId: string;
  providerName: string;
  customerId: string;
  customerName: string;
  title: string;
  description: string;
  status: OnlineProjectStatus;
  professionalFeeMWK: number;
  tumaServiceFeeMWK: number;
  totalAmountMWK: number;
  deliveries: OnlineProjectDelivery[];
  revisionCount: number;
  maxRevisions: number;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

// ==========================================
// CANONICAL TUMA TASK DOMAIN RE-EXPORTS
// ==========================================
export * from './task';

// ==========================================
// TRANSPORT TARIFF CONFIGURATION (PHASE 2)
// ==========================================

export type TransportMode = 'walking' | 'bicycle' | 'public_transport' | 'boda_boda' | 'motorcycle' | 'car';

export interface DistanceBand {
  minKm: number;
  maxKm: number;
  oneWayFareMWK: number;
  returnFareMWK?: number;
}

export interface TransportTariff {
  id?: string;  // Firestore doc ID
  city: MalawiCity | string;
  area?: string;  // e.g. "Area 22", "Lilongwe Town"
  originZone?: string;
  destinationZone?: string;
  transportMode: TransportMode;
  distanceBands: DistanceBand[];
  approachJourneyAllowanceMWK?: number;  // Optional approach journey charge
  additionalStopChargeMWK?: number;
  effectiveDate: any;  // Firestore Timestamp
  version: number;
  createdAt?: any;
  updatedAt?: any;
  adminUpdatedBy?: string;  // UID of admin
  reason?: string;  // Why this tariff was set
}

export interface TransportTariffAuditEntry {
  id?: string;
  tariffId: string;
  action: 'created' | 'updated' | 'deleted';
  previousValue?: TransportTariff;
  newValue: TransportTariff;
  adminUid: string;
  adminName?: string;
  timestamp: any;
  reason?: string;
}

export interface TransportFareEstimate {
  approachJourneyFareMWK: number;
  taskJourneyFareMWK: number;
  additionalStopsChargesMWK: number;
  totalTransportFeeMWK: number;
  transportMode: TransportMode;
  tariffVersion: number;
  tariffId: string;
  calculatedAt: any;
  note?: string;
}

// ==========================================
// RUNNER MATCHING & TASK OFFERS (PHASE 3)
// ==========================================

export type RunnerAvailabilityStatus = 'available' | 'on_task' | 'offline';
export type LocationPrivacyLevel = 'ops_only' | 'customer_assigned' | 'private';

export interface RunnerLocation {
  lat: number;
  lng: number;
  lastUpdatedAt: any;
  accuracy?: number;
}

export interface TaskMatchingState {
  status: 'awaiting_match' | 'offering_to_runners' | 'assigned' | 'match_failed';
  offeredToRunnerIds?: string[];
  offeredAt?: any;
  responseDeadlineAt?: any;
  expandedRadius?: number;
  nextExpansionAt?: any;
  assignedRunnerId?: string;
  assignmentConfirmedAt?: any;
  declinedRunnerIds?: string[];
  noResponseRunnerIds?: string[];
}

export interface RunnerOfferEvent {
  id?: string;
  taskId: string;
  runnerId: string;
  status: 'offered' | 'accepted' | 'declined' | 'no_response' | 'expired';
  offeredAt: any;
  responseDeadlineAt: any;
  respondedAt?: any;
  responseStatus?: 'accepted' | 'declined' | 'timeout';
  reason?: string;
  radius?: number;
}

export interface MatchingConfiguration {
  id?: string;
  city: MalawiCity | string;
  initialRadiusKm: number;
  responseTimeoutSeconds: number;
  expansionRadiusStages: number[];
  expansionDelaySeconds: number;
  maxExpansionRadius: number;
  maxOfferAttempts: number;
  minRunnerRating?: number;
  operationalApprovalRequired?: boolean;
  createdAt?: any;
  updatedAt?: any;
  adminUpdatedBy?: string;
}

export interface RunnerMatchResult {
  runnerId: string;
  runnerName: string;
  rating?: number;
  completedTasks?: number;
  distance: number;
  transportMethod?: string;
  availability: RunnerAvailabilityStatus;
  locationRecentness: number;
  isEligible: boolean;
  ineligibilityReason?: string;
}

export interface RunnerMatchingPhase {
  radiusKm: number;
  searchStartedAt: any;
  candidatesFound: number;
  eligibleCandidates: number;
  offersInitiated: number;
  acceptances: number;
  declines: number;
  noResponses: number;
  nextPhaseStartsAt?: any;
}

// ==========================================
// WAITING SESSION & CHARGES (PHASE 4)
// ==========================================

export type WaitingReason = 
  | 'queue' 
  | 'shop_preparation' 
  | 'recipient_unavailable' 
  | 'customer_delay' 
  | 'document_collection'
  | 'other';

export type WaitingSessionStatus = 'active' | 'ended' | 'disputed' | 'approved';

export interface WaitingSession {
  id?: string;
  taskId: string;
  runnerId: string;
  startedAt: any;  // Firestore Timestamp (server-set)
  endedAt?: any;   // Firestore Timestamp (server-set)
  durationMinutes?: number;  // Calculated: (endedAt - startedAt) / 60
  reason: WaitingReason;
  status: WaitingSessionStatus;
  
  // Charge calculation
  chargeAmount?: number;  // In MWK (calculated server-side)
  runnerShare?: number;   // 80% of charge
  tumaShare?: number;     // 20% of charge
  
  // Audit trail
  createdAt?: any;
  updatedAt?: any;
  customerNotifiedAt?: any;
  customerApprovedAt?: any;
  opsReviewedAt?: any;
  opsReviewedBy?: string;
  
  // Notes
  notes?: string;
  customerNotes?: string;
}

export interface WaitingChargeBreakdown {
  freeGraceMinutes: number;    // First 60 minutes (approved)
  billableMinutes: number;     // Minutes charged for
  billableHours: number;       // Rounded up to nearest hour
  hourlyRateMWK: number;       // K2,000+ per hour (approved)
  chargeAmount: number;        // Total charge in MWK
  runnerShare: number;         // 80% (separate from 80/20 service split)
  tumaShare: number;           // 20% (separate from 80/20 service split)
  calculatedAt: any;
}

export interface WaitingSessionValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  durationMinutes?: number;
  chargeAmount?: number;
}

export interface TaskWaitingMetrics {
  taskId: string;
  totalWaitingSessions: number;
  totalWaitingMinutes: number;
  totalWaitingChargeMWK: number;
  totalRunnerEarnings: number;
  totalTumaCommission: number;
  sessions: WaitingSession[];
}

// ==========================================
// HANDLING & ADDITIONAL STOP CHARGES (PHASE 5)
// ==========================================

export type HandlingCategory = 
  | 'ordinary_under_5kg'
  | 'medium_5_to_15kg'
  | 'heavy_15_to_30kg'
  | 'fragile_care'
  | 'over_30kg_assessment';

export interface HandlingCharge {
  id?: string;
  taskId: string;
  category: HandlingCategory;
  chargeAmount: number;  // In MWK (calculated server-side)
  runnerShare: number;   // 70% of charge
  tumaShare: number;     // 30% of charge
  reason?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface AdditionalStopCharge {
  id?: string;
  taskId: string;
  stopNumber: number;    // Which additional stop (1st, 2nd, 3rd, etc.)
  location?: string;     // Stop location description
  chargePerStop: number; // K3,750 per stop (approved)
  runnerShare: number;   // 70% of charge
  tumaShare: number;     // 30% of charge
  createdAt?: any;
  updatedAt?: any;
}

export interface CargoDetails {
  weightKg?: number;
  isFragile?: boolean;
  additionalStopsCount?: number;
  cargoDescription?: string;
}

export interface HandlingChargeBreakdown {
  weightBased?: {
    weightKg: number;
    category: HandlingCategory;
    chargeAmount: number;
    runnerShare: number;
    tumaShare: number;
  };
  fragileCare?: {
    chargeAmount: number;
    runnerShare: number;
    tumaShare: number;
  };
  additionalStops?: {
    stopCount: number;
    chargePerStop: number;
    totalCharge: number;
    runnerShare: number;
    tumaShare: number;
  };
  totalHandlingChargeMWK: number;
  totalRunnerShare: number;
  totalTumaShare: number;
  calculatedAt: any;
}

export interface TaskFinancialSummary {
  taskId: string;
  
  // Service fee components (80/20 split)
  serviceFeeMWK: number;
  expressFeeMWK: number;
  transportFeeMWK: number;
  commissionableRevenueMWK: number;
  serviceRunnerEarnings: number;
  serviceTumaCommission: number;
  
  // Waiting charges (80/20 split - separate)
  waitingChargeMWK: number;
  waitingRunnerEarnings: number;
  waitingTumaCommission: number;
  
  // Handling & additional stops (70/30 split - separate)
  handlingChargeMWK: number;
  handlingRunnerEarnings: number;
  handlingTumaCommission: number;
  
  // Non-commissionable (tracked separately)
  customerPurchasingBudgetMWK: number;
  actualPurchasingExpenseMWK: number;
  approvedThirdPartyExpensesMWK: number;
  
  // Totals
  totalRunnerEarnings: number;
  totalTumaCommission: number;
  customerTotalPayableMWK: number;
  
  // Metadata
  pricingConfigurationVersion: string;
  calculatedAt: any;
}

// ============================================
// PHASE 8: RUNNER PROFILE, ONLINE SERVICES & MESSAGING
// ============================================

export type OnlineServiceType = 
  | 'proposal_writing'
  | 'bid_documents'
  | 'letters_cv'
  | 'school_work'
  | 'document_editing'
  | 'research'
  | 'data_entry'
  | 'other_online';

export interface OnlineServiceProfile {
  runnerId: string;
  isOnlineServiceProvider: boolean;
  services: OnlineServiceType[];
  hourlyRateMWK: number;  // K per hour for online services (separate from errand commissions)
  serviceDescription: string;
  turnaroundTimeHours: number;  // Estimated hours to complete
  revisonPolicy?: string;  // How many free revisions
  portfolio?: string[];  // URLs to previous work
  certifications?: string[];  // Professional credentials
  isAvailableForOnline: boolean;
  onlineAvailabilityHours?: {
    startHour: number;  // 24-hour format
    endHour: number;
    timezoneMWK: string;
  };
  createdAt?: any;
  updatedAt?: any;
}

export interface RunnerPublicProfile {
  runnerId: string;
  fullName: string;
  publicDisplayName: string;
  avatarUrl?: string;
  profilePhotoUrl?: string;  // ID verification photo
  location: {
    city: MalawiCity;
    area: string;
  };
  transportMethods: TransportMethod[];
  rating: number;  // 1-5 stars
  reviewsCount: number;
  completedTasksCount: number;
  responseTimeMinutes: number;  // Average response time
  isVerified: boolean;  // ID verified badge
  verificationBadgeUrl?: string;
  publicBio: string;
  specialities?: TaskCategory[];  // What they excel at
  
  // Online services info
  offersOnlineServices: boolean;
  onlineServiceHourlyRate?: number;
  onlineServiceCategories?: OnlineServiceType[];
  
  // Rating breakdown
  ratings: {
    communication: number;
    reliability: number;
    quality: number;
    speed: number;
  };
  
  createdAt?: any;
}

export type MessageStatus = 'sent' | 'delivered' | 'read' | 'expired';

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string;
  recipientId: string;
  content: string;
  attachments?: string[];  // URLs
  status: MessageStatus;
  sentAt: any;  // Firestore Timestamp
  readAt?: any;
  expiresAt: any;  // 48 hours after sentAt
  isExpired?: boolean;
}

export interface Conversation {
  id: string;
  participant1Id: string;
  participant1Name: string;
  participant1AvatarUrl?: string;
  participant2Id: string;
  participant2Name: string;
  participant2AvatarUrl?: string;
  lastMessage?: string;
  lastMessageAt?: any;
  unreadCount1: number;  // For participant 1
  unreadCount2: number;  // For participant 2
  taskRelated?: string;  // Optional taskId if conversation about a task
  createdAt: any;
  updatedAt: any;
}

export interface Notification {
  id: string;
  userId: string;
  type: 'message' | 'task' | 'rating' | 'online_service' | 'system';
  title: string;
  message: string;
  relatedId?: string;  // taskId, conversationId, etc
  isRead: boolean;
  channel: ('in_app' | 'email' | 'sms')[];
  createdAt: any;
  expiresAt?: any;  // Auto-delete old notifications
}

export interface MessageThread {
  conversationId: string;
  messages: Message[];
  participant1: RunnerPublicProfile | UserProfile;
  participant2: RunnerPublicProfile | UserProfile;
  lastActivity: any;
}


