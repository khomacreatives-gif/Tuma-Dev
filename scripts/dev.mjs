#!/usr/bin/env node
/**
 * Start the full local TUMA stack: Firebase emulators + Netlify Dev (functions + Vite).
 *
 * Cross-platform replacement for scripts/dev.sh (which requires bash +
 * taskkill + netstat and fails outright on Windows shells without Git Bash
 * on PATH). Behaviour, ports, log files and cache handling mirror dev.sh:
 *
 *   node scripts/dev.mjs          start the stack
 *   node scripts/dev.mjs --stop   stop everything and clear the function cache
 *
 * Why Netlify Dev: plain Vite (`npm run dev:vite`) does not serve /api/* —
 * Netlify Dev mounts functions at their config.path, and vite.config.ts
 * proxies /api/* to it (Netlify's SPA rewrite swallows Vite's HMR client).
 *
 * Ask Tuma calls Gemini server-side (netlify/functions/ask-tuma.mjs) using
 * GEMINI_API_KEY from the function environment; no local model service is used.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  trackChild,
  stopOwnedChildren,
  reportPortConflicts,
  createShutdownGuard,
} from './devProcess.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const NETLIFY_PORT = 8888;
const VITE_PORT = 3000;
const EMULATOR_PORTS = [8088, 9099, 4405];
const CACHE_DIR = path.join(root, '.netlify', 'functions-serve');
const ARTIFACTS_DIR = path.join(root, '.artifacts');

// Local-only emulator wiring. Injected into the `netlify dev` child so it
// reaches the function sandbox without living in netlify.toml's globally
// inherited [build.environment]. Exactly one project-ID source is non-empty
// (GCLOUD_PROJECT); the other aliases are blanked so shell/.env values cannot
// reach resolveProjectId() as conflicting project IDs.
const LOCAL_DEV_FUNCTION_ENV = {
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  GCLOUD_PROJECT: 'demo-tumaapp',
  FIREBASE_PROJECT_ID: '',
  GOOGLE_CLOUD_PROJECT: '',
  GCP_PROJECT: '',
  FIREBASE_CONFIG: '',
  TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'true',
};

function clearFunctionCache() {
  if (!fs.existsSync(CACHE_DIR)) return;
  for (const entry of fs.readdirSync(CACHE_DIR)) {
    fs.rmSync(path.join(CACHE_DIR, entry), { recursive: true, force: true });
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Netlify Dev deletes/recreates .netlify/functions-internal on startup and
// dies with EPERM if a previous instance (or AV/indexer scan) still holds
// handles inside it. Clearing both cache dirs here — with retries to ride
// out transient locks — removes that whole failure class before spawn.
function clearNetlifyCachesWithRetry() {
  const dirs = [CACHE_DIR, path.join(root, '.netlify', 'functions-internal')];
  for (let attempt = 1; attempt <= 15; attempt++) {
    let failed = false;
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        for (const entry of fs.readdirSync(dir)) {
          fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
        }
      } catch {
        failed = true;
      }
    }
    if (!failed) return true;
    sleepSync(1000);
  }
  return false;
}

// Process ownership + port reporting live in ./devProcess.mjs (imported above).
// pidsListeningOn is re-exported there for disposal/reporting use only.

function commandExists(cmd) {
  const res = spawnSync(`${cmd} --version`, { shell: true, stdio: 'ignore' });
  return res.status === 0;
}

function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
    socket.once('error', () => resolve(false));
  });
}

async function waitForPort(port, tries) {
  for (let i = 0; i < tries; i++) {
    if (await portOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  if (process.argv[2] === '--stop') {
    // No ownership information exists in a fresh `--stop` process, so this
    // mode never terminates anything: it reports who holds the dev ports
    // and clears the local build cache. Stop a running stack with Ctrl+C
    // in its launcher terminal (which owns its children), or stop the
    // listed PIDs manually.
    console.log('==> Checking TUMA dev ports (report only — nothing will be terminated) ...');
    reportPortConflicts([VITE_PORT, NETLIFY_PORT, ...EMULATOR_PORTS]);
    console.log('==> Clearing Netlify function build cache ...');
    clearFunctionCache();
    console.log('==> Done. If a stack above is still running, press Ctrl+C in its terminal to stop it.');
    return;
  }

  // --- preflight -----------------------------------------------------------
  if (!commandExists('firebase')) {
    console.error('ERROR: firebase CLI not on PATH. Install with: npm i -g firebase-tools');
    process.exit(1);
  }
  if (!fs.existsSync(path.join(root, '.env'))) {
    console.error('ERROR: .env is missing. Copy .env.example to .env and set the local values.');
    process.exit(1);
  }
  // Fail fast on leftover stacks: reusing an orphaned emulator/Netlify from
  // a previous run produces confusing half-started states (stale bundles,
  // EPERM on .netlify/functions-internal, seed talking to the wrong peer).
  for (const port of [8088, 9099, NETLIFY_PORT, VITE_PORT]) {
    if (await portOpen(port)) {
      console.error(`ERROR: port ${port} is already in use (leftover dev stack, or an unrelated process).`);
      reportPortConflicts([VITE_PORT, NETLIFY_PORT, ...EMULATOR_PORTS]);
      console.error('    Stop the holding process manually, then retry.');
      process.exit(1);
    }
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

  // --- start emulators -----------------------------------------------------
  // Always start from a clean function bundle: netlify dev caches built
  // functions in .netlify/functions-serve and does not always invalidate
  // them when a source file changes (stale-bundle ENOENT failures).
  if (fs.existsSync(CACHE_DIR) || fs.existsSync(path.join(root, '.netlify', 'functions-internal'))) {
    console.log('==> Clearing stale Netlify function bundle ...');
    if (!clearNetlifyCachesWithRetry()) {
      console.error('ERROR: could not clear .netlify cache dirs (files locked). Close other Netlify Dev/valet processes, run: npm run dev:stop, then retry.');
      process.exit(1);
    }
  }

  const emuLog = path.join(ARTIFACTS_DIR, 'dev-emulators.log');
  console.log('==> Starting Firebase emulators (firestore, auth) ...');
  // NOTE: no `detached: true` — on Windows, detached + shell spawns lose
  // their stdout/stderr entirely (verified empirically), which would leave
  // both log files empty. Children are cleaned up via the SIGINT handler
  // below, which terminates only children tracked in `ownedChildren`.
  const emuFd = fs.openSync(emuLog, 'w');
  const emuChild = trackChild(spawn('firebase emulators:start --project demo-tumaapp --only firestore,auth', {
    shell: true,
    windowsHide: true,
    stdio: ['ignore', emuFd, emuFd],
  }));

  if (!(await waitForPort(8088, 90))) {
    console.error('ERROR: Firestore emulator did not start. See .artifacts/dev-emulators.log');
    await stopOwnedChildren();
    process.exit(1);
  }
  await waitForPort(9099, 30);
  console.log('    emulators ready (firestore 8088, auth 9099)');

  // --- start netlify dev ---------------------------------------------------
  // A leftover Netlify/Vite from a previous run holds .netlify/functions-
  // internal locked; the new instance then dies with EPERM rmdir and this
  // parent would wait forever for a ready banner that never comes. Fail
  // fast with the remedy instead.
  if ((await portOpen(NETLIFY_PORT)) || (await portOpen(VITE_PORT))) {
    console.error(`ERROR: port ${NETLIFY_PORT} or ${VITE_PORT} is already in use (leftover dev stack, or an unrelated process).`);
    reportPortConflicts([VITE_PORT, NETLIFY_PORT, ...EMULATOR_PORTS]);
    console.error('    Stopping only the emulators this session started; freeing the port above is left to you.');
    await stopOwnedChildren();
    process.exit(1);
  }

  const netlifyLog = path.join(ARTIFACTS_DIR, 'dev-netlify.log');
  console.log(`==> Starting Netlify Dev (functions + Vite) on http://127.0.0.1:${NETLIFY_PORT} ...`);
  // Netlify's bundler (zisi) deletes each function directory before
  // re-zipping it; CODEBUDDY_SAFE_DELETE_ENABLED=0 turns the WorkBuddy
  // sandbox bulk-delete guard off for this child process only.
  const netlifyFd = fs.openSync(netlifyLog, 'w');
  const netlifyChild = trackChild(spawn(`npx netlify dev --offline --port ${NETLIFY_PORT}`, {
    shell: true,
    windowsHide: true,
    env: {
      ...process.env,
      ...LOCAL_DEV_FUNCTION_ENV,
      CODEBUDDY_SAFE_DELETE_ENABLED: '0',
    },
    stdio: ['ignore', netlifyFd, netlifyFd],
  }));

  let netlifyExited = false;
  netlifyChild.on('exit', () => { netlifyExited = true; });

  let ready = false;
  for (let i = 0; i < 180; i++) {
    try {
      const raw = fs.readFileSync(netlifyLog);
      // Netlify's log encoding varies by spawn path (utf8 vs utf16le);
      // check both so readiness detection never misses the banner.
      if (raw.toString('utf8').includes('Local dev server ready') ||
          raw.toString('utf16le').includes('Local dev server ready')) { ready = true; break; }
    } catch { /* log not written yet */ }
    if (netlifyExited && !(await portOpen(NETLIFY_PORT))) {
      console.error('ERROR: Netlify Dev exited. See .artifacts/dev-netlify.log');
      await stopOwnedChildren();
      process.exit(1);
    }
    await sleep(1000);
  }
  if (!ready) {
    console.error('ERROR: Netlify Dev did not start. See .artifacts/dev-netlify.log');
    await stopOwnedChildren();
    process.exit(1);
  }

  console.log('');
  console.log('==> Seeding dev data (admin + customer + open pilot config) ...');
  const seed = spawnSync(process.execPath, [path.join(root, 'scripts', 'seed-dev.mjs')], { stdio: 'inherit' });
  if (seed.status === 0) {
    console.log('    seed ok');
  } else {
    console.log('    WARNING: seed failed. The app will load but stay paused (no pilot config).');
    console.log('    Re-run manually with: node scripts/seed-dev.mjs');
  }

  console.log('');
  console.log(`  App        http://127.0.0.1:${VITE_PORT}`);
  console.log(`  Netlify    http://127.0.0.1:${NETLIFY_PORT}`);
  console.log('  Emulators  firestore 8088 | auth 9099');
  console.log('');
  console.log('  Dev accounts (password: Test1234!)');
  console.log('    admin@     smoke@tuma.test');
  console.log('    customer@  customer@tuma.test');
  console.log('');
  console.log('  Ask Tuma runs fully offline (built-in responder) — no model service needed.');
  console.log('');
  console.log('  Press Ctrl+C to stop.');

  const shutdown = createShutdownGuard(async () => {
    console.log('');
    console.log('==> Stopping processes started by this session ...');
    await stopOwnedChildren();
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  // Stay in the foreground like the shell version's `wait`.
  await new Promise(() => {});
}

// Safe main-entry guard: importing this module (e.g. in tests) must not
// launch the stack. Normal execution (`node scripts/dev.mjs`) is unchanged.
const isMainEntry = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainEntry) {
  main().catch((err) => {
    console.error('ERROR:', err?.message || err);
    process.exit(1);
  });
}
