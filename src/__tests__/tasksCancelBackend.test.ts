import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskCancelHandler } from '@netlify-functions/tasks-cancel.mjs';

describe('Server-Authoritative Operations Cancellation (/api/tasks-cancel)', () => {
  const opsUid = 'ops_admin_uid_100';
  const runnerUid = 'runner_uid_200';
  const taskId = 'task_cancel_100';

  let mockOpsDoc: Record<string, unknown> | null;
  let mockRunnerDoc: Record<string, unknown> | null;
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

    mockRunnerDoc = {
      uid: runnerUid,
      role: 'runner',
      fullName: 'Assigned Runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
      cityHub: 'Lilongwe',
      availability: 'busy',
      activeTaskId: taskId,
    };

    mockTaskDoc = {
      id: taskId,
      status: 'runner_assigned',
      cityHub: 'Lilongwe',
      assignedRunnerId: runnerUid,
      assignedRunnerName: 'Assigned Runner',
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
            if (ref.path === `users/${runnerUid}`) {
              return { exists: mockRunnerDoc !== null, data: () => mockRunnerDoc };
            }
            return { exists: false, data: () => undefined };
          }),
          update: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
            mockTransactionUpdates.push({ refPath: ref.path, data });
            if (ref.path === `tasks/${taskId}` && mockTaskDoc) {
              mockTaskDoc = { ...mockTaskDoc, ...data };
            }
            if (ref.path === `users/${runnerUid}` && mockRunnerDoc) {
              mockRunnerDoc = { ...mockRunnerDoc, ...data };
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
    return new Request('https://tumamw.com/api/tasks-cancel', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-ops-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('successfully cancels task and releases assigned runner atomically', async () => {
    const handler = createTaskCancelHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        category: 'customer_request',
        reason: 'Customer requested cancellation before pickup',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.status).toBe('cancelled');

    expect(mockTransactionUpdates).toHaveLength(2);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
    expect(mockTransactionUpdates[0].data.status).toBe('cancelled');

    expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
    expect(mockTransactionUpdates[1].data.activeTaskId).toBeNull();
    expect(mockTransactionUpdates[1].data.availability).toBe('available');
  });

  it('rejects financial_admin attempting cancellation', async () => {
    if (mockOpsDoc) mockOpsDoc.role = 'financial_admin';
    const handler = createTaskCancelHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        category: 'customer_request',
        reason: 'Customer requested cancellation',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('PERMISSION_DENIED');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects cancellation reason shorter than 5 characters', async () => {
    const handler = createTaskCancelHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        category: 'customer_request',
        reason: 'Bad',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INVALID_ARGUMENT');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects "other" category without mandatory note of at least 10 characters', async () => {
    const handler = createTaskCancelHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        category: 'other',
        reason: 'Other unclassified operational reason',
        note: 'Short',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INVALID_ARGUMENT');
    expect(data.message).toContain('10 characters');
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
