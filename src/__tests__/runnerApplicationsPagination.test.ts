/**
 * Frontend pagination for VerificationService.listRunnerApplicationsPage /
 * listRunnerApplications. Fetch is stubbed; no DOM rendering (the admin
 * "Load more" UI itself is covered by typecheck/build plus manual review
 * of AdminPortalModal — this project has no jsdom component test setup).
 */

import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: { getIdToken: async () => 'test-token' } },
  functions: {},
}));

import { VerificationService } from '../services/verification.service';

function mockFetchSequence(responses: Array<{ status: number; body: unknown }>) {
  const fetchMock = vi.fn();
  for (const { status, body } of responses) {
    fetchMock.mockResolvedValueOnce({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    });
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function calledUrls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map((call) => String(call[0]));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const app = (runnerUid: string) => ({
  id: `APP-${runnerUid}`,
  runnerUid,
  applicantName: `Applicant ${runnerUid}`,
  status: 'Pending review',
});

describe('listRunnerApplicationsPage', () => {
  it('fetches the first page without a cursor and returns nextCursor', async () => {
    const fetchMock = mockFetchSequence([
      { status: 200, body: { applications: [app('r1'), app('r2')], nextCursor: 'r2' } },
    ]);

    const page = await VerificationService.listRunnerApplicationsPage();

    expect(page.applications.map((a) => a.runnerUid)).toEqual(['r1', 'r2']);
    expect(page.nextCursor).toBe('r2');
    expect(calledUrls(fetchMock)).toEqual(['/api/runner-applications']);
  });

  it('passes the cursor (and explicit limit) as query params', async () => {
    const fetchMock = mockFetchSequence([
      { status: 200, body: { applications: [app('r3')], nextCursor: null } },
    ]);

    const page = await VerificationService.listRunnerApplicationsPage({ cursor: 'r2', limit: 2 });

    expect(page.nextCursor).toBeNull();
    const [url] = calledUrls(fetchMock);
    expect(url).toContain('startAfterId=r2');
    expect(url).toContain('limit=2');
  });

  it('normalizes a missing nextCursor to null (final page)', async () => {
    mockFetchSequence([{ status: 200, body: { applications: [app('r1')] } }]);
    const page = await VerificationService.listRunnerApplicationsPage();
    expect(page.nextCursor).toBeNull();
  });

  it('throws on a malformed list response', async () => {
    mockFetchSequence([{ status: 200, body: { applications: 'nope', nextCursor: null } }]);
    await expect(VerificationService.listRunnerApplicationsPage()).rejects.toThrow(/invalid runner application list/i);
  });

  it('propagates server errors', async () => {
    mockFetchSequence([{ status: 500, body: { message: 'Could not load runner applications right now.' } }]);
    await expect(VerificationService.listRunnerApplicationsPage()).rejects.toThrow(/Could not load runner applications/);
  });
});

describe('listRunnerApplications (complete list)', () => {
  it('aggregates all pages in order', async () => {
    const fetchMock = mockFetchSequence([
      { status: 200, body: { applications: [app('r1'), app('r2')], nextCursor: 'r2' } },
      { status: 200, body: { applications: [app('r3')], nextCursor: null } },
    ]);

    const applications = await VerificationService.listRunnerApplications();

    expect(applications.map((a) => a.runnerUid)).toEqual(['r1', 'r2', 'r3']);
    expect(calledUrls(fetchMock)).toHaveLength(2);
    expect(calledUrls(fetchMock)[1]).toContain('startAfterId=r2');
  });

  it('de-duplicates records repeated across pages', async () => {
    mockFetchSequence([
      { status: 200, body: { applications: [app('r1'), app('r2')], nextCursor: 'r2' } },
      { status: 200, body: { applications: [app('r2'), app('r3')], nextCursor: null } },
    ]);

    const applications = await VerificationService.listRunnerApplications();
    expect(applications.map((a) => a.runnerUid)).toEqual(['r1', 'r2', 'r3']);
  });

  it('throws instead of looping forever when the server repeats a cursor', async () => {
    mockFetchSequence([
      { status: 200, body: { applications: [app('r1')], nextCursor: 'r1' } },
      { status: 200, body: { applications: [], nextCursor: 'r1' } },
    ]);

    await expect(VerificationService.listRunnerApplications()).rejects.toThrow(/pagination cursor/i);
  });
});
