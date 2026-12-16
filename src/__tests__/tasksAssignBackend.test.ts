import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskAssignHandler } from '@netlify-functions/tasks-assign.mjs';

describe('Server-Authoritative Operations Assignment (/api/tasks-assign)', () => {
  const opsUid = 'ops_admin_uid_100';
  const runnerUid = 'runner_uid_200';
  const taskId = 'task_assign_100';

  let mockOpsDoc: Record<string, unknown> | null;
  let mockRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetAdminTransactionDb: () => unknown;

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
      fullName: 'Eligible Runner',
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
      status: 'request_received',
      cityHub: 'Lilongwe',
      assignedRunnerId: null,
      paymentPreference: 'mobile_money',
      paymentStatus: 'verified',
      timeline: [{ stage: 'request_received', completed: true }],
    };

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({ path: `${col}/${id}` }),
      }),
      runTransaction: vi.fn(async (cb: (txn: unknown) => Promise<unknown>) => {
        const txn = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === `users/${opsUid}`) {
              return {
                exists: mockOpsDoc !== null,
                data: () => (mockOpsDoc ? { ...mockOpsDoc } : undefined),
              };
            }
            if (ref.path === `tasks/${taskId}`) {
              return {
                exists: mockTaskDoc !== null,
                data: () => (mockTaskDoc ? { ...mockTaskDoc } : undefined),
              };
            }
            if (ref.path === `users/${runnerUid}`) {
              return {
                exists: mockRunnerDoc !== null,
                data: () => (mockRunnerDoc ? { ...mockRunnerDoc } : undefined),
              };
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

    mockGetAdminTransactionDb = () => mockDb;

    mockVerifyToken.mockResolvedValue({
      uid: opsUid,
      email: 'ops@tumamw.com',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeRequest(body: Record<string, unknown> | null) {
    return new Request('https://tumamw.com/api/tasks-assign', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-ops-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('successfully assigns task to eligible runner and updates runner activeTaskId and busy availability', async () => {
    const handler = createTaskAssignHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId, runnerUid, assignmentNote: 'Test dispatch' }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.assignedRunnerId).toBe(runnerUid);
    expect(data.task.status).toBe('runner_assigned');

    expect(mockTransactionUpdates).toHaveLength(2);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
    expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
    expect(mockTransactionUpdates[1].data.activeTaskId).toBe(taskId);
    expect(mockTransactionUpdates[1].data.availability).toBe('busy');
  });

  it('rejects financial_admin attempting operations assignment', async () => {
    if (mockOpsDoc) mockOpsDoc.role = 'financial_admin';
    const handler = createTaskAssignHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId, runnerUid }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('PERMISSION_DENIED');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects assignment for runner with existing active task', async () => {
    if (mockRunnerDoc) mockRunnerDoc.activeTaskId = 'other_task_999';
    const handler = createTaskAssignHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId, runnerUid }));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toBe('ACTIVE_TASK_EXISTS');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects assignment when runner cityHub does not match task cityHub', async () => {
    if (mockRunnerDoc) mockRunnerDoc.cityHub = 'Blantyre';
    const handler = createTaskAssignHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId, runnerUid }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('CITY_HUB_MISMATCH');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('repeating an exact successful assignment is a replay without duplicate writes', async () => {
    const handler = createTaskAssignHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const first = await handler(makeRequest({ taskId, runnerUid, assignmentNote: 'Test dispatch' }));
    expect(first.status).toBe(200);
    expect(mockTransactionUpdates).toHaveLength(2);

    mockTransactionUpdates = [];
    const second = await handler(makeRequest({ taskId, runnerUid, assignmentNote: 'Test dispatch' }));
    const data = await second.json();

    expect(second.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.replayed).toBe(true);
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
