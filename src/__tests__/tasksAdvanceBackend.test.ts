import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskAdvanceHandler } from '@netlify-functions/tasks-advance.mjs';

describe('Server-Authoritative Task Status Advancement (/api/tasks-advance)', () => {
  const runnerUid = 'runner_advance_uid_100';
  const taskId = 'task_advance_100';

  let mockRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetDb: () => unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTransactionUpdates = [];

    mockRunnerDoc = {
      uid: runnerUid,
      role: 'runner',
      fullName: 'Advanced Runner',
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
      assignedRunnerId: runnerUid,
      cityHub: 'Lilongwe',
      timeline: [
        { stage: 'request_received', completed: true },
        { stage: 'runner_assigned', completed: true, current: true },
      ],
    };

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({ path: `${col}/${id}` }),
      }),
      runTransaction: vi.fn(async (cb: (txn: unknown) => Promise<unknown>) => {
        const txn = {
          get: vi.fn(async (ref: { path: string }) => {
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
          }),
        };
        return await cb(txn);
      }),
    };

    mockGetDb = () => mockDb;

    mockVerifyToken.mockResolvedValue({
      uid: runnerUid,
      email: 'runner@tumamw.com',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeRequest(body: Record<string, unknown> | null) {
    return new Request('https://tumamw.com/api/tasks-advance', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('successfully advances task status from runner_assigned to heading_to_pickup', async () => {
    const handler = createTaskAdvanceHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, nextStatus: 'heading_to_pickup' }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.status).toBe('heading_to_pickup');
    expect(mockTransactionUpdates).toHaveLength(1);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
  });

  it('rejects attempt to complete task via tasks-advance (must use handover PIN verification)', async () => {
    if (mockTaskDoc) mockTaskDoc.status = 'ready_for_handover';
    const handler = createTaskAdvanceHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, nextStatus: 'completed' }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INVALID_STATUS_TRANSITION');
    expect(data.message).toContain('handover PIN verification');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects unassigned runner attempting to advance task', async () => {
    if (mockTaskDoc) mockTaskDoc.assignedRunnerId = 'other_runner_999';
    const handler = createTaskAdvanceHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, nextStatus: 'heading_to_pickup' }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe('FORBIDDEN');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('rejects invalid state transition', async () => {
    if (mockTaskDoc) mockTaskDoc.status = 'runner_assigned';
    const handler = createTaskAdvanceHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, nextStatus: 'in_progress' }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INVALID_STATUS_TRANSITION');
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
