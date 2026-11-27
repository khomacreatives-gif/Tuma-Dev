import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskLockoutResolveHandler } from '@netlify-functions/tasks-lockout-resolve.mjs';

describe('Server-Authoritative Operations Handover Lockout Resolution (/api/tasks-lockout-resolve)', () => {
  const opsUid = 'ops_admin_uid_100';
  const runnerUid = 'runner_uid_200';
  const taskId = 'task_lockout_100';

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
      fullName: 'Locked Runner',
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
      status: 'ready_for_handover',
      handoverStatus: 'needs_ops_review',
      failedPinAttempts: 3,
      assignedRunnerId: runnerUid,
      assignedRunnerName: 'Locked Runner',
      timeline: [{ stage: 'ready_for_handover', completed: true, current: true }],
      handoverEvents: [],
      handoverOverrideAudit: [],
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
    return new Request('https://tumamw.com/api/tasks-lockout-resolve', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-ops-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('resets attempts successfully without releasing runner or clearing active task', async () => {
    const handler = createTaskLockoutResolveHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        action: 'reset_attempts',
        reason: 'Verified recipient phone call and reset PIN attempts',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);

    const taskUpdate = mockTransactionUpdates.find((u) => u.refPath === `tasks/${taskId}`);
    expect(taskUpdate?.data.failedPinAttempts).toBe(0);
    expect(taskUpdate?.data.handoverStatus).toBe('awaiting_runner_pin');

    // Runner assignment must remain intact
    expect(mockTransactionUpdates.some((u) => u.refPath === `users/${runnerUid}`)).toBe(false);
  });

  it('completes task via override_complete and releases assigned runner atomically', async () => {
    const handler = createTaskLockoutResolveHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        action: 'override_complete',
        verificationMethod: 'verbal_recipient_confirmation',
        customerConfirmed: true,
        reason: 'Customer confirmed physical drop-off verbally over phone',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);

    expect(mockTransactionUpdates).toHaveLength(2);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
    expect(mockTransactionUpdates[0].data.status).toBe('completed');

    expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
    expect(mockTransactionUpdates[1].data.activeTaskId).toBeNull();
    expect(mockTransactionUpdates[1].data.availability).toBe('available');
  });

  it('rejects financial_admin attempting lockout resolution', async () => {
    if (mockOpsDoc) mockOpsDoc.role = 'financial_admin';
    const handler = createTaskLockoutResolveHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(
      makeRequest({
        taskId,
        action: 'reset_attempts',
        reason: 'Reset attempts request',
      })
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('PERMISSION_DENIED');
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
