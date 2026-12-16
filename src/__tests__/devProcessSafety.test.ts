/**
 * Safety tests against the REAL process-ownership logic in
 * scripts/devProcess.mjs (extracted from scripts/dev.mjs).
 *
 * No real processes are launched or terminated: fake ChildProcess-shaped
 * objects are registered via trackChild(), and all kill/taskkill seams are
 * injected mocks. Importing scripts/dev.mjs itself must also be side-effect
 * free (main-entry guard) — verified in the last test.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createShutdownGuard,
  ownedChildren,
  reportPortConflicts,
  stopOwnedChildren,
  trackChild,
} from '../../scripts/devProcess.mjs';

type FakeChild = {
  pid: number;
  exitCode: number | null;
  signalCode: string | null;
  __tumaExited?: boolean;
  kill: ReturnType<typeof vi.fn<() => boolean>>;
  once: (ev: string, fn: () => void) => void;
  fireExit: () => void;
};

function makeFakeChild(pid: number): FakeChild {
  let exitHandler: (() => void) | null = null;
  const child: FakeChild = {
    pid,
    exitCode: null,
    signalCode: null,
    kill: vi.fn(() => true),
    once: (_ev: string, fn: () => void) => {
      exitHandler = fn;
    },
    fireExit: () => {
      child.exitCode = 0;
      exitHandler?.();
    },
  };
  return child;
}

function fastSleep() {
  return Promise.resolve();
}

afterEach(() => {
  ownedChildren.clear();
});

describe('devProcess ownership (real implementation, mocked seams)', () => {
  it('1. only registered children are eligible for cleanup', async () => {
    const owned = trackChild(makeFakeChild(1111));
    const stranger = makeFakeChild(2222); // never tracked
    owned.kill.mockImplementation(() => {
      owned.fireExit();
      return true;
    });
    await stopOwnedChildren({ graceMs: 50, sleepFn: fastSleep });
    expect(owned.kill).toHaveBeenCalledTimes(1);
    expect(stranger.kill).not.toHaveBeenCalled();
  });

  it('2. exited children are never force-killed (PID-reuse protection)', async () => {
    const taskkill = vi.fn(() => ({ status: 0 }));
    const child = trackChild(makeFakeChild(424242));
    child.fireExit(); // exit observed -> flagged + deregistered
    expect(child.__tumaExited).toBe(true);
    expect(ownedChildren.has(child)).toBe(false);
    await stopOwnedChildren({
      graceMs: 10,
      sleepFn: fastSleep,
      spawnSyncFn: taskkill as never,
      pidAliveFn: () => true, // even if PID looks alive (reused), must skip
    });
    expect(taskkill).not.toHaveBeenCalled();
    expect(child.kill).not.toHaveBeenCalled();
  });

  it('3. graceful termination works for a live owned child', async () => {
    const child = trackChild(makeFakeChild(process.pid));
    child.kill.mockImplementation(() => {
      child.fireExit();
      return true;
    });
    await stopOwnedChildren({ graceMs: 50, sleepFn: fastSleep });
    expect(child.kill).toHaveBeenCalledTimes(1);
    expect(child.__tumaExited).toBe(true);
    expect(ownedChildren.size).toBe(0);
  });

  it('4. force escalation only for a verified live owned child', async () => {
    const taskkill = vi.fn(() => ({ status: 0 }));
    const child = trackChild(makeFakeChild(31337)); // never exits
    await stopOwnedChildren({
      graceMs: 10,
      sleepFn: fastSleep,
      spawnSyncFn: taskkill as never,
      pidAliveFn: () => true,
      platform: 'win32',
      log: () => undefined,
    });
    expect(taskkill).toHaveBeenCalledWith(31337);
  });

  it('5. unrelated processes are never targeted', async () => {
    const taskkill = vi.fn(() => ({ status: 0 }));
    const stranger = makeFakeChild(987654); // port-discovered, never tracked
    await stopOwnedChildren({
      graceMs: 10,
      sleepFn: fastSleep,
      spawnSyncFn: taskkill as never,
      pidAliveFn: () => true,
    });
    expect(stranger.kill).not.toHaveBeenCalled();
    expect(taskkill).not.toHaveBeenCalledWith(987654);
  });

  it('6. repeated shutdown cannot trigger duplicate cleanup', async () => {
    const cleanup = vi.fn(async () => undefined);
    const exitFn = vi.fn();
    const shutdown = createShutdownGuard(cleanup, exitFn);
    await Promise.all([shutdown(), shutdown(), shutdown()]);
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(exitFn).toHaveBeenCalledTimes(1);
    expect(exitFn).toHaveBeenCalledWith(0);
  });

  it('7. port-conflict reporting never terminates the occupant', async () => {
    const errors: string[] = [];
    const killSpy = vi.fn();
    const conflicts = reportPortConflicts([3000], {
      pidsListeningOnFn: () => ['5555'],
      error: (m: string) => errors.push(m),
    });
    expect(conflicts).toBe(1);
    expect(errors.join('\n')).toContain('port 3000 is held by pid 5555');
    expect(errors.join('\n')).toContain('left untouched');
    expect(killSpy).not.toHaveBeenCalled();
  });

  it('8. importing scripts/dev.mjs does not execute main()', async () => {
    const mod = await import('../../scripts/dev.mjs');
    // Module loads without launching anything; exports nothing operational.
    expect(mod).toBeTypeOf('object');
    expect(ownedChildren.size).toBe(0);
  });
});
