import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskReassignHandler } from '@netlify-functions/tasks-reassign.mjs';

describe('Server-Authoritative Operations Reassignment (/api/tasks-reassign)', () => {
  const opsUid = 'ops_admin_uid_100';
  const oldRunnerUid = 'runner_old_200';
  const newRunnerUid = 'runner_new_300';
  const taskId = 'task_reassign_100';

  let mockOpsDoc: Record<string, unknown> | null;
  let mockOldRunnerDoc: Record<string, unknown> | null;
  let mockNewRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetDb: () => unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTransactionUpdates = [];

    mockOpsDoc = {
      uid: opsUid,
      role: 'operations_admin',
      fullName: 'Ops Manager',
      accountStatus: 'active',
    };

    mockOldRunnerDoc = {
      uid: oldRunnerUid,
      role: 'runner',
      fullName: 'Old Runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
      cityHub: 'Lilongwe',
      availability: 'busy',
      activeTaskId: taskId,
    };

    mockNewRunnerDoc = {
      uid: newRunnerUid,
      role: 'runner',
      fullName: 'New Runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
      cityHub: 'Lilongwe',
      availability: 'available',
      activeTaskId: null,
    };

    mockTaskDoc = {
      id: taskId,
      status: 'runner_assigned',
      cityHub: 'Lilongwe',
      assignedRunnerId: oldRunnerUid,
      assignedRunnerName: 'Old Runner',
      timeline: [{ stage: 'request_received', completed: true }, { stage: 'runner_assigned', completed: true, current: true }],
    };

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({ path: `${col}/${id}` }),
      }),
      runTransaction: vi.fn(async (cb: (txn: unknown) => Promise<unknown>) => {
        const txn = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === `users/${opsUid}`) {
              return { exists: mockOpsDoc !== null, data: () => mockOpsDoc };
            }
            if (ref.path === `tasks/${taskId}`) {
              return { exists: mockTaskDoc !== null, data: () => mockTaskDoc };
            }
            if (ref.path === `users/${newRunnerUid}`) {
              return { exists: mockNewRunnerDoc !== null, data: () => mockNewRunnerDoc };
            }
            if (ref.path === `users/${oldRunnerUid}`) {
              return { exists: mockOldRunnerDoc !== null, data: () => mockOldRunnerDoc };
            }
            return { exists: false, data: () => undefined };
          }),
          update: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
            mockTransactionUpdates.push({ refPath: ref.path, data });
            if (ref.path === `tasks/${taskId}` && mockTaskDoc) {
              mockTaskDoc = { ...mockTaskDoc, ...data };
            }
            if (ref.path === `users/${newRunnerUid}` && mockNewRunnerDoc) {
              mockNewRunnerDoc = { ...mockNewRunnerDoc, ...data };
            }
            if (ref.path === `users/${oldRunnerUid}` && mockOldRunnerDoc) {
              mockOldRunnerDoc = { ...mockOldRunnerDoc, ...data };
            }
          }),
        };
        return await cb(txn);
      }),
    };

    mockGetDb = () => mockDb;

    mockVerifyToken.mockResolvedValue({
      uid: opsUid,
      email: 'ops@tumamw.com',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeRequest(body: Record<string, unknown> | null) {
    return new Request('https://tumamw.com/api/tasks-reassign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-ops-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('successfully reassigns task, releases old runner, and reserves new runner atomically', async () => {
    const handler = createTaskReassignHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        runnerUid: newRunnerUid,
        category: 'runner_unavailable',
        reason: 'Old runner experienced vehicle breakdown',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.assignedRunnerId).toBe(newRunnerUid);

    expect(mockTransactionUpdates).toHaveLength(3);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
    expect(mockTransactionUpdates[1].refPath).toBe(`users/${newRunnerUid}`);
    expect(mockTransactionUpdates[1].data.activeTaskId).toBe(taskId);
    expect(mockTransactionUpdates[1].data.availability).toBe('busy');

    expect(mockTransactionUpdates[2].refPath).toBe(`users/${oldRunnerUid}`);
    expect(mockTransactionUpdates[2].data.activeTaskId).toBeNull();
    expect(mockTransactionUpdates[2].data.availability).toBe('available');
  });

  it('rejects reassignment when new runner has an active task', async () => {
    if (mockNewRunnerDoc) mockNewRunnerDoc.activeTaskId = 'other_task_888';
    const handler = createTaskReassignHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        runnerUid: newRunnerUid,
        category: 'runner_unavailable',
        reason: 'Reassigning task',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toBe('ACTIVE_TASK_EXISTS');
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
