import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTaskHandoverVerifyHandler } from '@netlify-functions/tasks-handover-verify.mjs';

describe('Server-Authoritative Handover PIN Verification (/api/tasks-handover-verify)', () => {
  const runnerUid = 'runner_verify_uid_100';
  const taskId = 'task_verify_100';

  let mockRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockSecretDoc: Record<string, unknown> | null;
  let mockVerificationDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetDb: () => unknown;
  let mockGetAdminTransactionDb: () => unknown;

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
      timeline: [{ stage: 'ready_for_handover', completed: true, current: true }],
      handoverEvents: [],
    };

    mockSecretDoc = {
      securityPin: '1234',
    };
    mockVerificationDoc = {
      taskId,
      securityPinHash: '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',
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
            if (ref.path === `tasks/${taskId}/secrets/handover_verification`) {
              return { exists: mockVerificationDoc !== null, data: () => mockVerificationDoc };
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

    // Mock Admin SDK transaction (used for genuine serializable isolation)
    const mockAdminDb = {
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
            if (ref.path === `tasks/${taskId}/secrets/handover_verification`) {
              return { exists: mockVerificationDoc !== null, data: () => mockVerificationDoc };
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
    mockGetAdminTransactionDb = () => mockAdminDb;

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

  describe('Strict handover lifecycle enforcement', () => {
    it('successfully verifies correct PIN when task status is ready_for_handover', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.replayed).toBe(false);
      expect(data.securityPinHash).toBeUndefined();

      expect(mockTransactionUpdates).toHaveLength(2);
      expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
      expect(mockTransactionUpdates[0].data.status).toBe('completed');
      expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
      expect(mockTransactionUpdates[1].data.activeTaskId).toBeNull();
      expect(mockTransactionUpdates[1].data.availability).toBe('available');
    });

    it('rejects request_received status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'request_received';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
      expect(data.message).toContain('ready_for_handover');
      expect(data.message).toContain('request_received');
    });

    it('rejects runner_assigned status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'runner_assigned';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
    });

    it('rejects heading_to_pickup status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'heading_to_pickup';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
    });

    it('rejects in_progress status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'in_progress';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
    });

    it('rejects cancelled status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'cancelled';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
    });

    it('rejects unknown status with INVALID_TASK_STATUS', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'unknown_status';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INVALID_TASK_STATUS');
    });
  });

  describe('Idempotent replay for already completed tasks', () => {
    it('returns replayed response for completed task with handover_confirmed', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'completed';
        mockTaskDoc.handoverStatus = 'handover_confirmed';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.replayed).toBe(true);
      expect(data.message).toContain('replayed');

      // No transaction updates should occur for replay
      expect(mockTransactionUpdates).toHaveLength(0);
    });

    it('rejects completed task without handover_confirmed', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.status = 'completed';
        mockTaskDoc.handoverStatus = 'other_status';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('ALREADY_COMPLETED');
    });
  });

  describe('PIN verification behavior', () => {
    it('increments failedPinAttempts on incorrect PIN without completing task or releasing runner', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '9999' }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.error).toBe('INCORRECT_PIN');

      const taskUpdate = mockTransactionUpdates.find((u) => u.refPath === `tasks/${taskId}`);
      expect(taskUpdate?.data.failedPinAttempts).toBe(1);
      expect(taskUpdate?.data.status).toBeUndefined();
      expect(mockTransactionUpdates.some((u) => u.refPath === `users/${runnerUid}`)).toBe(false);
    });

    it('locks handover to needs_ops_review on third incorrect PIN attempt', async () => {
      const pinHash = await (await import('../services/taskFirestore.service')).computePinHash('1234');
      if (mockTaskDoc) {
        if (mockVerificationDoc) mockVerificationDoc.securityPinHash = pinHash;
        mockTaskDoc.failedPinAttempts = 2;
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '9999' }));
      const data = await res.json();

      expect(res.status).toBe(423);
      expect(data.error).toBe('INCORRECT_PIN');
      expect(data.message).toContain('Errand locked for Ops review');

      const taskUpdate = mockTransactionUpdates.find((u) => u.refPath === `tasks/${taskId}`);
      expect(taskUpdate?.data.failedPinAttempts).toBe(3);
      expect(taskUpdate?.data.handoverStatus).toBe('needs_ops_review');
    });
  });

  describe('Constant-time PIN hash comparison', () => {
    it('rejects a protected verification document belonging to another task', async () => {
      if (mockVerificationDoc) mockVerificationDoc.taskId = 'TUMA-OTHER';
      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });
      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();
      expect(res.status).toBe(500);
      expect(data.error).toBe('INVALID_VERIFICATION_SECRET');
    });

    it('rejects an unsupported protected verification schema', async () => {
      if (mockVerificationDoc) mockVerificationDoc.schemaVersion = 99;
      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });
      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();
      expect(res.status).toBe(500);
      expect(data.error).toBe('UNSUPPORTED_VERIFICATION_SCHEMA');
    });

    it('rejects missing stored hash', async () => {
      if (mockTaskDoc) {
        mockTaskDoc.securityPinHash = undefined;
      }
      if (mockSecretDoc) {
        mockSecretDoc.securityPin = undefined;
      }
      mockVerificationDoc = null;

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      expect(res.status).toBe(500);
      expect(data.error).toBe('PIN_NOT_CONFIGURED');
    });

    it('handles malformed stored hash gracefully', async () => {
      if (mockVerificationDoc) {
        mockVerificationDoc.securityPinHash = 'not-a-valid-hex-string';
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      // Should not crash, should treat as mismatch
      expect(res.status).toBe(500);
      expect(data.error).toBe('INVALID_VERIFICATION_SECRET');
    });

    it('handles wrong-length stored hash gracefully', async () => {
      if (mockVerificationDoc) {
        mockVerificationDoc.securityPinHash = 'abc'; // Too short
      }

      const handler = createTaskHandoverVerifyHandler({
        verifyToken: mockVerifyToken,
        getDb: mockGetDb,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId, pin: '1234' }));
      const data = await res.json();

      // Should not crash, should treat as mismatch
      expect(res.status).toBe(500);
      expect(data.error).toBe('INVALID_VERIFICATION_SECRET');
    });
  });
});