import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskHandoverVerifyHandler } from '@netlify-functions/tasks-handover-verify.mjs';

describe('Server-Authoritative Handover PIN Verification (/api/tasks-handover-verify)', () => {
  const runnerUid = 'runner_verify_uid_100';
  const taskId = 'task_verify_100';

  let mockRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockSecretDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetDb: () => unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTransactionUpdates = [];

    mockRunnerDoc = {
      uid: runnerUid,
      role: 'runner',
      fullName: 'Verified Runner',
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
      handoverStatus: 'awaiting_runner_pin',
      assignedRunnerId: runnerUid,
      failedPinAttempts: 0,
      securityPinHash: '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918',
      timeline: [{ stage: 'ready_for_handover', completed: true, current: true }],
      handoverEvents: [],
    };

    mockSecretDoc = {
      securityPin: '1234',
    };

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          path: `${col}/${id}`,
          collection: (subcol: string) => ({
            doc: (subid: string) => ({
              path: `${col}/${id}/${subcol}/${subid}`,
            }),
          }),
        }),
      }),
      runTransaction: vi.fn(async (cb: (txn: unknown) => Promise<unknown>) => {
        const txn = {
          get: vi.fn(async (ref: { path: string }) => {
            if (ref.path === `tasks/${taskId}`) {
              return { exists: mockTaskDoc !== null, data: () => mockTaskDoc };
            }
            if (ref.path === `tasks/${taskId}/secrets/handover`) {
              return { exists: mockSecretDoc !== null, data: () => mockSecretDoc };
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
      uid: runnerUid,
      email: 'runner@tumamw.com',
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeRequest(body: Record<string, unknown> | null) {
    return new Request('https://tumamw.com/api/tasks-handover-verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-runner-token',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('successfully verifies correct PIN, completes task, and releases assigned runner', async () => {
    const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
    if (mockTaskDoc) mockTaskDoc.securityPinHash = pinHash;

    const handler = createTaskHandoverVerifyHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, pin: '1234' }));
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

  it('increments failedPinAttempts on incorrect PIN without completing task or releasing runner', async () => {
    const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
    if (mockTaskDoc) mockTaskDoc.securityPinHash = pinHash;

    const handler = createTaskHandoverVerifyHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, pin: '9999' }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INCORRECT_PIN');

    const taskUpdate = mockTransactionUpdates.find((u) => u.refPath === `tasks/${taskId}`);
    expect(taskUpdate?.data.failedPinAttempts).toBe(1);
    expect(taskUpdate?.data.status).toBeUndefined();
    expect(mockTransactionUpdates.some((u) => u.refPath === `users/${runnerUid}`)).toBe(false);
  });

  it('locks handover to needs_ops_review on third incorrect PIN attempt', async () => {
    const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
    if (mockTaskDoc) {
      mockTaskDoc.securityPinHash = pinHash;
      mockTaskDoc.failedPinAttempts = 2;
    }

    const handler = createTaskHandoverVerifyHandler({
      verifyToken: mockVerifyToken,
      getDb: mockGetDb,
    });

    const res = await handler(makeRequest({ taskId, pin: '9999' }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('INCORRECT_PIN');
    expect(data.message).toContain('Errand locked for Ops review');

    const taskUpdate = mockTransactionUpdates.find((u) => u.refPath === `tasks/${taskId}`);
    expect(taskUpdate?.data.failedPinAttempts).toBe(3);
    expect(taskUpdate?.data.handoverStatus).toBe('needs_ops_review');
  });
});
