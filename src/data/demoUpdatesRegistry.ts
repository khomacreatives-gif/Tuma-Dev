import { DemoUpdate, DemoUpdateRole, DemoUpdateCategory } from '../types';

export const UPDATES_DISCLAIMER_TEXT = 
  'Updates shown here are simulated for the TUMA prototype. Real notification channels will be introduced before launch.';

export const INITIAL_DEMO_UPDATES: DemoUpdate[] = [
  // Customer Updates
  {
    id: 'UPD-CUST-101',
    role: 'customer',
    category: 'tasks',
    title: 'Runner heading to pickup',
    message: 'Your runner is heading to the pickup location at Area 3 Market.',
    relatedTaskRef: 'TUMA-DEMO-1042',
    timestamp: '15 mins ago',
    createdAt: Date.now() - 15 * 60 * 1000,
    read: false,
    priority: 'normal',
    actionTab: 'tracking',
    metadata: {
      city: 'Lilongwe',
      area: 'Area 3 Market',
      statusLabel: 'Runner en route'
    }
  },
  {
    id: 'UPD-CUST-102',
    role: 'customer',
    category: 'tasks',
    title: 'A TUMA runner has been assigned',
    message: 'A verified TUMA runner has accepted your errand and completed route briefing.',
    relatedTaskRef: 'TUMA-DEMO-1042',
    timestamp: '25 mins ago',
    createdAt: Date.now() - 25 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'tracking',
    metadata: {
      city: 'Lilongwe',
      area: 'Area 47 Sector 3',
      statusLabel: 'Runner assigned'
    }
  },
  {
    id: 'UPD-CUST-103',
    role: 'customer',
    category: 'requests',
    title: 'Your request has been received',
    message: 'Your grocery market request was confirmed in the Lilongwe network with estimated fare MWK 6,000.',
    relatedTaskRef: 'TUMA-DEMO-1042',
    timestamp: '35 mins ago',
    createdAt: Date.now() - 35 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'tracking'
  },
  {
    id: 'UPD-CUST-104',
    role: 'customer',
    category: 'tasks',
    title: 'Your task has been completed',
    message: 'Your food delivery errand in Area 43 was marked completed and security handover PIN verified.',
    relatedTaskRef: 'TUMA-DEMO-1046',
    timestamp: '2 hrs ago',
    createdAt: Date.now() - 2 * 60 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'tracking'
  },
  {
    id: 'UPD-CUST-105',
    role: 'customer',
    category: 'support',
    title: 'A cancellation request was resolved',
    message: 'Your cancellation request was reviewed by TUMA Operations. No cancellation fees were charged.',
    relatedTaskRef: 'TUMA-DEMO-1047',
    timestamp: '3 hrs ago',
    createdAt: Date.now() - 3 * 60 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'tracking'
  },

  // Runner Updates
  {
    id: 'UPD-RUN-201',
    role: 'runner',
    category: 'tasks',
    title: 'A task matching your preferences is available',
    message: 'Grocery shopping from Area 3 Market to Area 47 Sector 3 (Estimated earnings: MWK 4,000).',
    relatedTaskRef: 'TASK-LL-001',
    timestamp: '8 mins ago',
    createdAt: Date.now() - 8 * 60 * 1000,
    read: false,
    priority: 'high',
    actionTab: 'available',
    metadata: {
      city: 'Lilongwe',
      area: 'Area 3 Market',
      fareMWK: 4000
    }
  },
  {
    id: 'UPD-RUN-202',
    role: 'runner',
    category: 'tasks',
    title: 'Express parcel delivery available',
    message: 'Sealed document delivery from City Centre to Area 18 (Estimated earnings: MWK 4,800).',
    relatedTaskRef: 'TASK-LL-002',
    timestamp: '20 mins ago',
    createdAt: Date.now() - 20 * 60 * 1000,
    read: false,
    priority: 'normal',
    actionTab: 'available',
    metadata: {
      city: 'Lilongwe',
      area: 'City Centre',
      fareMWK: 4800
    }
  },
  {
    id: 'UPD-RUN-203',
    role: 'runner',
    category: 'support',
    title: 'TUMA Operations has resolved your reported issue',
    message: 'Dispatcher clarified gate compound directions for the Area 18 delivery errand.',
    relatedTaskRef: 'SUP-MW-402',
    timestamp: '45 mins ago',
    createdAt: Date.now() - 45 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'support'
  },
  {
    id: 'UPD-RUN-204',
    role: 'runner',
    category: 'runners',
    title: 'Your availability preferences were saved',
    message: 'Working status: Available. City: Lilongwe. Max range: Up to 10 km. Ready for task assignments.',
    timestamp: 'Today, 08:00 AM',
    createdAt: Date.now() - 4 * 60 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'preferences'
  },

  // Operations Updates
  {
    id: 'UPD-OPS-301',
    role: 'ops',
    category: 'requests',
    title: 'New customer request received',
    message: 'Customer submitted grocery errand from Area 3 Market to Area 47 Sector 3 (MWK 6,000 fare).',
    relatedTaskRef: 'TUMA-DEMO-1042',
    timestamp: '5 mins ago',
    createdAt: Date.now() - 5 * 60 * 1000,
    read: false,
    priority: 'normal',
    actionTab: 'requests',
    metadata: {
      city: 'Lilongwe',
      area: 'Area 3 Market',
      fareMWK: 6000
    }
  },
  {
    id: 'UPD-OPS-302',
    role: 'ops',
    category: 'support',
    title: 'Customer support request in queue',
    message: 'Customer requested runner transit verification for task TSK-ACT-881.',
    relatedTaskRef: 'SUP-MW-401',
    timestamp: '12 mins ago',
    createdAt: Date.now() - 12 * 60 * 1000,
    read: false,
    priority: 'high',
    actionTab: 'support'
  },
  {
    id: 'UPD-OPS-303',
    role: 'ops',
    category: 'runners',
    title: 'New runner application submitted',
    message: 'New application received from Kondwani Phiri (Lilongwe, Motorbike, NRB ID verified).',
    relatedTaskRef: 'APP-2026-081',
    timestamp: '14 mins ago',
    createdAt: Date.now() - 14 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'applications'
  },
  {
    id: 'UPD-OPS-304',
    role: 'ops',
    category: 'support',
    title: 'Runner reported landmark issue',
    message: 'Runner reported difficulty locating unnumbered gate compound in Area 18.',
    relatedTaskRef: 'SUP-MW-402',
    timestamp: '18 mins ago',
    createdAt: Date.now() - 18 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'support'
  },
  {
    id: 'UPD-OPS-305',
    role: 'ops',
    category: 'tasks',
    title: 'Errand completed with PIN verification',
    message: 'Food delivery in Area 43 was completed and verified with handover security PIN.',
    relatedTaskRef: 'TUMA-DEMO-1046',
    timestamp: '2 hrs ago',
    createdAt: Date.now() - 2 * 60 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'active_tasks'
  },
  {
    id: 'UPD-OPS-306',
    role: 'ops',
    category: 'pilot',
    title: 'Pilot launch parameters active',
    message: 'Pilot launch status: Open in Lilongwe across 4 active service hubs. Capacity: Normal.',
    timestamp: 'Today, 07:30 AM',
    createdAt: Date.now() - 5 * 60 * 60 * 1000,
    read: true,
    priority: 'normal',
    actionTab: 'pilot'
  }
];

const UPDATES_STORAGE_KEY = 'tuma_demo_in_app_updates_v1';

type UpdatesSubscriber = (updates: DemoUpdate[]) => void;

export class UpdatesRegistry {
  private static subscribers: Set<UpdatesSubscriber> = new Set();

  private static getStoredUpdates(): DemoUpdate[] {
    try {
      const stored = sessionStorage.getItem(UPDATES_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore
    }
    return INITIAL_DEMO_UPDATES;
  }

  private static saveUpdates(updates: DemoUpdate[]): void {
    try {
      sessionStorage.setItem(UPDATES_STORAGE_KEY, JSON.stringify(updates));
    } catch {
      // ignore
    }
    this.notifySubscribers(updates);
  }

  private static notifySubscribers(updates: DemoUpdate[]): void {
    this.subscribers.forEach((sub) => {
      try {
        sub(updates);
      } catch {
        // ignore subscriber errors
      }
    });
  }

  public static subscribe(callback: UpdatesSubscriber): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  public static getAllUpdates(): DemoUpdate[] {
    return this.getStoredUpdates();
  }

  public static getUpdatesByRole(role: DemoUpdateRole): DemoUpdate[] {
    const all = this.getStoredUpdates();
    return all.filter((u) => u.role === role);
  }

  public static getUnreadCount(role: DemoUpdateRole): number {
    const roleUpdates = this.getUpdatesByRole(role);
    return roleUpdates.filter((u) => !u.read).length;
  }

  public static addUpdate(update: Omit<DemoUpdate, 'id' | 'createdAt'>): DemoUpdate {
    const updates = this.getStoredUpdates();
    const newId = `UPD-${update.role.toUpperCase()}-${Date.now().toString().slice(-4)}${Math.floor(Math.random() * 100)}`;
    const newItem: DemoUpdate = {
      ...update,
      id: newId,
      createdAt: Date.now(),
      timestamp: 'Just now',
    };

    const updated = [newItem, ...updates];
    this.saveUpdates(updated);
    return newItem;
  }

  public static markAsRead(id: string): void {
    const updates = this.getStoredUpdates();
    const index = updates.findIndex((u) => u.id === id);
    if (index === -1) return;

    const updated = [...updates];
    updated[index] = {
      ...updated[index],
      read: true,
    };
    this.saveUpdates(updated);
  }

  public static markAllAsRead(role: DemoUpdateRole): void {
    const updates = this.getStoredUpdates();
    const updated = updates.map((u) => (u.role === role ? { ...u, read: true } : u));
    this.saveUpdates(updated);
  }

  public static clearRoleUpdates(role: DemoUpdateRole): void {
    const updates = this.getStoredUpdates();
    // Keep other roles intact, clear only this role's notifications
    const updated = updates.filter((u) => u.role !== role);
    this.saveUpdates(updated);
  }

  public static resetToDefaults(): void {
    try {
      sessionStorage.removeItem(UPDATES_STORAGE_KEY);
    } catch {
      // ignore
    }
    this.notifySubscribers(INITIAL_DEMO_UPDATES);
  }

  // Convenient Dispatch Helpers
  public static notifyCustomer(params: {
    title: string;
    message: string;
    category?: DemoUpdateCategory;
    relatedTaskRef?: string;
    priority?: 'normal' | 'high' | 'urgent';
    metadata?: DemoUpdate['metadata'];
  }): DemoUpdate {
    return this.addUpdate({
      role: 'customer',
      category: params.category || 'tasks',
      title: params.title,
      message: params.message,
      relatedTaskRef: params.relatedTaskRef,
      timestamp: 'Just now',
      read: false,
      priority: params.priority || 'normal',
      actionTab: 'tracking',
      metadata: params.metadata,
    });
  }

  public static notifyRunner(params: {
    title: string;
    message: string;
    category?: DemoUpdateCategory;
    relatedTaskRef?: string;
    priority?: 'normal' | 'high' | 'urgent';
    actionTab?: string;
    metadata?: DemoUpdate['metadata'];
  }): DemoUpdate {
    return this.addUpdate({
      role: 'runner',
      category: params.category || 'tasks',
      title: params.title,
      message: params.message,
      relatedTaskRef: params.relatedTaskRef,
      timestamp: 'Just now',
      read: false,
      priority: params.priority || 'normal',
      actionTab: params.actionTab || 'available',
      metadata: params.metadata,
    });
  }

  public static notifyOps(params: {
    title: string;
    message: string;
    category: DemoUpdateCategory;
    relatedTaskRef?: string;
    priority?: 'normal' | 'high' | 'urgent';
    actionTab?: string;
    metadata?: DemoUpdate['metadata'];
  }): DemoUpdate {
    return this.addUpdate({
      role: 'ops',
      category: params.category,
      title: params.title,
      message: params.message,
      relatedTaskRef: params.relatedTaskRef,
      timestamp: 'Just now',
      read: false,
      priority: params.priority || 'normal',
      actionTab: params.actionTab || 'overview',
      metadata: params.metadata,
    });
  }
}
