/**
 * GET /api/health — external uptime probe.
 *
 * WHY THIS EXISTS
 * ---------------
 * `scripts/health-check.mjs` is the *operator* view: it loads `.env`, runs in a
 * terminal, and checks provider credentials that a public endpoint must never
 * expose. This function is the *monitor* view: an unauthenticated, read-only,
 * side-effect-free endpoint that an external uptime service (or a container
 * healthcheck) can poll every minute.
 *
 * CONTRACT — do not change without updating docs/operations-runbook.md
 * ---------------------------------------------------------------------
 *  200  every critical dependency is reachable and the pilot is servable
 *  503  a critical dependency is down OR the pilot is closed for new tasks
 *
 * A 503 is deliberately used for "pilot closed" too: a monitor that only
 * alerts on 5xx would otherwise stay silent while the front door is shut.
 * The body always says which of the two happened, so the alert message is
 * actionable without opening a dashboard.
 *
 * SAFETY
 *   - No query parameters, no auth, no writes.
 *   - Returns nothing that identifies a user, a document, or a secret. The
 *     project id is intentionally omitted from the response.
 *   - Hard 3s timeout per dependency so a hung Firestore cannot pile up
 *     requests against this function.
 */

import { getAdminDb } from './utils/serverAuth.mjs';
import { jsonResponse } from './utils/http.mjs';
import { withNetlifyRequest } from './utils/normalizeRequest.mjs';
import { createLogger, requestIdFrom } from './utils/logger.mjs';

export const HEALTH_TIMEOUT_MS = 3000;

async function probe(name, fn) {
  const started = Date.now();
  try {
    const detail = await Promise.race([
      fn(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`timeout after ${HEALTH_TIMEOUT_MS}ms`)), HEALTH_TIMEOUT_MS)
      ),
    ]);
    return { name, status: 'up', ms: Date.now() - started, detail };
  } catch (err) {
    return { name, status: 'down', ms: Date.now() - started, error: err?.message || String(err) };
  }
}

async function readPilotStatus(db) {
  const snap = await db.collection('pilotConfigurations').doc('current').get();
  if (!snap.exists) throw new Error('pilotConfigurations/current not initialized');
  return snap.data()?.status ?? null;
}

export async function healthHandler(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return jsonResponse(405, { success: false, error: 'METHOD_NOT_ALLOWED' });
  }

  const log = createLogger('health', { requestId: requestIdFrom(req) });

  // Configuration is checked synchronously — if it is wrong, every probe below
  // fails with the same opaque error and the message becomes useless.
  let db = null;
  let configError = null;
  try {
    db = getAdminDb();
  } catch (err) {
    configError = err?.message || String(err);
  }

  if (configError) {
    log.error('health_config_error', new Error(configError));
    return jsonResponse(503, {
      status: 'error',
      checks: [{ name: 'configuration', status: 'down', error: configError }],
    });
  }

  const checks = await Promise.all([
    probe('firestore', async () => {
      await db.collection('pilotConfigurations').doc('current').get();
      return 'readable';
    }),
    probe('pilot', async () => {
      const status = await readPilotStatus(db);
      if (status !== 'open') {
        throw new Error(`pilot status is "${status}" — not accepting tasks`);
      }
      return status;
    }),
  ]);

  const failed = checks.filter((c) => c.status !== 'up');
  const ok = failed.length === 0;

  if (!ok) log.warn('health_degraded', { failing: failed.map((c) => c.name) });

  return jsonResponse(ok ? 200 : 503, {
    status: ok ? 'ok' : 'degraded',
    checks,
    checkedAt: new Date().toISOString(),
  });
}

export const config = { path: '/api/health' };

export default withNetlifyRequest(healthHandler);
