import { CustomerTrackingTask, CustomerTrackingStage, HandoverStatus, HandoverEvent, ItemSpendRecord, ItemSpendReconciliationStatus, TaskClarification, TaskClarificationCategory, TaskClarificationStatus, TASK_CLARIFICATION_CATEGORIES } from '../types';
import { SupportRegistry } from './demoSupportRegistry';
import { UpdatesRegistry } from './demoUpdatesRegistry';

export const INITIAL_DEMO_TRACKING_TASKS: CustomerTrackingTask[] = [
  {
    id: 'TUMA-DEMO-1042',
    pin: '4821',
    category: 'Shopping & Groceries',
    title: 'Purchase fresh market vegetables from Area 3 Market',
    description: 'Tomatoes, onions, leafy greens, and Irish potatoes from Tsoka/Area 3 Market stalls delivered to Area 47 Sector 3.',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickupArea: 'Area 3 Market, Lilongwe',
    pickupLandmark: 'Next to Tsoka Market Produce Shed',
    pickupNote: 'Vendor stall #14, ask for Amai Chimwemwe',
    destinationArea: 'Area 47 Sector 3, Lilongwe',
    destinationLandmark: 'Opposite Sector 3 Community Gate',
    destinationNote: 'Blue gate with security bell',
    preferredTime: 'Today, Morning (ASAP)',
    estimatedFareMWK: 6000,
    transparentFareBreakdown: {
      baseServiceFee: 3000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 6000,
      runnerEstimatedEarningsMWK: 4800,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'medium_trip',
    },
    hasItemBudget: true,
    itemBudgetMWK: 15000,
    itemBudgetNote: 'Fresh market produce: please choose fresh ripe tomatoes and clean spinach.',
    reconciliationStatus: 'awaiting_runner_record',
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
    status: 'in_progress',
    statusLabel: 'Task in progress',
    submittedAt: 'Today, 09:30 AM',
    runner: {
      firstName: 'Kondwani',
      transportType: 'Motorbike',
      note: 'Your runner has been assigned to this errand.',
    },
    timeline: [
      {
        stage: 'request_received',
        label: 'Request received',
        time: '09:30 AM',
        description: 'Customer errand details confirmed and dispatched to Lilongwe runner network.',
        completed: true,
        current: false,
      },
      {
        stage: 'runner_assigned',
        label: 'Runner assigned',
        time: '09:38 AM',
        description: 'Kondwani accepted this task and completed route briefing.',
        completed: true,
        current: false,
      },
      {
        stage: 'heading_to_pickup',
        label: 'Runner heading to pickup',
        time: '09:45 AM',
        description: 'Runner is en route to Area 3 Market via motorbike.',
        completed: true,
        current: false,
      },
      {
        stage: 'in_progress',
        label: 'Task in progress',
        time: '10:02 AM',
        description: 'Runner is currently purchasing items at the market stall.',
        completed: true,
        current: true,
      },
      {
        stage: 'ready_for_handover',
        label: 'Ready for handover',
        time: 'Pending',
        description: 'Runner has arrived with items/errand deliverable; ready for customer review and PIN confirmation.',
        completed: false,
        current: false,
      },
      {
        stage: 'completed',
        label: 'Completed',
        time: 'Pending handover PIN',
        description: 'Customer verifies errand results and runner confirms with 4-digit handover PIN.',
        completed: false,
        current: false,
      },
    ],
  },
  {
    id: 'TUMA-DEMO-1043',
    pin: '7319',
    category: 'Pickups & Deliveries',
    title: 'Collect sealed contract documents from City Centre Office',
    description: 'Collection of sealed confidential contract paperwork from reception for dispatch to Area 18.',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickupArea: 'City Centre Office Complex, Lilongwe',
    pickupLandmark: 'Opposite Gateway Mall entrance',
    pickupNote: '2nd Floor, Reception desk A',
    destinationArea: 'Area 18 Residential, Lilongwe',
    destinationLandmark: 'Near Area 18 filling station',
    destinationNote: 'Behind primary school compound',
    preferredTime: 'Today, Express',
    estimatedFareMWK: 6000,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1500,
      urgencyFee: 2000,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 6000,
      runnerEstimatedEarningsMWK: 4800,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'short_trip',
    },
    hasItemBudget: false,
    itemBudgetMWK: 0,
    paymentPreference: 'cash_on_completion',
    paymentStatus: 'Demo — not collected',
    status: 'heading_to_pickup',
    statusLabel: 'Runner heading to pickup',
    clarificationStatus: 'pending',
    clarification: {
      id: 'CLR-DEMO-1043-01',
      taskId: 'TUMA-DEMO-1043',
      category: 'clarify_delivery_landmark',
      categoryLabel: 'Please clarify the delivery landmark',
      runnerNote: 'Gate #2 is undergoing repair. Which entry gate or landmark should I proceed to?',
      requestedAt: '10:32 AM',
      status: 'pending',
    },
    submittedAt: 'Today, 10:15 AM',
    runner: {
      firstName: 'Alinafe',
      transportType: 'Bicycle',
      note: 'Your runner has been assigned to this errand.',
    },
    timeline: [
      {
        stage: 'request_received',
        label: 'Request received',
        time: '10:15 AM',
        description: 'Errand registered with express dispatch priority.',
        completed: true,
        current: false,
      },
      {
        stage: 'runner_assigned',
        label: 'Runner assigned',
        time: '10:20 AM',
        description: 'Alinafe assigned to document courier route.',
        completed: true,
        current: false,
      },
      {
        stage: 'heading_to_pickup',
        label: 'Runner heading to pickup',
        time: '10:28 AM',
        description: 'Runner heading to City Centre reception.',
        completed: true,
        current: true,
      },
      {
        stage: 'in_progress',
        label: 'Task in progress',
        time: 'Pending',
        description: 'Document pickup and transit to destination.',
        completed: false,
        current: false,
      },
      {
        stage: 'ready_for_handover',
        label: 'Ready for handover',
        time: 'Pending',
        description: 'Runner arrives at delivery point for document review.',
        completed: false,
        current: false,
      },
      {
        stage: 'completed',
        label: 'Completed',
        time: 'Pending handover PIN',
        description: 'Recipient verifies parcel and provides PIN.',
        completed: false,
        current: false,
      },
    ],
  },
  {
    id: 'TUMA-DEMO-1044',
    pin: '2954',
    category: 'Documents & Office',
    title: 'Signed administrative clearances collection',
    description: 'Collection of approved ministry stamps and signed copies from Capital Hill offices.',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'same_area',
    travelDistanceLabel: 'Same area / nearby (up to 2 km)',
    pickupArea: 'Capital Hill Ministry HQ, Lilongwe',
    pickupLandmark: 'Next to the blue pharmacy landmark',
    pickupNote: 'Ground floor administration window',
    destinationArea: 'Area 12 Legal Chambers, Lilongwe',
    destinationLandmark: 'Opposite Area 12 Total Filling Station',
    destinationNote: 'Reception building B',
    preferredTime: 'Today, 14:00',
    estimatedFareMWK: 4500,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1000,
      urgencyFee: 0,
      complexityAdjustmentFee: 1000,
      serviceFeeTotal: 4500,
      runnerEstimatedEarningsMWK: 3600,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'same_area',
    },
    hasItemBudget: false,
    itemBudgetMWK: 0,
    paymentPreference: 'payment_link',
    paymentStatus: 'Demo — not collected',
    status: 'runner_assigned',
    statusLabel: 'Runner assigned',
    submittedAt: 'Today, 11:00 AM',
    runner: {
      firstName: 'Blessings',
      transportType: 'Motorbike',
      note: 'Your runner has been assigned to this errand.',
    },
    timeline: [
      {
        stage: 'request_received',
        label: 'Request received',
        time: '11:00 AM',
        description: 'Task logged for scheduled afternoon collection.',
        completed: true,
        current: false,
      },
      {
        stage: 'runner_assigned',
        label: 'Runner assigned',
        time: '11:10 AM',
        description: 'Blessings confirmed for scheduled pickup.',
        completed: true,
        current: true,
      },
      {
        stage: 'heading_to_pickup',
        label: 'Runner heading to pickup',
        time: 'Scheduled for 13:40',
        description: 'Runner will depart for Capital Hill.',
        completed: false,
        current: false,
      },
      {
        stage: 'in_progress',
        label: 'Task in progress',
        time: 'Pending',
        description: 'Queue and clearance retrieval.',
        completed: false,
        current: false,
      },
      {
        stage: 'ready_for_handover',
        label: 'Ready for handover',
        time: 'Pending',
        description: 'Runner arrives at Area 12 Chambers for client verification.',
        completed: false,
        current: false,
      },
      {
        stage: 'completed',
        label: 'Completed',
        time: 'Pending handover PIN',
        description: 'Safe document handover verified with 4-digit PIN.',
        completed: false,
        current: false,
      },
    ],
  },
  {
    id: 'TUMA-DEMO-1046',
    pin: '9182',
    category: 'Food & Takeaway',
    title: 'Family meal takeaway from Gateway Mall',
    description: 'Pre-ordered family meal pack picked up from food court and safely delivered to Area 43.',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickupArea: 'Gateway Mall Food Court, Lilongwe',
    pickupLandmark: 'Opposite Gateway Mall main entrance',
    pickupNote: 'Food court takeaway counter',
    destinationArea: 'Area 43, Lilongwe',
    destinationLandmark: 'Near Area 43 Filling Station',
    destinationNote: 'Plot 42/B, call on arrival',
    preferredTime: 'Completed at 11:45 AM',
    estimatedFareMWK: 5000,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 5000,
      runnerEstimatedEarningsMWK: 4000,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'medium_trip',
    },
    hasItemBudget: true,
    itemBudgetMWK: 18000,
    itemBudgetNote: 'Family combo meal: paid directly by runner at restaurant counter.',
    itemSpendRecord: {
      actualSpendMWK: 16500,
      storeOrMarketArea: 'Gateway Mall Food Court, Lilongwe',
      receiptReferenceNote: 'Combo meal receipt #42',
      recordedAt: '11:35 AM',
      budgetRemainingMWK: 1500,
      budgetUsedPercent: 92,
    },
    reconciliationStatus: 'reconciled',
    customerReviewedSpend: true,
    customerReviewedChange: true,
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
    status: 'completed',
    statusLabel: 'Completed',
    handoverStatus: 'handover_confirmed',
    handoverCustomerConfirmed: true,
    handoverEvents: [
      { time: '11:40 AM', label: 'Runner arrived at delivery point; marked ready for review', actor: 'Runner', detail: 'Thermal meal package ready for customer inspection.' },
      { time: '11:42 AM', label: 'Customer reviewed items & confirmed handover', actor: 'Customer', detail: 'Food pack confirmed intact and complete.' },
      { time: '11:45 AM', label: 'Handover confirmed — task completed', actor: 'Runner', detail: 'Customer shared handover PIN in person; runner validated code.' }
    ],
    submittedAt: 'Today, 10:30 AM',
    runner: {
      firstName: 'Yamikani',
      transportType: 'Motorbike',
      note: 'Your runner has been assigned to this errand.',
    },
    timeline: [
      {
        stage: 'request_received',
        label: 'Request received',
        time: '10:30 AM',
        description: 'Meal pickup order received.',
        completed: true,
        current: false,
      },
      {
        stage: 'runner_assigned',
        label: 'Runner assigned',
        time: '10:34 AM',
        description: 'Yamikani accepted order dispatch.',
        completed: true,
        current: false,
      },
      {
        stage: 'heading_to_pickup',
        label: 'Runner heading to pickup',
        time: '10:40 AM',
        description: 'Arrived at Gateway Mall eatery.',
        completed: true,
        current: false,
      },
      {
        stage: 'in_progress',
        label: 'Task in progress',
        time: '11:15 AM',
        description: 'Food collected and secured in thermal courier box.',
        completed: true,
        current: false,
      },
      {
        stage: 'ready_for_handover',
        label: 'Ready for handover',
        time: '11:40 AM',
        description: 'Runner met with customer and errand was reviewed and approved.',
        completed: true,
        current: false,
      },
      {
        stage: 'completed',
        label: 'Completed',
        time: '11:45 AM',
        description: 'Handover completed and 4-digit PIN validated successfully.',
        completed: true,
        current: true,
      },
    ],
  },
];

const STORAGE_KEY = 'tuma_demo_customer_tracking_tasks';

export class TrackingRegistry {
  public static getStoredTasks(): CustomerTrackingTask[] {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore
    }
    return INITIAL_DEMO_TRACKING_TASKS;
  }

  public static getAllTasks(): CustomerTrackingTask[] {
    return this.getStoredTasks();
  }

  public static addTask(task: CustomerTrackingTask): void {
    this.saveTask(task);
  }

  public static saveTask(task: CustomerTrackingTask): void {
    const tasks = this.getStoredTasks();
    const existingIndex = tasks.findIndex(
      (t) => t.id.toLowerCase() === task.id.toLowerCase()
    );
    let updatedTasks: CustomerTrackingTask[];
    if (existingIndex >= 0) {
      updatedTasks = [...tasks];
      updatedTasks[existingIndex] = task;
    } else {
      updatedTasks = [task, ...tasks];
    }
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(updatedTasks));
    } catch {
      // ignore
    }
  }

  public static findTask(reference: string, pin: string): CustomerTrackingTask | null {
    const cleanRef = reference.trim().toUpperCase();
    const cleanPin = pin.trim();

    if (!cleanRef || !cleanPin) return null;

    const tasks = this.getStoredTasks();
    const found = tasks.find(
      (t) =>
        (t.id.toUpperCase() === cleanRef || t.id.replace('TUMA-DEMO-', '').toUpperCase() === cleanRef.replace('TUMA-DEMO-', '')) &&
        t.pin === cleanPin
    );

    return found || null;
  }

  public static updateFeedback(id: string, rating: number, feedbackText: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const updatedTask: CustomerTrackingTask = {
      ...tasks[index],
      rating,
      feedbackText,
      feedbackSubmitted: true,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static simulateAdvanceStage(id: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    if (current.status === 'cancellation_requested' || current.status === 'cancelled' || current.status === 'completed') {
      return current;
    }

    let nextStage: CustomerTrackingStage = 'completed';
    let statusLabel = 'Completed';
    let newHandoverStatus: HandoverStatus | undefined = current.handoverStatus;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];

    if (current.status === 'request_received') {
      nextStage = 'runner_assigned';
      statusLabel = 'Runner assigned';
    } else if (current.status === 'runner_assigned') {
      nextStage = 'heading_to_pickup';
      statusLabel = 'Runner heading to pickup';
    } else if (current.status === 'heading_to_pickup') {
      nextStage = 'in_progress';
      statusLabel = 'Task in progress';
    } else if (current.status === 'in_progress') {
      nextStage = 'ready_for_handover';
      statusLabel = 'Ready for handover';
      newHandoverStatus = 'awaiting_customer_review';
      events.push({
        time: nowTime,
        label: 'Runner arrived with customer; ready for handover review',
        actor: 'Runner',
        detail: 'Errand items and deliverables prepared for customer inspection.'
      });
    } else if (current.status === 'ready_for_handover') {
      nextStage = 'completed';
      statusLabel = 'Completed';
      newHandoverStatus = 'handover_confirmed';
      events.push({
        time: nowTime,
        label: 'Handover confirmed — task completed',
        actor: 'Runner',
        detail: '4-digit handover PIN validated successfully.'
      });
    }

    const stages: CustomerTrackingStage[] = [
      'request_received',
      'runner_assigned',
      'heading_to_pickup',
      'in_progress',
      'ready_for_handover',
      'completed',
    ];

    const currentStageIndex = stages.indexOf(nextStage);

    const updatedTimeline = current.timeline.map((item, idx) => ({
      ...item,
      completed: idx <= currentStageIndex,
      current: idx === currentStageIndex,
      time: idx <= currentStageIndex && item.time.includes('Pending') ? nowTime : item.time,
    }));

    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: nextStage,
      statusLabel,
      handoverStatus: newHandoverStatus,
      handoverEvents: events,
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static markReadyForHandover(id: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    events.push({
      time: nowTime,
      label: 'Runner arrived with customer; ready for review',
      actor: 'Runner',
      detail: 'Only use when with the customer and the errand is ready for review.'
    });

    const stages: CustomerTrackingStage[] = [
      'request_received',
      'runner_assigned',
      'heading_to_pickup',
      'in_progress',
      'ready_for_handover',
      'completed',
    ];
    const stageIdx = stages.indexOf('ready_for_handover');

    const updatedTimeline = current.timeline.map((item, idx) => ({
      ...item,
      completed: idx <= stageIdx,
      current: idx === stageIdx,
      time: idx <= stageIdx && item.time.includes('Pending') ? nowTime : item.time,
    }));

    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: 'ready_for_handover',
      statusLabel: 'Ready for handover',
      handoverStatus: 'awaiting_customer_review',
      handoverEvents: events,
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static recordItemSpend(
    id: string,
    spend: {
      actualSpendMWK: number;
      storeOrMarketArea?: string;
      receiptReferenceNote?: string;
    }
  ): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const approvedBudget = current.itemBudgetMWK || 0;
    const budgetRemainingMWK = approvedBudget - spend.actualSpendMWK;
    const budgetUsedPercent = approvedBudget > 0 ? Math.round((spend.actualSpendMWK / approvedBudget) * 100) : 100;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const itemSpendRecord: ItemSpendRecord = {
      actualSpendMWK: spend.actualSpendMWK,
      storeOrMarketArea: spend.storeOrMarketArea?.trim() || undefined,
      receiptReferenceNote: spend.receiptReferenceNote?.trim() || undefined,
      recordedAt: nowTime,
      budgetRemainingMWK,
      budgetUsedPercent,
    };

    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    events.push({
      time: nowTime,
      label: `Item spend recorded (MWK ${spend.actualSpendMWK.toLocaleString()})`,
      actor: 'Runner',
      detail: `Approved: MWK ${approvedBudget.toLocaleString()} • Remaining: MWK ${budgetRemainingMWK.toLocaleString()}${spend.storeOrMarketArea ? ` • Store: ${spend.storeOrMarketArea}` : ''}`,
    });

    const isAlreadyReadyForHandover = current.status === 'ready_for_handover';
    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: isAlreadyReadyForHandover ? 'ready_for_handover' : current.status,
      statusLabel: isAlreadyReadyForHandover ? 'Ready for handover' : current.statusLabel,
      handoverStatus: isAlreadyReadyForHandover ? 'awaiting_customer_review' : current.handoverStatus,
      reconciliationStatus: 'awaiting_customer_review',
      itemSpendRecord,
      budgetIssueReported: false,
      handoverEvents: events,
      timeline: current.timeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static reportBudgetIssue(
    id: string,
    actualSpendMWK: number,
    issueNote?: string
  ): { task: CustomerTrackingTask; ticketId: string } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const approvedBudget = current.itemBudgetMWK || 0;

    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    events.push({
      time: nowTime,
      label: `Budget issue reported (MWK ${actualSpendMWK.toLocaleString()} > MWK ${approvedBudget.toLocaleString()})`,
      actor: 'Runner',
      detail: `Runner reported item spend exceeds customer approved budget. Operations ticket ${ticketId} created.`,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      reconciliationStatus: 'budget_issue_reported',
      budgetIssueReported: true,
      budgetIssueNote: issueNote || `Recorded spend of MWK ${actualSpendMWK.toLocaleString()} exceeds approved budget of MWK ${approvedBudget.toLocaleString()}`,
      handoverEvents: events,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      SupportRegistry.addSupportItem({
        id: ticketId,
        title: `Budget issue reported (${current.id})`,
        category: 'Budget issue reported',
        description: `Runner reported item spend of MWK ${actualSpendMWK.toLocaleString()} exceeds approved item budget of MWK ${approvedBudget.toLocaleString()} for ${current.category} errand ${current.id}.${issueNote ? ` Note: ${issueNote}` : ''}`,
        priority: 'High',
        status: 'Open',
        relatedTaskRef: current.id,
        reportedAt: 'Just now',
        source: 'Runner',
        issueType: 'Budget issue reported',
      });
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }

    return { task: updatedTask, ticketId };
  }

  public static confirmCustomerSpendReview(
    id: string,
    reviewedSpend: boolean,
    reviewedChange: boolean
  ): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const isReconciled = reviewedSpend && reviewedChange && Boolean(current.itemSpendRecord);

    const updatedTask: CustomerTrackingTask = {
      ...current,
      customerReviewedSpend: reviewedSpend,
      customerReviewedChange: reviewedChange,
      reconciliationStatus: isReconciled ? 'reconciled' : current.reconciliationStatus,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static reportCustomerBudgetDifference(
    id: string,
    disputeNote: string
  ): { task: CustomerTrackingTask; ticketId: string } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const approvedBudget = current.itemBudgetMWK || 0;
    const recordedSpend = current.itemSpendRecord?.actualSpendMWK || 0;

    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    events.push({
      time: nowTime,
      label: 'Customer reported budget difference',
      actor: 'Customer',
      detail: `Customer reported an issue with recorded item spend or change due. Operations ticket ${ticketId} created. Note: ${disputeNote}`,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      reconciliationStatus: 'budget_issue_reported',
      budgetIssueReported: true,
      budgetIssueNote: disputeNote,
      handoverStatus: 'needs_ops_review',
      handoverEvents: events,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      SupportRegistry.addSupportItem({
        id: ticketId,
        title: `Budget dispute reported by customer (${current.id})`,
        category: 'Budget issue reported',
        description: `Customer reported discrepancy for ${current.category} errand ${current.id}. Approved budget: MWK ${approvedBudget.toLocaleString()}, Recorded spend: MWK ${recordedSpend.toLocaleString()}.${disputeNote ? ` Note: ${disputeNote}` : ''}`,
        priority: 'High',
        status: 'Open',
        relatedTaskRef: current.id,
        reportedAt: 'Just now',
        source: 'Customer',
        issueType: 'Budget issue reported',
        submittedByNote: disputeNote,
      });
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }

    return { task: updatedTask, ticketId };
  }

  public static confirmCustomerHandover(id: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    events.push({
      time: nowTime,
      label: 'Customer confirmed errand review',
      actor: 'Customer',
      detail: 'Customer verified receipt/completion and is ready to share handover PIN.'
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      handoverCustomerConfirmed: true,
      handoverStatus: 'awaiting_runner_pin',
      handoverEvents: events,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
    } catch {
      // ignore
    }
    return updatedTask;
  }

  public static verifyHandoverPin(
    id: string,
    enteredPin: string
  ): { success: boolean; task: CustomerTrackingTask | null; error?: string; locked?: boolean; attempts?: number } {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) {
      return { success: false, task: null, error: 'Task not found in session.' };
    }

    const current = tasks[index];
    const currentAttempts = current.failedPinAttempts || 0;

    if (currentAttempts >= 3) {
      return {
        success: false,
        task: current,
        locked: true,
        attempts: currentAttempts,
        error: 'Handover needs TUMA Operations review.',
      };
    }

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const events: HandoverEvent[] = current.handoverEvents ? [...current.handoverEvents] : [];
    const cleanEntered = enteredPin.trim();

    if (cleanEntered === current.pin.trim()) {
      // SUCCESS
      events.push({
        time: nowTime,
        label: 'Handover confirmed — task completed',
        actor: 'Runner',
        detail: 'Handover PIN entered and validated in person.'
      });

      const stages: CustomerTrackingStage[] = [
        'request_received',
        'runner_assigned',
        'heading_to_pickup',
        'in_progress',
        'ready_for_handover',
        'completed',
      ];
      const completedIdx = stages.indexOf('completed');

      const updatedTimeline = current.timeline.map((item, idx) => ({
        ...item,
        completed: idx <= completedIdx,
        current: idx === completedIdx,
        time: idx <= completedIdx && item.time.includes('Pending') ? nowTime : item.time,
      }));

      const updatedTask: CustomerTrackingTask = {
        ...current,
        status: 'completed',
        statusLabel: 'Completed',
        handoverStatus: 'handover_confirmed',
        failedPinAttempts: 0,
        handoverEvents: events,
        timeline: updatedTimeline,
        reconciliationStatus: current.itemSpendRecord ? 'reconciled' : (current.hasItemBudget ? 'reconciled' : (current.reconciliationStatus || 'not_required')),
        customerReviewedSpend: current.hasItemBudget ? true : current.customerReviewedSpend,
        customerReviewedChange: current.hasItemBudget ? true : current.customerReviewedChange,
      };

      tasks[index] = updatedTask;
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
        window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
      } catch {
        // ignore
      }
      return { success: true, task: updatedTask };
    } else {
      // FAILED ATTEMPT
      const newAttempts = currentAttempts + 1;
      events.push({
        time: nowTime,
        label: `Incorrect PIN entry (Attempt ${newAttempts} of 3)`,
        actor: 'Runner',
        detail: 'Handover PIN did not match customer record.'
      });

      const isLocked = newAttempts >= 3;
      const newHandoverStatus: HandoverStatus = isLocked ? 'needs_ops_review' : (current.handoverStatus || 'awaiting_runner_pin');

      if (isLocked) {
        // Auto-create high priority Ops support item
        const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;
        try {
          SupportRegistry.addSupportItem({
            id: ticketId,
            title: `Handover confirmation needs review (${current.id})`,
            category: 'Handover confirmation needs review',
            description: `Three incorrect handover PIN attempts were recorded for task ${current.id}. Handover confirmation paused pending Operations review.`,
            priority: 'High',
            status: 'Open',
            relatedTaskRef: current.id,
            reportedAt: 'Just now',
            source: 'System',
            issueType: 'Handover confirmation needs review',
          });
        } catch {
          // ignore
        }
      }

      const updatedTask: CustomerTrackingTask = {
        ...current,
        failedPinAttempts: newAttempts,
        handoverStatus: newHandoverStatus,
        handoverEvents: events,
      };

      tasks[index] = updatedTask;
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
        window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: id } }));
      } catch {
        // ignore
      }

      if (isLocked) {
        return {
          success: false,
          task: updatedTask,
          locked: true,
          attempts: newAttempts,
          error: 'Handover needs TUMA Operations review.',
        };
      } else {
        return {
          success: false,
          task: updatedTask,
          locked: false,
          attempts: newAttempts,
          error: 'The handover PIN could not be confirmed. Please ask the customer to check the PIN.',
        };
      }
    }
  }

  public static requestCancellation(
    id: string,
    reason: string,
    details?: string
  ): { task: CustomerTrackingTask; ticketId: string } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Build updated timeline with cancellation stage
    const updatedTimeline = current.timeline.map((t) => ({ ...t, current: false }));
    updatedTimeline.push({
      stage: 'cancellation_requested',
      label: 'Cancellation requested (Demo)',
      time: nowTime,
      description: `Customer submitted cancellation request (${reason}). Awaiting operations review.`,
      completed: true,
      current: true,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: 'cancellation_requested',
      statusLabel: 'Cancellation requested',
      cancellationReason: reason,
      cancellationRequestedAt: nowTime,
      supportRequested: true,
      supportTicketId: ticketId,
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    return { task: updatedTask, ticketId };
  }

  public static requestHelp(
    id: string,
    issueType: string,
    details?: string
  ): { task: CustomerTrackingTask; ticketId: string } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;

    const updatedTask: CustomerTrackingTask = {
      ...current,
      supportRequested: true,
      supportTicketId: ticketId,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    return { task: updatedTask, ticketId };
  }

  public static cancelTask(id: string, resolutionNote?: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const updatedTimeline = current.timeline.map((t) => ({ ...t, current: false }));
    // If not already in timeline, append
    const hasCancelEntry = updatedTimeline.some((t) => t.stage === 'cancelled');
    if (!hasCancelEntry) {
      updatedTimeline.push({
        stage: 'cancelled',
        label: 'Task Cancelled (Demo)',
        time: nowTime,
        description: resolutionNote || 'Errand cancellation was approved. No charges assessed.',
        completed: true,
        current: true,
      });
    }

    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: 'cancelled',
      statusLabel: 'Cancelled',
      cancelledAt: nowTime,
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    return updatedTask;
  }

  public static keepTaskActive(id: string, note?: string): CustomerTrackingTask | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    // If it was in cancellation_requested, restore previous valid stage
    let restoredStage: CustomerTrackingStage = current.status;
    let statusLabel = current.statusLabel;

    if (current.status === 'cancellation_requested') {
      restoredStage = current.runner ? 'in_progress' : 'request_received';
      statusLabel = current.runner ? 'Task in progress' : 'Request received';
    }

    const updatedTask: CustomerTrackingTask = {
      ...current,
      status: restoredStage,
      statusLabel,
      supportRequested: false,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    return updatedTask;
  }

  // ==========================================
  // TASK CLARIFICATION METHODS (STEP 12C)
  // ==========================================

  public static requestClarification(
    id: string,
    category: TaskClarificationCategory,
    runnerNote?: string,
    isDraft: boolean = false
  ): { task: CustomerTrackingTask; clarification: TaskClarification } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const categoryDef = TASK_CLARIFICATION_CATEGORIES.find((c) => c.id === category);
    const categoryLabel = categoryDef ? categoryDef.label : 'Task detail';

    const clarification: TaskClarification = {
      id: `CLR-${current.id}-${Date.now().toString().slice(-4)}`,
      taskId: current.id,
      category,
      categoryLabel,
      runnerNote: runnerNote?.trim() || undefined,
      requestedAt: nowTime,
      status: 'pending',
      isLocalDraft: isDraft,
      draftSavedAt: isDraft ? nowTime : undefined,
    };

    if (isDraft) {
      // Return draft without modifying active task registry state
      return { task: current, clarification };
    }

    const updatedTimeline = current.timeline.map((t) => ({ ...t, current: false }));
    updatedTimeline.push({
      stage: current.status,
      label: 'Clarification requested (Simulated)',
      time: nowTime,
      description: `Runner asked: "${categoryLabel}"${runnerNote ? ` — Note: "${runnerNote}"` : ''}. Awaiting response in this demo session.`,
      completed: true,
      current: true,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      clarification,
      clarificationStatus: 'pending',
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    // In-app notifications
    UpdatesRegistry.notifyCustomer({
      title: 'Your runner needs clarification',
      message: `Runner asked: "${categoryLabel}". Simulated for the current prototype session.`,
      relatedTaskRef: current.id,
      priority: 'urgent',
    });

    UpdatesRegistry.notifyOps({
      category: 'tasks',
      title: 'Clarification requested by runner',
      message: `Task ${current.id}: ${categoryLabel}${runnerNote ? ` ("${runnerNote}")` : ''} — updated in this demo session.`,
      relatedTaskRef: current.id,
    });

    try {
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: current.id } }));
    } catch {
      // ignore
    }

    return { task: updatedTask, clarification };
  }

  public static respondClarification(
    id: string,
    responseText: string,
    responseChoice?: string,
    isDraft: boolean = false
  ): { task: CustomerTrackingTask; clarification: TaskClarification } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (isDraft) {
      const draftClarification: TaskClarification = current.clarification
        ? {
            ...current.clarification,
            customerResponse: responseText.trim(),
            customerResponseChoice: responseChoice,
            isLocalDraft: true,
            draftSavedAt: nowTime,
          }
        : {
            id: `CLR-${current.id}-${Date.now().toString().slice(-4)}`,
            taskId: current.id,
            category: 'other_detail',
            categoryLabel: 'Other task detail',
            requestedAt: nowTime,
            status: 'pending',
            customerResponse: responseText.trim(),
            customerResponseChoice: responseChoice,
            isLocalDraft: true,
            draftSavedAt: nowTime,
          };
      return { task: current, clarification: draftClarification };
    }

    const prevClarification = current.clarification || {
      id: `CLR-${current.id}-${Date.now().toString().slice(-4)}`,
      taskId: current.id,
      category: 'other_detail' as TaskClarificationCategory,
      categoryLabel: 'Other task detail',
      requestedAt: nowTime,
      status: 'pending' as TaskClarificationStatus,
    };

    const updatedClarification: TaskClarification = {
      ...prevClarification,
      status: 'resolved',
      customerResponse: responseText.trim(),
      customerResponseChoice: responseChoice,
      customerRespondedAt: nowTime,
      isLocalDraft: false,
    };

    const updatedTimeline = current.timeline.map((t) => ({ ...t, current: false }));
    updatedTimeline.push({
      stage: current.status,
      label: 'Clarification provided (Simulated)',
      time: nowTime,
      description: `Customer replied: "${responseText.trim()}". Updated in this demo session.`,
      completed: true,
      current: true,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      clarification: updatedClarification,
      clarificationStatus: 'resolved',
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    // Dispatches
    UpdatesRegistry.notifyRunner({
      title: 'Customer answered clarification',
      message: `Task ${current.id}: Customer response updated in this demo session. You can safely proceed with errand.`,
      relatedTaskRef: current.id,
      priority: 'high',
    });

    UpdatesRegistry.notifyOps({
      category: 'tasks',
      title: 'Customer replied to clarification',
      message: `Task ${current.id}: "${responseText.trim()}" — updated in this demo session.`,
      relatedTaskRef: current.id,
    });

    try {
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: current.id } }));
    } catch {
      // ignore
    }

    return { task: updatedTask, clarification: updatedClarification };
  }

  public static resolveClarification(
    id: string,
    resolvedBy: 'Operations' | 'Runner' | 'System' = 'Operations',
    resolutionNote?: string,
    directToSupportTicket: boolean = false
  ): { task: CustomerTrackingTask; clarification: TaskClarification; ticketId?: string } | null {
    const tasks = this.getStoredTasks();
    const index = tasks.findIndex((t) => t.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = tasks[index];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    let ticketId: string | undefined = undefined;
    if (directToSupportTicket) {
      ticketId = `SUP-MW-${Math.floor(450 + Math.random() * 500)}`;
      SupportRegistry.addSupportItem({
        id: ticketId,
        title: `Clarification escalation: ${current.clarification?.categoryLabel || 'Task detail'}`,
        category: 'Task Details',
        description: `Clarification escalated by ${resolvedBy}. Runner question: "${current.clarification?.categoryLabel || 'None'}". Note: "${current.clarification?.runnerNote || 'None'}". Operations review note: "${resolutionNote || 'Directed to operations review'}".`,
        priority: 'Medium',
        status: 'In review',
        relatedTaskRef: current.id,
        reportedAt: 'Just now',
        source: 'Operations',
        issueType: 'Clarification escalation',
        internalNotes: [`Escalated from clarification workflow for ${current.id}`],
      });
    }

    const prevClarification = current.clarification || {
      id: `CLR-${current.id}-${Date.now().toString().slice(-4)}`,
      taskId: current.id,
      category: 'other_detail' as TaskClarificationCategory,
      categoryLabel: 'Other task detail',
      requestedAt: nowTime,
      status: 'pending' as TaskClarificationStatus,
    };

    const updatedClarification: TaskClarification = {
      ...prevClarification,
      status: 'resolved',
      resolvedAt: nowTime,
      resolvedBy,
      resolutionNote: resolutionNote || 'Marked resolved.',
      ticketId,
    };

    const updatedTimeline = current.timeline.map((t) => ({ ...t, current: false }));
    updatedTimeline.push({
      stage: current.status,
      label: 'Clarification resolved (Simulated)',
      time: nowTime,
      description: resolutionNote || `Clarification was marked resolved by ${resolvedBy} in this demo session.`,
      completed: true,
      current: true,
    });

    const updatedTask: CustomerTrackingTask = {
      ...current,
      clarification: updatedClarification,
      clarificationStatus: 'resolved',
      timeline: updatedTimeline,
    };

    tasks[index] = updatedTask;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    } catch {
      // ignore
    }

    UpdatesRegistry.notifyCustomer({
      title: 'Clarification resolved',
      message: `Task ${current.id}: Clarification resolved (${resolutionNote || 'Updated in this demo session'}).`,
      relatedTaskRef: current.id,
    });

    UpdatesRegistry.notifyRunner({
      title: 'Clarification resolved',
      message: `Task ${current.id}: Clarification resolved (${resolutionNote || 'Updated in this demo session'}).`,
      relatedTaskRef: current.id,
    });

    UpdatesRegistry.notifyOps({
      category: 'tasks',
      title: 'Clarification marked resolved',
      message: `Task ${current.id} resolved by ${resolvedBy} in this demo session${ticketId ? ` (Escalated to ticket ${ticketId})` : ''}`,
      relatedTaskRef: current.id,
    });

    try {
      window.dispatchEvent(new CustomEvent('tuma_tracking_tasks_updated', { detail: { taskId: current.id } }));
    } catch {
      // ignore
    }

    return { task: updatedTask, clarification: updatedClarification, ticketId };
  }

  public static resetToDefaults(): void {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export { TrackingRegistry as CustomerTrackingRegistry };

