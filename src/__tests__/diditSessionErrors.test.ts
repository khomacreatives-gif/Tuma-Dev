/**
 * Didit session error mapping.
 *
 * The server distinguishes five failure modes that each require a different
 * runner action. The client used to collapse all of them into one generic
 * message, so a runner who had not submitted an application was told the
 * provider "could not start a verification session" — a dead end.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'test-token' } },
  functions: {},
}));

import { VerificationService, VerificationServiceError } from '../services/verification.service';

function mockFetch(status: number, body: unknown) {
  return vi.fn().mockResolvedValue({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createDiditSession error mapping', () => {
  const cases: Array<{ status: number; error: string; expectCode: string; actionable: boolean }> = [
    { status: 400, error: 'application_required', expectCode: 'application_required', actionable: true },
    { status: 400, error: 'consent_required', expectCode: 'consent_required', actionable: true },
    { status: 403, error: 'email_not_verified', expectCode: 'email_not_verified', actionable: true },
    { status: 403, error: 'permission_denied', expectCode: 'permission_denied', actionable: true },
    { status: 401, error: 'Unauthorized', expectCode: 'Unauthorized', actionable: true },
    { status: 503, error: 'service_unavailable', expectCode: 'service_unavailable', actionable: false },
    { status: 502, error: 'invalid_didit_response', expectCode: 'invalid_didit_response', actionable: false },
  ];

  it.each(cases)(
    'maps $error to a distinct $expectCode',
    async ({ status, error, expectCode, actionable }) => {
      vi.stubGlobal('fetch', mockFetch(status, { error, message: `server says ${error}` }));

      const err = await VerificationService.createDiditSession().catch((e) => e);
      expect(err).toBeInstanceOf(VerificationServiceError);
      expect(err.code).toBe(expectCode);
      expect(err.status).toBe(status);
      expect(err.isActionable).toBe(actionable);
      // The server's message is already specific and user-facing.
      expect(err.message).toBe(`server says ${error}`);
    }
  );

  it('falls back to a known message when the server omits one', async () => {
    vi.stubGlobal('fetch', mockFetch(400, { error: 'application_required' }));
    const err = await VerificationService.createDiditSession().catch((e) => e);
    expect(err.message).toMatch(/submit your runner application/i);
  });

  it('maps an unrecognised error key to UNKNOWN rather than leaking it', async () => {
    vi.stubGlobal('fetch', mockFetch(500, { error: 'some_new_server_thing' }));
    const err = await VerificationService.createDiditSession().catch((e) => e);
    expect(err.code).toBe('UNKNOWN');
    expect(err.message).toMatch(/could not start verification/i);
  });

  it('treats a 200 with no url as a failure', async () => {
    vi.stubGlobal('fetch', mockFetch(200, { sessionId: 'abc' }));
    const err = await VerificationService.createDiditSession().catch((e) => e);
    expect(err).toBeInstanceOf(VerificationServiceError);
    expect(err.code).toBe('UNKNOWN');
  });

  it('returns the session on success', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetch(200, { sessionId: 's1', url: 'https://verify.didit.me/s1', providerStatus: 'Not Started' })
    );
    const session = await VerificationService.createDiditSession();
    expect(session.url).toBe('https://verify.didit.me/s1');
    expect(session.sessionId).toBe('s1');
  });
});
