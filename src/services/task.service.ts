/**
 * TUMA Task Management Service Architecture
 */
import { Task, TaskCategory, TaskUrgency, MalawiLocation, TaskItem, TumaTask, TaskCreationInput } from '../types';
import { PricingEngine } from './pricing.service';

export interface CreateTaskInput {
  title: string;
  category: TaskCategory;
  description: string;
  pickupLocation: MalawiLocation;
  dropoffLocation: MalawiLocation;
  urgency: TaskUrgency;
  items?: TaskItem[];
  itemBudgetEstimateMWK?: number;
  customerName: string;
  customerPhone: string;
  estimatedDistanceKm?: number;
}

export class TaskService {
  /**
   * Generates a 4-digit security PIN for errand handover verification
   */
  public static generateSecurityPin(): string {
    return Math.floor(1000 + Math.random() * 9000).toString();
  }

  /**
   * Factory for creating a standardized TUMA Task object
   */
  public static buildTask(input: CreateTaskInput): Task {
    const distanceKm = input.estimatedDistanceKm || 3.5;
    const pricing = PricingEngine.calculatePricing({
      distanceKm,
      urgency: input.urgency,
      itemBudgetEstimateMWK: input.itemBudgetEstimateMWK,
    });

    const now = new Date().toISOString();

    return {
      id: `TUMA-${Date.now().toString().slice(-6)}`,
      title: input.title,
      category: input.category,
      description: input.description,
      pickupLocation: input.pickupLocation,
      dropoffLocation: input.dropoffLocation,
      urgency: input.urgency,
      status: 'open',
      items: input.items || [],
      pricing,
      securityPin: this.generateSecurityPin(),
      customerId: 'cust-demo-01',
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      createdAt: now,
      milestones: [
        {
          id: 'ms-1',
          title: 'Task Created & Listed',
          description: 'Task received by TUMA dispatcher network in Malawi',
          status: 'completed',
          timestamp: 'Just now',
        },
        {
          id: 'ms-2',
          title: 'Runner Matching',
          description: 'Searching for vetted runners in proximity',
          status: 'active',
        },
        {
          id: 'ms-3',
          title: 'Pickup & Errand Execution',
          description: 'Runner purchasing goods or picking up documents',
          status: 'pending',
        },
        {
          id: 'ms-4',
          title: 'Recipient Handover & Security PIN',
          description: 'Customer verifies items and releases 4-digit security PIN',
          status: 'pending',
        },
      ],
    };
  }

  /**
   * Factory for creating a canonical TUMA Task domain object
   * Target format for Firestore: /tasks/{taskId}
   */
  public static buildCanonicalTask(input: TaskCreationInput): TumaTask {
    const now = new Date().toISOString();
    const shortRef = Math.floor(1000 + Math.random() * 9000).toString();
    const cityPrefix = (input.cityHub || 'LL').slice(0, 2).toUpperCase();
    const taskId = `TUMA-${cityPrefix}-${shortRef}`;

    const estimatedFareMWK = input.estimatedFareMWK ?? 5000;
    const fareBreakdown = input.fareBreakdown ?? {
      baseServiceFee: estimatedFareMWK,
      travelDistanceFee: 0,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: estimatedFareMWK,
      runnerEstimatedEarningsMWK: Math.round(estimatedFareMWK * 0.8),
      currency: 'MWK' as const,
    };

    return {
      id: taskId,
      referenceCode: `TUMA-${shortRef}`,
      customerId: input.customerId || '',
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      category: input.category,
      categoryTitle: input.categoryTitle || input.category,
      title: input.title,
      description: input.description,
      cityHub: input.cityHub,
      pickup: input.pickup,
      destination: input.destination,
      travelDistanceRange: input.travelDistanceRange,
      travelDistanceLabel: input.travelDistanceLabel || 'Short trip — 3 to 5 km',
      preferredTime: input.preferredTime,
      urgency: input.urgency,
      estimatedFareMWK,
      fareBreakdown,
      paymentPreference: input.paymentPreference,
      paymentStatus: 'pending',
      hasItemBudget: input.hasItemBudget,
      itemBudgetMWK: input.itemBudgetMWK,
      itemBudgetNote: input.itemBudgetNote,
      reconciliationStatus: input.hasItemBudget ? 'awaiting_runner_record' : 'not_required',
      status: 'request_received',
      statusLabel: 'Request received',
      timeline: [
        {
          stage: 'request_received',
          label: 'Request received',
          time: 'Just now',
          description: `Task logged in ${input.cityHub} dispatch queue`,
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
          description: `Runner en route to ${input.pickup.area}`,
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
      ],
      handoverStatus: 'awaiting_customer_review',
      handoverEvents: [
        {
          time: 'Just now',
          label: 'Task created',
          actor: 'Customer',
          detail: `Initial request created for ${input.pickup.area} to ${input.destination.area}`,
        },
      ],
      failedPinAttempts: 0,
      securityPinVerificationMode: 'demo_local',
      createdAt: now,
      updatedAt: now,
    };
  }
}
