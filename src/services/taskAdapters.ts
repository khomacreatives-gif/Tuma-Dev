/**
 * TUMA Task Domain Adapters
 * 
 * Provides bi-directional mapping between the canonical TumaTask domain model
 * (/tasks/{taskId}) and legacy/UI-specific view models:
 * - CustomerTrackingTask (Customer Tracking & History)
 * - RunnerDashboardTask (Runner Errand Board & Active Task)
 * - OpsActiveTask (Admin Active Errand Monitor)
 * - OpsCustomerRequest (Admin New Request Queue)
 * 
 * Architectural rule: The canonical Task model is the source of truth.
 * These adapters allow current UI components to continue functioning seamlessly
 * while paving the way for clean repository migrations.
 */

import {
  TumaTask,
  TaskFareBreakdown,
  CustomerTrackingTask,
  CustomerTrackingStage,
  RunnerDashboardTask,
  RunnerTaskProgressStatus,
  OpsActiveTask,
  OpsActiveTaskStatus,
  OpsCustomerRequest,
  OpsCustomerRequestStatus,
  TaskCategory,
  MalawiCity,
} from '../types';

/**
 * Maps canonical task operational status to Runner portal progress status
 */
export function mapOperationalStatusToRunnerProgress(status: TumaTask['status']): RunnerTaskProgressStatus {
  switch (status) {
    case 'runner_assigned':
      return 'accepted';
    case 'heading_to_pickup':
      return 'on_the_way';
    case 'in_progress':
      return 'in_progress';
    case 'ready_for_handover':
      return 'ready_for_handover';
    case 'completed':
      return 'completed';
    case 'cancelled':
    case 'cancellation_requested':
      // Previously fell through to 'in_progress', so cancelled tasks were
      // picked as the runner's active task and advancing them failed
      // server-side (with the error swallowed).
      return 'cancelled';
    default:
      return 'in_progress';
  }
}

/**
 * Maps canonical task operational status to Operations Active Task status
 */
export function mapOperationalStatusToOpsActiveStatus(status: TumaTask['status']): OpsActiveTaskStatus {
  switch (status) {
    case 'runner_assigned':
      return 'Assigned';
    case 'heading_to_pickup':
      return 'Runner heading to pickup';
    case 'in_progress':
      return 'In progress';
    case 'ready_for_handover':
      return 'Ready for handover';
    case 'completed':
      return 'Completed';
    case 'cancelled':
    case 'cancellation_requested':
      return 'Needs attention';
    default:
      return 'In progress';
  }
}

/**
 * Convert Canonical TumaTask to CustomerTrackingTask
 * Used for Customer Tracking Modal & Customer Portal History
 */
export function toCustomerTrackingTask(
  task: TumaTask,
  options?: { pin?: string }
): CustomerTrackingTask {
  return {
    id: task.id,
    referenceCode: task.referenceCode,
    customerId: task.customerId,
    assignedRunnerId: task.assignedRunnerId,
    pin: options?.pin || '••••', // Plaintext PIN is intentionally shielded unless authorized
    category: task.categoryTitle || task.category,
    title: task.title,
    description: task.description,
    cityHub: task.cityHub,
    travelDistanceRange: task.travelDistanceRange,
    travelDistanceLabel: task.travelDistanceLabel,
    pickupArea: task.pickup.area,
    pickupLandmark: task.pickup.landmark,
    pickupNote: task.pickup.note,
    destinationArea: task.destination.area,
    destinationLandmark: task.destination.landmark,
    destinationNote: task.destination.note,
    preferredTime: task.preferredTime,
    estimatedFareMWK: task.estimatedFareMWK,
    transparentFareBreakdown: task.fareBreakdown,
    hasItemBudget: task.hasItemBudget,
    itemBudgetMWK: task.itemBudgetMWK,
    itemBudgetNote: task.itemBudgetNote,
    itemSpendRecord: task.itemSpendRecord,
    reconciliationStatus: task.reconciliationStatus,
    customerReviewedSpend: task.customerReviewedSpend,
    customerReviewedChange: task.customerReviewedChange,
    budgetIssueReported: task.budgetIssueReported,
    budgetIssueNote: task.budgetIssueNote,
    paymentPreference: task.paymentPreference,
    paymentStatus: task.paymentStatus,
    status: task.status as CustomerTrackingStage,
    statusLabel: task.statusLabel || task.status.replace(/_/g, ' '),
    submittedAt: typeof task.createdAt === 'string' ? task.createdAt : new Date().toISOString(),
    handoverStatus: task.handoverStatus,
    handoverEvents: task.handoverEvents,
    handoverCustomerConfirmed: task.handoverCustomerConfirmed,
    customerHandoverConfirmed: task.handoverCustomerConfirmed,
    failedPinAttempts: task.failedPinAttempts,
    clarification: task.clarification,
    clarificationStatus: task.clarificationStatus,
    runner: task.assignedRunnerName
      ? {
          firstName: task.assignedRunnerName,
          transportType: task.assignedRunnerTransport || 'Motorbike (Kabaza)',
        }
      : undefined,
    timeline: task.timeline || [],
    rating: task.rating,
    feedbackText: task.feedbackText,
    feedbackSubmitted: task.feedbackSubmitted,
    cancellationReason: task.cancellationReason,
    cancellationRequestedAt: task.cancellationRequestedAt,
    cancelledAt: task.cancelledAt,
    supportRequested: task.supportRequested,
    supportTicketId: task.supportTicketId,
  };
}

/**
 * Convert legacy CustomerTrackingTask to Canonical TumaTask
 * Used when reading prototype session tasks into domain services
 */
export function fromCustomerTrackingTask(
  tracking: CustomerTrackingTask,
  extra?: { customerId?: string; customerName?: string; customerPhone?: string }
): TumaTask {
  const fallbackBreakdown: TaskFareBreakdown = {
    baseServiceFee: 2500,
    travelDistanceFee: 1000,
    urgencyFee: 0,
    complexityAdjustmentFee: 0,
    serviceFeeTotal: tracking.estimatedFareMWK || 3500,
    runnerEstimatedEarningsMWK: Math.round((tracking.estimatedFareMWK || 3500) * 0.8),
    currency: 'MWK',
  };

  return {
    id: tracking.id,
    referenceCode: tracking.id.replace(/^TUMA-(DEMO-)?/, '') || tracking.id,
    customerId: extra?.customerId || 'cust-demo-01',
    customerName: extra?.customerName || 'TUMA Customer',
    customerPhone: extra?.customerPhone || '+265 999 000 111',
    category: (tracking.category as TaskCategory) || 'pickup_delivery',
    categoryTitle: tracking.category,
    title: tracking.title,
    description: tracking.description,
    cityHub: (tracking.cityHub as MalawiCity) || 'Lilongwe',
    pickup: {
      area: tracking.pickupArea,
      landmark: tracking.pickupLandmark,
      note: tracking.pickupNote,
    },
    destination: {
      area: tracking.destinationArea,
      landmark: tracking.destinationLandmark,
      note: tracking.destinationNote,
    },
    travelDistanceRange: tracking.travelDistanceRange || 'short_trip',
    travelDistanceLabel: tracking.travelDistanceLabel || 'Short trip (3 - 5 km)',
    preferredTime: tracking.preferredTime || 'Today, ASAP',
    urgency: 'standard',
    estimatedFareMWK: tracking.estimatedFareMWK,
    fareBreakdown: (tracking.transparentFareBreakdown as TaskFareBreakdown) || fallbackBreakdown,
    paymentPreference: tracking.paymentPreference || 'mobile_money',
    paymentStatus: tracking.paymentStatus || 'pending',
    hasItemBudget: Boolean(tracking.hasItemBudget),
    itemBudgetMWK: tracking.itemBudgetMWK,
    itemBudgetNote: tracking.itemBudgetNote,
    itemSpendRecord: tracking.itemSpendRecord,
    reconciliationStatus: tracking.reconciliationStatus || (tracking.hasItemBudget ? 'awaiting_runner_record' : 'not_required'),
    customerReviewedSpend: tracking.customerReviewedSpend,
    customerReviewedChange: tracking.customerReviewedChange,
    budgetIssueReported: tracking.budgetIssueReported,
    budgetIssueNote: tracking.budgetIssueNote,
    assignedRunnerId: tracking.runner ? 'runner-assigned-01' : null,
    assignedRunnerName: tracking.runner?.firstName || null,
    assignedRunnerPhone: null,
    assignedRunnerTransport: tracking.runner?.transportType || null,
    status: tracking.status,
    statusLabel: tracking.statusLabel,
    timeline: tracking.timeline || [],
    handoverStatus: tracking.handoverStatus,
    handoverEvents: tracking.handoverEvents,
    handoverCustomerConfirmed: tracking.handoverCustomerConfirmed || tracking.customerHandoverConfirmed,
    failedPinAttempts: tracking.failedPinAttempts || 0,
    // Note: In canonical task, plaintext PIN is intentionally not set
    securityPinVerificationMode: 'demo_local',
    clarification: tracking.clarification,
    clarificationStatus: tracking.clarificationStatus === 'resolved' ? 'resolved' : tracking.clarificationStatus === 'pending' ? 'pending' : undefined,
    supportRequested: tracking.supportRequested,
    supportTicketId: tracking.supportTicketId,
    cancellationReason: tracking.cancellationReason,
    cancellationRequestedAt: tracking.cancellationRequestedAt,
    cancelledAt: tracking.cancelledAt,
    rating: tracking.rating,
    feedbackText: tracking.feedbackText,
    feedbackSubmitted: tracking.feedbackSubmitted,
    createdAt: tracking.submittedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Convert Canonical TumaTask to RunnerDashboardTask
 * Used for Runner Portal errand feed and active task management
 */
export function toRunnerDashboardTask(task: TumaTask): RunnerDashboardTask {
  const distanceEstimate = 
    task.travelDistanceRange === 'same_area' ? 2 :
    task.travelDistanceRange === 'short_trip' ? 4 :
    task.travelDistanceRange === 'medium_trip' ? 8 : 15;

  return {
    id: task.id,
    referenceCode: task.referenceCode,
    securityPinHash: task.securityPinHash,
    title: task.title,
    category: task.categoryTitle || task.category,
    description: task.description,
    pickup: `${task.pickup.area}${task.pickup.landmark ? ` (${task.pickup.landmark})` : ''}`,
    destination: `${task.destination.area}${task.destination.landmark ? ` (${task.destination.landmark})` : ''}`,
    pickupArea: task.pickup.area,
    pickupLandmark: task.pickup.landmark,
    pickupNote: task.pickup.note,
    destinationArea: task.destination.area,
    destinationLandmark: task.destination.landmark,
    destinationNote: task.destination.note,
    distanceKm: distanceEstimate,
    cityHub: task.cityHub,
    travelDistanceRange: task.travelDistanceRange,
    travelDistanceLabel: task.travelDistanceLabel,
    earningsMWK: task.fareBreakdown?.runnerEstimatedEarningsMWK || Math.round(task.estimatedFareMWK * 0.8),
    estimatedCustomerServiceFeeMWK: task.estimatedFareMWK,
    transparentFareBreakdown: task.fareBreakdown,
    time: task.preferredTime,
    urgency: task.urgency,
    progressStatus: mapOperationalStatusToRunnerProgress(task.status),
    acceptedAt: typeof task.acceptedAt === 'string' ? task.acceptedAt : undefined,
    completedAt: typeof task.completedAt === 'string' ? task.completedAt : undefined,
    customerNote: task.description,
    handoverStatus: task.handoverStatus,
    handoverEvents: task.handoverEvents,
    handoverCustomerConfirmed: task.handoverCustomerConfirmed,
    failedPinAttempts: task.failedPinAttempts,
    needsAttention: task.supportRequested || (task.failedPinAttempts ?? 0) >= 3 || task.budgetIssueReported,
    clarification: task.clarification,
    clarificationStatus: task.clarificationStatus,
    hasItemBudget: task.hasItemBudget,
    itemBudgetMWK: task.itemBudgetMWK,
    itemBudgetNote: task.itemBudgetNote,
    paymentPreference: task.paymentPreference,
    paymentStatus: typeof task.paymentStatus === 'string' ? task.paymentStatus : undefined,
    itemSpendRecord: task.itemSpendRecord,
    reconciliationStatus: task.reconciliationStatus,
    budgetIssueReported: task.budgetIssueReported,
  };
}

/**
 * Convert Canonical TumaTask to Operations Active Task
 * Used for Admin Portal Dispatch & Active Errand Oversight
 */
export function toOpsActiveTask(task: TumaTask): OpsActiveTask {
  return {
    id: task.id,
    category: task.categoryTitle || task.category,
    routeAreas: `${task.pickup.area} → ${task.destination.area}`,
    pickupArea: task.pickup.area,
    pickupLandmark: task.pickup.landmark,
    pickupNote: task.pickup.note,
    destinationArea: task.destination.area,
    destinationLandmark: task.destination.landmark,
    destinationNote: task.destination.note,
    assignedRunner: task.assignedRunnerName || 'Unassigned',
    estimatedRunnerEarningsMWK: task.fareBreakdown?.runnerEstimatedEarningsMWK || Math.round(task.estimatedFareMWK * 0.8),
    status: mapOperationalStatusToOpsActiveStatus(task.status),
    lastUpdateTime: typeof task.updatedAt === 'string' ? task.updatedAt : 'Just now',
    hasItemBudget: task.hasItemBudget,
    itemBudgetMWK: task.itemBudgetMWK,
    itemBudgetNote: task.itemBudgetNote,
    itemSpendRecord: task.itemSpendRecord,
    reconciliationStatus: task.reconciliationStatus,
    budgetRemainingMWK: task.itemSpendRecord ? task.itemSpendRecord.budgetRemainingMWK : task.itemBudgetMWK,
    handoverStatus: task.handoverStatus,
    handoverEvents: task.handoverEvents,
    failedPinAttempts: task.failedPinAttempts,
    timeline: (task.timeline || []).map((t) => ({
      time: t.time,
      label: t.label,
      done: t.completed,
    })),
    clarification: task.clarification,
    clarificationStatus: task.clarificationStatus,
    flaggedForSupport: task.supportRequested || (task.failedPinAttempts ?? 0) >= 3 || task.budgetIssueReported,
    supportNote: task.budgetIssueNote || (task.failedPinAttempts && task.failedPinAttempts >= 3 ? 'PIN Lockout: 3 failed attempts' : undefined),
  };
}

/**
 * Convert Canonical TumaTask to OpsCustomerRequest
 * Used for Admin Portal Incoming Errand Requests Queue
 */
export function toOpsCustomerRequest(task: TumaTask): OpsCustomerRequest {
  const urgencyMap: Record<string, 'Standard' | 'Express' | 'Urgent' | 'Scheduled'> = {
    standard: 'Standard',
    express: 'Express',
    same_day: 'Urgent',
    scheduled: 'Scheduled',
  };
  const mappedUrgency = urgencyMap[task.urgency] || 'Standard';

  let opsStatus: OpsCustomerRequestStatus = 'New';
  if (task.status === 'request_received') {
    opsStatus = 'Awaiting runner';
  } else if (task.status === 'runner_assigned' || task.status === 'heading_to_pickup') {
    opsStatus = 'Assigned';
  } else if (task.status === 'in_progress') {
    opsStatus = 'In progress';
  } else if (task.status === 'ready_for_handover') {
    opsStatus = 'Ready for handover';
  } else if (task.status === 'completed') {
    opsStatus = 'Completed';
  } else if (task.status === 'cancelled') {
    opsStatus = 'Cancelled';
  }

  return {
    id: task.id,
    category: task.categoryTitle || task.category,
    cityHub: task.cityHub,
    travelDistanceRange: task.travelDistanceRange,
    travelDistanceLabel: task.travelDistanceLabel,
    pickupArea: task.pickup.area,
    pickupLandmark: task.pickup.landmark,
    pickupNote: task.pickup.note,
    destinationArea: task.destination.area,
    destinationLandmark: task.destination.landmark,
    destinationNote: task.destination.note,
    urgency: mappedUrgency,
    estimatedFareMWK: task.estimatedFareMWK,
    status: opsStatus,
    submittedTime: typeof task.createdAt === 'string' ? task.createdAt : 'Just now',
    description: task.description,
    assignedRunnerName: task.assignedRunnerName || undefined,
    hasItemBudget: task.hasItemBudget,
    itemBudgetMWK: task.itemBudgetMWK,
    itemBudgetNote: task.itemBudgetNote,
    itemSpendRecord: task.itemSpendRecord,
    reconciliationStatus: task.reconciliationStatus,
    budgetRemainingMWK: task.itemSpendRecord ? task.itemSpendRecord.budgetRemainingMWK : task.itemBudgetMWK,
    paymentPreference: task.paymentPreference,
    paymentStatus: typeof task.paymentStatus === 'string' ? task.paymentStatus : undefined,
    handoverStatus: task.handoverStatus,
    handoverEvents: task.handoverEvents,
    failedPinAttempts: task.failedPinAttempts,
    clarification: task.clarification,
    clarificationStatus: task.clarificationStatus,
    fareBreakdown: {
      baseFare: task.fareBreakdown?.baseServiceFee || 2500,
      distanceCharge: task.fareBreakdown?.travelDistanceFee || 1000,
      serviceFee: task.fareBreakdown?.urgencyFee || 0,
      total: task.estimatedFareMWK,
    },
    transparentFareBreakdown: task.fareBreakdown,
    statusHistory: [
      {
        time: typeof task.createdAt === 'string' ? task.createdAt : 'Just now',
        status: task.status,
        note: 'Task logged in TUMA platform',
      },
    ],
  };
}
