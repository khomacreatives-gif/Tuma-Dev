/**
 * TUMA Real Firestore Task Repository Service
 * Platform: TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)
 * 
 * Collection: /tasks/{taskId}
 * Subcollection: /tasks/{taskId}/secrets/handover (Isolated handover secret)
 * 
 * Responsibilities:
 * 1. Typed CRUD and real-time query subscriptions for canonical TumaTask.
 * 2. Strict mutability boundaries (blocks updates to immutable fields).
 * 3. Bidirectional Firestore serialization/deserialization with robust Timestamp handling.
 * 4. Zero exposure of plaintext PIN in the public task document.
 * 5. Isolated error taxonomy (TaskRepositoryError) preventing silent fallbacks.
 * 
 * NOTE: This service interacts directly with Firestore.
 * It does NOT fall back to localStorage/sessionStorage.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  runTransaction,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  DocumentData,
  DocumentSnapshot,
  QuerySnapshot,
  Unsubscribe,
  FirestoreError,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, auth, functions } from '../lib/firebase';
import { isAllowedOpsAdminRole } from '../lib/opsAuthorization';
import {
  TumaTask,
  TaskCreationInput,
  TaskUpdateInput,
  IMMUTABLE_TASK_FIELDS,
  MalawiCity,
  TaskOperationalStatus,
  TaskLocation,
  TaskFareBreakdown,
  CustomerTrackingTimelineItem,
  HandoverEvent,
  ItemSpendRecord,
  TaskClarification,
  TaskClarificationCategory,
  TASK_CLARIFICATION_CATEGORIES,
  TaskAssignmentAudit,
  OperationsReassignmentCategory,
  TaskAssignmentHistoryEntry,
  OperationsCancellationCategory,
  TaskCancellationAudit,
  HandoverOverrideAction,
  HandoverVerificationMethod,
  TaskHandoverOverrideAuditEntry,
  TaskHandoverOverrideParams,
  TaskClarificationAuditEntry,
  ClarificationAuditDocument,
  ClarificationChannel,
  UserProfile,
  UserRole,
} from '../types';
import { PilotConfigService } from './pilotConfig.service';
import {
  PilotRegistry,
  isValidMalawiPhone,
} from '../data/demoPilotRegistry';

export interface TaskAssignmentActor {
  uid: string;
  fullName?: string;
  role: 'admin' | 'operations_admin' | 'super_admin';
}

export interface TaskAssignmentRunner {
  uid: string;
  fullName: string;
  phoneNumber?: string;
  transport?: string;
  cityHub: MalawiCity | string;
}

export interface TaskReassignmentParams {
  category: OperationsReassignmentCategory;
  reason: string;
  note?: string | null;
}

export interface TaskCancellationActor {
  uid: string;
  fullName?: string;
  role: 'admin' | 'operations_admin' | 'super_admin';
}

export interface TaskCancellationParams {
  category: OperationsCancellationCategory;
  reason: string;
  note?: string;
}

export interface TaskCreationRequestOptions {
  idempotencyKey?: string;
  timeoutMs?: number;
}

export function createTaskIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    globalThis.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  throw new Error('A secure idempotency key generator is unavailable in this browser.');
}

// ==========================================
// ERROR TAXONOMY
// ==========================================

export type TaskRepositoryErrorCode =
  | 'NOT_FOUND'
  | 'PERMISSION_DENIED'
  | 'INVALID_ARGUMENT'
  | 'IMMUTABLE_FIELD_VIOLATION'
  | 'INDEX_REQUIRED'
  | 'UNAUTHENTICATED'
  | 'NETWORK_ERROR'
  | 'ALREADY_EXISTS'
  | 'IDEMPOTENCY_PAYLOAD_CONFLICT'
  | 'IDEMPOTENCY_CUSTOMER_CONFLICT'
  | 'IDEMPOTENCY_REPLAY_ERROR'
  | 'ABORTED'
  | 'UNCERTAIN_SUBMISSION'
  | 'PRICE_CHANGED'
  | 'FIRESTORE_ERROR';

export class TaskRepositoryError extends Error {
  public readonly code: TaskRepositoryErrorCode;
  public readonly originalError?: unknown;

  constructor(code: TaskRepositoryErrorCode, message: string, originalError?: unknown) {
    super(message);
    this.name = 'TaskRepositoryError';
    this.code = code;
    this.originalError = originalError;
  }

}

function isEligibleRunnerProfile(profile: Partial<UserProfile>): boolean {
  return profile.role === 'runner' &&
    profile.accountStatus === 'active' &&
    profile.contactVerificationStatus === 'verified' &&
    profile.identityVerificationStatus === 'approved' &&
    profile.operationalApprovalStatus === 'approved';
}

function getRunnerReleasePayload(runnerData: Record<string, any>, taskId: string): Record<string, any> | null {
  if (runnerData.activeTaskId !== taskId) {
    return null;
  }
  const payload: Record<string, any> = {
    activeTaskId: null,
    updatedAt: serverTimestamp(),
  };
  if (isEligibleRunnerProfile(runnerData as UserProfile) && runnerData.availability === 'busy') {
    payload.availability = 'available';
  }
  return payload;
}

function mapFirestoreError(err: unknown, defaultMsg: string): TaskRepositoryError {
  if (err instanceof TaskRepositoryError) {
    return err;
  }

  const fbErr = err as FirestoreError;
  if (fbErr && typeof fbErr.code === 'string') {
    switch (fbErr.code) {
      case 'permission-denied':
        return new TaskRepositoryError(
          'PERMISSION_DENIED',
          'You do not have permission to access or modify this errand.',
          err
        );
      case 'not-found':
        return new TaskRepositoryError('NOT_FOUND', 'Requested task was not found.', err);
      case 'failed-precondition':
        if (fbErr.message && fbErr.message.includes('index')) {
          return new TaskRepositoryError(
            'INDEX_REQUIRED',
            'Firestore composite index is currently building or required.',
            err
          );
        }
        return new TaskRepositoryError('FIRESTORE_ERROR', fbErr.message || defaultMsg, err);
      case 'unavailable':
      case 'deadline-exceeded':
        return new TaskRepositoryError(
          'NETWORK_ERROR',
          'Network connection interrupted while reaching TUMA cloud services.',
          err
        );
      case 'unauthenticated':
        return new TaskRepositoryError(
          'UNAUTHENTICATED',
          'User session is not authenticated.',
          err
        );
      default:
        return new TaskRepositoryError('FIRESTORE_ERROR', fbErr.message || defaultMsg, err);
    }
  }

  return new TaskRepositoryError(
    'FIRESTORE_ERROR',
    err instanceof Error ? err.message : defaultMsg,
    err
  );
}

// ==========================================
// PIN CRYPTOGRAPHIC HASH HELPER
// ==========================================

/**
 * Computes a SHA-256 hash for PIN verification where WebCrypto is
 * available. The djb2 fallback below is NOT cryptographic and only exists
 * for non-secure-context environments; authoritative PIN verification is
 * server-side (secrets/handover_verification), so this helper is only used
 * for legacy public-hash tasks and the tracking-modal pre-check.
 */
export async function computePinHash(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(pin.trim());
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Fallback hashing for non-subtle crypto environments
  let hash = 5381;
  for (let i = 0; i < pin.length; i++) {
    hash = (hash * 33) ^ pin.charCodeAt(i);
  }
  return `h_${(hash >>> 0).toString(16)}`;
}

// ==========================================
// SERIALIZATION HELPERS
// ==========================================

function toISOString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function toOptionalISOString(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  return toISOString(val);
}

/**
 * Recursively removes `undefined` properties so Firestore does not reject writes
 */
function sanitizeForFirestore(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) {
      continue;
    }

    if (
      value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      !(value instanceof Date) &&
      !(value && typeof (value as { toDate?: unknown }).toDate === 'function') &&
      !(value && typeof (value as { _methodName?: unknown })._methodName === 'string')
    ) {
      result[key] = sanitizeForFirestore(value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }

  return result;
}

/**
 * Deserializes a Firestore document snapshot into a canonical TumaTask
 */
export function fromFirestoreDoc(snap: DocumentSnapshot<DocumentData>): TumaTask {
  const data = snap.data();
  if (!data) {
    throw new TaskRepositoryError('NOT_FOUND', `Task document ${snap.id} has no data.`);
  }

  const pickup: TaskLocation = {
    area: String(data.pickup?.area || ''),
    landmark: data.pickup?.landmark ? String(data.pickup.landmark) : undefined,
    note: data.pickup?.note ? String(data.pickup.note) : undefined,
    specificAddress: data.pickup?.specificAddress ? String(data.pickup.specificAddress) : undefined,
    contactPhone: data.pickup?.contactPhone ? String(data.pickup.contactPhone) : undefined,
  };

  const destination: TaskLocation = {
    area: String(data.destination?.area || ''),
    landmark: data.destination?.landmark ? String(data.destination.landmark) : undefined,
    note: data.destination?.note ? String(data.destination.note) : undefined,
    specificAddress: data.destination?.specificAddress ? String(data.destination.specificAddress) : undefined,
    contactPhone: data.destination?.contactPhone ? String(data.destination.contactPhone) : undefined,
  };

  const fareBreakdown: TaskFareBreakdown = {
    baseServiceFee: Number(data.fareBreakdown?.baseServiceFee || 2500),
    travelDistanceFee: Number(data.fareBreakdown?.travelDistanceFee || 1000),
    urgencyFee: Number(data.fareBreakdown?.urgencyFee || 0),
    complexityAdjustmentFee: Number(data.fareBreakdown?.complexityAdjustmentFee || 0),
    serviceFeeTotal: Number(data.fareBreakdown?.serviceFeeTotal || data.estimatedFareMWK || 3500),
    runnerEstimatedEarningsMWK: Number(data.fareBreakdown?.runnerEstimatedEarningsMWK || Math.round((data.estimatedFareMWK || 3500) * 0.8)),
    currency: 'MWK',
    isEstimate: Boolean(data.fareBreakdown?.isEstimate),
    city: data.fareBreakdown?.city || data.cityHub,
    travelDistance: data.fareBreakdown?.travelDistance || data.travelDistanceRange,
  };

  const timeline: CustomerTrackingTimelineItem[] = Array.isArray(data.timeline)
    ? data.timeline.map((t: any) => ({
        stage: t.stage,
        label: String(t.label || ''),
        time: String(t.time || ''),
        description: String(t.description || ''),
        completed: Boolean(t.completed),
        current: Boolean(t.current),
      }))
    : [];

  const handoverEvents: HandoverEvent[] | undefined = Array.isArray(data.handoverEvents)
    ? data.handoverEvents.map((e: any) => ({
        time: String(e.time || ''),
        label: String(e.label || ''),
        actor: e.actor || 'System',
        detail: e.detail ? String(e.detail) : undefined,
        description: e.description ? String(e.description) : undefined,
      }))
    : undefined;

  const itemSpendRecord: ItemSpendRecord | undefined = data.itemSpendRecord
    ? {
        actualSpendMWK: Number(data.itemSpendRecord.actualSpendMWK || 0),
        storeOrMarketArea: data.itemSpendRecord.storeOrMarketArea ? String(data.itemSpendRecord.storeOrMarketArea) : undefined,
        receiptReferenceNote: data.itemSpendRecord.receiptReferenceNote ? String(data.itemSpendRecord.receiptReferenceNote) : undefined,
        recordedAt: data.itemSpendRecord.recordedAt ? String(data.itemSpendRecord.recordedAt) : undefined,
        budgetRemainingMWK: Number(data.itemSpendRecord.budgetRemainingMWK || 0),
        budgetUsedPercent: Number(data.itemSpendRecord.budgetUsedPercent || 0),
      }
    : undefined;

  const clarification: TaskClarification | undefined = data.clarification
    ? {
        id: String(data.clarification.id || ''),
        taskId: String(data.clarification.taskId || snap.id),
        category: data.clarification.category,
        categoryLabel: String(data.clarification.categoryLabel || ''),
        runnerNote: data.clarification.runnerNote ? String(data.clarification.runnerNote) : undefined,
        requestedAt: String(data.clarification.requestedAt || ''),
        status: data.clarification.status,
        customerResponse: data.clarification.customerResponse ? String(data.clarification.customerResponse) : undefined,
        customerResponseChoice: data.clarification.customerResponseChoice ? String(data.clarification.customerResponseChoice) : undefined,
        customerRespondedAt: data.clarification.customerRespondedAt ? String(data.clarification.customerRespondedAt) : undefined,
        resolvedAt: data.clarification.resolvedAt ? String(data.clarification.resolvedAt) : undefined,
        resolvedBy: data.clarification.resolvedBy,
        resolutionNote: data.clarification.resolutionNote ? String(data.clarification.resolutionNote) : undefined,
        ticketId: data.clarification.ticketId ? String(data.clarification.ticketId) : undefined,
      }
    : undefined;

  return {
    id: snap.id,
    referenceCode: String(data.referenceCode || snap.id),
    customerId: String(data.customerId || ''),
    customerName: String(data.customerName || 'Customer'),
    customerPhone: String(data.customerPhone || ''),
    category: data.category,
    categoryTitle: String(data.categoryTitle || data.category || 'Errand'),
    title: String(data.title || 'Task'),
    description: String(data.description || ''),
    cityHub: data.cityHub,
    pickup,
    destination,
    travelDistanceRange: data.travelDistanceRange,
    travelDistanceLabel: String(data.travelDistanceLabel || ''),
    preferredTime: String(data.preferredTime || 'Today, ASAP'),
    urgency: data.urgency || 'standard',
    estimatedFareMWK: Number(data.estimatedFareMWK || 0),
    fareBreakdown,
    paymentPreference: data.paymentPreference || 'mobile_money',
    paymentStatus: data.paymentStatus || 'pending',
    hasItemBudget: Boolean(data.hasItemBudget),
    itemBudgetMWK: data.itemBudgetMWK !== undefined ? Number(data.itemBudgetMWK) : undefined,
    itemBudgetNote: data.itemBudgetNote ? String(data.itemBudgetNote) : undefined,
    itemSpendRecord,
    reconciliationStatus: data.reconciliationStatus,
    customerReviewedSpend: data.customerReviewedSpend !== undefined ? Boolean(data.customerReviewedSpend) : undefined,
    customerReviewedChange: data.customerReviewedChange !== undefined ? Boolean(data.customerReviewedChange) : undefined,
    budgetIssueReported: data.budgetIssueReported !== undefined ? Boolean(data.budgetIssueReported) : undefined,
    budgetIssueNote: data.budgetIssueNote ? String(data.budgetIssueNote) : undefined,
    assignedRunnerId: data.assignedRunnerId ? String(data.assignedRunnerId) : null,
    assignedRunnerName: data.assignedRunnerName ? String(data.assignedRunnerName) : null,
    assignedRunnerPhone: data.assignedRunnerPhone ? String(data.assignedRunnerPhone) : null,
    assignedRunnerTransport: data.assignedRunnerTransport ? String(data.assignedRunnerTransport) : null,
    assignmentAudit: data.assignmentAudit ? (data.assignmentAudit as TaskAssignmentAudit) : undefined,
    cancellationAudit: data.cancellationAudit ? (data.cancellationAudit as TaskCancellationAudit) : undefined,
    assignmentHistory: Array.isArray(data.assignmentHistory) ? (data.assignmentHistory as TaskAssignmentHistoryEntry[]) : undefined,
    handoverOverrideAudit: Array.isArray(data.handoverOverrideAudit) ? (data.handoverOverrideAudit as TaskHandoverOverrideAuditEntry[]) : undefined,
    status: data.status as TaskOperationalStatus,
    statusLabel: data.statusLabel ? String(data.statusLabel) : undefined,
    timeline,
    handoverStatus: data.handoverStatus,
    handoverEvents,
    handoverCustomerConfirmed: data.handoverCustomerConfirmed !== undefined ? Boolean(data.handoverCustomerConfirmed) : undefined,
    failedPinAttempts: Number(data.failedPinAttempts || 0),
    securityPinHash: data.securityPinHash ? String(data.securityPinHash) : undefined,
    securityPinVerificationMode: data.securityPinVerificationMode,
    clarification,
    clarificationStatus: data.clarificationStatus,
    supportRequested: data.supportRequested !== undefined ? Boolean(data.supportRequested) : undefined,
    supportTicketId: data.supportTicketId ? String(data.supportTicketId) : undefined,
    cancellationReason: data.cancellationReason ? String(data.cancellationReason) : undefined,
    cancellationRequestedAt: toOptionalISOString(data.cancellationRequestedAt),
    cancelledAt: toOptionalISOString(data.cancelledAt),
    rating: data.rating !== undefined ? Number(data.rating) : undefined,
    feedbackText: data.feedbackText ? String(data.feedbackText) : undefined,
    feedbackSubmitted: data.feedbackSubmitted !== undefined ? Boolean(data.feedbackSubmitted) : undefined,
    createdAt: toISOString(data.createdAt),
    updatedAt: toISOString(data.updatedAt),
    acceptedAt: toOptionalISOString(data.acceptedAt),
    completedAt: toOptionalISOString(data.completedAt),
  };
}

// ==========================================
// QUERY OPTIONS
// ==========================================

export interface TaskQueryFilterOptions {
  statusFilter?: TaskOperationalStatus[];
  limitCount?: number;
}

// ==========================================
// FIRESTORE TASK REPOSITORY SERVICE
// ==========================================

export class TaskFirestoreService {
  /**
   * Create a new canonical task exclusively through the server-validated `/api/tasks-create` endpoint.
   *
   * Strict security guarantee:
   * - Never writes `/tasks/{taskId}` or `/tasks/{taskId}/secrets/handover` directly from the browser.
   * - Server computes authoritative fare, generates CSPRNG PIN, stores PIN hash on `/tasks/{taskId}`,
   *   and isolates plaintext PIN strictly inside `/tasks/{taskId}/secrets/handover`.
   */
  public static async createTask(
    input: TaskCreationInput,
    options: TaskCreationRequestOptions = {}
  ): Promise<TumaTask> {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) {
        throw new TaskRepositoryError(
          'UNAUTHENTICATED',
          'Please sign in with your verified Customer account before submitting an errand.'
        );
      }
      if (input.customerId && input.customerId !== currentUser.uid) {
        throw new TaskRepositoryError(
          'PERMISSION_DENIED',
          'Customer account mismatch detected. Please sign in again.'
        );
      }
      if (!input.pickup?.area?.trim() || !input.pickup?.landmark?.trim()) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Both pickup area and recognizable pickup landmark are required.'
        );
      }
      if (!input.destination?.area?.trim() || !input.destination?.landmark?.trim()) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Both destination area and recognizable destination landmark are required.'
        );
      }
      if (!input.customerPhone || !isValidMalawiPhone(input.customerPhone)) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Please enter a valid Malawi contact phone number (+265...).'
        );
      }
      if (!input.description?.trim()) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Please describe what you need done before submitting.'
        );
      }

      // Fetch live central pilot configuration and fail closed if missing, malformed, or unavailable
      await PilotConfigService.fetchCurrent();
      const pilotEvaluation = PilotRegistry.evaluateRequest({
        city: input.cityHub,
        pickupArea: input.pickup.area,
        dropoffArea: input.destination.area,
        category: input.category,
        categoryTitle: input.categoryTitle,
        preferredTime: input.preferredTime,
        preferredDate: input.preferredDate,
        isScheduled: input.isScheduled,
      });

      if (!pilotEvaluation.allowed) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          pilotEvaluation.errorMessage || 'This errand location or category is unavailable under current TUMA operating settings.'
        );
      }

      const idempotencyKey = options.idempotencyKey || createTaskIdempotencyKey();
      const requestBody = {
          cityHub: input.cityHub,
          category: input.category,
          categoryTitle: input.categoryTitle,
          title: input.title,
          description: input.description,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          pickup: input.pickup,
          destination: input.destination,
          travelDistanceRange: input.travelDistanceRange,
          travelDistanceLabel: input.travelDistanceLabel,
          preferredTime: input.preferredTime,
          isScheduled: input.isScheduled,
          preferredDate: input.preferredDate,
          urgency: input.urgency,
          paymentPreference: input.paymentPreference,
          hasItemBudget: input.hasItemBudget,
          itemBudgetMWK: input.itemBudgetMWK,
          itemBudgetNote: input.itemBudgetNote,
          // The figure the customer was shown on the review screen. The server
          // recomputes the authoritative fare and rejects the booking with
          // PRICE_CHANGED if the two disagree, so a customer is never charged
          // an amount they did not see. Never trusted as the charge itself.
          quotedFareMWK: input.estimatedFareMWK,
      };

      const idToken = await currentUser.getIdToken();
      const timeoutMs = Number.isFinite(options.timeoutMs)
        ? Math.max(1000, Math.min(options.timeoutMs as number, 30_000))
        : 30_000;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response;
      try {
        response = await fetch('/api/tasks-create', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
            'Idempotency-Key': idempotencyKey,
          },
          body: JSON.stringify(requestBody),
          signal: controller.signal,
        });
      } catch (error) {
        if (controller.signal.aborted) {
          throw new TaskRepositoryError(
            'UNCERTAIN_SUBMISSION',
            'The connection was interrupted, so TUMA could not confirm whether the task was received. Retry the same submission instead of creating a new request.'
          );
        }
        throw new TaskRepositoryError(
          'NETWORK_ERROR',
          'Unable to reach TUMA right now. The submission result is uncertain. Retry the same submission instead of creating a new request.'
        );
      } finally {
        clearTimeout(timeout);
      }

      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success || !payload?.task) {
        const message =
          payload?.message ||
          `Unable to submit errand (status ${response.status}). Please try again.`;
        if (response.status === 401) {
          throw new TaskRepositoryError('UNAUTHENTICATED', message);
        }
        if (response.status === 403) {
          throw new TaskRepositoryError('PERMISSION_DENIED', message);
        }
        if (response.status === 400) {
          throw new TaskRepositoryError('INVALID_ARGUMENT', message);
        }
        if (response.status === 409) {
          if (payload?.error === 'PRICE_CHANGED') {
            throw new TaskRepositoryError('PRICE_CHANGED', message, {
              authoritativeFareMWK: payload?.authoritativeFareMWK,
              quotedFareMWK: payload?.quotedFareMWK,
            });
          }
          if (payload?.error === 'IDEMPOTENCY_PAYLOAD_CONFLICT') {
            throw new TaskRepositoryError('IDEMPOTENCY_PAYLOAD_CONFLICT', message);
          }
          if (payload?.error === 'IDEMPOTENCY_CUSTOMER_CONFLICT') {
            throw new TaskRepositoryError('IDEMPOTENCY_CUSTOMER_CONFLICT', message);
          }
          throw new TaskRepositoryError('ALREADY_EXISTS', message);
        }
        if (response.status === 500 && payload?.error === 'IDEMPOTENCY_REPLAY_ERROR') {
          throw new TaskRepositoryError('IDEMPOTENCY_REPLAY_ERROR', message);
        }
        if (response.status === 503) {
          throw new TaskRepositoryError('NETWORK_ERROR', message);
        }
        throw new TaskRepositoryError('FIRESTORE_ERROR', message);
      }

      return payload.task as TumaTask;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to submit task through TUMA server validation.');
    }
  }

  /**
   * Retrieve a single task by ID from `/tasks/{taskId}`
   * Returns null if the document does not exist
   */
  public static async getTask(taskId: string): Promise<TumaTask | null> {
    try {
      if (!taskId) {
        throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required.');
      }

      const taskRef = doc(db, 'tasks', taskId);
      const snap = await getDoc(taskRef);

      if (!snap.exists()) {
        return null;
      }

      return fromFirestoreDoc(snap);
    } catch (error) {
      throw mapFirestoreError(error, `Failed to retrieve task ${taskId}.`);
    }
  }

  /**
   * Controlled partial update for task lifecycle progression
   * 
   * Mutability boundary enforcement:
   * - Disallows updates to creation-only immutable fields (e.g. customerId, referenceCode, createdAt).
   * - Automatically injects `updatedAt: serverTimestamp()`.
   */
  public static async updateTask(taskId: string, updates: TaskUpdateInput): Promise<void> {
    try {
      if (!taskId) {
        throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for update.');
      }

      // Enforce mutability boundaries
      for (const field of Object.keys(updates)) {
        if ((IMMUTABLE_TASK_FIELDS as readonly string[]).includes(field)) {
          throw new TaskRepositoryError(
            'IMMUTABLE_FIELD_VIOLATION',
            `Cannot update immutable task field: "${field}".`
          );
        }
      }

      const taskRef = doc(db, 'tasks', taskId);

      const firestoreUpdates = sanitizeForFirestore({
        ...updates,
        updatedAt: serverTimestamp(),
      });

      await updateDoc(taskRef, firestoreUpdates);
    } catch (error) {
      throw mapFirestoreError(error, `Failed to update task ${taskId}.`);
    }
  }

  /**
   * Query tasks requested by a specific customer
   * Sorted newest first
   */
  public static async getCustomerTasks(
    customerId: string,
    options?: TaskQueryFilterOptions
  ): Promise<TumaTask[]> {
    try {
      if (!customerId) {
        throw new TaskRepositoryError('INVALID_ARGUMENT', 'customerId is required.');
      }

      const tasksRef = collection(db, 'tasks');
      const constraints: any[] = [where('customerId', '==', customerId)];

      if (options?.statusFilter && options.statusFilter.length > 0) {
        constraints.push(where('status', 'in', options.statusFilter.slice(0, 10)));
      }

      const q = query(tasksRef, ...constraints);
      const snapshot = await getDocs(q);

      const tasks = snapshot.docs.map((docSnap) => fromFirestoreDoc(docSnap));
      tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      if (options?.limitCount && options.limitCount > 0) {
        return tasks.slice(0, options.limitCount);
      }

      return tasks;
    } catch (error) {
      throw mapFirestoreError(error, `Failed to fetch tasks for customer ${customerId}.`);
    }
  }

  /**
   * Compute standard SHA-256 hash for PIN verification
   */
  public static async hashPin(pin: string): Promise<string> {
    return computePinHash(pin);
  }

  /**
   * Retrieve isolated handover plaintext PIN for authenticated customer or authorized party
   * Handover secret is protected under /tasks/{taskId}/secrets/handover
   */
  public static async getCustomerHandoverSecret(taskId: string): Promise<string | null> {
    try {
      if (!taskId) return null;
      const secretRef = doc(db, 'tasks', taskId, 'secrets', 'handover');
      const snap = await getDoc(secretRef);
      if (!snap.exists()) return null;
      const data = snap.data();
      return data?.securityPin ? String(data.securityPin) : null;
    } catch (err) {
      console.warn(`[TaskFirestoreService] Could not retrieve handover secret for task ${taskId}:`, err);
      return null;
    }
  }

  public static async getHandoverPin(taskId: string): Promise<string | null> {
    return this.getCustomerHandoverSecret(taskId);
  }

  /**
   * Search for a customer's task by reference code (e.g. TUMA-1042) or document ID
   */
  public static async getCustomerTaskByReferenceOrId(
    customerId: string,
    referenceOrId: string
  ): Promise<TumaTask | null> {
    try {
      if (!customerId || !referenceOrId) return null;
      const cleanTerm = referenceOrId.trim();

      // 1. Direct fetch if term looks like a Firestore doc ID
      try {
        const directTask = await this.getTask(cleanTerm);
        if (directTask && directTask.customerId === customerId) {
          return directTask;
        }
      } catch {
        // Continue to query by reference
      }

      // 2. Query all customer tasks and match referenceCode or ID (case-insensitive)
      const tasks = await this.getCustomerTasks(customerId);
      const normalizedQuery = cleanTerm.toLowerCase().replace(/[^a-z0-9]/g, '');
      const match = tasks.find((t) => {
        if (t.id.toLowerCase() === cleanTerm.toLowerCase()) return true;
        if (t.referenceCode?.toLowerCase() === cleanTerm.toLowerCase()) return true;
        const normRef = (t.referenceCode || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return normRef && normRef === normalizedQuery;
      });

      return match || null;
    } catch (err) {
      console.warn(`[TaskFirestoreService] Query error for customer ${customerId} task ${referenceOrId}:`, err);
      return null;
    }
  }

  /**
   * Query tasks assigned to a specific runner
   * Sorted newest first
   */
  public static async getRunnerTasks(
    runnerId: string,
    options?: TaskQueryFilterOptions
  ): Promise<TumaTask[]> {
    try {
      if (!runnerId) {
        throw new TaskRepositoryError('INVALID_ARGUMENT', 'runnerId is required.');
      }

      const tasksRef = collection(db, 'tasks');
      const constraints: any[] = [where('assignedRunnerId', '==', runnerId)];

      if (options?.statusFilter && options.statusFilter.length > 0) {
        constraints.push(where('status', 'in', options.statusFilter.slice(0, 10)));
      }

      const q = query(tasksRef, ...constraints);
      const snapshot = await getDocs(q);

      const tasks = snapshot.docs.map((docSnap) => fromFirestoreDoc(docSnap));
      tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      if (options?.limitCount && options.limitCount > 0) {
        return tasks.slice(0, options.limitCount);
      }
      return tasks;
    } catch (error) {
      throw mapFirestoreError(error, `Failed to fetch tasks for runner ${runnerId}.`);
    }
  }

  /**
   * Query unassigned available tasks in a specific city hub (Lilongwe, Blantyre, etc.)
   * Used for runner task feed and dispatch
   */
  public static async getAvailableTasks(
    cityHub: MalawiCity,
    options?: { limitCount?: number }
  ): Promise<TumaTask[]> {
    try {
      if (!cityHub) {
        throw new TaskRepositoryError('INVALID_ARGUMENT', 'cityHub is required.');
      }

      const tasksRef = collection(db, 'tasks');
      const constraints: any[] = [
        where('cityHub', '==', cityHub),
        where('status', '==', 'request_received'),
      ];

      const q = query(tasksRef, ...constraints);
      const snapshot = await getDocs(q);

      const tasks = snapshot.docs
        .map((docSnap) => fromFirestoreDoc(docSnap))
        .filter((t) => !t.assignedRunnerId);

      tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

      if (options?.limitCount && options.limitCount > 0) {
        return tasks.slice(0, options.limitCount);
      }

      return tasks;
    } catch (error) {
      throw mapFirestoreError(error, `Failed to fetch available tasks in ${cityHub}.`);
    }
  }

  /**
   * Real-time listener for an individual task document
   * Returns an unsubscribe function
   */
  public static subscribeToTask(
    taskId: string,
    onUpdate: (task: TumaTask | null) => void,
    onError?: (error: TaskRepositoryError) => void
  ): Unsubscribe {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for subscription.');
    }

    const taskRef = doc(db, 'tasks', taskId);

    return onSnapshot(
      taskRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          onUpdate(null);
        } else {
          try {
            onUpdate(fromFirestoreDoc(docSnap));
          } catch (err) {
            if (onError) onError(mapFirestoreError(err, `Error parsing task ${taskId}`));
          }
        }
      },
      (error) => {
        if (onError) onError(mapFirestoreError(error, `Listener error on task ${taskId}`));
      }
    );
  }

  /**
   * Real-time listener for all tasks belonging to a customer
   * Returns an unsubscribe function
   */
  public static subscribeToCustomerTasks(
    customerId: string,
    onUpdate: (tasks: TumaTask[]) => void,
    onError?: (error: TaskRepositoryError) => void,
    options?: TaskQueryFilterOptions
  ): Unsubscribe {
    if (!customerId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'customerId is required for subscription.');
    }

    const tasksRef = collection(db, 'tasks');
    const constraints: any[] = [where('customerId', '==', customerId)];

    if (options?.statusFilter && options.statusFilter.length > 0) {
      constraints.push(where('status', 'in', options.statusFilter.slice(0, 10)));
    }

    const q = query(tasksRef, ...constraints);

    return onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        try {
          const tasks = snapshot.docs.map((docSnap) => fromFirestoreDoc(docSnap));
          tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          if (options?.limitCount && options.limitCount > 0) {
            onUpdate(tasks.slice(0, options.limitCount));
          } else {
            onUpdate(tasks);
          }
        } catch (err) {
          if (onError) onError(mapFirestoreError(err, 'Error parsing customer tasks query.'));
        }
      },
      (error) => {
        if (onError) onError(mapFirestoreError(error, 'Customer tasks listener failed.'));
      }
    );
  }

  /**
   * Real-time listener for tasks available in a city hub
   * Returns an unsubscribe function
   */
  public static subscribeToAvailableTasks(
    cityHub: MalawiCity,
    onUpdate: (tasks: TumaTask[]) => void,
    onError?: (error: TaskRepositoryError) => void,
    options?: { limitCount?: number }
  ): Unsubscribe {
    if (!cityHub) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'cityHub is required for available tasks subscription.');
    }

    const tasksRef = collection(db, 'tasks');
    const constraints: any[] = [
      where('cityHub', '==', cityHub),
      where('status', '==', 'request_received'),
    ];

    const q = query(tasksRef, ...constraints);

    return onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        try {
          const tasks = snapshot.docs
            .map((docSnap) => fromFirestoreDoc(docSnap))
            .filter((t) => !t.assignedRunnerId);

          tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (options?.limitCount && options.limitCount > 0) {
            onUpdate(tasks.slice(0, options.limitCount));
          } else {
            onUpdate(tasks);
          }
        } catch (err) {
          if (onError) onError(mapFirestoreError(err, 'Error parsing available tasks snapshot.'));
        }
      },
      (error) => {
        if (onError) onError(mapFirestoreError(error, `Available tasks listener failed in ${cityHub}.`));
      }
    );
  }

  /**
   * Real-time listener for Operations/Admin monitoring of tasks across Malawi Hubs.
   * Requires authenticated user with operations_admin, super_admin, or admin role.
   * Server-side authorization is enforced by firestore.rules.
   * Returns an unsubscribe function.
   */
  public static subscribeToOperationsTasks(
    onUpdate: (tasks: TumaTask[]) => void,
    onError?: (error: TaskRepositoryError) => void,
    options?: {
      cityHub?: MalawiCity;
      statusFilter?: TaskOperationalStatus[];
      limitCount?: number;
    }
  ): Unsubscribe {
    const tasksRef = collection(db, 'tasks');
    const constraints: any[] = [];

    if (options?.cityHub) {
      constraints.push(where('cityHub', '==', options.cityHub));
    }

    if (options?.statusFilter && options.statusFilter.length > 0) {
      constraints.push(where('status', 'in', options.statusFilter.slice(0, 10)));
    }

    const q = query(tasksRef, ...constraints);

    return onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        try {
          const tasks = snapshot.docs.map((docSnap) => fromFirestoreDoc(docSnap));
          tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
          if (options?.limitCount && options.limitCount > 0) {
            onUpdate(tasks.slice(0, options.limitCount));
          } else {
            onUpdate(tasks);
          }
        } catch (err) {
          if (onError) onError(mapFirestoreError(err, 'Error parsing operations tasks snapshot.'));
        }
      },
      (error) => {
        if (onError) onError(mapFirestoreError(error, 'Operations tasks subscription failed.'));
      }
    );
  }

  /**
   * Atomically claims an unassigned task for an authenticated runner.
   * Enforces:
   * 1. Task exists and is in 'request_received' status.
   * 2. Task has no assigned runner (assignedRunnerId is null/undefined).
   * 3. Runner is authorized for the task's cityHub.
   * 4. Atomic transaction ensures race-condition safety (second claim will fail).
   */
  public static async claimTask(
    taskId: string,
    runner: {
      uid: string;
      fullName?: string;
      phoneNumber?: string;
      transport?: string;
      cityHub?: MalawiCity | string;
    }
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required to claim a task.');
    }
    if (!runner?.uid) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated runner UID is required to claim a task.');
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);
      const runnerRef = doc(db, 'users', runner.uid);

      await runTransaction(db, async (transaction) => {
        const [runnerSnap, taskSnap] = await Promise.all([
          transaction.get(runnerRef),
          transaction.get(taskRef),
        ]);
        if (!runnerSnap.exists() || !isEligibleRunnerProfile(runnerSnap.data() as UserProfile)) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner account, Didit identity verification, and TUMA operational approval must all be approved before accepting tasks.'
          );
        }
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist.`);
        }

        const currentData = taskSnap.data();
        const runnerData = runnerSnap.data() as UserProfile;

        // Invariant 1: Task must be available
        if (currentData.status !== 'request_received') {
          throw new TaskRepositoryError(
            'ABORTED',
            'This errand is no longer available. Another runner may have accepted it.'
          );
        }

        // Invariant 2: Task must not already be claimed
        if (currentData.assignedRunnerId && currentData.assignedRunnerId !== runner.uid) {
          throw new TaskRepositoryError(
            'ALREADY_EXISTS',
            'This errand has already been claimed by another runner.'
          );
        }

        // Invariant 3: Verify runner has configured cityHub and it matches task cityHub
        if (!runnerData.cityHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner has no registered cityHub in their profile. Errand cannot be claimed without a verified operational hub.'
          );
        }

        if (currentData.cityHub && runnerData.cityHub !== currentData.cityHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            `You can only claim errands in your registered city (${runnerData.cityHub}). This errand is in ${currentData.cityHub}.`
          );
        }

        // Invariant 4: Runner availability must explicitly be 'available' & cannot have another active task
        if ((runnerData as any).availability !== 'available') {
          throw new TaskRepositoryError(
            'ABORTED',
            'You are currently not marked available for errands.'
          );
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new TaskRepositoryError(
            'ABORTED',
            'You already have another active errand in progress. TUMA runners can only execute one active task at a time.'
          );
        }

        // Invariant 5: Payment verification check for Mobile Money tasks
        const paymentPreference = currentData.paymentPreference || 'mobile_money';
        const paymentStatus = currentData.paymentStatus || 'pending';
        if (paymentPreference === 'mobile_money' && paymentStatus !== 'verified') {
          throw new TaskRepositoryError(
            'ABORTED',
            'This Mobile Money errand cannot be claimed until payment has been successfully verified by TUMA.'
          );
        }
        if (['refunded', 'reversed', 'chargeback', 'disputed'].includes(paymentStatus)) {
          throw new TaskRepositoryError(
            'ABORTED',
            'This errand cannot be claimed due to a payment dispute or reversal.'
          );
        }

        const activeTasksQuery = query(
          collection(db, 'tasks'),
          where('assignedRunnerId', '==', runner.uid),
          where('status', 'in', ['runner_assigned', 'heading_to_pickup', 'in_progress', 'ready_for_handover'])
        );
        const activeTasksSnap = await getDocs(activeTasksQuery);
        if (!activeTasksSnap.empty) {
          const otherActiveTasks = activeTasksSnap.docs.filter(docSnap => docSnap.id !== taskId);
          if (otherActiveTasks.length > 0) {
            throw new TaskRepositoryError(
              'ABORTED',
              'You already have another active errand in progress. TUMA runners can only execute one active task at a time.'
            );
          }
        }

        // Advance timeline: mark 'request_received' as done, 'runner_assigned' as current
        const nowIso = new Date().toISOString();
        const existingTimeline = Array.isArray(currentData.timeline) ? currentData.timeline : [];
        const updatedTimeline = existingTimeline.map((item: any) => {
          if (item.stage === 'request_received') {
            return { ...item, completed: true, current: false };
          }
          if (item.stage === 'runner_assigned') {
            return { ...item, completed: true, current: true, time: 'Just now' };
          }
          return item;
        });

        if (!updatedTimeline.some((item: any) => item.stage === 'runner_assigned')) {
          updatedTimeline.push({
            stage: 'runner_assigned',
            label: 'Runner Assigned',
            time: 'Just now',
            completed: true,
            current: true,
          });
        }

        const updatePayload: Record<string, any> = {
          assignedRunnerId: runner.uid,
          assignedRunnerName: runnerData.fullName || 'TUMA Runner',
          assignedRunnerPhone: runnerData.phoneNumber || null,
          assignedRunnerTransport: runnerData.transportMethod || 'Motorbike (Kabaza)',
          status: 'runner_assigned',
          statusLabel: 'Runner assigned',
          acceptedAt: nowIso,
          timeline: updatedTimeline,
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, updatePayload);
        transaction.update(runnerRef, sanitizeForFirestore({
          activeTaskId: taskId,
          availability: 'busy',
          updatedAt: serverTimestamp(),
        }));
      });

      // Read back the fresh canonical task
      const updatedDoc = await getDoc(taskRef);
      return fromFirestoreDoc(updatedDoc);
    } catch (error) {
      if (error instanceof TaskRepositoryError) {
        throw error;
      }
      throw mapFirestoreError(error, `Failed to claim task ${taskId}.`);
    }
  }

  /**
   * Retrieves active, verified runners from Firestore `/users`
   * Filtered by cityHub if specified.
   * Client/server-side authorization requires authenticated admin or runner access.
   */
  public static async getActiveRunners(cityHub?: MalawiCity): Promise<UserProfile[]> {
    try {
      const usersRef = collection(db, 'users');
      // Single field query prevents Firestore composite index requirements
      const q = query(usersRef, where('role', '==', 'runner'));
      const snapshot = await getDocs(q);

      let runners = snapshot.docs.map((docSnap) => docSnap.data() as UserProfile);
      // Filter active status in-memory
      runners = runners.filter((runner) => isEligibleRunnerProfile(runner));
      if (cityHub) {
        runners = runners.filter((r) => r.cityHub === cityHub);
      }
      return runners;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to fetch active runners from Firestore.');
    }
  }

  /**
   * Provisions a verified active runner profile directly in Firestore `/users/{uid}`.
   * Enables Operations administrators to provision verified test runners across Malawi hubs.
   */
  public static async createProductionTestRunner(data: {
    fullName: string;
    cityHub: MalawiCity;
    phoneNumber?: string;
    transport?: string;
    email?: string;
  }): Promise<UserProfile> {
    if (!import.meta.env.DEV) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        'Synthetic test-runner provisioning is strictly disabled in production environments.'
      );
    }

    try {
      const createTestRunner = httpsCallable<typeof data, { profile: UserProfile }>(
        functions,
        'createEmulatorTestRunner'
      );
      const response = await createTestRunner(data);
      return response.data.profile;
    } catch (error) {
      throw mapFirestoreError(error, 'Failed to provision verified runner in Firestore.');
    }
  }

  /**
   * Phase 7B: Atomically assigns a verified runner to a task by an Operations Admin.
   * 
   * Strict Invariants Enforced:
   * 1. Authorization: Actor must be authenticated with role 'admin', 'operations_admin', or 'super_admin'.
   * 2. Atomicity: Executed inside a Firestore `runTransaction` to prevent race conditions.
   * 3. Task Status: Task must exist and be in 'request_received' status.
   * 4. Runner Validation: Runner document must exist in Firestore `/users/{runnerId}`,
   *    have role 'runner', accountStatus 'active', and cityHub matching the task's cityHub.
   * 5. Immutability: Immutable task fields (creation parameters, customer identity, fare) are untouched.
   * 6. Audit Trail: Injects structured `assignmentAudit` record and updates milestone `timeline`.
   */
  public static async assignTaskToRunner(
    taskId: string,
    runner: TaskAssignmentRunner,
    actor: TaskAssignmentActor,
    assignmentNote?: string
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for assignment.');
    }
    if (!runner?.uid) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'runner.uid is required for assignment.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated operations administrator session is required.');
    }
    if (!actor?.uid || actor.uid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'Authenticated actor UID mismatch for assignment.');
    }
    if (!isAllowedOpsAdminRole(actor.role)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Actor role "${actor.role}" is not authorized to perform manual operations dispatch.`
      );
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);
      const runnerRef = doc(db, 'users', runner.uid);
      const actorRef = doc(db, 'users', currentUser.uid);

      await runTransaction(db, async (transaction) => {
        const actorSnap = await transaction.get(actorRef);
        if (!actorSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const actorData = actorSnap.data();
        const authoritativeRole = actorData?.role;
        if (!isAllowedOpsAdminRole(authoritativeRole) || actorData?.accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Active Operations administrator authorization is required to perform manual dispatch.'
          );
        }

        // 1. Read task document within transaction
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist.`);
        }
        const taskData = taskSnap.data();

        // 2. Validate Task Status Eligibility & Ensure Errand is Unassigned (Phase 7B: No Reassignment)
        if (taskData.status !== 'request_received') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Errand ${taskData.referenceCode || taskId} cannot be assigned because it is in status "${taskData.status}". Only tasks in "request_received" status can be assigned.`
          );
        }

        // Prevent assignment if errand already has an assigned runner (reassignment strictly prohibited in Phase 7B)
        if (taskData.assignedRunnerId) {
          throw new TaskRepositoryError(
            'ALREADY_EXISTS',
            `Errand ${taskData.referenceCode || taskId} is already assigned to runner (${taskData.assignedRunnerName || taskData.assignedRunnerId}). Phase 7B strictly supports initial assignment of unassigned tasks; reassignment is not supported.`
          );
        }

        // 2b. Validate Payment Eligibility (Mobile Money requires verified payment)
        const paymentPreference = taskData.paymentPreference || 'mobile_money';
        const paymentStatus = taskData.paymentStatus || 'pending';
        if (paymentPreference === 'mobile_money' && paymentStatus !== 'verified') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Errand ${taskData.referenceCode || taskId} cannot be assigned because its Mobile Money payment status is "${paymentStatus}" (verified payment required).`
          );
        }
        if (['refunded', 'reversed', 'chargeback', 'disputed'].includes(paymentStatus)) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Errand ${taskData.referenceCode || taskId} cannot be assigned due to a payment dispute or reversal (${paymentStatus}).`
          );
        }

        // 3. Read & Validate Runner Document within transaction
        const runnerSnap = await transaction.get(runnerRef);
        if (!runnerSnap.exists()) {
          throw new TaskRepositoryError(
            'NOT_FOUND',
            `Runner profile for UID "${runner.uid}" does not exist in Firestore.`
          );
        }
        const runnerData = runnerSnap.data();

        if (!isEligibleRunnerProfile(runnerData as UserProfile)) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner account, Didit identity verification, and TUMA operational approval must all be approved before assignment.'
          );
        }

        if (runnerData.availability !== 'available') {
          throw new TaskRepositoryError(
            'ABORTED',
            'Runner is currently not available for assignment.'
          );
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Runner already has active task "${runnerData.activeTaskId}". One active task per runner enforced.`
          );
        }

        // 4. Validate City Hub Match
        const runnerHub = runnerData.cityHub || runner.cityHub;
        if (!runnerHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner has no registered cityHub in their profile. Errand cannot be assigned without a verified operational hub.'
          );
        }

        if (taskData.cityHub && runnerHub !== taskData.cityHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            `City Hub Mismatch: Runner operates in "${runnerHub}" hub, but this errand is in "${taskData.cityHub}" hub. Manual assignment requires exact hub alignment.`
          );
        }

        // 5. Construct Updated Milestone Timeline & Audit
        const nowIso = new Date().toISOString();
        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item: any) => {
          if (item.stage === 'request_received') {
            return { ...item, completed: true, current: false };
          }
          if (item.stage === 'runner_assigned') {
            return {
              ...item,
              completed: true,
              current: true,
              time: 'Just now',
              description: `Assigned to ${runnerData.fullName || 'TUMA Runner'} by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole})`,
            };
          }
          return item;
        });

        if (!updatedTimeline.some((item: any) => item.stage === 'runner_assigned')) {
          updatedTimeline.push({
            stage: 'runner_assigned',
            label: 'Runner Assigned',
            time: 'Just now',
            completed: true,
            current: true,
            description: `Assigned to ${runnerData.fullName || 'TUMA Runner'} by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole})`,
          });
        }

        const assignmentAudit: TaskAssignmentAudit = {
          assignedByUid: currentUser.uid,
          assignedByName: actor.fullName || actorData?.fullName || 'Operations Admin',
          assignedByRole: authoritativeRole,
          assignedAt: nowIso,
          assignmentMethod: 'manual_operations_dispatch',
          note: assignmentNote?.trim() || 'Manual runner assignment via Operations Command Center',
          previousRunnerId: null, // First-time assignment only in Phase 7B
        };

        const updatePayload: Record<string, any> = {
          assignedRunnerId: runner.uid,
          assignedRunnerName: runnerData.fullName || 'TUMA Runner',
          assignedRunnerPhone: runnerData.phoneNumber || null,
          assignedRunnerTransport: runnerData.transportMethod || 'Motorbike (Kabaza)',
          status: 'runner_assigned',
          statusLabel: 'Runner assigned',
          acceptedAt: nowIso,
          timeline: updatedTimeline,
          assignmentAudit,
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
        transaction.update(runnerRef, sanitizeForFirestore({
          activeTaskId: taskId,
          availability: 'busy',
          updatedAt: serverTimestamp(),
        }));
      });

      // Read back and return fresh canonical task
      const updatedDoc = await getDoc(taskRef);
      return fromFirestoreDoc(updatedDoc);
    } catch (error) {
      if (error instanceof TaskRepositoryError) {
        throw error;
      }
      throw mapFirestoreError(error, `Failed to manually assign runner to task ${taskId}.`);
    }
  }

  /**
   * Phase 7C-1: Controlled Operations Task Cancellation
   * 
   * Strict Invariants Enforced:
   * 1. Authorization: Actor must be authenticated with role 'admin', 'operations_admin', or 'super_admin'.
   * 2. Atomicity: Executed inside a Firestore `runTransaction` to prevent race conditions.
   * 3. Preconditions & Status Lifecycle:
   *    - Task must exist in Firestore `/tasks/{taskId}`.
   *    - Rejects if task is already 'cancelled' or in terminal 'completed' status.
   *    - Permitted cancellable statuses:
   *      'request_received', 'runner_assigned', 'heading_to_pickup', 'in_progress',
   *      'ready_for_handover', 'cancellation_requested'.
   * 4. Structured Reason Validation:
   *    - Requires a structured cancellation category.
   *    - Requires a non-empty cancellation reason (5-300 characters).
   *    - If category is 'other', requires an explanatory note (10-300 characters).
   * 5. Runner Assignment Preservation:
   *    - Preserves existing runner assignment (`assignedRunnerId`, `assignedRunnerName`, etc.).
   *    - Never silently clears or modifies runner assignment.
   *    - No financial or payout alterations in this phase.
   * 6. Immutable Fields: Creation fields (fare, customer, locations, PIN hash) are untouched.
   * 7. Write-Once Audit: Injects structured `cancellationAudit` and updates milestone `timeline`.
   */
  public static async cancelTaskByOperations(
    taskId: string,
    params: TaskCancellationParams,
    actor: TaskCancellationActor
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for cancellation.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated operations administrator session is required.');
    }
    if (!actor?.uid || actor.uid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'Authenticated actor UID mismatch for cancellation.');
    }
    if (!isAllowedOpsAdminRole(actor.role)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Actor role "${actor.role}" is not authorized to perform operations cancellation.`
      );
    }

    const validCategories: OperationsCancellationCategory[] = [
      'customer_request',
      'runner_unavailable',
      'duplicate_request',
      'safety_operational_issue',
      'unable_to_fulfill',
      'other',
    ];
    if (!validCategories.includes(params.category)) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        `Invalid cancellation category "${params.category}". Must be one of: ${validCategories.join(', ')}`
      );
    }

    const trimmedReason = params.reason?.trim() || '';
    if (trimmedReason.length < 5 || trimmedReason.length > 300) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Cancellation reason is required and must be between 5 and 300 characters.'
      );
    }

    const trimmedNote = params.note?.trim() || null;
    if (params.category === 'other') {
      if (!trimmedNote || trimmedNote.length < 10 || trimmedNote.length > 300) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'An explanatory note of at least 10 characters (up to 300) is required when category is "Other".'
        );
      }
    } else if (trimmedNote && trimmedNote.length > 300) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Explanatory note cannot exceed 300 characters.'
      );
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);
      const actorRef = doc(db, 'users', currentUser.uid);

      await runTransaction(db, async (transaction) => {
        const actorSnap = await transaction.get(actorRef);
        if (!actorSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const actorData = actorSnap.data();
        const authoritativeRole = actorData?.role;
        if (!isAllowedOpsAdminRole(authoritativeRole) || actorData?.accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Active Operations administrator authorization is required to perform cancellation.'
          );
        }

        // 1. Read task document within transaction
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }
        const taskData = taskSnap.data();

        // 2. Lifecycle & Terminal Status Validation
        if (taskData.status === 'cancelled') {
          throw new TaskRepositoryError(
            'ALREADY_EXISTS',
            `Errand ${taskData.referenceCode || taskId} is already cancelled.`
          );
        }

        if (taskData.status === 'completed') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot cancel errand ${taskData.referenceCode || taskId} because it has already reached terminal status "completed".`
          );
        }

        const cancellableStatuses: TaskOperationalStatus[] = [
          'request_received',
          'runner_assigned',
          'heading_to_pickup',
          'in_progress',
          'ready_for_handover',
          'cancellation_requested',
        ];

        if (!cancellableStatuses.includes(taskData.status as TaskOperationalStatus)) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Task ${taskData.referenceCode || taskId} in status "${taskData.status}" cannot be cancelled by Operations.`
          );
        }

        // 3. Capture Runner Assignment Context & Read Profile for Atomic Release
        const existingRunnerId = taskData.assignedRunnerId || null;
        const existingRunnerName = taskData.assignedRunnerName || null;

        let runnerSnap: DocumentSnapshot | null = null;
        let runnerRef: ReturnType<typeof doc> | null = null;
        if (existingRunnerId) {
          runnerRef = doc(db, 'users', existingRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        // 4. Construct Milestone Timeline
        const nowIso = new Date().toISOString();
        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item: any) => {
          return { ...item, current: false };
        });

        const cancelTimelineItem: CustomerTrackingTimelineItem = {
          stage: 'cancelled',
          label: 'Errand Cancelled',
          time: 'Just now',
          completed: true,
          current: true,
          description: `Cancelled by Operations (${actor.fullName || actorData?.fullName || authoritativeRole}): ${trimmedReason}`,
        };

        const existingCancelIndex = updatedTimeline.findIndex((item: any) => item.stage === 'cancelled');
        if (existingCancelIndex >= 0) {
          updatedTimeline[existingCancelIndex] = cancelTimelineItem;
        } else {
          updatedTimeline.push(cancelTimelineItem);
        }

        // 5. Construct Authoritative Write-Once Cancellation Audit
        const cancellationAudit: TaskCancellationAudit = {
          cancelledByUid: currentUser.uid,
          cancelledByName: actor.fullName || actorData?.fullName || 'Operations Dispatcher',
          cancelledByRole: authoritativeRole,
          cancelledAt: nowIso,
          cancellationSource: 'operations_command_center',
          cancellationCategory: params.category,
          reason: trimmedReason,
          note: trimmedNote,
          previousStatus: taskData.status,
          assignedRunnerId: existingRunnerId,
          assignedRunnerName: existingRunnerName,
        };

        // 6. Assemble Exact Permitted Affected Keys
        const updatePayload: Record<string, any> = {
          status: 'cancelled',
          statusLabel: 'Cancelled',
          cancellationReason: trimmedReason,
          cancellationRequestedAt: taskData.cancellationRequestedAt || nowIso,
          cancelledAt: nowIso,
          timeline: updatedTimeline,
          cancellationAudit,
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
        if (runnerRef && runnerSnap && runnerSnap.exists()) {
          const releasePayload = getRunnerReleasePayload(runnerSnap.data() as Record<string, any>, taskId);
          if (releasePayload) {
            transaction.update(runnerRef, sanitizeForFirestore(releasePayload));
          }
        }
      });

      // 7. Read back fresh canonical task document
      const updatedDoc = await getDoc(taskRef);
      return fromFirestoreDoc(updatedDoc);
    } catch (error) {
      if (error instanceof TaskRepositoryError) {
        throw error;
      }
      throw mapFirestoreError(error, `Failed to cancel task ${taskId} by Operations.`);
    }
  }

  /**
   * Phase 7C-2: Controlled Operations Runner Reassignment
   * 
   * Strict Invariants Enforced:
   * 1. Authorization: Actor must be authenticated with role 'admin', 'operations_admin', or 'super_admin'.
   * 2. Atomicity: Executed inside a Firestore `runTransaction` with optimistic concurrency control.
   * 3. Preconditions & Status Lifecycle:
   *    - Task must exist in Firestore `/tasks/{taskId}`.
   *    - Task must have an existing assigned runner (`assignedRunnerId` is not empty).
   *    - Reassignment requires selecting a different runner (`newRunnerId !== assignedRunnerId`).
   *    - Terminal tasks ('completed', 'cancelled') are strictly rejected.
   *    - Reassignable statuses whitelist: ['runner_assigned', 'heading_to_pickup'].
   * 4. Structured Reason Validation:
   *    - Requires a structured reassignment category.
   *    - Requires a non-empty reassignment reason (5-300 characters).
   *    - If category is 'other', requires an explanatory note (10-300 characters).
   * 5. New Runner Validation:
   *    - Runner document must exist in Firestore `/users/{runnerId}`.
   *    - Runner must have role 'runner'.
   *    - Runner accountStatus must be 'active'.
   *    - Runner must have an authoritative registered cityHub matching the task's cityHub.
   * 6. Immutability & Financial Preservation:
   *    - Pricing, customer identity, pickup/drop-off, PIN hash, budget, earnings, and cancellation audit are untouched.
   *    - Original assignment audit (`assignmentAudit`) is untouched.
   * 7. Append-Only Audit Trail:
   *    - Captures previous runner (ID, name, phone, transport).
   *    - Captures new runner (ID, name, phone, transport).
   *    - Captures actor identity, role, timestamp, structured category, reason, and optional note.
   *    - Appends entry into `assignmentHistory`.
   */
  public static async reassignTaskToRunner(
    taskId: string,
    runner: TaskAssignmentRunner,
    actor: TaskAssignmentActor,
    params: TaskReassignmentParams
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for runner reassignment.');
    }
    if (!runner?.uid) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'runner.uid is required for runner reassignment.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated operations administrator session is required.');
    }
    if (!actor?.uid || actor.uid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'Authenticated actor UID mismatch for runner reassignment.');
    }

    if (!isAllowedOpsAdminRole(actor.role)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Actor role "${actor.role}" is not authorized to perform operations runner reassignment.`
      );
    }

    // Structured Category Validation
    const validCategories: OperationsReassignmentCategory[] = [
      'runner_unavailable',
      'runner_declined',
      'runner_transport_issue',
      'operational_rebalancing',
      'customer_request',
      'safety_operational_issue',
      'other',
    ];
    if (!params || !params.category || !validCategories.includes(params.category)) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        `Invalid or missing reassignment category. Must be one of: ${validCategories.join(', ')}.`
      );
    }

    // Reason Length Validation (5-300 characters)
    const trimmedReason = (params.reason || '').trim();
    if (!trimmedReason || trimmedReason.length < 5) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Reassignment reason is required and must be at least 5 characters in length.'
      );
    }
    if (trimmedReason.length > 300) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Reassignment reason must not exceed 300 characters in length.'
      );
    }

    // Category 'other' Explanatory Note Validation (10-300 characters)
    const trimmedNote = params.note ? params.note.trim() : null;
    if (params.category === 'other') {
      if (!trimmedNote || trimmedNote.length < 10) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'When selecting "other" category, an explanatory note of at least 10 characters is mandatory.'
        );
      }
      if (trimmedNote.length > 300) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Explanatory note must not exceed 300 characters in length.'
        );
      }
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);
      const runnerRef = doc(db, 'users', runner.uid);
      const actorRef = doc(db, 'users', currentUser.uid);

      await runTransaction(db, async (transaction) => {
        const actorSnap = await transaction.get(actorRef);
        if (!actorSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const actorData = actorSnap.data();
        const authoritativeRole = actorData?.role;
        if (!isAllowedOpsAdminRole(authoritativeRole) || actorData?.accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Active Operations administrator authorization is required to perform runner reassignment.'
          );
        }

        // 1. Read task document within transaction
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist.`);
        }
        const taskData = taskSnap.data();

        // 2. Validate Errand Already Has an Assigned Runner
        if (!taskData.assignedRunnerId) {
          throw new TaskRepositoryError(
            'INVALID_ARGUMENT',
            `Errand ${taskData.referenceCode || taskId} does not have an assigned runner. Controlled reassignment requires an already-assigned task. Use assignTaskToRunner for first assignment.`
          );
        }

        // 3. Reject Reassignment to the Same Runner
        if (taskData.assignedRunnerId === runner.uid) {
          throw new TaskRepositoryError(
            'INVALID_ARGUMENT',
            `Runner "${runner.fullName || runner.uid}" is already assigned to this errand. Reassignment requires selecting a different verified runner.`
          );
        }

        // 4. Terminal Lifecycle Validation
        if (taskData.status === 'completed') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot reassign completed errand ${taskData.referenceCode || taskId}. Completed tasks are finalized and immutable.`
          );
        }
        if (taskData.status === 'cancelled') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot reassign cancelled errand ${taskData.referenceCode || taskId}. Cancelled tasks cannot receive runner assignments.`
          );
        }

        // 5. Strict Reassignable Status Whitelist
        const reassignableStatuses: TaskOperationalStatus[] = ['runner_assigned', 'heading_to_pickup'];
        if (!reassignableStatuses.includes(taskData.status as TaskOperationalStatus)) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Errand ${taskData.referenceCode || taskId} cannot be reassigned because it is in status "${taskData.status}". Only tasks in statuses [${reassignableStatuses.join(', ')}] can be reassigned.`
          );
        }

        // 6. Read & Validate New Runner & Old Runner Documents within transaction (All reads before writes)
        const previousRunnerId = taskData.assignedRunnerId;
        let oldRunnerSnap: DocumentSnapshot | null = null;
        let oldRunnerRef: ReturnType<typeof doc> | null = null;
        if (previousRunnerId) {
          oldRunnerRef = doc(db, 'users', previousRunnerId);
          oldRunnerSnap = await transaction.get(oldRunnerRef);
        }

        const runnerSnap = await transaction.get(runnerRef);
        if (!runnerSnap.exists()) {
          throw new TaskRepositoryError(
            'NOT_FOUND',
            `Runner profile for UID "${runner.uid}" does not exist in Firestore.`
          );
        }
        const runnerData = runnerSnap.data();

        if (!isEligibleRunnerProfile(runnerData as UserProfile)) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner account, Didit identity verification, and TUMA operational approval must all be approved before reassignment.'
          );
        }

        if (runnerData.availability !== 'available') {
          throw new TaskRepositoryError(
            'ABORTED',
            'New runner is currently not available for assignment.'
          );
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new TaskRepositoryError(
            'ABORTED',
            `New runner already has active task "${runnerData.activeTaskId}".`
          );
        }

        // 7. Authoritative City Hub Validation (Direct from Firestore User Profile)
        const runnerHub = runnerData.cityHub;
        if (!runnerHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Runner has no registered cityHub in their profile. Errand cannot be reassigned without a verified operational hub.'
          );
        }

        if (taskData.cityHub && runnerHub !== taskData.cityHub) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            `City Hub Mismatch: Runner operates in "${runnerHub}" hub, but this errand is in "${taskData.cityHub}" hub. Operations reassignment requires exact hub alignment.`
          );
        }

        // 8. Capture Previous Runner Identity
        const previousRunnerName = taskData.assignedRunnerName || 'Previous Runner';
        const previousRunnerPhone = taskData.assignedRunnerPhone || null;
        const previousRunnerTransport = taskData.assignedRunnerTransport || null;

        const nowIso = new Date().toISOString();

        // 9. Construct Append-Only Assignment History Record
        const newHistoryEntry: TaskAssignmentHistoryEntry = {
          action: 'operations_reassignment',
          previousRunnerId,
          previousRunnerName,
          previousRunnerPhone,
          previousRunnerTransport,
          newRunnerId: runner.uid,
          newRunnerName: runnerData.fullName || 'Verified Runner',
          newRunnerPhone: runnerData.phoneNumber || null,
          newRunnerTransport: runnerData.transportMethod || 'Motorbike (Kabaza)',
          actorUid: currentUser.uid,
          actorName: actor.fullName || actorData?.fullName || 'Operations Admin',
          actorRole: authoritativeRole,
          category: params.category,
          reason: trimmedReason,
          note: trimmedNote,
          timestamp: nowIso,
        };

        let assignmentHistory: TaskAssignmentHistoryEntry[] = [];
        if (Array.isArray(taskData.assignmentHistory) && taskData.assignmentHistory.length > 0) {
          // Append to existing history
          assignmentHistory = [...taskData.assignmentHistory, newHistoryEntry];
        } else {
          // Seed the initial assignment entry if available to preserve unbroken lineage
          const initialEntry: TaskAssignmentHistoryEntry = {
            action: taskData.assignmentAudit?.assignmentMethod === 'runner_claim' ? 'runner_claim' : 'initial_assignment',
            previousRunnerId: null,
            previousRunnerName: null,
            previousRunnerPhone: null,
            previousRunnerTransport: null,
            newRunnerId: previousRunnerId,
            newRunnerName: previousRunnerName,
            newRunnerPhone: previousRunnerPhone,
            newRunnerTransport: previousRunnerTransport,
            actorUid: taskData.assignmentAudit?.assignedByUid || previousRunnerId,
            actorName: taskData.assignmentAudit?.assignedByName || previousRunnerName,
            actorRole: taskData.assignmentAudit?.assignedByRole || 'runner',
            reason: taskData.assignmentAudit?.note || 'Initial assignment',
            timestamp: taskData.assignmentAudit?.assignedAt || taskData.acceptedAt || taskData.createdAt || nowIso,
          };
          assignmentHistory = [initialEntry, newHistoryEntry];
        }

        // 10. Update Milestone Timeline According to Canonical Progression
        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item: any) => {
          if (item.stage === 'request_received') {
            return { ...item, completed: true, current: false };
          }
          if (item.stage === 'runner_assigned') {
            return {
              ...item,
              completed: true,
              current: true,
              time: 'Just now',
              description: `Reassigned to ${runner.fullName || runnerData.fullName} (replacing ${previousRunnerName}) by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole}): ${trimmedReason}`,
            };
          }
          if (item.stage === 'heading_to_pickup') {
            // Reset heading_to_pickup milestone since the new runner starts from departure
            return { ...item, completed: false, current: false, time: 'Pending' };
          }
          return item;
        });

        if (!updatedTimeline.some((item: any) => item.stage === 'runner_assigned')) {
          updatedTimeline.push({
            stage: 'runner_assigned',
            label: 'Runner Reassigned',
            time: 'Just now',
            completed: true,
            current: true,
            description: `Reassigned to ${runner.fullName || runnerData.fullName} (replacing ${previousRunnerName}) by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole}): ${trimmedReason}`,
          });
        }

        // 11. Construct Minimal Mutation Payload
        const updatePayload: Record<string, any> = {
          assignedRunnerId: runner.uid,
          assignedRunnerName: runner.fullName || runnerData.fullName,
          assignedRunnerPhone: runner.phoneNumber || runnerData.phoneNumber || null,
          assignedRunnerTransport: runner.transport || runnerData.transportMethod || 'Motorbike (Kabaza)',
          status: 'runner_assigned',
          statusLabel: 'Runner assigned',
          acceptedAt: nowIso,
          timeline: updatedTimeline,
          assignmentHistory,
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
        transaction.update(runnerRef, sanitizeForFirestore({
          activeTaskId: taskId,
          availability: 'busy',
          updatedAt: serverTimestamp(),
        }));
        if (oldRunnerRef && oldRunnerSnap && oldRunnerSnap.exists()) {
          const releasePayload = getRunnerReleasePayload(oldRunnerSnap.data() as Record<string, any>, taskId);
          if (releasePayload) {
            transaction.update(oldRunnerRef, sanitizeForFirestore(releasePayload));
          }
        }
      });

      // 12. Read back fresh canonical task document
      const updatedDoc = await getDoc(taskRef);
      return fromFirestoreDoc(updatedDoc);
    } catch (error) {
      if (error instanceof TaskRepositoryError) {
        throw error;
      }
      throw mapFirestoreError(error, `Failed to reassign runner on task ${taskId}.`);
    }
  }

  /**
   * Controlled runner operational status progression
   * Valid transitions: runner_assigned -> heading_to_pickup -> in_progress -> ready_for_handover -> completed
   */
  public static async advanceRunnerStatus(
    taskId: string,
    currentTaskOrStatus: TumaTask | TaskOperationalStatus,
    nextStatusOrLabel?: TaskOperationalStatus | string,
    optionalLabel?: string
  ): Promise<void> {
    let currentTask: TumaTask | null;
    let nextStatus: TaskOperationalStatus;
    let statusLabel: string | undefined;

    if (typeof currentTaskOrStatus === 'string') {
      nextStatus = currentTaskOrStatus as TaskOperationalStatus;
      statusLabel = typeof nextStatusOrLabel === 'string' ? nextStatusOrLabel : undefined;
      currentTask = await this.getTask(taskId);
      if (!currentTask) {
        throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found.`);
      }
    } else {
      currentTask = currentTaskOrStatus;
      nextStatus = nextStatusOrLabel as TaskOperationalStatus;
      statusLabel = optionalLabel;
    }

    const validTransitions: Record<string, string[]> = {
      runner_assigned: ['heading_to_pickup'],
      heading_to_pickup: ['in_progress'],
      in_progress: ['ready_for_handover'],
      ready_for_handover: ['completed'],
    };

    const allowed = validTransitions[currentTask.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        `Invalid status transition from "${currentTask.status}" to "${nextStatus}".`
      );
    }

    const defaultLabels: Record<TaskOperationalStatus, string> = {
      request_received: 'Order received',
      runner_assigned: 'Runner assigned',
      heading_to_pickup: 'Runner heading to pickup',
      in_progress: 'In progress',
      ready_for_handover: 'Ready for handover',
      completed: 'Completed',
      cancellation_requested: 'Cancellation requested',
      cancelled: 'Cancelled',
    };

    // Update timeline stages
    const existingTimeline = Array.isArray(currentTask.timeline) ? currentTask.timeline : [];
    const updatedTimeline = existingTimeline.map((item) => {
      if (item.stage === currentTask.status) {
        return { ...item, completed: true, current: false };
      }
      if (item.stage === nextStatus) {
        return { ...item, completed: true, current: true, time: 'Just now' };
      }
      return item;
    });

    const updates: TaskUpdateInput = {
      status: nextStatus,
      statusLabel: statusLabel || defaultLabels[nextStatus] || nextStatus,
      timeline: updatedTimeline,
    };

    if (nextStatus === 'ready_for_handover') {
      updates.handoverStatus = 'awaiting_customer_review';
    } else if (nextStatus === 'completed') {
      updates.completedAt = new Date().toISOString();
      updates.handoverStatus = 'handover_confirmed';
    }

    if (nextStatus === 'completed') {
      const taskRef = doc(db, 'tasks', taskId);
      await runTransaction(db, async (transaction) => {
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found.`);
        }
        const taskData = taskSnap.data();
        let runnerSnap: DocumentSnapshot | null = null;
        let runnerRef: ReturnType<typeof doc> | null = null;
        if (taskData.assignedRunnerId) {
          runnerRef = doc(db, 'users', taskData.assignedRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        transaction.update(taskRef, sanitizeForFirestore({
          ...updates,
          updatedAt: serverTimestamp(),
        } as Record<string, any>));

        if (runnerRef && runnerSnap && runnerSnap.exists()) {
          const releasePayload = getRunnerReleasePayload(runnerSnap.data() as Record<string, any>, taskId);
          if (releasePayload) {
            transaction.update(runnerRef, sanitizeForFirestore(releasePayload));
          }
        }
      });
    } else {
      await this.updateTask(taskId, updates);
    }
  }

  /**
   * Two-sided Handover PIN Verification
   * Secure client-side check matching SHA-256 hash without exposing plaintext PIN.
   * Enforces 3-attempt lockout.
   */
  public static async verifyHandoverPin(
    taskId: string,
    pinInput: string,
    taskSnapshot?: TumaTask
  ): Promise<{ success: boolean; error?: string; locked?: boolean }> {
    const currentTask = taskSnapshot || (await this.getTask(taskId));
    if (!currentTask) {
      throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found.`);
    }

    const currentAttempts = currentTask.failedPinAttempts || 0;
    if (currentAttempts >= 3) {
      return {
        success: false,
        error: 'Too many incorrect PIN attempts. Errand is locked for Operations review.',
        locked: true,
      };
    }

    const inputHash = await computePinHash(pinInput);
    const expectedHash = currentTask.securityPinHash;

    const existingEvents = Array.isArray(currentTask.handoverEvents) ? currentTask.handoverEvents : [];

    // Server-created tasks carry no public hash (the hash lives in the
    // server-only secrets/handover_verification subcollection). Previously
    // this fell into the mismatch branch, incremented failedPinAttempts on
    // every attempt, and locked the errand after 3 *correct* PINs. Fail
    // without penalising the attempt and point at server verification.
    if (!expectedHash) {
      return {
        success: false,
        error: 'This handover must be verified on the server. Please use the runner PIN entry to verify.',
      };
    }

    if (inputHash === expectedHash) {
      // PIN Verified Successfully!
      const updatedEvents: HandoverEvent[] = [
        ...existingEvents,
        {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          label: 'Handover PIN verified',
          actor: 'Runner',
          detail: 'Recipient provided valid 4-digit handover PIN.',
        },
      ];

      const updatedTimeline = (currentTask.timeline || []).map((t) => {
        if (t.stage === 'ready_for_handover') {
          return { ...t, completed: true, current: false };
        }
        if (t.stage === 'completed') {
          return { ...t, completed: true, current: true, time: 'Just now' };
        }
        return t;
      });

      const taskRef = doc(db, 'tasks', taskId);
      await runTransaction(db, async (transaction) => {
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found.`);
        }
        const taskData = taskSnap.data();
        let runnerSnap: DocumentSnapshot | null = null;
        let runnerRef: ReturnType<typeof doc> | null = null;
        if (taskData.assignedRunnerId) {
          runnerRef = doc(db, 'users', taskData.assignedRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        const taskUpdate = {
          status: 'completed',
          statusLabel: 'Completed',
          handoverStatus: 'handover_confirmed',
          handoverEvents: updatedEvents,
          completedAt: new Date().toISOString(),
          timeline: updatedTimeline,
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, sanitizeForFirestore(taskUpdate));

        if (runnerRef && runnerSnap && runnerSnap.exists()) {
          const releasePayload = getRunnerReleasePayload(runnerSnap.data() as Record<string, any>, taskId);
          if (releasePayload) {
            transaction.update(runnerRef, sanitizeForFirestore(releasePayload));
          }
        }
      });

      return { success: true };
    } else {
      // Mismatch: increment failedPinAttempts
      const newAttempts = currentAttempts + 1;
      const isLocked = newAttempts >= 3;

      const updatedEvents: HandoverEvent[] = [
        ...existingEvents,
        {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          label: isLocked ? 'Handover locked - Max PIN attempts exceeded' : 'Incorrect PIN entered',
          actor: 'Runner',
          detail: `Incorrect PIN entered (Attempt ${newAttempts} of 3).`,
        },
      ];

      const updates: any = {
        failedPinAttempts: newAttempts,
        handoverEvents: updatedEvents,
      };

      if (isLocked) {
        updates.handoverStatus = 'needs_ops_review';
        updates.statusLabel = 'Handover locked - Ops review';
      }

      await this.updateTask(taskId, updates);

      return {
        success: false,
        error: isLocked
          ? 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.'
          : `Incorrect PIN. Attempt ${newAttempts} of 3.`,
        locked: isLocked,
      };
    }
  }

  /**
   * Records item purchase spend and receipt details from the runner.
   */
  public static async recordItemSpend(
    taskId: string,
    record: ItemSpendRecord
  ): Promise<void> {
    await this.updateTask(taskId, {
      itemSpendRecord: record,
      reconciliationStatus: 'awaiting_customer_review',
    });
  }

  /**
   * Reports an item purchase budget issue to Operations.
   */
  public static async reportBudgetIssue(
    taskId: string,
    actualSpendMWK: number,
    note?: string
  ): Promise<void> {
    const task = await this.getTask(taskId);
    if (!task) {
      throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found.`);
    }
    const existingRecord = task.itemSpendRecord;
    const budget = task.itemBudgetMWK || 0;
    const remaining = budget - actualSpendMWK;
    const usedPercent = budget > 0 ? Math.round((actualSpendMWK / budget) * 100) : 100;

    await this.updateTask(taskId, {
      budgetIssueReported: true,
      budgetIssueNote: note || 'Spend exceeds approved budget',
      reconciliationStatus: 'budget_issue_reported',
      handoverStatus: 'needs_ops_review',
      supportRequested: true,
      itemSpendRecord: {
        actualSpendMWK,
        storeOrMarketArea: existingRecord?.storeOrMarketArea,
        receiptReferenceNote: note || existingRecord?.receiptReferenceNote,
        recordedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        budgetRemainingMWK: remaining,
        budgetUsedPercent: usedPercent,
      },
    });
  }

  /**
   * Submits a structured runner clarification request to the customer.
   */
  public static async requestClarification(
    taskId: string,
    category: TaskClarificationCategory,
    runnerNote?: string
  ): Promise<TaskClarification> {
    const categoryObj = TASK_CLARIFICATION_CATEGORIES.find((c) => c.id === category);
    const categoryLabel = categoryObj ? categoryObj.label : category;

    const clarification: TaskClarification = {
      id: `CLAR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      taskId,
      category,
      categoryLabel,
      runnerNote: runnerNote?.trim() || undefined,
      requestedAt: new Date().toISOString(),
      status: 'pending',
    };

    await this.updateTask(taskId, {
      clarification,
      clarificationStatus: 'pending',
    });

    return clarification;
  }

  /**
   * Real-time listener for all tasks assigned to a runner
   * Returns an unsubscribe function
   */
  public static subscribeToRunnerTasks(
    runnerId: string,
    onUpdate: (tasks: TumaTask[]) => void,
    onError?: (error: TaskRepositoryError) => void,
    options?: TaskQueryFilterOptions
  ): Unsubscribe {
    if (!runnerId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'runnerId is required for subscription.');
    }

    const tasksRef = collection(db, 'tasks');
    const constraints: any[] = [where('assignedRunnerId', '==', runnerId)];

    if (options?.statusFilter && options.statusFilter.length > 0) {
      constraints.push(where('status', 'in', options.statusFilter.slice(0, 10)));
    }

    const q = query(tasksRef, ...constraints);

    return onSnapshot(
      q,
      (snapshot: QuerySnapshot<DocumentData>) => {
        try {
          const tasks = snapshot.docs.map((docSnap) => fromFirestoreDoc(docSnap));
          tasks.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

          if (options?.limitCount && options.limitCount > 0) {
            onUpdate(tasks.slice(0, options.limitCount));
          } else {
            onUpdate(tasks);
          }
        } catch (err) {
          if (onError) onError(mapFirestoreError(err, 'Error parsing runner tasks query.'));
        }
      },
      (error) => {
        if (onError) onError(mapFirestoreError(error, 'Runner tasks listener failed.'));
      }
    );
  }

  /**
   * Controlled Operations Handover Lockout Override & Deadlock Resolution (Phase 7C-3)
   *
   * Resolves operational deadlock when 3 failed PIN attempts freeze runner entry
   * and place the task in `handoverStatus == 'needs_ops_review'`.
   *
   * Actions:
   * 1. 'override_complete': Operations manually completes the task after independently
   *    verifying physical handover via a whitelisted verification method and customer confirmation.
   * 2. 'reset_attempts': Operations resets failed attempts to 0 and restores handoverStatus
   *    to 'awaiting_runner_pin', keeping status as 'ready_for_handover'.
   *
   * Guarantees:
   * - Enforces atomic execution inside runTransaction.
   * - Restricts actor to authorized operations roles ('admin', 'operations_admin', 'super_admin').
   * - Authoritative actor identity is validated from the authenticated UID.
   * - Strictly immutabilizes customer identity, locations, pricing, fare breakdown, runner earnings,
   *   assigned runner identity, security PIN hash, cancellation audit, and assignment history.
   * - Maintains append-only `handoverOverrideAudit` and `handoverEvents`.
   * - Plaintext PIN is never accessed, copied, or exposed.
   */
  public static async resolveHandoverLockout(
    taskId: string,
    actor: TaskAssignmentActor,
    params: TaskHandoverOverrideParams
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required for handover lockout resolution.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated operations administrator session is required.');
    }
    if (!actor?.uid || actor.uid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'Authenticated actor UID mismatch for handover lockout resolution.');
    }

    if (!isAllowedOpsAdminRole(actor.role)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Actor role "${actor.role}" is not authorized to resolve handover lockouts.`
      );
    }

    // Validate Action
    const validActions: HandoverOverrideAction[] = ['override_complete', 'reset_attempts'];
    if (!params || !params.action || !validActions.includes(params.action)) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        `Invalid or missing handover action. Must be one of: ${validActions.join(', ')}.`
      );
    }

    // Reason validation (10 to 300 characters, trimmed)
    const trimmedReason = (params.reason || '').trim();
    if (!trimmedReason || trimmedReason.length < 10) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'A mandatory reason of at least 10 characters is required to resolve a handover lockout.'
      );
    }
    if (trimmedReason.length > 300) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Reason must not exceed 300 characters in length.'
      );
    }

    // Action-specific validations
    const validVerificationMethods: HandoverVerificationMethod[] = [
      'verbal_recipient_confirmation',
      'physical_dropoff_verified',
      'emergency_customer_bypass',
    ];

    if (params.action === 'override_complete') {
      if (!params.verificationMethod || !validVerificationMethods.includes(params.verificationMethod)) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          `Invalid or missing verification method for override completion. Must be one of: ${validVerificationMethods.join(', ')}.`
        );
      }
      if (params.customerConfirmed !== true) {
        throw new TaskRepositoryError(
          'INVALID_ARGUMENT',
          'Customer confirmation is mandatory for manual handover completion override.'
        );
      }
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);
      const actorRef = doc(db, 'users', currentUser.uid);

      await runTransaction(db, async (transaction) => {
        const actorSnap = await transaction.get(actorRef);
        if (!actorSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const actorData = actorSnap.data();
        const authoritativeRole = actorData?.role;
        if (!isAllowedOpsAdminRole(authoritativeRole) || actorData?.accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Active Operations administrator authorization is required to resolve handover lockouts.'
          );
        }

        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }
        const taskData = taskSnap.data();

        let runnerSnap: DocumentSnapshot | null = null;
        let runnerRef: ReturnType<typeof doc> | null = null;
        if (params.action === 'override_complete' && taskData.assignedRunnerId) {
          runnerRef = doc(db, 'users', taskData.assignedRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        // Check starting lifecycle state
        if (taskData.status !== 'ready_for_handover') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot resolve handover lockout for errand ${taskData.referenceCode || taskId}. Errand is in status "${taskData.status}", but only "ready_for_handover" errands are eligible.`
          );
        }

        const failedAttempts = Number(taskData.failedPinAttempts || 0);
        if (taskData.handoverStatus !== 'needs_ops_review' || failedAttempts < 3) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Errand ${taskData.referenceCode || taskId} is not in a locked handover state. Current handoverStatus is "${taskData.handoverStatus || 'none'}" with ${failedAttempts} failed PIN attempts. Resolution requires handoverStatus == 'needs_ops_review' and failedPinAttempts >= 3.`
          );
        }

        const nowIso = new Date().toISOString();
        const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        // Construct Append-Only Audit Entry
        const auditEntry: TaskHandoverOverrideAuditEntry = {
          action: params.action,
          actorUid: currentUser.uid,
          actorName: actor.fullName || actorData?.fullName || 'Operations Admin',
          actorRole: authoritativeRole,
          reason: trimmedReason,
          timestamp: nowIso,
          ...(params.action === 'override_complete'
            ? {
                verificationMethod: params.verificationMethod,
                customerConfirmed: true,
              }
            : {
                verificationMethod: null,
                customerConfirmed: false,
              }),
        };

        const existingAudit: TaskHandoverOverrideAuditEntry[] = Array.isArray(taskData.handoverOverrideAudit)
          ? taskData.handoverOverrideAudit
          : [];
        const updatedOverrideAudit = [...existingAudit, auditEntry];

        // Construct Append-Only Handover Events Entry
        const existingEvents: HandoverEvent[] = Array.isArray(taskData.handoverEvents) ? taskData.handoverEvents : [];
        const newHandoverEvent: HandoverEvent =
          params.action === 'override_complete'
            ? {
                time: timeString,
                label: 'Handover completed via Operations override',
                actor: 'Operations',
                detail: `Manual verification completed (${params.verificationMethod}) by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole}): ${trimmedReason}`,
              }
            : {
                time: timeString,
                label: 'Handover lockout reset by Operations',
                actor: 'Operations',
                detail: `PIN attempts reset to 0 by ${actor.fullName || actorData?.fullName || 'Operations'} (${authoritativeRole}): ${trimmedReason}. Runner may re-enter recipient PIN.`,
              };
        const updatedHandoverEvents = [...existingEvents, newHandoverEvent];

        // Construct Timeline Progression
        const existingTimeline: CustomerTrackingTimelineItem[] = Array.isArray(taskData.timeline)
          ? taskData.timeline
          : [];
        let updatedTimeline: CustomerTrackingTimelineItem[];

        if (params.action === 'override_complete') {
          updatedTimeline = existingTimeline.map((item) => {
            if (item.stage === 'ready_for_handover') {
              return { ...item, completed: true, current: false };
            }
            if (item.stage === 'completed') {
              return {
                ...item,
                completed: true,
                current: true,
                time: 'Just now',
                description: `Handover verified & completed via Operations override (${params.verificationMethod}) by ${actor.fullName || actorData?.fullName || 'Operations'}: ${trimmedReason}`,
              };
            }
            return item;
          });

          if (!updatedTimeline.some((item) => item.stage === 'completed')) {
            updatedTimeline.push({
              stage: 'completed',
              label: 'Task Completed',
              time: 'Just now',
              completed: true,
              current: true,
              description: `Handover verified & completed via Operations override (${params.verificationMethod}) by ${actor.fullName || actorData?.fullName || 'Operations'}: ${trimmedReason}`,
            });
          }
        } else {
          // reset_attempts: Keep ready_for_handover current
          updatedTimeline = existingTimeline.map((item) => {
            if (item.stage === 'ready_for_handover') {
              return {
                ...item,
                completed: false,
                current: true,
                time: 'Just now',
                description: `PIN attempts reset to 0 by Operations (${authoritativeRole}). Awaiting recipient PIN re-entry.`,
              };
            }
            return item;
          });
        }

        // Exact mutation boundaries
        let updatePayload: Record<string, any>;
        if (params.action === 'override_complete') {
          updatePayload = {
            status: 'completed',
            statusLabel: 'Completed (Ops Override)',
            handoverStatus: 'handover_confirmed',
            completedAt: nowIso,
            failedPinAttempts: taskData.failedPinAttempts || 3,
            handoverEvents: updatedHandoverEvents,
            handoverOverrideAudit: updatedOverrideAudit,
            timeline: updatedTimeline,
            updatedAt: serverTimestamp(),
          };
        } else {
          updatePayload = {
            handoverStatus: 'awaiting_runner_pin',
            statusLabel: 'Ready for handover',
            failedPinAttempts: 0,
            handoverEvents: updatedHandoverEvents,
            handoverOverrideAudit: updatedOverrideAudit,
            timeline: updatedTimeline,
            updatedAt: serverTimestamp(),
          };
        }

        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
        if (params.action === 'override_complete' && runnerRef && runnerSnap && runnerSnap.exists()) {
          const releasePayload = getRunnerReleasePayload(runnerSnap.data() as Record<string, any>, taskId);
          if (releasePayload) {
            transaction.update(runnerRef, sanitizeForFirestore(releasePayload));
          }
        }
      });

      const updatedSnap = await getDoc(taskRef);
      if (!updatedSnap.exists()) {
        throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found after handover lockout resolution.`);
      }
      return fromFirestoreDoc(updatedSnap);
    } catch (err: any) {
      if (err instanceof TaskRepositoryError) {
        throw err;
      }
      throw mapFirestoreError(err, `Failed to execute handover lockout resolution (${params.action}) on task ${taskId}.`);
    }
  }

  /**
   * Responds to a runner clarification request as the authenticated task customer (Phase 7C-4).
   * Executes inside a Firestore transaction with atomic precondition validation.
   * Modifies ONLY clarification, clarificationStatus, and updatedAt.
   */
  public static async respondClarification(
    taskId: string,
    answer: string,
    customerUid: string
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required to respond to clarification.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Authenticated customer identity is required.');
    }
    if (customerUid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'customerUid does not match authenticated user.');
    }

    const trimmedAnswer = (answer || '').trim();
    if (!trimmedAnswer) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Clarification answer must not be empty.');
    }
    if (trimmedAnswer.length > 500) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Clarification answer cannot exceed 500 characters.');
    }

    try {
      const taskRef = doc(db, 'tasks', taskId);

      await runTransaction(db, async (transaction) => {
        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }
        const taskData = taskSnap.data();

        // 1. Verify customer identity
        if (taskData.customerId !== customerUid) {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            'Only the customer who posted this errand can respond to runner clarifications.'
          );
        }

        // 2. Verify lifecycle state
        if (taskData.status !== 'heading_to_pickup' && taskData.status !== 'in_progress') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot respond to clarification. Task is in status "${taskData.status}", but clarifications only apply during heading_to_pickup or in_progress.`
          );
        }

        // 3. Verify clarification pending
        const isPending =
          taskData.clarificationStatus === 'pending' ||
          taskData.clarificationStatus === 'awaiting_customer_response' ||
          taskData.clarification?.status === 'pending' ||
          taskData.clarification?.status === 'awaiting_customer_response';

        if (!isPending) {
          throw new TaskRepositoryError(
            'ABORTED',
            `This clarification request is no longer pending (current status: ${taskData.clarificationStatus || 'none'}).`
          );
        }

        if (!taskData.clarification) {
          throw new TaskRepositoryError(
            'ABORTED',
            'No active clarification object found on this task.'
          );
        }

        const nowIso = new Date().toISOString();

        const updatedClarification: TaskClarification = {
          ...taskData.clarification,
          customerResponse: trimmedAnswer,
          customerRespondedAt: nowIso,
          status: 'resolved',
        };

        const updatePayload: Record<string, any> = {
          clarification: updatedClarification,
          clarificationStatus: 'resolved',
          updatedAt: serverTimestamp(),
        };

        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
      });

      const updatedSnap = await getDoc(taskRef);
      if (!updatedSnap.exists()) {
        throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found after responding to clarification.`);
      }
      return fromFirestoreDoc(updatedSnap);
    } catch (err: any) {
      if (err instanceof TaskRepositoryError) {
        throw err;
      }
      throw mapFirestoreError(err, `Failed to submit clarification response on task ${taskId}.`);
    }
  }

  /**
   * Resolves a pending runner clarification as Operations on behalf of customer (Phase 7C-4).
   * Appends an ops_resolution audit entry and preserves all protected core and financial fields.
   */
  public static async resolveClarificationAsOps(
    taskId: string,
    input: {
      answer: string;
      resolutionNotes: string;
      channel?: ClarificationChannel;
      actorUid: string;
      actorName: string;
      actorRole: UserRole;
    }
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Operations actor authentication is required.');
    }
    if (input.actorUid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'actorUid does not match authenticated user.');
    }
    const validRoles = ['operations_admin', 'super_admin', 'admin'];
    if (!input.actorRole || !validRoles.includes(input.actorRole)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Unauthorized role "${input.actorRole}". Must be one of: ${validRoles.join(', ')}.`
      );
    }

    const trimmedAnswer = (input.answer || '').trim();
    if (!trimmedAnswer) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Resolution answer must not be empty.');
    }
    if (trimmedAnswer.length > 500) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Resolution answer cannot exceed 500 characters.');
    }

    const trimmedNotes = (input.resolutionNotes || '').trim();
    if (!trimmedNotes || trimmedNotes.length < 10) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Resolution notes of at least 10 characters are required for Operations clarification mediation.'
      );
    }
    if (trimmedNotes.length > 500) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Resolution notes cannot exceed 500 characters.');
    }

    const validChannels: ClarificationChannel[] = ['phone_call', 'whatsapp', 'radio', 'in_app'];
    const channel: ClarificationChannel = input.channel && validChannels.includes(input.channel)
      ? input.channel
      : 'phone_call';

    try {
      const taskRef = doc(db, 'tasks', taskId);

      await runTransaction(db, async (transaction) => {
        // Authoritative role check inside transaction
        const userRef = doc(db, 'users', currentUser.uid);
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const authoritativeRole = userSnap.data()?.role;
        const accountStatus = userSnap.data()?.accountStatus;
        if (!authoritativeRole || !validRoles.includes(authoritativeRole) || accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            `User profile has role "${authoritativeRole}" and status "${accountStatus}", which is not authorized for operations clarification mediation.`
          );
        }

        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }
        const taskData = taskSnap.data();

        // Check starting lifecycle state
        if (taskData.status !== 'heading_to_pickup' && taskData.status !== 'in_progress') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot resolve clarification for errand ${taskData.referenceCode || taskId}. Task is in status "${taskData.status}", but only active errands ("heading_to_pickup" or "in_progress") are eligible.`
          );
        }

        // Check clarification status
        const isPending =
          taskData.clarificationStatus === 'pending' ||
          taskData.clarificationStatus === 'awaiting_customer_response' ||
          taskData.clarification?.status === 'pending' ||
          taskData.clarification?.status === 'awaiting_customer_response';

        if (!isPending) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Clarification on errand ${taskData.referenceCode || taskId} is not pending (status: ${taskData.clarificationStatus || 'none'}). Cannot resolve.`
          );
        }

        // Verify assigned runner exists
        if (!taskData.assignedRunnerId) {
          throw new TaskRepositoryError(
            'ABORTED',
            'Errand does not have an assigned runner.'
          );
        }

        const nowIso = new Date().toISOString();

        const auditRef = doc(collection(db, 'tasks', taskId, 'clarification_audits'));
        const auditDoc: ClarificationAuditDocument = {
          id: auditRef.id,
          taskId,
          action: 'ops_resolution',
          actorUid: currentUser.uid,
          actorName: input.actorName || userSnap.data()?.fullName || 'Operations Staff',
          actorRole: authoritativeRole as 'operations_admin' | 'super_admin' | 'admin',
          channel,
          notes: trimmedNotes,
          answer: trimmedAnswer,
          createdAt: serverTimestamp(),
        };

        const updatedClarification: TaskClarification = {
          ...(taskData.clarification || {
            id: `CLAR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
            taskId,
            category: 'other_detail',
            categoryLabel: 'Other task detail',
            requestedAt: nowIso,
          }),
          customerResponse: trimmedAnswer,
          customerRespondedAt: nowIso,
          status: 'resolved',
          resolvedAt: nowIso,
          resolvedBy: 'Operations',
          resolutionNote: trimmedNotes,
        };

        const updatePayload: Record<string, any> = {
          clarification: updatedClarification,
          clarificationStatus: 'resolved',
          updatedAt: serverTimestamp(),
        };

        transaction.set(auditRef, sanitizeForFirestore(auditDoc as unknown as Record<string, unknown>));
        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
      });

      const updatedSnap = await getDoc(taskRef);
      if (!updatedSnap.exists()) {
        throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found after resolving clarification as Operations.`);
      }
      return fromFirestoreDoc(updatedSnap);
    } catch (err: any) {
      if (err instanceof TaskRepositoryError) {
        throw err;
      }
      throw mapFirestoreError(err, `Failed to resolve clarification as Operations on task ${taskId}.`);
    }
  }

  /**
   * Dismisses an obsolete or invalid runner clarification as Operations (Phase 7C-4).
   * Appends an ops_dismissal audit entry to the subcollection, marks clarification resolved without fabricating customer response,
   * and preserves all protected core and financial fields.
   */
  public static async dismissClarificationAsOps(
    taskId: string,
    input: {
      resolutionNotes: string;
      channel?: ClarificationChannel;
      actorUid: string;
      actorName: string;
      actorRole: UserRole;
    }
  ): Promise<TumaTask> {
    if (!taskId) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'taskId is required.');
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new TaskRepositoryError('UNAUTHENTICATED', 'Operations actor authentication is required.');
    }
    if (input.actorUid !== currentUser.uid) {
      throw new TaskRepositoryError('PERMISSION_DENIED', 'actorUid does not match authenticated user.');
    }
    const validRoles = ['operations_admin', 'super_admin', 'admin'];
    if (!input.actorRole || !validRoles.includes(input.actorRole)) {
      throw new TaskRepositoryError(
        'PERMISSION_DENIED',
        `Unauthorized role "${input.actorRole}". Must be one of: ${validRoles.join(', ')}.`
      );
    }

    const trimmedNotes = (input.resolutionNotes || '').trim();
    if (!trimmedNotes || trimmedNotes.length < 10) {
      throw new TaskRepositoryError(
        'INVALID_ARGUMENT',
        'Dismissal notes of at least 10 characters are required for Operations clarification dismissal.'
      );
    }
    if (trimmedNotes.length > 500) {
      throw new TaskRepositoryError('INVALID_ARGUMENT', 'Dismissal notes cannot exceed 500 characters.');
    }

    const validChannels: ClarificationChannel[] = ['phone_call', 'whatsapp', 'radio', 'in_app'];
    const channel: ClarificationChannel = input.channel && validChannels.includes(input.channel)
      ? input.channel
      : 'phone_call';

    try {
      const taskRef = doc(db, 'tasks', taskId);

      await runTransaction(db, async (transaction) => {
        // Authoritative role check inside transaction
        const userRef = doc(db, 'users', currentUser.uid);
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) {
          throw new TaskRepositoryError('PERMISSION_DENIED', 'Operations user profile does not exist in Firestore.');
        }
        const authoritativeRole = userSnap.data()?.role;
        const accountStatus = userSnap.data()?.accountStatus;
        if (!authoritativeRole || !validRoles.includes(authoritativeRole) || accountStatus !== 'active') {
          throw new TaskRepositoryError(
            'PERMISSION_DENIED',
            `User profile has role "${authoritativeRole}" and status "${accountStatus}", which is not authorized for operations clarification dismissal.`
          );
        }

        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists()) {
          throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }
        const taskData = taskSnap.data();

        // Check starting lifecycle state
        if (taskData.status !== 'heading_to_pickup' && taskData.status !== 'in_progress') {
          throw new TaskRepositoryError(
            'ABORTED',
            `Cannot dismiss clarification for errand ${taskData.referenceCode || taskId}. Task is in status "${taskData.status}", but only active errands ("heading_to_pickup" or "in_progress") are eligible.`
          );
        }

        // Check clarification status
        const isPending =
          taskData.clarificationStatus === 'pending' ||
          taskData.clarificationStatus === 'awaiting_customer_response' ||
          taskData.clarification?.status === 'pending' ||
          taskData.clarification?.status === 'awaiting_customer_response';

        if (!isPending) {
          throw new TaskRepositoryError(
            'ABORTED',
            `Clarification on errand ${taskData.referenceCode || taskId} is not pending (status: ${taskData.clarificationStatus || 'none'}). Cannot dismiss.`
          );
        }

        // Verify assigned runner exists
        if (!taskData.assignedRunnerId) {
          throw new TaskRepositoryError(
            'ABORTED',
            'Errand does not have an assigned runner.'
          );
        }

        const nowIso = new Date().toISOString();

        const auditRef = doc(collection(db, 'tasks', taskId, 'clarification_audits'));
        const auditDoc: ClarificationAuditDocument = {
          id: auditRef.id,
          taskId,
          action: 'ops_dismissal',
          actorUid: currentUser.uid,
          actorName: input.actorName || userSnap.data()?.fullName || 'Operations Staff',
          actorRole: authoritativeRole as 'operations_admin' | 'super_admin' | 'admin',
          channel,
          notes: trimmedNotes,
          createdAt: serverTimestamp(),
        };

        const updatedClarification: TaskClarification = {
          ...(taskData.clarification || {
            id: `CLAR-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
            taskId,
            category: 'other_detail',
            categoryLabel: 'Other task detail',
            requestedAt: nowIso,
          }),
          status: 'resolved',
          resolvedAt: nowIso,
          resolvedBy: 'Operations',
          resolutionNote: trimmedNotes,
        };

        const updatePayload: Record<string, any> = {
          clarification: updatedClarification,
          clarificationStatus: 'resolved',
          updatedAt: serverTimestamp(),
        };

        transaction.set(auditRef, sanitizeForFirestore(auditDoc as unknown as Record<string, unknown>));
        transaction.update(taskRef, sanitizeForFirestore(updatePayload));
      });

      const updatedSnap = await getDoc(taskRef);
      if (!updatedSnap.exists()) {
        throw new TaskRepositoryError('NOT_FOUND', `Task ${taskId} not found after dismissing clarification as Operations.`);
      }
      return fromFirestoreDoc(updatedSnap);
    } catch (err: any) {
      if (err instanceof TaskRepositoryError) {
        throw err;
      }
      throw mapFirestoreError(err, `Failed to dismiss clarification as Operations on task ${taskId}.`);
    }
  }

  /**
   * Fetches clarification audit entries for a task from the subcollection,
   * with robust fallback and merging for legacy embedded task.clarificationAudit arrays.
   */
  public static async getClarificationAudits(taskId: string): Promise<ClarificationAuditDocument[]> {
    if (!taskId) return [];
    try {
      const auditsRef = collection(db, 'tasks', taskId, 'clarification_audits');
      const q = query(auditsRef, orderBy('createdAt', 'asc'));
      const snap = await getDocs(q);

      const subcollAudits: ClarificationAuditDocument[] = snap.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          taskId: data.taskId || taskId,
          action: data.action,
          actorUid: data.actorUid,
          actorName: data.actorName,
          actorRole: data.actorRole,
          channel: data.channel,
          notes: data.notes,
          answer: data.answer,
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : (data.createdAt || new Date().toISOString()),
        };
      });

      const taskRef = doc(db, 'tasks', taskId);
      const taskSnap = await getDoc(taskRef);
      const legacyArray: TaskClarificationAuditEntry[] = taskSnap.exists() ? (taskSnap.data()?.clarificationAudit || []) : [];

      const legacyAudits: ClarificationAuditDocument[] = legacyArray.map((entry, idx) => ({
        id: `legacy_${idx}_${entry.actorUid || 'ops'}_${Date.parse(entry.timestamp) || idx}`,
        taskId,
        action: entry.action,
        actorUid: entry.actorUid,
        actorName: entry.actorName,
        actorRole: entry.actorRole,
        channel: entry.channel,
        notes: entry.notes,
        answer: entry.answer,
        createdAt: entry.timestamp || new Date().toISOString(),
      }));

      if (subcollAudits.length === 0) {
        return legacyAudits;
      }

      const combined = [...subcollAudits];
      for (const legacy of legacyAudits) {
        const exists = combined.some(sub => 
          sub.action === legacy.action &&
          sub.actorUid === legacy.actorUid &&
          sub.notes === legacy.notes &&
          (sub.answer || '') === (legacy.answer || '')
        );
        if (!exists) {
          combined.push(legacy);
        }
      }

      combined.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      return combined;
    } catch (err) {
      console.error('Error fetching clarification audits:', err);
      return [];
    }
  }
}
