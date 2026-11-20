import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';

const mockVerifyFirebaseToken = vi.fn();

vi.mock('@netlify-functions/utils/serverAuth.mjs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@netlify-functions/utils/serverAuth.mjs')>();
  return {
    ...actual,
    getAdminDb: () => ({ collection: vi.fn() }),
    verifyFirebaseToken: (...args: unknown[]) => mockVerifyFirebaseToken(...args),
  };
});

import diditSessionHandler from '@netlify-functions/didit-session.mjs';

describe('Didit Session Security & Email Verification Gate', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DIDIT_API_KEY = 'didit-test-key';
    process.env.DIDIT_WORKFLOW_ID = '35a0f030-cb78-49ef-8bf9-606851a8aff1';
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.unstubAllGlobals();
  });

  it('requires verified email on didit-session and returns HTTP 403 email_not_verified without calling Didit API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    mockVerifyFirebaseToken.mockRejectedValueOnce(
      new ServerAuthError(
        403,
        'email-not-verified',
        'Please verify your email address before accessing this service.'
      )
    );

    const res = await diditSessionHandler(
      new Request('https://tumamw.com/api/didit-session', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer unverified-runner-jwt',
        },
      }),
      {}
    );

    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: 'email_not_verified',
    });
    expect(mockVerifyFirebaseToken).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({
        requireProfile: true,
        requireVerifiedEmail: true,
        allowedRoles: ['runner'],
        allowedStatuses: ['pending', 'active'],
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
