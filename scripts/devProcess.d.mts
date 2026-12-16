export const ownedChildren: Set<unknown>;
export function trackChild<T>(child: T): T;
export function pidAlive(
  pid: number,
  killFn?: (pid: number, signal?: number | string) => void,
): boolean;
export function stopOwnedChildren(deps?: {
  killFn?: (pid: number, signal?: number | string) => void;
  spawnSyncFn?: (pid: number) => unknown;
  pidAliveFn?: (pid: number) => boolean;
  sleepFn?: (ms: number) => Promise<void>;
  graceMs?: number;
  platform?: string;
  log?: (msg: string) => void;
}): Promise<void>;
export function pidsListeningOn(
  port: number,
  deps?: {
    spawnSyncFn?: (...args: unknown[]) => { stdout?: string };
    platform?: string;
  },
): string[];
export function reportPortConflicts(
  ports: number[],
  deps?: {
    pidsListeningOnFn?: (port: number) => string[];
    spawnSyncFn?: (...args: unknown[]) => { stdout?: string };
    platform?: string;
    error?: (msg: string) => void;
  },
): number;
export function createShutdownGuard(
  cleanup: () => Promise<void>,
  exitFn?: (code: number) => void,
): () => Promise<void>;
