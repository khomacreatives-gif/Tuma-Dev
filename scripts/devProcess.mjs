/**
 * Process ownership for scripts/dev.mjs — extracted for direct unit testing.
 *
 * Safety model (unchanged from the inline implementation):
 *  - Only child processes spawned and registered by this launcher session
 *    (`ownedChildren`) are ever eligible for termination.
 *  - Port lookups (`pidsListeningOn`) are reporting-only diagnostics; a PID
 *    discovered via a port is never a termination target.
 *  - The child's own `exit` event (plus Node's `exitCode`/`signalCode`) is
 *    the authoritative liveness/identity signal. `process.kill(pid, 0)`
 *    only proves *some* process holds that PID, so it is never sufficient
 *    on its own to authorise a PID-based force command (PID-reuse guard).
 *  - Graceful `child.kill()` first; force escalation (`taskkill /F /T` on
 *    Windows, `SIGKILL` on POSIX) only for owned children whose exit has
 *    not been observed.
 *  - Shutdown is idempotent: one cleanup, one exit.
 *
 * All process-touching seams are injectable for tests. Production defaults
 * use the real `node:child_process` implementations.
 */
import { spawnSync } from 'node:child_process';

/** @typedef {{ pid?: number, exitCode?: number | null, signalCode?: string | null, __tumaExited?: boolean, kill: (signal?: string) => boolean, once: (ev: string, fn: () => void) => void }} OwnedChildLike */

/** @type {Set<OwnedChildLike>} */
export const ownedChildren = new Set();

export function trackChild(child) {
  if (!child || !child.pid) return child;
  child.__tumaExited = false;
  child.once('exit', () => {
    child.__tumaExited = true;
    ownedChildren.delete(child);
  });
  ownedChildren.add(child);
  return child;
}

export function pidAlive(pid, killFn = (p, s) => process.kill(p, s)) {
  try {
    killFn(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Terminate only owned children: graceful first, gated force escalation.
 *
 * @param {object} [deps]
 * @param {(pid: number, signal?: number|string) => void} [deps.killFn]
 * @param {() => {status?: number|null}} [deps.spawnSyncFn] defaults to spawnSync('taskkill', …)
 * @param {(pid: number) => boolean} [deps.pidAliveFn]
 * @param {(ms: number) => Promise<void>} [deps.sleepFn]
 * @param {number} [deps.graceMs]
 * @param {string} [deps.platform]
 * @param {(msg: string) => void} [deps.log]
 */
export async function stopOwnedChildren(deps = {}) {
  const killFn = deps.killFn ?? ((p, s) => process.kill(p, s));
  const alive = deps.pidAliveFn ?? ((pid) => pidAlive(pid, killFn));
  const sleepFn = deps.sleepFn ?? defaultSleep;
  const graceMs = deps.graceMs ?? 5000;
  const platform = deps.platform ?? process.platform;
  const log = deps.log ?? ((m) => console.log(m));
  const runTaskkill =
    deps.spawnSyncFn ??
    ((pid) => spawnSync('taskkill', ['/PID', String(pid), '/F', '/T'], { stdio: 'ignore' }));

  const children = [...ownedChildren];
  for (const child of children) {
    if (child.__tumaExited) continue;
    try {
      child.kill();
    } catch {
      /* already gone */
    }
  }
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline) {
    if (children.every((c) => c.__tumaExited || !c.pid)) return;
    await sleepFn(250);
  }
  for (const child of children) {
    const exited =
      child.__tumaExited || child.exitCode != null || child.signalCode != null;
    if (!child.pid) continue;
    if (exited) {
      log(`    owned pid ${child.pid} already exited — not force-terminating (PID may be reused)`);
      continue;
    }
    if (!alive(child.pid)) continue;
    const numeric = Number(child.pid);
    if (!Number.isInteger(numeric) || numeric <= 0) continue;
    try {
      if (platform === 'win32') {
        runTaskkill(numeric);
      } else {
        killFn(numeric, 'SIGKILL');
      }
      log(`    force-stopped owned pid ${numeric}`);
    } catch {
      /* already gone */
    }
  }
  ownedChildren.clear();
}

/** Discover listening PIDs for a port. REPORTING ONLY — never a kill list. */
export function pidsListeningOn(port, deps = {}) {
  const run = deps.spawnSyncFn ?? spawnSync;
  const platform = deps.platform ?? process.platform;
  const pids = new Set();
  if (platform === 'win32') {
    let out = '';
    try {
      out = run('netstat', ['-ano'], { encoding: 'utf8' }).stdout || '';
    } catch {
      return [];
    }
    for (const line of String(out).split(/\r?\n/)) {
      if (!/LISTENING/i.test(line)) continue;
      const parts = line.trim().split(/\s+/);
      if (parts[1] && parts[1].endsWith(`:${port}`) && parts[parts.length - 1]) {
        pids.add(parts[parts.length - 1]);
      }
    }
  } else {
    try {
      const out = run('lsof', ['-ti', `tcp:${port}`], { encoding: 'utf8' }).stdout || '';
      for (const pid of String(out).split(/\s+/).filter(Boolean)) pids.add(pid.trim());
    } catch {
      /* lsof unavailable — fall through to no-op */
    }
  }
  return [...pids];
}

/** Report (never terminate) whatever is listening on the given ports. */
export function reportPortConflicts(ports, deps = {}) {
  const discover = deps.pidsListeningOnFn ?? ((p) => pidsListeningOn(p, deps));
  const error = deps.error ?? ((m) => console.error(m));
  let conflicts = 0;
  for (const port of ports) {
    const pids = discover(port);
    if (pids.length === 0) continue;
    conflicts += pids.length;
    for (const pid of pids) {
      error(`    port ${port} is held by pid ${pid} (not started by this session — left untouched)`);
    }
  }
  if (conflicts > 0) {
    error('    Stop that process manually (or free the port), then retry. This script will not kill processes it did not start.');
  }
  return conflicts;
}

/** Idempotent shutdown guard: first invocation runs, repeats are no-ops. */
export function createShutdownGuard(cleanup, exitFn = (code) => process.exit(code)) {
  let shuttingDown = false;
  return async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    await cleanup();
    exitFn(0);
  };
}
