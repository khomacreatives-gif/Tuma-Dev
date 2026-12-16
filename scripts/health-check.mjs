/**
 * Operational health probe for TUMA.
 *
 *   npm run health
 *   node scripts/health-check.mjs --json
 *
 * Exit codes:
 *   0  all checks pass (or pass with warnings only)
 *   1  at least one check is FAIL
 *
 * This is what a monitoring service should call every 1-5 minutes. It is
 * deliberately read-only: it never writes to production data. It checks the
 * things that actually break in this stack — Firestore reachability, auth,
 * required configuration, and whether the pilot config is in a servable state.
 *
 * For the deployed stack use `--url https://<site>/api` to probe the real
 * functions instead of the emulator.
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

// ---------------------------------------------------------------------------
// .env loader (no dependency; real env wins)
// ---------------------------------------------------------------------------
function loadDotEnv() {
  const file = path.resolve(process.cwd(), '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadDotEnv();

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const apiUrlArg = args.indexOf('--url');
const API_URL = apiUrlArg !== -1 ? args[apiUrlArg + 1] : null;

/**
 * Base URL for /api/* probes.
 *
 * `--url` may be given as either the site origin (https://tumamw.com) or a
 * base that already includes /api. Every probe below appends a bare path
 * (/pilot-config, /health, /tasks-create), so we normalise once here.
 *
 * This matters more than it looks: without the /api prefix a SPA host
 * answers any unknown path with index.html and HTTP 200. An access-control
 * probe that accepted that 200 would report "open" as a pass — exactly the
 * false negative this normalisation prevents.
 */
const API_BASE = (() => {
  if (!API_URL) return null;
  const trimmed = API_URL.replace(/\/+$/, '');
  return /\/api$/.test(trimmed) ? trimmed : `${trimmed}/api`;
})();

const results = [];

function record(name, status, detail, ms) {
  results.push({ name, status, detail, ms });
}

async function timed(name, fn, { failOnError = true } = {}) {
  const started = Date.now();
  try {
    const detail = await fn();
    record(name, 'PASS', detail, Date.now() - started);
  } catch (err) {
    record(name, failOnError ? 'FAIL' : 'WARN', err?.message || String(err), Date.now() - started);
  }
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------
function projectId() {
  const v = process.env.FIREBASE_PROJECT_ID || process.env.GCLOUD_PROJECT;
  if (v?.trim()) return v.trim();
  if (process.env.FIRESTORE_EMULATOR_HOST) return 'demo-tumaapp';
  return null;
}

async function checkConfiguration() {
  await timed('Configuration', async () => {
    const missing = [];
    if (!projectId()) missing.push('FIREBASE_PROJECT_ID');
    const production = !process.env.FIRESTORE_EMULATOR_HOST;

    // Provider credentials are only required when talking to the real world.
    if (production) {
      if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) missing.push('FIREBASE_SERVICE_ACCOUNT_JSON');
    }
    if (missing.length) throw new Error(`missing: ${missing.join(', ')}`);
    return `project=${projectId()} mode=${production ? 'production' : 'emulator'}`;
  });

  // Provider keys are a WARN locally, FAIL in production.
  const production = !process.env.FIRESTORE_EMULATOR_HOST;
  const providers = [
    ['PAYCHANGU_SECRET_KEY', 'PayChangu payments'],
    ['PAYCHANGU_WEBHOOK_SECRET', 'PayChangu webhook signatures'],
    ['DIDIT_API_KEY', 'Didit identity sessions'],
    ['DIDIT_WEBHOOK_SECRET', 'Didit webhook signatures'],
  ];
  for (const [key, label] of providers) {
    const present = Boolean(process.env[key]?.trim());
    record(
      `Credential: ${label}`,
      present ? 'PASS' : production ? 'FAIL' : 'WARN',
      present ? 'configured' : 'not configured'
    );
  }
}

async function firestoreBase() {
  const host = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const project = projectId();
  return host
    ? `http://${host}/v1/projects/${project}/databases/(default)/documents`
    : `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
}

async function checkFirestore() {
  await timed('Firestore read', async () => {
    const res = await fetch(`${await firestoreBase()}/pilotConfigurations/current`, {
      headers: process.env.FIRESTORE_EMULATOR_HOST
        ? { Authorization: 'Bearer owner' }
        : {},
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok && res.status !== 404) throw new Error(`HTTP ${res.status}`);
    return res.status === 404 ? 'reachable (no pilot config yet)' : 'reachable';
  });
}

async function checkPilotConfig() {
  if (!API_URL) {
    // Fall back to reading the doc directly.
    await timed('Pilot config', async () => {
      const res = await fetch(`${await firestoreBase()}/pilotConfigurations/current`, {
        headers: process.env.FIRESTORE_EMULATOR_HOST ? { Authorization: 'Bearer owner' } : {},
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404) throw new Error('pilotConfigurations/current does not exist');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const doc = await res.json();
      const status = doc.fields?.status?.stringValue;
      if (status !== 'open') throw new Error(`pilot status is "${status}" (not accepting tasks)`);
      return `status=${status}`;
    });
    return;
  }

  await timed('Pilot config (API)', async () => {
    const res = await fetch(`${API_BASE}/pilot-config`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!body.success) throw new Error(`not ok: ${JSON.stringify(body).slice(0, 120)}`);
    const status = body.config?.status;
    if (status !== 'open') throw new Error(`pilot status is "${status}"`);
    return `status=${status}, initialized=${body.initialized}`;
  });
}

async function checkAuthEmulator() {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  if (!host) {
    record('Auth', 'SKIP', 'no auth emulator configured (production uses real Firebase Auth)');
    return;
  }
  await timed('Auth emulator', async () => {
    const res = await fetch(`http://${host}/`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok && res.status >= 500) throw new Error(`HTTP ${res.status}`);
    return `reachable at ${host}`;
  }, { failOnError: false });
}

async function checkApiEndpoints() {
  if (!API_URL) {
    record('API endpoints', 'SKIP', 'pass --url to probe the deployed functions');
    return;
  }
  const publicEndpoints = ['/pilot-config', '/online-catalogue'];
  for (const ep of publicEndpoints) {
    await timed(`API ${ep}`, async () => {
      const res = await fetch(`${API_BASE}${ep}`, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return 'HTTP 200';
    });
  }

  // The endpoint an external uptime monitor polls. It aggregates the pilot
  // and Firestore checks and must itself report `ok` — if this fails the
  // monitor is firing, so the operator check must agree.
  await timed('API /health (monitor)', async () => {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(12000) });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 200 || body.status !== 'ok') {
      const failing = (body.checks || [])
        .filter((c) => c.status !== 'up')
        .map((c) => `${c.name}: ${c.error}`)
        .join('; ');
      throw new Error(`HTTP ${res.status}${failing ? ` — ${failing}` : ''}`);
    }
    return `checks=${body.checks.length} all up`;
  });

  // A protected endpoint must reject anonymous callers — fail-closed check.
  await timed('API /tasks-create rejects anonymous', async () => {
    const res = await fetch(`${API_BASE}/tasks-create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(10000),
    });
    // A 200 here is always wrong: it means either access control is open or
    // we hit the SPA fallback instead of the function. Both must fail.
    if (res.status !== 401 && res.status !== 403) {
      throw new Error(`expected 401/403, got ${res.status} — access control may be open, or the path did not reach the function`);
    }
    const body = await res.json().catch(() => null);
    if (body?.success !== false || !body?.error) {
      throw new Error('rejected, but the body is not a structured API error (possible SPA fallback)');
    }
    return `HTTP ${res.status} ${body.error}`;
  });
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
console.log(`TUMA health check — ${new Date().toISOString()}\n`);

await checkConfiguration();
await checkFirestore();
await checkPilotConfig();
await checkAuthEmulator();
await checkApiEndpoints();

const icon = { PASS: '✓', WARN: '!', FAIL: '✗', SKIP: '-' };
if (asJson) {
  console.log(JSON.stringify({ ok: !results.some((r) => r.status === 'FAIL'), results }, null, 2));
} else {
  for (const r of results) {
    console.log(`  ${icon[r.status]} ${r.name.padEnd(34)} ${r.status.padEnd(5)} ${r.detail}${r.ms !== undefined ? ` (${r.ms}ms)` : ''}`);
  }
  const fails = results.filter((r) => r.status === 'FAIL').length;
  const warns = results.filter((r) => r.status === 'WARN').length;
  console.log(`\n${results.length - fails - warns} pass, ${warns} warn, ${fails} fail`);
}

process.exit(results.some((r) => r.status === 'FAIL') ? 1 : 0);
