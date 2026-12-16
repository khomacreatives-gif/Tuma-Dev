import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';
import { createTasksClaimHandler } from '@netlify-functions/tasks-claim.mjs';

describe('Authoritative Runner Task Claim Netlify Function (/api/tasks-claim)', () => {
  const runnerUid = 'runner_test_uid_100';
  const customerUid = 'customer_test_uid_200';
  const taskId = 'task_claim_test_100';

  let mockRunnerDoc: Record<string, unknown> | null;
  let mockTaskDoc: Record<string, unknown> | null;
  let mockTransactionUpdates: Array<{ refPath: string; data: Record<string, unknown> }>;

  const mockVerifyToken = vi.fn();
  let mockGetAdminTransactionDb: () => unknown;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTransactionUpdates = [];

    mockRunnerDoc = {
      uid: runnerUid,
      role: 'runner',
      fullName: 'Eligible Runner',
      phoneNumber: '+265991234567',
      transportMethod: 'Motorbike (Kabaza)',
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
      referenceCode: 'TUMA-TASK-100',
      customerId: customerUid,
      status: 'request_received',
      cityHub: 'Lilongwe',
      assignedRunnerId: null,
      paymentPreference: 'mobile_money',
      paymentStatus: 'verified',
      timeline: [{ stage: 'request_received', completed: true }],
    };

    const mockTaskRef = { path: `tasks/${taskId}` };
    const mockRunnerRef = { path: `users/${runnerUid}` };

    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => {
          if (col === 'tasks' && id === taskId) return mockTaskRef;
          if (col === 'users' && id === runnerUid) return mockRunnerRef;
          return { path: `${col}/${id}` };
        },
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
      uid: runnerUid,
      email: 'runner@tumamw.com',
      profileData: mockRunnerDoc,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeRequest(body: Record<string, unknown> | null, method = 'POST', headers: Record<string, string> = {}) {
    return new Request('https://tumamw.com/api/tasks-claim', {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-runner-token',
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  it('1. Successfully claims an available task for an eligible runner and atomically updates task and runner', async () => {
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId, transportMethod: 'Bicycle' }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.message).toContain('claimed successfully');
    expect(data.task.assignedRunnerId).toBe(runnerUid);
    expect(data.task.status).toBe('runner_assigned');
    expect(data.task.assignedRunnerTransport).toBe('Bicycle');

    // Verify atomic writes occurred for both task and runner documents
    expect(mockTransactionUpdates).toHaveLength(2);
    expect(mockTransactionUpdates[0].refPath).toBe(`tasks/${taskId}`);
    expect(mockTransactionUpdates[0].data.assignedRunnerId).toBe(runnerUid);
    expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
    expect(mockTransactionUpdates[1].data.activeTaskId).toBe(taskId);
    expect(mockTransactionUpdates[1].data.availability).toBe('busy');
  });

  it('2. Rejects unauthenticated request when token is missing or invalid', async () => {
    mockVerifyToken.mockRejectedValueOnce(
      new ServerAuthError(401, 'unauthenticated', 'Missing or malformed Authorization header.')
    );
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(401);
    expect(data.success).toBe(false);
    expect(data.error).toBe('UNAUTHENTICATED');
  });

  it('3. Rejects customer role attempting to call runner task claim endpoint', async () => {
    mockVerifyToken.mockRejectedValueOnce(
      new ServerAuthError(403, 'forbidden', 'User role "customer" is not permitted.')
    );
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toBe('FORBIDDEN');
  });

  it('4. Rejects runner with pending operational approval status', async () => {
    if (mockRunnerDoc) mockRunnerDoc.operationalApprovalStatus = 'pending';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toBe('INELIGIBLE_RUNNER');
    expect(data.message).toContain('TUMA Operations approval must be granted');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('5. Rejects suspended or inactive runner', async () => {
    if (mockRunnerDoc) mockRunnerDoc.accountStatus = 'suspended';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toBe('INELIGIBLE_RUNNER');
    expect(data.message).toContain('account is not active');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('6. Rejects offline runner when availability is offline', async () => {
    if (mockRunnerDoc) mockRunnerDoc.availability = 'offline';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.success).toBe(false);
    expect(data.error).toBe('INELIGIBLE_RUNNER');
    expect(data.message).toContain('not marked available');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('6a. Rejects runner when availability is missing, null, empty, or unknown', async () => {
    const invalidAvailabilities = [undefined, null, '', 'busy', 'on_break', 'unknown'];

    for (const invalidAvail of invalidAvailabilities) {
      mockTransactionUpdates = [];
      if (mockRunnerDoc) {
        if (invalidAvail === undefined) {
          delete mockRunnerDoc.availability;
        } else {
          mockRunnerDoc.availability = invalidAvail;
        }
      }

      const handler = createTasksClaimHandler({
        verifyToken: mockVerifyToken,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId }));
      const data = await res.json();

      expect(res.status).toBe(409);
      expect(data.success).toBe(false);
      expect(data.error).toBe('INELIGIBLE_RUNNER');
      expect(data.message).toContain('not marked available');
      expect(mockTransactionUpdates).toHaveLength(0);
    }
  });

  it('7. Rejects runner from a different city hub', async () => {
    if (mockRunnerDoc) mockRunnerDoc.cityHub = 'Blantyre';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toBe('INELIGIBLE_RUNNER');
    expect(data.message).toContain('City hub mismatch');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('8. Rejects runner who already holds another active task', async () => {
    if (mockRunnerDoc) mockRunnerDoc.activeTaskId = 'other_active_task_999';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.success).toBe(false);
    expect(data.error).toBe('ACTIVE_TASK_EXISTS');
    expect(data.message).toContain('already have another active errand');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('9. Rejects claim when task is already assigned to another runner', async () => {
    if (mockTaskDoc) mockTaskDoc.assignedRunnerId = 'other_runner_uid_777';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toBe('ALREADY_CLAIMED');
    expect(data.message).toContain('already been accepted by another runner');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('10. Rejects claim when task status is not request_received', async () => {
    if (mockTaskDoc) mockTaskDoc.status = 'in_progress';
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toBe('INVALID_TASK_STATUS');
    expect(data.message).toContain('no longer available');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('11. Rejects mobile money task with pending payment verification', async () => {
    if (mockTaskDoc) {
      mockTaskDoc.paymentPreference = 'mobile_money';
      mockTaskDoc.paymentStatus = 'pending';
    }
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe('PAYMENT_NOT_VERIFIED');
    expect(data.message).toContain('payment has been verified');
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('11a. Rejects mobile money task with missing, null, or unexpected payment status', async () => {
    const invalidStatuses = [undefined, null, '', 'unpaid', 'processing', 'unknown'];

    for (const invalidStatus of invalidStatuses) {
      mockTransactionUpdates = [];
      if (mockTaskDoc) {
        mockTaskDoc.paymentPreference = 'mobile_money';
        if (invalidStatus === undefined) {
          delete mockTaskDoc.paymentStatus;
        } else {
          mockTaskDoc.paymentStatus = invalidStatus;
        }
      }

      const handler = createTasksClaimHandler({
        verifyToken: mockVerifyToken,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId }));
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toBe('PAYMENT_NOT_VERIFIED');
      expect(data.message).toContain('payment has been verified');
      expect(mockTransactionUpdates).toHaveLength(0);
    }
  });

  it('11b. Rejects task when payment preference is missing, null, empty, or unsupported', async () => {
    const invalidPrefs = [undefined, null, '', 'crypto', 'bank_transfer', 'credit_card', 'unknown'];

    for (const invalidPref of invalidPrefs) {
      mockTransactionUpdates = [];
      if (mockTaskDoc) {
        mockTaskDoc.paymentStatus = 'verified';
        if (invalidPref === undefined) {
          delete mockTaskDoc.paymentPreference;
        } else {
          mockTaskDoc.paymentPreference = invalidPref;
        }
      }

      const handler = createTasksClaimHandler({
        verifyToken: mockVerifyToken,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId }));
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toBe('PAYMENT_NOT_VERIFIED');
      expect(data.message).toContain('Invalid, missing, or unsupported payment preference');
      expect(mockTransactionUpdates).toHaveLength(0);
    }
  });

  it('repeated claim of the same already assigned task is a safe replay without duplicate writes', async () => {
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const first = await handler(makeRequest({ taskId }));
    expect(first.status).toBe(200);
    expect(mockTransactionUpdates).toHaveLength(2);

    mockTransactionUpdates = [];
    const second = await handler(makeRequest({ taskId }));
    const data = await second.json();

    expect(second.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.task.replayed).toBe(true);
    expect(mockTransactionUpdates).toHaveLength(0);
  });

  it('12. Permits cash_on_completion task claim without verified payment status', async () => {
    if (mockTaskDoc) {
      mockTaskDoc.paymentPreference = 'cash_on_completion';
      mockTaskDoc.paymentStatus = 'pending';
    }
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(mockTransactionUpdates).toHaveLength(2);
  });

  it('12a. Rejects cash_on_completion with each prohibited payment state: disputed, refunded, reversed, and chargeback', async () => {
    const prohibitedPaymentStates = ['disputed', 'refunded', 'reversed', 'chargeback'];

    for (const prohibitedState of prohibitedPaymentStates) {
      mockTransactionUpdates = [];
      if (mockTaskDoc) {
        mockTaskDoc.paymentPreference = 'cash_on_completion';
        mockTaskDoc.paymentStatus = prohibitedState;
      }

      const handler = createTasksClaimHandler({
        verifyToken: mockVerifyToken,
        getAdminTransactionDb: mockGetAdminTransactionDb,
      });

      const res = await handler(makeRequest({ taskId }));
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.error).toBe('PAYMENT_NOT_VERIFIED');
      expect(data.message).toContain('payment dispute, reversal, refund, or chargeback');
      expect(mockTransactionUpdates).toHaveLength(0);
    }
  });

  it('13. Derives runner UID exclusively from auth token and ignores client-supplied spoofed UID', async () => {
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    // Client maliciously sends attacker_uid in payload
    const res = await handler(makeRequest({ taskId, uid: 'attacker_spoofed_uid_999' }));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.task.assignedRunnerId).toBe(runnerUid); // Must match authenticated token UID
    expect(mockTransactionUpdates[0].data.assignedRunnerId).toBe(runnerUid);
    expect(mockTransactionUpdates[1].refPath).toBe(`users/${runnerUid}`);
  });

  it('14. Returns 404 TASK_NOT_FOUND when task does not exist', async () => {
    mockTaskDoc = null;
    const handler = createTasksClaimHandler({
      verifyToken: mockVerifyToken,
      getAdminTransactionDb: mockGetAdminTransactionDb,
    });

    const res = await handler(makeRequest({ taskId }));
    const data = await res.json();

    expect(res.status).toBe(404);
    expect(data.error).toBe('TASK_NOT_FOUND');
    expect(mockTransactionUpdates).toHaveLength(0);
  });
});
