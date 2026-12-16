// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { TaskApiError } from '../services/taskApi.service';

// Mock Firebase auth before importing TaskApiService
let mockCurrentUser: { getIdToken: () => Promise<string> } | null = {
  getIdToken: async () => 'mock-firebase-id-token-xyz',
};

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
}));

// Test the error discrimination logic used in RunnerPortalModal.handleVerifyHandoverPin
// This tests the core logic without requiring full component rendering

describe('Handover PIN error handling discrimination', () => {
  // Simulates the error handling logic from RunnerPortalModal.tsx
  function handleVerifyHandoverPinError(err: TaskApiError): {
    incrementCounter: boolean;
    setToLockout: boolean;
  } {
    const isLockout = err.status === 423 || err.code === 'HANDOVER_LOCKED';
    const isIncorrectPin = err.code === 'INCORRECT_PIN' && err.status === 409;

    if (isLockout) {
      return { incrementCounter: false, setToLockout: true };
    } else if (isIncorrectPin) {
      return { incrementCounter: true, setToLockout: false };
    }
    // Other error codes: do not increment failedPinAttempts
    return { incrementCounter: false, setToLockout: false };
  }

  it('1. INCORRECT_PIN with HTTP 409 increments failed-attempt counter exactly once', () => {
    const err = new TaskApiError(409, 'INCORRECT_PIN', 'Incorrect PIN. Attempt 1 of 3.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(true);
    expect(result.setToLockout).toBe(false);
  });

  it('2. INCORRECT_PIN with HTTP 423 (lockout) activates lockout without additional increment', () => {
    const err = new TaskApiError(423, 'INCORRECT_PIN', 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(true);
  });

  it('3. HANDOVER_LOCKED (pre-check) activates lockout', () => {
    const err = new TaskApiError(409, 'HANDOVER_LOCKED', 'Too many incorrect PIN attempts. Errand is locked for Operations review.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(true);
  });

  it('4. HTTP 423 with any error code activates lockout', () => {
    const err = new TaskApiError(423, 'SOME_OTHER_CODE', 'Locked');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(true);
  });

  it('5. INVALID_TASK_STATUS does not increment counter', () => {
    const err = new TaskApiError(409, 'INVALID_TASK_STATUS', 'Handover verification is only allowed when task status is ready_for_handover, current status: request_received.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('6. ALREADY_COMPLETED does not increment counter', () => {
    const err = new TaskApiError(409, 'ALREADY_COMPLETED', 'This errand has already been completed.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('7. PIN_NOT_CONFIGURED does not increment counter', () => {
    const err = new TaskApiError(500, 'PIN_NOT_CONFIGURED', 'Handover PIN has not been configured for this task.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('8. HTTP 401 (UNAUTHENTICATED) does not increment counter', () => {
    const err = new TaskApiError(401, 'UNAUTHENTICATED', 'Please sign in to perform this task operation.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('9. HTTP 403 (FORBIDDEN) does not increment counter', () => {
    const err = new TaskApiError(403, 'FORBIDDEN', 'This task is not assigned to you.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('10. HTTP 500 (INTERNAL_ERROR) does not increment counter', () => {
    const err = new TaskApiError(500, 'INTERNAL_ERROR', 'Failed to process handover PIN verification.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('11. HTTP 502 (INVALID_RESPONSE) does not increment counter', () => {
    const err = new TaskApiError(502, 'INVALID_RESPONSE', 'Server returned error status 502.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });

  it('12. ACTIVE_TASK_MISMATCH does not increment counter', () => {
    const err = new TaskApiError(409, 'ACTIVE_TASK_MISMATCH', 'Active task reference mismatch on runner profile.');
    const result = handleVerifyHandoverPinError(err);
    expect(result.incrementCounter).toBe(false);
    expect(result.setToLockout).toBe(false);
  });
});

// Test TaskApiService error handling behavior
describe('TaskApiService error handling for handover verification', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = {
      getIdToken: async () => 'mock-firebase-id-token-xyz',
    };
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function callVerifyHandoverPin(response: Response) {
    fetchMock.mockResolvedValueOnce(response);
    const { TaskApiService } = await import('../services/taskApi.service');
    try {
      await TaskApiService.verifyHandoverPin({ taskId: 'test-task', pin: '1234' });
      return { success: true, error: null };
    } catch (err: any) {
      return { success: false, error: err as TaskApiError };
    }
  }

  it('13. HTTP 200 with replayed: false follows success flow (no error thrown)', async () => {
    const response = new Response(
      JSON.stringify({ success: true, replayed: false, message: 'Handover PIN verified successfully. Errand completed.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(true);
    expect(result.error).toBeNull();
  });

  it('14. HTTP 200 with replayed: true follows success flow (no error thrown)', async () => {
    const response = new Response(
      JSON.stringify({ success: true, replayed: true, message: 'Handover was already verified. This is a replayed response.' }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(true);
    expect(result.error).toBeNull();
  });

  it('15. HTTP 409 INCORRECT_PIN throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'INCORRECT_PIN', message: 'Incorrect PIN. Attempt 1 of 3.', isLocked: false, newAttempts: 1 }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(409);
    expect(result.error!.code).toBe('INCORRECT_PIN');
  });

  it('16. HTTP 423 INCORRECT_PIN throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'INCORRECT_PIN', message: 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.', isLocked: true, newAttempts: 3 }),
      { status: 423, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(423);
    expect(result.error!.code).toBe('INCORRECT_PIN');
  });

  it('17. HTTP 409 HANDOVER_LOCKED throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'HANDOVER_LOCKED', message: 'Too many incorrect PIN attempts. Errand is locked for Operations review.' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(409);
    expect(result.error!.code).toBe('HANDOVER_LOCKED');
  });

  it('18. HTTP 409 INVALID_TASK_STATUS throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'INVALID_TASK_STATUS', message: 'Handover verification is only allowed when task status is ready_for_handover, current status: request_received.' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(409);
    expect(result.error!.code).toBe('INVALID_TASK_STATUS');
  });

  it('19. HTTP 409 ALREADY_COMPLETED throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'ALREADY_COMPLETED', message: 'This errand has already been completed.' }),
      { status: 409, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(409);
    expect(result.error!.code).toBe('ALREADY_COMPLETED');
  });

  it('20. HTTP 500 PIN_NOT_CONFIGURED throws TaskApiError with correct code and status', async () => {
    const response = new Response(
      JSON.stringify({ success: false, error: 'PIN_NOT_CONFIGURED', message: 'Handover PIN has not been configured for this task.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.status).toBe(500);
    expect(result.error!.code).toBe('PIN_NOT_CONFIGURED');
  });

  it('21. Network failure throws error', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { TaskApiService } = await import('../services/taskApi.service');
    await expect(TaskApiService.verifyHandoverPin({ taskId: 'test-task', pin: '1234' })).rejects.toThrow();
  });

  it('22. Malformed JSON response throws INVALID_RESPONSE error', async () => {
    const response = new Response('<html>Not JSON</html>', { status: 502, headers: { 'Content-Type': 'text/html' } });
    const result = await callVerifyHandoverPin(response);
    expect(result.success).toBe(false);
    expect(result.error).toBeInstanceOf(TaskApiError);
    expect(result.error!.code).toBe('INVALID_RESPONSE');
  });
});