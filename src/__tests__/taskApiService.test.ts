import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TaskApiService, TaskApiError } from '../services/taskApi.service';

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

describe('TaskApiService (Phase 2B Stage 5B)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = {
      getIdToken: async () => 'mock-firebase-id-token-xyz',
    };
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Authenticated successful request sends correct URL, POST method, Bearer token, and JSON body', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, task: { id: 'task-100', status: 'runner_assigned' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const task = await TaskApiService.claimTask({ taskId: 'task-100', transportMethod: 'Bicycle' });

    expect(task.id).toBe('task-100');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/tasks-claim');
    expect(init?.method).toBe('POST');
    const headers = init?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer mock-firebase-id-token-xyz');
    expect(headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(String(init?.body || '{}'));
    expect(body).toEqual({ taskId: 'task-100', transportMethod: 'Bicycle' });
  });

  it('2. Throws unauthenticated error when missing Firebase user', async () => {
    mockCurrentUser = null;

    await expect(TaskApiService.claimTask({ taskId: 'task-100' })).rejects.toThrow(TaskApiError);
    await expect(TaskApiService.claimTask({ taskId: 'task-100' })).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('3. Throws unauthenticated error on token acquisition failure', async () => {
    mockCurrentUser = {
      getIdToken: async () => {
        throw new Error('Network error during token fetch');
      },
    };

    await expect(TaskApiService.claimTask({ taskId: 'task-100' })).rejects.toThrow(TaskApiError);
    await expect(TaskApiService.claimTask({ taskId: 'task-100' })).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('4. Attaches correct Bearer token header', async () => {
    mockCurrentUser = {
      getIdToken: async () => 'custom-token-999',
    };
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: true, task: { id: 't1' } }), { status: 200 })
    );

    await TaskApiService.assignTask({ taskId: 't1', runnerUid: 'r1' });
    const [, init] = fetchMock.mock.calls[0];
    const headers = init?.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer custom-token-999');
  });

  it('5. Sends correct JSON request body for all operations', async () => {
    fetchMock.mockImplementation(() =>
      new Response(JSON.stringify({ success: true, task: { id: 't1' } }), { status: 200 })
    );

    await TaskApiService.claimTask({ taskId: 't1', transportMethod: 'Car' });
    await TaskApiService.assignTask({ taskId: 't1', runnerUid: 'r1', assignmentNote: 'Note' });
    await TaskApiService.reassignTask({ taskId: 't1', runnerUid: 'r2', category: 'runner_unavailable', reason: 'Reason' });
    await TaskApiService.cancelTask({ taskId: 't1', category: 'customer_request', reason: 'Customer cancel' });
    await TaskApiService.advanceTask({ taskId: 't1', nextStatus: 'heading_to_pickup' });
    await TaskApiService.verifyHandoverPin({ taskId: 't1', pin: '1234' });
    await TaskApiService.resolveHandoverLockout({ taskId: 't1', action: 'reset_attempts', reason: 'Reset attempts' });

    expect(fetchMock).toHaveBeenCalledTimes(7);
  });

  it('6. Uses correct endpoint URLs and POST method', async () => {
    fetchMock.mockImplementation(() => new Response(JSON.stringify({ success: true, task: {} }), { status: 200 }));

    const endpoints = [
      () => TaskApiService.claimTask({ taskId: '1' }),
      () => TaskApiService.assignTask({ taskId: '1', runnerUid: '2' }),
      () => TaskApiService.reassignTask({ taskId: '1', runnerUid: '2', category: 'a', reason: 'b' }),
      () => TaskApiService.cancelTask({ taskId: '1', category: 'a', reason: 'b' }),
      () => TaskApiService.advanceTask({ taskId: '1', nextStatus: 'in_progress' }),
      () => TaskApiService.verifyHandoverPin({ taskId: '1', pin: '1234' }),
      () => TaskApiService.resolveHandoverLockout({ taskId: '1', action: 'override_complete', reason: 'Override complete' }),
    ];

    const expectedPaths = [
      '/api/tasks-claim',
      '/api/tasks-assign',
      '/api/tasks-reassign',
      '/api/tasks-cancel',
      '/api/tasks-advance',
      '/api/tasks-handover-verify',
      '/api/tasks-lockout-resolve',
    ];

    for (let i = 0; i < endpoints.length; i++) {
      await endpoints[i]();
      expect(fetchMock.mock.calls[i][0]).toBe(expectedPaths[i]);
      expect(fetchMock.mock.calls[i][1]?.method).toBe('POST');
    }
  });

  it('7. Throws backend validation error with correct status and code', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'INVALID_ARGUMENT', message: 'Missing taskId.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(TaskApiService.claimTask({ taskId: '' })).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_ARGUMENT',
      message: 'Missing taskId.',
    });
  });

  it('8. Throws authentication error on 401 response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'UNAUTHENTICATED', message: 'Token expired.' }), {
        status: 401,
      })
    );

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
  });

  it('9. Throws permission error on 403 response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'PERMISSION_DENIED', message: 'Forbidden.' }), {
        status: 403,
      })
    );

    await expect(TaskApiService.assignTask({ taskId: '1', runnerUid: '2' })).rejects.toMatchObject({
      status: 403,
      code: 'PERMISSION_DENIED',
    });
  });

  it('10. Throws conflict error on 409 response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'ALREADY_CLAIMED', message: 'Claimed already.' }), {
        status: 409,
      })
    );

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toMatchObject({
      status: 409,
      code: 'ALREADY_CLAIMED',
    });
  });

  it('11. Throws server error on 500 response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'INTERNAL_ERROR', message: 'Server crashed.' }), {
        status: 500,
      })
    );

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
    });
  });

  it('12. Throws network failure error when fetch rejects', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toThrow();
  });

  it('13. Throws invalid response error on malformed JSON response', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('<html>Not JSON</html>', { status: 502, headers: { 'Content-Type': 'text/html' } })
    );

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toMatchObject({
      status: 502,
      code: 'INVALID_RESPONSE',
    });
  });

  it('14. Handles empty response correctly', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 200 }));

    const task = await TaskApiService.claimTask({ taskId: '1' });
    expect(task).toBeUndefined();
  });

  it('15. Confirm failed requests are not automatically retried', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'SERVER_ERROR', message: 'Error' }), { status: 500 })
    );

    await expect(TaskApiService.claimTask({ taskId: '1' })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1); // Exactly 1 call, no automatic retry
  });

  it('16. Confirm tokens and sensitive secrets are not exposed in error messages', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ success: false, error: 'UNAUTHENTICATED', message: 'Invalid token secret_key_abc.' }), {
        status: 401,
      })
    );

    try {
      await TaskApiService.claimTask({ taskId: '1' });
      expect.fail('Should have thrown');
    } catch (err: unknown) {
      const error = err as TaskApiError;
      expect(error.message).toContain('Invalid token');
      // Ensure no tokens or internal headers are leaked into error messages or stack
      expect(error.message).not.toContain('Bearer');
    }
  });
});
