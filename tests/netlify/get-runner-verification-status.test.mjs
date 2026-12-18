/**
 * Regression tests for get-runner-verification-status handler factory.
 * Tests handler logic via injected mock deps — no Firebase emulator needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createGetRunnerVerificationStatusHandler } from '../../netlify/functions/get-runner-verification-status.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

const defaultAuthUser = {
  uid: 'runner-uid',
  email: 'runner@test.com',
  emailVerified: true,
  role: 'runner',
  profileExists: true,
  accountStatus: 'active',
};

const defaultUserData = { role: 'runner', accountStatus: 'active', emailVerified: true, contactVerificationStatus: 'verified', operationalApprovalStatus: 'approved' };
const defaultVerificationData = { identityStatus: 'approved', providerStatus: 'Approved', updatedAt: new Date('2026-01-01T00:00:00Z') };
const defaultApplicationData = { status: 'approved' };

function makeMockRequest() {
  return {
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer valid-token', 'content-type': 'application/json' }),
    json: async () => ({}),
  };
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function docSnapshot(fields = null) {
  return {
    exists: fields !== null,
    data: () => fields,
    get: (f) => (fields ? fields[f] : undefined),
  };
}

function makeHandler(deps = {}) {
  const mockVerifyToken = deps.verifyToken || vi.fn().mockResolvedValue(defaultAuthUser);
  const userData = deps.userData || defaultUserData;
  const verificationData = deps.verificationData || defaultVerificationData;
  const applicationData = deps.applicationData || defaultApplicationData;

  const mockGetDb = deps.getDb || (() => ({
    collection: (name) => {
      if (name === 'users') {
        return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(userData)), update: vi.fn().mockResolvedValue(undefined) }) };
      }
      if (name === 'runner_verifications') {
        return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(verificationData)) }) };
      }
      if (name === 'runner_applications') {
        return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(applicationData)) }) };
      }
      return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(null)) }) };
    },
  }));

  return createGetRunnerVerificationStatusHandler({ verifyToken: mockVerifyToken, getDb: mockGetDb });
}

describe('createGetRunnerVerificationStatusHandler', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 when verifyToken rejects', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(401, 'unauthenticated', 'Auth failed'));
    const handler = createGetRunnerVerificationStatusHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('returns 403 when non-runner role', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(403, 'permission-denied', 'Not a runner'));
    const handler = createGetRunnerVerificationStatusHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('returns 403 when email not verified', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(403, 'email-not-verified', 'Please verify email'));
    const handler = createGetRunnerVerificationStatusHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('email-not-verified');
  });

  it('returns 200 with approved verification status', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.identityStatus).toBe('approved');
    expect(body.providerStatus).toBe('Approved');
    expect(body.applicationStatus).toBe('approved');
    expect(body.accountStatus).toBe('active');
  });

  it('returns not_started when verification record missing', async () => {
    const mockGetDb = vi.fn().mockReturnValue({
      collection: (name) => {
        if (name === 'users') {
          return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(defaultUserData)), update: vi.fn().mockResolvedValue(undefined) }) };
        }
        return { doc: () => ({ get: vi.fn().mockResolvedValue(docSnapshot(null)) }) };
      },
    });
    const handler = createGetRunnerVerificationStatusHandler({ verifyToken: vi.fn().mockResolvedValue(defaultAuthUser), getDb: mockGetDb });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.identityStatus).toBe('not_started');
    expect(body.providerStatus).toBeNull();
  });

  it('rejects suspended runner', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(403, 'permission-denied', 'Account not active'));
    const handler = createGetRunnerVerificationStatusHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('rejects invalid HTTP method (GET)', async () => {
    const handler = makeHandler();
    const req = { method: 'GET', headers: new Headers({ authorization: 'Bearer valid' }), json: async () => ({}) };
    const res = await handler(req);
    const body = await responseJson(res);
    expect(res.status).toBe(405);
    expect(body.error).toBe('method-not-allowed');
  });
});
