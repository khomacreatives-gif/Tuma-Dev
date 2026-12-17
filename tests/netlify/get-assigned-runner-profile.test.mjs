/**
 * Regression tests for get-assigned-runner-profile handler factory.
 * Tests handler logic via injected mock deps — no Firebase emulator needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createGetAssignedRunnerProfileHandler } from '../../netlify/functions/get-assigned-runner-profile.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

const defaultAuthUser = {
  uid: 'customer-uid',
  email: 'customer@test.com',
  emailVerified: true,
  role: 'customer',
  profileExists: true,
  accountStatus: 'active',
};

const defaultTaskData = { customerId: 'customer-uid', assignedRunnerId: 'runner-uid' };
const defaultRunnerData = { role: 'runner', publicDisplayName: 'John D.', publicBio: 'Bio', avatarUrl: null, transportMethod: 'bike', cityHub: 'Lilongwe', fullName: 'John Doe', rating: 4.5, completedTasksCount: 0, contactVerificationStatus: 'verified', identityVerificationStatus: 'approved', operationalApprovalStatus: 'approved', isPromoted: false, promotionPlan: null };

function makeMockRequest(body = {}) {
  return {
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer valid-token', 'content-type': 'application/json' }),
    json: async () => body,
  };
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function docSnapshot(fields = null, id = null) {
  return {
    exists: fields !== null,
    id: id,
    data: () => fields,
    get: (f) => (fields ? fields[f] : undefined),
  };
}

function makeHandler(deps = {}) {
  const mockVerifyToken = deps.verifyToken || vi.fn().mockResolvedValue(defaultAuthUser);
  const taskData = deps.taskData || defaultTaskData;
  const runnerData = deps.runnerData || defaultRunnerData;

  const mockTaskGet = vi.fn().mockResolvedValue(docSnapshot(taskData, 't1'));
  const mockRunnerGet = vi.fn().mockResolvedValue(docSnapshot(runnerData, 'runner-uid'));

  const mockGetDb = deps.getDb || (() => ({
    collection: (name) => {
      if (name === 'tasks') return { doc: () => ({ get: mockTaskGet }) };
      if (name === 'users') return { doc: (id) => id === 'runner-uid' ? { get: mockRunnerGet } : { get: vi.fn().mockResolvedValue(docSnapshot(null)) } };
      return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(null)) }) };
    },
  }));

  return createGetAssignedRunnerProfileHandler({ verifyToken: mockVerifyToken, getDb: mockGetDb });
}

describe('createGetAssignedRunnerProfileHandler', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 when verifyToken rejects', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(401, 'unauthenticated', 'Auth failed'));
    const handler = createGetAssignedRunnerProfileHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest({ taskId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('returns 403 when non-customer role', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(403, 'permission-denied', 'Not a customer'));
    const handler = createGetAssignedRunnerProfileHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest({ taskId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('returns 400 when taskId missing', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest({}));
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
  });

  it('returns 404 when customer does not own task', async () => {
    const mockTaskGet = vi.fn().mockResolvedValue(docSnapshot({ ...defaultTaskData, customerId: 'other' }));
    const handler = createGetAssignedRunnerProfileHandler({
      verifyToken: vi.fn().mockResolvedValue(defaultAuthUser),
      getDb: () => ({ collection: () => ({ doc: () => ({ get: mockTaskGet }) }) }),
    });
    const res = await handler(makeMockRequest({ taskId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(404);
    expect(body.error).toBe('not-found');
  });

  it('returns 409 when no assigned runner', async () => {
    const mockTaskGet = vi.fn().mockResolvedValue(docSnapshot({ ...defaultTaskData, assignedRunnerId: null }));
    const handler = createGetAssignedRunnerProfileHandler({
      verifyToken: vi.fn().mockResolvedValue(defaultAuthUser),
      getDb: () => ({ collection: () => ({ doc: () => ({ get: mockTaskGet }) }) }),
    });
    const res = await handler(makeMockRequest({ taskId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(409);
    expect(body.error).toBe('failed-precondition');
  });

  it('returns 200 with runner profile on success', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest({ taskId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.profile?.displayName).toBe('John D.');
  });
});
