declare module '../../scripts/devProcess.mjs' {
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
}

declare module '../../scripts/dev.mjs' {
  const value: Record<string, unknown>;
  export default value;
}

declare module '../../scripts/bootstrapSuperAdmin' {
  export const DEFAULT_SUPER_ADMIN_EMAIL: string;
  export const PRODUCTION_PROJECT_ID: string;
  export interface BootstrapOptions {
    email?: string;
    createIfMissing?: boolean;
    dryRun?: boolean;
    targetProjectId?: string;
    confirm?: boolean;
  }
  export interface BootstrapResult {
    status: 'already_bootstrapped' | 'bootstrapped' | 'dry_run_ready' | 'dry_run_missing_auth';
    email: string;
    uid?: string;
    createdAuthUser: boolean;
    createdProfileDoc: boolean;
    updatedProfileDoc: boolean;
  }
  export function runSuperAdminBootstrap(
    deps: {
      authAdmin: {
        getUserByEmail: (email: string) => Promise<{
          uid: string;
          email?: string;
          displayName?: string;
          emailVerified?: boolean;
          disabled?: boolean;
        }>;
        createUser: (props: {
          email: string;
          displayName?: string;
          emailVerified?: boolean;
          disabled?: boolean;
        }) => Promise<{
          uid: string;
          email?: string;
          displayName?: string;
          emailVerified?: boolean;
        }>;
      };
      db: {
        collection: (name: string) => any;
        runTransaction: <T>(fn: (tx: any) => Promise<T>) => Promise<T>;
        app?: { options?: { projectId?: string } };
      };
      serverTimestamp: () => unknown;
    },
    options?: BootstrapOptions,
  ): Promise<BootstrapResult>;
  export function initAdmin(targetProjectId: string): {
    authAdmin: any;
    db: any;
    serverTimestamp: () => unknown;
  };
}

declare module '../../scripts/migrateLegacyHandoverPin' {
  export const MIGRATION_PROJECT_ID: string;
  export const PROTECTED_SCHEMA_VERSION: number;
  export const DEFAULT_BATCH_LIMIT: number;
  export const MAX_BATCH_LIMIT: number;
  export interface MigrationSnapshot {
    taskId: string;
    task: Record<string, unknown> | null;
    handover: Record<string, unknown> | null;
    protected: Record<string, unknown> | null;
  }
  export type MigrationPlan =
    | { status: 'already_migrated'; hasPublicHash: boolean; hasHandoverHash: boolean }
    | { status: 'migrate'; hash: string; hasPublicHash: boolean; hasHandoverHash: boolean }
    | { status: 'manual_review'; reason: 'missing_hash' | 'malformed_hash' | 'mismatched_task_id' | 'protected_malformed'; hasPublicHash: boolean; hasHandoverHash: boolean }
    | { status: 'quarantine'; reason: 'conflicting_valid_hashes' | 'protected_mismatched_task' | 'protected_conflict' | 'mismatched_task_id'; hasPublicHash: boolean; hasHandoverHash: boolean };
  export function isValidSha256Hex(value: unknown): value is string;
  export function hashPin(pin: unknown): string | null;
  export function planLegacyPinMigration(snapshot: MigrationSnapshot): MigrationPlan;
  export interface MigrationEnvironment {
    projectId?: string;
    firestoreEmulatorHost?: string;
    authEmulatorHost?: string;
    hasGoogleApplicationCredentials?: boolean;
    hasServiceAccountJson?: boolean;
    gcProjectId?: string;
    firebaseConfigProjectId?: string;
  }
  export function assertMigrationApplyEnvironment(env: MigrationEnvironment): void;
  export interface MigrationResult {
    mode: 'dry-run' | 'apply';
    scanned: number;
    wouldMigrate: number;
    migrated: number;
    alreadyMigrated: number;
    manualReview: number;
    quarantined: number;
    batchLimit: number;
    remaining: number;
    locations: {
      publicTaskHash: number;
      handoverHash: number;
    };
  }
  export interface MigrationDb {
    app?: { options?: { projectId?: string } };
    collection: (name: string) => {
      get: () => Promise<{
        docs: Array<{
          id: string;
          data: () => Record<string, unknown>;
        }>;
      }>;
    };
    runTransaction: <T>(callback: (transaction: {
      get: (ref: unknown) => Promise<{ exists: boolean; data: () => Record<string, unknown> }>;
      set: (ref: unknown, data: Record<string, unknown>, options?: unknown) => void;
      update: (ref: unknown, data: Record<string, unknown>) => void;
    }) => Promise<T>) => Promise<T>;
  }
  export async function runLegacyPinMigration(
    db: MigrationDb,
    options: {
      mode: 'dry-run' | 'apply';
      batchLimit?: number;
      environment?: MigrationEnvironment;
      serverTimestamp?: () => unknown;
      deleteField?: () => unknown;
    },
  ): Promise<MigrationResult>;
  export function initLegacyPinMigrationDb(): any;
}
