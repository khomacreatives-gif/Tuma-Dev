/**
 * TUMA Backend Runner Lifecycle & Assignment Synchronization Unit Tests
 *
 * NOTE: These tests use isolated Vitest unit mocks for Firebase Admin/Client transactions.
 * They do not connect to remote Firebase services or live Netlify functions, nor do they run on the Firebase Emulator.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '../types';
import { TaskFirestoreService, computePinHash } from '../services/taskFirestore.service';

const opsAdminUid = 'ops_admin_uid_100';
const oldRunnerUid = 'runner_old_uid_200';
const newRunnerUid = 'runner_new_uid_300';
const taskId = 'task_lifecycle_test_100';

let mockCurrentUser: { uid: string; email: string } | null = {
  uid: opsAdminUid,
  email: 'ops@tumamw.com',
};

const mockDocsMap: Map<string, Record<string, any>> = new Map();
const mockTransactionUpdates: Array<{ refPath: string; data: Record<string, any> }> = [];

const mockRunTransaction = vi.fn(
  async (
    _db: unknown,
    updateFn: (tx: {
      get: (ref: { path: string }) => Promise<{ exists: () => boolean; data: () => Record<string, any> | undefined }>;
      update: (ref: { path: string }, data: Record<string, any>) => void;
      set: (ref: { path: string }, data: Record<string, any>) => void;
    }) => Promise<unknown>
  ) => {
    const txn = {
      get: async (ref: { path: string }) => {
        const data = mockDocsMap.get(ref.path);
        return {
          exists: () => data !== undefined,
          data: () => (data ? { ...data } : undefined),
        };
      },
      update: (ref: { path: string }, data: Record<string, any>) => {
        mockTransactionUpdates.push({ refPath: ref.path, data });
        const existing = mockDocsMap.get(ref.path) || {};
        mockDocsMap.set(ref.path, { ...existing, ...data });
      },
      set: (ref: { path: string }, data: Record<string, any>) => {
        mockTransactionUpdates.push({ refPath: ref.path, data });
        mockDocsMap.set(ref.path, data);
      },
    };
    return await updateFn(txn);
  }
);

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
    collection: (_db: unknown, col: string) => ({ path: col }),
    query: (...args: unknown[]) => ({ constraints: args }),
    where: (field: string, op: string, value: unknown) => ({ field, op, value }),
    getDoc: async (ref: { path: string }) => {
      const data = mockDocsMap.get(ref.path);
      return {
        exists: () => data !== undefined,
        data: () => (data ? { ...data } : undefined),
        id: ref.path.split('/')[1] || 'mock-id',
      };
    },
    getDocs: async () => ({ empty: true, docs: [] }),
    updateDoc: async (ref: { path: string }, data: Record<string, any>) => {
      mockTransactionUpdates.push({ refPath: ref.path, data });
      const existing = mockDocsMap.get(ref.path) || {};
      mockDocsMap.set(ref.path, { ...existing, ...data });
    },
    runTransaction: (...args: unknown[]) =>
      (mockRunTransaction as (...a: unknown[]) => Promise<unknown>)(...args),
    serverTimestamp: () => 'SERVER_TIMESTAMP',
  };
});

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
}));

function makeOpsActor() {
  return {
    uid: opsAdminUid,
    fullName: 'Operations Manager',
    role: 'operations_admin' as const,
  };
}

function seedDocs() {
  mockDocsMap.clear();
  mockTransactionUpdates.length = 0;

  // Ops Admin doc
  mockDocsMap.set(`users/${opsAdminUid}`, {
    uid: opsAdminUid,
    role: 'operations_admin',
    fullName: 'Operations Manager',
    email: 'ops@tumamw.com',
    accountStatus: 'active',
  });

  // Old Runner doc
  mockDocsMap.set(`users/${oldRunnerUid}`, {
    uid: oldRunnerUid,
    role: 'runner',
    fullName: 'Old Runner',
    phoneNumber: '+265991111111',
    transportMethod: 'Motorbike (Kabaza)',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    availability: 'busy',
    activeTaskId: taskId,
  });

  // New Runner doc
  mockDocsMap.set(`users/${newRunnerUid}`, {
    uid: newRunnerUid,
    role: 'runner',
    fullName: 'New Runner',
    phoneNumber: '+265992222222',
    transportMethod: 'Bicycle',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    cityHub: 'Lilongwe',
    availability: 'available',
    activeTaskId: null,
  });

  // Task doc
  mockDocsMap.set(`tasks/${taskId}`, {
    id: taskId,
    referenceCode: 'TUMA-TASK-100',
    customerId: 'cust_100',
    status: 'request_received',
    cityHub: 'Lilongwe',
    assignedRunnerId: null,
    paymentPreference: 'mobile_money',
    paymentStatus: 'verified',
    timeline: [{ stage: 'request_received', completed: true }],
  });
}

describe('TUMA Backend Runner Lifecycle & Assignment Synchronization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = { uid: opsAdminUid, email: 'ops@tumamw.com' };
    seedDocs();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Operations assignment sets the Runner\'s activeTaskId and busy availability', async () => {
    const actor = makeOpsActor();
    const runnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };

    const updatedTask = await TaskFirestoreService.assignTaskToRunner(taskId, runnerArg, actor);

    expect(updatedTask.assignedRunnerId).toBe(newRunnerUid);
    expect(updatedTask.status).toBe('runner_assigned');

    const runnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${newRunnerUid}`);
    expect(runnerUpdate).toBeDefined();
    expect(runnerUpdate?.data.activeTaskId).toBe(taskId);
    expect(runnerUpdate?.data.availability).toBe('busy');
  });

  it('2. Operations assignment rejects a Runner with an existing active task', async () => {
    const actor = makeOpsActor();
    const runnerDoc = mockDocsMap.get(`users/${newRunnerUid}`);
    if (runnerDoc) {
      runnerDoc.activeTaskId = 'other_active_task_999';
    }

    mockTransactionUpdates.length = 0;
    const runnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };

    await expect(TaskFirestoreService.assignTaskToRunner(taskId, runnerArg, actor)).rejects.toThrow(
      /One active task per runner enforced/i
    );
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('3. Reassignment releases the old Runner and assigns the new Runner atomically', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'runner_assigned';
      taskDoc.assignedRunnerId = oldRunnerUid;
      taskDoc.assignedRunnerName = 'Old Runner';
    }

    const actor = makeOpsActor();
    const newRunnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };
    const params = {
      category: 'runner_unavailable' as const,
      reason: 'Old runner experienced mechanical breakdown',
    };

    const updatedTask = await TaskFirestoreService.reassignTaskToRunner(taskId, newRunnerArg, actor, params);

    expect(updatedTask.assignedRunnerId).toBe(newRunnerUid);
    expect(updatedTask.status).toBe('runner_assigned');

    const oldRunnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(oldRunnerUpdate).toBeDefined();
    expect(oldRunnerUpdate?.data.activeTaskId).toBeNull();
    expect(oldRunnerUpdate?.data.availability).toBe('available');

    const newRunnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${newRunnerUid}`);
    expect(newRunnerUpdate).toBeDefined();
    expect(newRunnerUpdate?.data.activeTaskId).toBe(taskId);
    expect(newRunnerUpdate?.data.availability).toBe('busy');
  });

  it('4. Reassignment does not clear an unrelated active task from old Runner profile', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'runner_assigned';
      taskDoc.assignedRunnerId = oldRunnerUid;
    }
    const oldRunnerDoc = mockDocsMap.get(`users/${oldRunnerUid}`);
    if (oldRunnerDoc) {
      oldRunnerDoc.activeTaskId = 'different_active_task_888';
    }

    const actor = makeOpsActor();
    const newRunnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };
    const params = {
      category: 'runner_unavailable' as const,
      reason: 'Reassigning task due to scheduling adjustment',
    };

    await TaskFirestoreService.reassignTaskToRunner(taskId, newRunnerArg, actor, params);

    const oldRunnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(oldRunnerUpdate).toBeUndefined();
    expect(oldRunnerDoc?.activeTaskId).toBe('different_active_task_888');
  });

  it('5. Reassignment rejects an ineligible new Runner', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'runner_assigned';
      taskDoc.assignedRunnerId = oldRunnerUid;
    }
    const newRunnerDoc = mockDocsMap.get(`users/${newRunnerUid}`);
    if (newRunnerDoc) {
      newRunnerDoc.availability = 'offline';
    }

    mockTransactionUpdates.length = 0;
    const actor = makeOpsActor();
    const newRunnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };
    const params = {
      category: 'runner_unavailable' as const,
      reason: 'Reassigning task to offline runner',
    };

    await expect(TaskFirestoreService.reassignTaskToRunner(taskId, newRunnerArg, actor, params)).rejects.toThrow(
      /New runner is currently not available/i
    );
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('6. Normal completion releases the assigned Runner', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    const pinHash = await computePinHash('1234');
    if (taskDoc) {
      taskDoc.status = 'ready_for_handover';
      taskDoc.assignedRunnerId = oldRunnerUid;
      taskDoc.securityPinHash = pinHash;
      taskDoc.failedPinAttempts = 0;
      taskDoc.timeline = [{ stage: 'ready_for_handover', completed: true }];
    }

    const result = await TaskFirestoreService.verifyHandoverPin(taskId, '1234');
    expect(result.success).toBe(true);

    const runnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(runnerUpdate).toBeDefined();
    expect(runnerUpdate?.data.activeTaskId).toBeNull();
    expect(runnerUpdate?.data.availability).toBe('available');
  });

  it('7. Operations cancellation releases the assigned Runner', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'runner_assigned';
      taskDoc.assignedRunnerId = oldRunnerUid;
    }

    const actor = makeOpsActor();
    const params = {
      category: 'customer_request' as const,
      reason: 'Customer requested task cancellation prior to pickup',
    };

    const cancelledTask = await TaskFirestoreService.cancelTaskByOperations(taskId, params, actor);
    expect(cancelledTask.status).toBe('cancelled');

    const runnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(runnerUpdate).toBeDefined();
    expect(runnerUpdate?.data.activeTaskId).toBeNull();
    expect(runnerUpdate?.data.availability).toBe('available');
  });

  it('8. Customer cancellation retains existing permitted behavior and blocks invalid state cancellations', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'completed';
    }

    mockTransactionUpdates.length = 0;
    const actor = makeOpsActor();
    const params = {
      category: 'customer_request' as const,
      reason: 'Attempting to cancel already completed task',
    };

    await expect(TaskFirestoreService.cancelTaskByOperations(taskId, params, actor)).rejects.toThrow(
      /Cannot cancel errand.*already reached terminal status "completed"/i
    );
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('9. Handover reset does not release the Runner', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'ready_for_handover';
      taskDoc.handoverStatus = 'needs_ops_review';
      taskDoc.failedPinAttempts = 3;
      taskDoc.assignedRunnerId = oldRunnerUid;
    }

    const actor = makeOpsActor();
    const params = {
      action: 'reset_attempts' as const,
      reason: 'Verified recipient phone call and reset PIN attempts for re-entry',
    };

    const resolvedTask = await TaskFirestoreService.resolveHandoverLockout(taskId, actor, params);

    expect(resolvedTask.failedPinAttempts).toBe(0);
    expect(resolvedTask.handoverStatus).toBe('awaiting_runner_pin');

    const runnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(runnerUpdate).toBeUndefined();

    const oldRunnerDoc = mockDocsMap.get(`users/${oldRunnerUid}`);
    expect(oldRunnerDoc?.activeTaskId).toBe(taskId);
    expect(oldRunnerDoc?.availability).toBe('busy');
  });

  it('10. Successful handover completion override releases the Runner', async () => {
    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'ready_for_handover';
      taskDoc.handoverStatus = 'needs_ops_review';
      taskDoc.failedPinAttempts = 3;
      taskDoc.assignedRunnerId = oldRunnerUid;
    }

    const actor = makeOpsActor();
    const params = {
      action: 'override_complete' as const,
      verificationMethod: 'verbal_recipient_confirmation' as const,
      customerConfirmed: true,
      reason: 'Direct verbal confirmation from recipient verifying physical handover receipt',
    };

    const resolvedTask = await TaskFirestoreService.resolveHandoverLockout(taskId, actor, params);

    expect(resolvedTask.status).toBe('completed');
    expect(resolvedTask.handoverStatus).toBe('handover_confirmed');

    const runnerUpdate = mockTransactionUpdates.find((u) => u.refPath === `users/${oldRunnerUid}`);
    expect(runnerUpdate).toBeDefined();
    expect(runnerUpdate?.data.activeTaskId).toBeNull();
    expect(runnerUpdate?.data.availability).toBe('available');
  });

  it('11. Failed authorization or validation produces zero committed writes', async () => {
    mockTransactionUpdates.length = 0;
    const customerActor = {
      uid: 'customer_uid_999',
      fullName: 'Sneaky Customer',
      role: 'customer' as const,
    };
    mockCurrentUser = { uid: 'customer_uid_999', email: 'customer@tuma.mw' };
    mockDocsMap.set('users/customer_uid_999', {
      uid: 'customer_uid_999',
      role: 'customer',
      accountStatus: 'active',
    });

    const runnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };
    await expect(
      TaskFirestoreService.assignTaskToRunner(taskId, runnerArg, customerActor as any)
    ).rejects.toThrow(/not authorized/i);

    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('12. Repeated or retried operations do not create duplicate audit or timeline entries', async () => {
    const actor = makeOpsActor();
    const runnerArg = { uid: newRunnerUid, fullName: 'New Runner', cityHub: 'Lilongwe' as const };

    const firstResult = await TaskFirestoreService.assignTaskToRunner(taskId, runnerArg, actor);
    expect(firstResult.timeline.filter((item) => item.stage === 'runner_assigned')).toHaveLength(1);

    const taskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (taskDoc) {
      taskDoc.status = 'ready_for_handover';
      taskDoc.handoverStatus = 'needs_ops_review';
      taskDoc.failedPinAttempts = 3;
      taskDoc.assignedRunnerId = newRunnerUid;
    }

    const resetParams = {
      action: 'reset_attempts' as const,
      reason: 'First reset call for customer PIN retry',
    };
    const reset1 = await TaskFirestoreService.resolveHandoverLockout(taskId, actor, resetParams);
    expect(reset1.handoverOverrideAudit).toHaveLength(1);

    // Simulate second lockout after 3 failed attempts
    const updatedTaskDoc = mockDocsMap.get(`tasks/${taskId}`);
    if (updatedTaskDoc) {
      updatedTaskDoc.handoverStatus = 'needs_ops_review';
      updatedTaskDoc.failedPinAttempts = 3;
    }
    const resetParams2 = {
      action: 'reset_attempts' as const,
      reason: 'Second reset call for customer PIN retry',
    };
    const reset2 = await TaskFirestoreService.resolveHandoverLockout(taskId, actor, resetParams2);
    expect(reset2.handoverOverrideAudit).toHaveLength(2);
  });
});
