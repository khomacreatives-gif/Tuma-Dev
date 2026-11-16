import { OpsSupportItem, OpsSupportStatus, OpsSupportPriority } from '../types';
import { TrackingRegistry } from './demoTrackingTasks';

export const INITIAL_SUPPORT_ITEMS: OpsSupportItem[] = [
  {
    id: 'SUP-MW-401',
    title: 'Customer cannot reach runner via phone',
    category: 'Communication',
    description: 'Customer in Area 47 reported calling runner phone twice with no answer. Runner was riding to destination.',
    priority: 'Medium',
    status: 'In review',
    relatedTaskRef: 'TSK-ACT-881',
    reportedAt: '12 mins ago',
    source: 'Customer',
    issueType: 'Runner delayed',
    resolutionNote: 'Dispatcher verified runner was in transit. In-app automated alert pinged runner.'
  },
  {
    id: 'SUP-MW-402',
    title: 'Runner reports location landmark difficulty',
    category: 'Navigation',
    description: 'Runner in Area 18 requested gate description update for unnumbered residential compound.',
    priority: 'Low',
    status: 'Open',
    relatedTaskRef: 'TSK-ACT-882',
    reportedAt: '18 mins ago',
    source: 'Runner',
    issueType: 'I cannot find the pickup location'
  },
  {
    id: 'SUP-MW-403',
    title: 'Prescription item stock delay at counter',
    category: 'Merchant & Task Details',
    description: 'Old Town pharmacy counter is preparing final syrup packaging. Runner requested 10-minute wait approval.',
    priority: 'High',
    status: 'In review',
    relatedTaskRef: 'TSK-ACT-883',
    reportedAt: '25 mins ago',
    source: 'Runner',
    issueType: 'Customer details are unclear',
    resolutionNote: 'Customer informed and accepted slight schedule buffer.'
  },
  {
    id: 'SUP-MW-404',
    title: 'Customer requested task cancellation before dispatch',
    category: 'Cancellation',
    description: 'Customer in Kanengo cancelled due to store closure. Fare was released before runner departure.',
    priority: 'Low',
    status: 'Resolved',
    relatedTaskRef: 'TUMA-DEMO-1047',
    reportedAt: '2 hrs ago',
    source: 'Customer',
    issueType: 'Cancellation request',
    isCancellationRequest: true,
    cancellationReason: 'No longer needed',
    resolutionNote: 'Request marked cancelled. No cancellation fee assessed.'
  }
];

const SUPPORT_STORAGE_KEY = 'tuma_demo_ops_support_items';

export class SupportRegistry {
  private static getStoredItems(): OpsSupportItem[] {
    try {
      const stored = sessionStorage.getItem(SUPPORT_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore
    }
    return INITIAL_SUPPORT_ITEMS;
  }

  private static saveItems(items: OpsSupportItem[]): void {
    try {
      sessionStorage.setItem(SUPPORT_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore
    }
  }

  public static getAllItems(): OpsSupportItem[] {
    return this.getStoredItems();
  }

  public static getAllSupportItems(): OpsSupportItem[] {
    return this.getStoredItems();
  }


  public static addSupportItem(item: OpsSupportItem): void {
    const items = this.getStoredItems();
    const existingIndex = items.findIndex((i) => i.id.toUpperCase() === item.id.toUpperCase());
    let updated: OpsSupportItem[];
    if (existingIndex >= 0) {
      updated = [...items];
      updated[existingIndex] = item;
    } else {
      updated = [item, ...items];
    }
    this.saveItems(updated);
  }

  public static updateSupportStatus(
    id: string,
    status: OpsSupportStatus,
    resolutionNote?: string,
    internalNote?: string
  ): OpsSupportItem | null {
    const items = this.getStoredItems();
    const index = items.findIndex((i) => i.id.toUpperCase() === id.toUpperCase());
    if (index === -1) return null;

    const current = items[index];
    const notes = current.internalNotes ? [...current.internalNotes] : [];
    if (internalNote && internalNote.trim()) {
      notes.push(`[${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}] ${internalNote.trim()}`);
    }

    const updated: OpsSupportItem = {
      ...current,
      status,
      resolutionNote: resolutionNote !== undefined ? resolutionNote : current.resolutionNote,
      internalNotes: notes,
    };

    items[index] = updated;
    this.saveItems(items);
    return updated;
  }

  public static approveCancellation(
    supportItemId: string,
    relatedTaskRef?: string,
    resolutionNote?: string
  ): OpsSupportItem | null {
    const defaultNote = resolutionNote || 'Cancellation approved by operations team. Task marked as cancelled (Demo).';
    const updatedTicket = this.updateSupportStatus(supportItemId, 'Resolved', defaultNote);

    // If there is a related customer task reference, update the tracking registry
    if (relatedTaskRef) {
      TrackingRegistry.cancelTask(relatedTaskRef, defaultNote);
    }

    return updatedTicket;
  }

  public static keepTaskActive(
    supportItemId: string,
    relatedTaskRef?: string,
    internalNote?: string
  ): OpsSupportItem | null {
    const defaultNote = internalNote || 'Operations reviewed issue. Errand remains active in demo workflow.';
    const updatedTicket = this.updateSupportStatus(
      supportItemId, 
      'Resolved', 
      'Task kept active after dispatcher review.', 
      defaultNote
    );

    // If related task had a cancellation requested, revert or keep active
    if (relatedTaskRef) {
      TrackingRegistry.keepTaskActive(relatedTaskRef, defaultNote);
    }

    return updatedTicket;
  }

  public static resetToDefaults(): void {
    try {
      sessionStorage.removeItem(SUPPORT_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}
