/**
 * Regression tests for list-public-runner-profiles handler factory.
 * Tests handler logic via injected mock deps — no Firebase emulator needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createListPublicRunnerProfilesHandler } from '../../netlify/functions/list-public-runner-profiles.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

const defaultAuthUser = {
  uid: 'customer-uid',
  email: 'customer@test.com',
  emailVerified: true,
  role: 'customer',
  profileExists: true,
  accountStatus: 'active',
};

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

function makeRunnerDoc(fields) {
  return {
    id: fields.publicDisplayName?.replace(/\s/g, '-') || 'runner',
    data: () => fields,
  };
}

function makeHandler(deps = {}) {
  const mockVerifyToken = deps.verifyToken || vi.fn().mockResolvedValue(defaultAuthUser);
  const runnerDocs = deps.runnerDocs || [
    makeRunnerDoc({
      role: 'runner', accountStatus: 'active', publicDisplayName: 'John D.', publicBio: 'Bio',
      avatarUrl: null, transportMethod: 'bike', cityHub: 'Lilongwe', fullName: 'John Doe',
      rating: 4.5, completedTasksCount: 0, contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved', operationalApprovalStatus: 'approved', isPromoted: false, promotionPlan: null,
    }),
  ];

  const mockGetDb = deps.getDb || (() => ({
    collection: () => ({
      where: () => ({
        where: () => ({
          limit: () => ({
            get: vi.fn().mockResolvedValue({ docs: runnerDocs, empty: runnerDocs.length === 0, size: runnerDocs.length }),
          }),
        }),
      }),
    }),
  }));

  return createListPublicRunnerProfilesHandler({ verifyToken: mockVerifyToken, getDb: mockGetDb });
}

describe('createListPublicRunnerProfilesHandler', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 when verifyToken rejects', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(401, 'unauthenticated', 'Auth failed'));
    const handler = createListPublicRunnerProfilesHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('returns 403 when non-customer role', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(403, 'permission-denied', 'You do not have permission.'));
    const handler = createListPublicRunnerProfilesHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('returns 400 when invalid cityHub', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest({ cityHub: 'InvalidCity' }));
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
  });

  it('returns 200 with profiles array on success', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(Array.isArray(body.profiles)).toBe(true);
    expect(body.profiles.length).toBeGreaterThan(0);
  });
});
