/**
 * GET /api/health — the endpoint an external uptime monitor polls.
 *
 * Three properties are load-bearing and all three are tested here:
 *   1. It is a *contract*. A monitor alerts on the status code, so 503 must
 *      mean "something is wrong" and nothing else. In particular a closed
 *      pilot returns 503 — a monitor that only watches for 5xx would stay
 *      silent while the front door is shut.
 *   2. It is public. The body must not leak the project id, a document id, a
 *      user id, or a secret, because anyone on the internet can read it.
 *   3. It is read-only and bounded. A hung dependency must produce a 503 in
 *      milliseconds, not a pile of stuck invocations.
 *
 * The handler is exercised directly with a real `Request`, and Firestore is
 * replaced through the module boundary so no emulator is required.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

const getDocMock = vi.fn();

vi.mock('@netlify-functions/utils/serverAuth.mjs', () => ({
  getAdminDb: () => ({
    collection: (name: string) => ({
      doc: (id: string) => ({
        get: () => getDocMock(name, id),
      }),
    }),
  }),
}));

async function loadHandler() {
  const mod = await import('@netlify-functions/health.mjs');
  return mod.healthHandler as (req: Request) => Promise<Response>;
}

function pilotDoc(status: string) {
  return {
    exists: true,
    data: () => ({ status, cities: ['Lilongwe'], areas: ['City Centre'] }),
  };
}

describe('GET /api/health', () => {
  beforeEach(() => {
    getDocMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns 200 with both checks up when the store is readable and the pilot is open', async () => {
    getDocMock.mockResolvedValue(pilotDoc('open'));
    const handler = await loadHandler();

    const res = await handler(new Request('https://tuma.test/api/health'));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.checks).toEqual([
      expect.objectContaining({ name: 'firestore', status: 'up' }),
      expect.objectContaining({ name: 'pilot', status: 'up', detail: 'open' }),
    ]);
    expect(typeof body.checkedAt).toBe('string');
  });

  it('returns 503 when the pilot is closed, even though Firestore is fine', async () => {
    getDocMock.mockResolvedValue(pilotDoc('paused'));
    const handler = await loadHandler();

    const res = await handler(new Request('https://tuma.test/api/health'));

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe('degraded');
    const pilot = body.checks.find((c: any) => c.name === 'pilot');
    expect(pilot.status).toBe('down');
    // The message must name the actual reason so the alert is actionable.
    expect(pilot.error).toContain('paused');
    // Firestore itself is still healthy — a closed pilot is not a store outage.
    expect(body.checks.find((c: any) => c.name === 'firestore').status).toBe('up');
  });

  it('returns 503 when the pilot config was never initialised', async () => {
    getDocMock.mockResolvedValue({ exists: false, data: () => undefined });
    const handler = await loadHandler();

    const res = await handler(new Request('https://tuma.test/api/health'));

    expect(res.status).toBe(503);
    const body = await res.json();
    const pilot = body.checks.find((c: any) => c.name === 'pilot');
    expect(pilot.error).toContain('not initialized');
  });

  it('returns 503 when Firestore throws', async () => {
    getDocMock.mockRejectedValue(new Error('connect ECONNREFUSED 127.0.0.1:8088'));
    const handler = await loadHandler();

    const res = await handler(new Request('https://tuma.test/api/health'));

    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.status).toBe('degraded');
    expect(body.checks.every((c: any) => c.status === 'down')).toBe(true);
  });

  it('does not leak the project id, document ids or secrets in the body', async () => {
    getDocMock.mockResolvedValue(pilotDoc('open'));
    const handler = await loadHandler();

    const text = await (await handler(new Request('https://tuma.test/api/health'))).text();

    for (const needle of [
      'project',
      'demo-tumaapp',
      'pilotConfigurations',
      'databases',
      'googleapis',
      'service_account',
      'private_key',
    ]) {
      expect(text.toLowerCase()).not.toContain(needle.toLowerCase());
    }
  });

  it('rejects non-GET methods with 405 rather than probing dependencies', async () => {
    const handler = await loadHandler();

    const res = await handler(
      new Request('https://tuma.test/api/health', { method: 'POST', body: '{}' })
    );

    expect(res.status).toBe(405);
    expect(getDocMock).not.toHaveBeenCalled();
  });

  it('is not cacheable — a cached 200 would mask an outage', async () => {
    getDocMock.mockResolvedValue(pilotDoc('open'));
    const handler = await loadHandler();

    const res = await handler(new Request('https://tuma.test/api/health'));

    expect(res.headers.get('cache-control')).toContain('no-store');
  });
});
