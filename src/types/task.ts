/**
 * TUMA Canonical Task Domain Model
 * Platform: TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)
 * 
 * This canonical domain model represents the target schema for Firestore:
 * Collection: /tasks/{taskId}
 * 
 * Design Principles:
 * 1. Strong TypeScript types with strict enums/unions.
 * 2. Immutable creation fields vs lifecycle progression fields.
 * 3. Future-safe security: NO plaintext PIN in the public document.
 * 4. Firestore Timestamp & JSON-serializable compatibility (no browser-only classes).
 * 5. Full support for Malawi-specific errand workflows:
 *    - Landmark-based location routing
 *    - MWK transparent pricing & runner earnings
 *    - Item shopping budget & store receipt reconciliation
 *    - Two-sided 4-digit handover PIN verification with 3-attempt lockout
 *    - In-flight structured clarifications
 *    - Customer review, feedback & cancellation audit
 */

import {
  MalawiCity,
  TaskCategory,
  TaskUrgency,
  TravelDistanceRange,
  TransparentFareBreakdown,
  ItemSpendRecord,
  ItemSpendReconciliationStatus,
  CustomerPaymentPreference,
  PaymentStatus,
  HandoverStatus,
  HandoverEvent,
  TaskClarification,
  TaskClarificationStatus,
  CustomerTrackingTimelineItem,
} from './index';

/**
 * Standardized Operational Status for TUMA errands
 * Mirrors the canonical operational lifecycle stages
 */
export type TaskOperationalStatus =
  | 'request_received'       // Submitted by customer, pending runner claim or dispatch
  | 'runner_assigned'        // Claimed by verified runner or assigned by Ops
  | 'heading_to_pickup'      // Runner is en route to pickup location or store
  | 'in_progress'            // Runner arrived at pickup, purchasing goods or transporting parcel
  | 'ready_for_handover'     // Runner arrived at drop-off, awaiting customer inspection & PIN
  | 'completed'              // Recipient confirmed handover with valid PIN, payout unlocked
  | 'cancellation_requested' // Customer requested cancellation; awaiting Ops or Runner review
  | 'cancelled';             // Errand cancelled and closed

/**
 * Structured Landmark & Area Location
 * Tailored for Malawian urban navigation (sector/area + prominent landmarks)
 */
export interface TaskLocation {
  area: string;                  // e.g. "Area 47 Sector 3", "Namiwawa", "Chichiri", "Katoto"
  landmark?: string;             // e.g. "Near Total Filling Station", "Behind Gateway Mall"
  note?: string;                 // Gate color, building name, floor/office or directional clues
  specificAddress?: string;      // Street name or plot number if available
  contactPhone?: string;         // On-site contact phone number (+265...)
  lat?: number;                  // Optional GPS latitude for 5km dispatch proximity
  lng?: number;                  // Optional GPS longitude for 5km dispatch proximity
}

/**
 * Canonical Upfront Transparent Fare Breakdown (MWK)
 */
export interface TaskFareBreakdown extends TransparentFareBreakdown {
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

/**
 * Isolated Handover Secret (stored in restricted subcollection /tasks/{id}/secrets/handover)
 * Never returned in standard task queries to runners
 */
export interface TaskHandoverSecret {
  taskId: string;
  securityPin: string;            // 4-digit numeric string, e.g. "4821"
  securityPinHash?: string;        // SHA-256 hash for secure verification
  createdAt: string | any;
  updatedAt?: string | any;
}

/**
 * Audit trail entry for runner assignment / dispatch
 */
export interface TaskAssignmentAudit {
  assignedByUid: string;
  assignedByName?: string;
  assignedByRole: string;
  assignedAt: string;
  assignmentMethod: 'manual_operations_dispatch' | 'runner_claim';
  note?: string;
  previousRunnerId?: string | null;
}

/**
 * Canonical Operations Reassignment Categories (Phase 7C-2)
 */
export type OperationsReassignmentCategory =
  | 'runner_unavailable'
  | 'runner_declined'
  | 'runner_transport_issue'
  | 'operational_rebalancing'
  | 'customer_request'
  | 'safety_operational_issue'
  | 'other';

/**
 * Append-only historical entry for runner assignments & reassignments (Phase 7C-2)
 */
export interface TaskAssignmentHistoryEntry {
  action: 'initial_assignment' | 'runner_claim' | 'operations_reassignment';
  previousRunnerId?: string | null;
  previousRunnerName?: string | null;
  previousRunnerPhone?: string | null;
  previousRunnerTransport?: string | null;
  newRunnerId: string;
  newRunnerName: string;
  newRunnerPhone?: string | null;
  newRunnerTransport?: string | null;
  actorUid: string;
  actorName: string;
  actorRole: string;
  category?: OperationsReassignmentCategory | string;
  reason?: string;
  note?: string | null;
  timestamp: string;
}

/**
 * Canonical Operations Cancellation Categories (Phase 7C-1)
 */
export type OperationsCancellationCategory =
  | 'customer_request'
  | 'runner_unavailable'
  | 'duplicate_request'
  | 'safety_operational_issue'
  | 'unable_to_fulfill'
  | 'other';

/**
 * Audit trail entry for Operations task cancellation (Phase 7C-1)
 */
export interface TaskCancellationAudit {
  cancelledByUid: string;
  cancelledByName?: string;
  cancelledByRole: string;
  cancelledAt: string;
  cancellationSource: 'operations_command_center';
  cancellationCategory: OperationsCancellationCategory;
  reason: string;
  note?: string | null;
  previousStatus: TaskOperationalStatus | string;
  assignedRunnerId?: string | null;
  assignedRunnerName?: string | null;
}

/**
 * Canonical Operations Handover Lockout Actions (Phase 7C-3)
 */
export type HandoverOverrideAction = 'override_complete' | 'reset_attempts';

/**
 * Whitelist of verified methods for Operations manual completion override (Phase 7C-3)
 */
export type HandoverVerificationMethod =
  | 'verbal_recipient_confirmation'
  | 'physical_dropoff_verified'
  | 'emergency_customer_bypass';

/**
 * Append-only historical entry for Operations handover interventions (Phase 7C-3)
 */
export interface TaskHandoverOverrideAuditEntry {
  action: HandoverOverrideAction;
  actorUid: string;
  actorName?: string;
  actorRole: string;
  verificationMethod?: HandoverVerificationMethod | null;
  customerConfirmed?: boolean;
  reason: string;
  timestamp: string;
}

/**
 * Input parameters for Operations handover lockout resolution (Phase 7C-3)
 */
export interface TaskHandoverOverrideParams {
  action: HandoverOverrideAction;
  verificationMethod?: HandoverVerificationMethod;
  customerConfirmed?: boolean;
  reason: string;
}

/**
 * Clarification Mediation Action Types (Phase 7C-4)
 */
export type TaskClarificationAuditAction = 'customer_response' | 'ops_resolution' | 'ops_dismissal';

/**
 * Operations contact channel used for clarification resolution (Phase 7C-4)
 */
export type ClarificationChannel = 'phone_call' | 'whatsapp' | 'radio' | 'in_app';

/**
 * Append-only historical entry for clarification mediation and response (Phase 7C-4)
 */
export interface TaskClarificationAuditEntry {
  action: TaskClarificationAuditAction;
  actorUid: string;
  actorName: string;
  actorRole: 'customer' | 'operations_admin' | 'super_admin' | 'admin';
  channel?: ClarificationChannel;
  notes?: string;
  answer?: string;
  timestamp: string;
}

/**
 * Subcollection Clarification Audit Document (Phase 7C-4 Migration)
 * Stored at `/tasks/{taskId}/clarification_audits/{auditId}`
 */
export interface ClarificationAuditDocument {
  id: string;
  taskId: string;
  action: TaskClarificationAuditAction;
  actorUid: string;
  actorName: string;
  actorRole: 'customer' | 'operations_admin' | 'super_admin' | 'admin';
  channel?: ClarificationChannel;
  notes?: string;
  answer?: string;
  createdAt: any;
}

/**
 * Canonical TUMA Task Entity
 * Represents the document structure in Firestore `/tasks/{taskId}`
 */
export interface TumaTask {
  // ==========================================
  // 1. IDENTITY & REFERENCE (Immutable)
  // ==========================================
  id: string;                     // Unique task identifier (e.g. "TUMA-LL-1042")
  referenceCode: string;          // Human-friendly short code (e.g. "TUMA-1042" or "1042")

  // ==========================================
  // 2. CUSTOMER / REQUESTER (Immutable)
  // ==========================================
  customerId: string;             // Firebase Auth UID of the customer (`users/{uid}`)
  customerName: string;           // Customer full display name
  customerPhone: string;          // Customer contact phone (+265...)

  // ==========================================
  // 3. TASK DETAILS & SCOPE (Immutable after creation)
  // ==========================================
  category: TaskCategory;         // Standardized category
  categoryTitle: string;          // Human-readable title (e.g. "Prepaid Grocery Pickup")
  title: string;                  // Errand summary title
  description: string;            // Comprehensive errand instructions

  // ==========================================
  // 4. LOCATION & TRAVEL (Immutable)
  // ==========================================
  cityHub: MalawiCity;            // Malawi urban hub
  pickup: TaskLocation;           // Pickup / market / merchant origin
  destination: TaskLocation;      // Delivery / handover destination
  travelDistanceRange: TravelDistanceRange; // e.g. 'same_area', 'short_trip', 'medium_trip', 'longer_trip'
  travelDistanceLabel: string;    // Formatted label (e.g. "Short trip (3 - 5 km)")

  // ==========================================
  // 5. TIMING & URGENCY (Immutable)
  // ==========================================
  preferredTime: string;          // e.g. "Today, ASAP" or "Today, 14:00"
  urgency: TaskUrgency;           // 'standard' | 'express' | 'same_day' | 'scheduled'

  // ==========================================
  // 6. PRICING & SERVICE FEES (Immutable base, settled at completion)
  // ==========================================
  estimatedFareMWK: number;       // Upfront customer service fee in MWK
  fareBreakdown: TaskFareBreakdown; // Itemized calculation
  paymentPreference: CustomerPaymentPreference; // 'mobile_money' | 'cash_on_completion' | 'payment_link'
  paymentStatus: PaymentStatus | string;        // Server-confirmed lifecycle status
  paymentReference?: string;                    // PayChangu verification reference
  paymentVerifiedAt?: string | any;              // Server timestamp of payment verification

  // ==========================================
  // 7. ITEM SHOPPING BUDGET & SPEND RECONCILIATION
  // ==========================================
  hasItemBudget: boolean;         // True if runner must purchase items at store/market
  itemBudgetMWK?: number;         // Maximum approved customer funds for goods (MWK)
  itemBudgetNote?: string;        // Acceptable brands, packaging, substitution rules
  itemSpendRecord?: ItemSpendRecord; // Actual expenditure recorded by runner
  reconciliationStatus?: ItemSpendReconciliationStatus; // 'not_required' | 'awaiting_runner_record' | 'awaiting_customer_review' | 'reconciled' | 'budget_issue_reported'
  customerReviewedSpend?: boolean;// Customer reviewed and approved receipt
  customerReviewedChange?: boolean;// Customer confirmed physical change returned
  budgetIssueReported?: boolean;  // True if spend exceeded budget or items unavailable
  budgetIssueNote?: string;       // Dispute/discrepancy description

  // ==========================================
  // 8. RUNNER ASSIGNMENT (Mutable by Dispatch/Claim)
  // ==========================================
  assignedRunnerId?: string | null;       // Firebase Auth UID of assigned runner
  assignedRunnerName?: string | null;     // Runner display name
  assignedRunnerPhone?: string | null;    // Runner phone (+265...)
  assignedRunnerTransport?: string | null;// 'Motorbike (Kabaza)', 'Bicycle', 'Walking', etc.
  assignmentAudit?: TaskAssignmentAudit;  // Operational dispatch audit trail
  assignmentHistory?: TaskAssignmentHistoryEntry[]; // Append-only audit history of assignments & reassignments (Phase 7C-2)
  matchingState?: {
    status: 'offering_to_runners' | 'awaiting_expansion' | 'assigned' | 'ops_escalation_required' | 'match_failed';
    offeredToRunnerIds?: string[];
    declinedRunnerIds?: string[];
    assignedRunnerId?: string;
    expandedRadius?: number;
    offeredAt?: any;
    responseDeadlineAt?: any;
    nextExpansionAt?: any;
    assignmentConfirmedAt?: any;
    failureReason?: string | null;
  };

  // ==========================================
  // 9. STATUS & TIMELINE (Mutable by lifecycle progression)
  // ==========================================
  status: TaskOperationalStatus;  // Current operational status
  statusLabel?: string;           // Formatted badge label
  timeline: CustomerTrackingTimelineItem[]; // Checkpoint milestones

  // ==========================================
  // 10. HANDOVER & VERIFICATION (Protected)
  // ==========================================
  handoverStatus?: HandoverStatus;        // 'awaiting_customer_review' | 'awaiting_runner_pin' | 'handover_confirmed' | 'needs_ops_review'
  handoverEvents?: HandoverEvent[];       // Audit log of handover interactions
  handoverCustomerConfirmed?: boolean;   // Customer tapped "I have inspected the items"
  failedPinAttempts?: number;             // Count of incorrect PIN inputs (locks at 3)
  securityPinHash?: string;               // SHA-256 hash for secure client/server validation (NO plaintext PIN)
  securityPinVerificationMode?: 'hash_check' | 'server_function' | 'demo_local';
  handoverOverrideAudit?: TaskHandoverOverrideAuditEntry[]; // Append-only audit of Operations handover interventions (Phase 7C-3)

  // ==========================================
  // 11. IN-FLIGHT CLARIFICATIONS (Interactive)
  // ==========================================
  clarification?: TaskClarification;      // Active clarification Q&A
  clarificationStatus?: 'pending' | 'resolved'; // Canonical in-flight sub-state ('pending' | 'resolved')
  clarificationAudit?: TaskClarificationAuditEntry[]; // Append-only audit of clarification events (Phase 7C-4)

  // ==========================================
  // 12. SUPPORT & DISPUTES
  // ==========================================
  supportRequested?: boolean;             // Flag set if either party requested Ops help
  supportTicketId?: string;               // Reference ID to `/support_tickets/{ticketId}`

  // ==========================================
  // 13. CANCELLATION
  // ==========================================
  cancellationReason?: string;            // Why the task was requested to be cancelled
  cancellationRequestedAt?: string | any; // Timestamp when cancellation was requested
  cancelledAt?: string | any;             // Timestamp when cancellation was finalized
  cancellationAudit?: TaskCancellationAudit; // Authoritative audit record of operations cancellation (Phase 7C-1)

  // ==========================================
  // 14. CUSTOMER FEEDBACK & RATING (Settled after completion)
  // ==========================================
  rating?: number;                        // 1 to 5 star rating
  feedbackText?: string;                  // Customer written comments
  feedbackSubmitted?: boolean;            // Submission flag

  // ==========================================
  // 15. AUDIT TIMESTAMPS
  // ==========================================
  createdAt: string | any;                // Server timestamp of creation
  updatedAt: string | any;                // Server timestamp of last update
  acceptedAt?: string | any;              // Timestamp runner accepted/claimed
  completedAt?: string | any;             // Timestamp PIN verified & completed
}

/**
 * Input Payload for creating a new Task
 * Distinguishes required initial user input from system/lifecycle fields
 */
export interface TaskCreationInput {
  customerId: string;
  customerName: string;
  customerPhone: string;
  category: TaskCategory;
  categoryTitle: string;
  title: string;
  description: string;
  cityHub: MalawiCity;
  pickup: TaskLocation;
  destination: TaskLocation;
  travelDistanceRange: TravelDistanceRange;
  travelDistanceLabel: string;
  preferredTime: string;
  urgency: TaskUrgency;
  estimatedFareMWK: number;
  fareBreakdown: TaskFareBreakdown;
  paymentPreference: CustomerPaymentPreference;
  hasItemBudget: boolean;
  itemBudgetMWK?: number;
  itemBudgetNote?: string;
  securityPin?: string; // Passed at creation to generate hash & store secret, never exposed in public doc
}

/**
 * Controlled updates allowed during the task lifecycle.
 * Strict mutability boundaries: Immutable creation fields are rejected.
 */
export interface TaskUpdateInput {
  status?: TaskOperationalStatus;
  statusLabel?: string;
  timeline?: CustomerTrackingTimelineItem[];
  assignedRunnerId?: string | null;
  assignedRunnerName?: string | null;
  assignedRunnerPhone?: string | null;
  assignedRunnerTransport?: string | null;
  acceptedAt?: string | any;
  completedAt?: string | any;
  paymentPreference?: CustomerPaymentPreference;
  paymentStatus?: PaymentStatus | string;
  itemSpendRecord?: ItemSpendRecord | null;
  reconciliationStatus?: ItemSpendReconciliationStatus;
  customerReviewedSpend?: boolean;
  customerReviewedChange?: boolean;
  budgetIssueReported?: boolean;
  budgetIssueNote?: string | null;
  handoverStatus?: HandoverStatus;
  handoverEvents?: HandoverEvent[];
  handoverCustomerConfirmed?: boolean;
  failedPinAttempts?: number;
  clarification?: TaskClarification | null;
  clarificationStatus?: TaskClarificationStatus;
  supportRequested?: boolean;
  supportTicketId?: string | null;
  cancellationReason?: string | null;
  cancellationRequestedAt?: string | any;
  cancelledAt?: string | any;
  cancellationAudit?: TaskCancellationAudit;
  assignmentHistory?: TaskAssignmentHistoryEntry[];
  clarificationAudit?: TaskClarificationAuditEntry[];
  rating?: number | null;
  feedbackText?: string | null;
  feedbackSubmitted?: boolean;
}

/**
 * Fields that must NEVER be modified after creation
 */
export const IMMUTABLE_TASK_FIELDS = [
  'id',
  'referenceCode',
  'customerId',
  'customerName',
  'customerPhone',
  'category',
  'categoryTitle',
  'title',
  'description',
  'cityHub',
  'pickup',
  'destination',
  'travelDistanceRange',
  'travelDistanceLabel',
  'preferredTime',
  'urgency',
  'estimatedFareMWK',
  'fareBreakdown',
  'hasItemBudget',
  'itemBudgetMWK',
  'itemBudgetNote',
  'createdAt',
  'securityPin',
  'securityPinHash',
] as const;

export type ImmutableTaskField = (typeof IMMUTABLE_TASK_FIELDS)[number];

/**
 * Alias for canonical consistency
 */
export type CanonicalTask = TumaTask;
