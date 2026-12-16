import crypto from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const MIGRATION_PROJECT_ID = 'demo-tumaapp';
export const PROTECTED_SCHEMA_VERSION = 1;
export const DEFAULT_BATCH_LIMIT = 100;
export const MAX_BATCH_LIMIT = 500;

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

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

export function hashPin(pin: unknown): string | null {
  if (typeof pin !== 'string' || !/^\d{4}$/.test(pin)) return null;
  return crypto.createHash('sha256').update(pin.trim(), 'utf8').digest('hex');
}

export function planLegacyPinMigration(snapshot: MigrationSnapshot): MigrationPlan {
  const publicHash = snapshot.task?.securityPinHash;
  const handoverHash = snapshot.handover?.securityPinHash;
  const plaintextPin = snapshot.handover?.securityPin;
  const hasPublicHash = publicHash !== undefined && publicHash !== null;
  const hasHandoverHash = handoverHash !== undefined && handoverHash !== null;

  if (snapshot.protected !== null) {
    const protectedData = snapshot.protected;
    if (protectedData.taskId !== snapshot.taskId) {
      return { status: 'quarantine', reason: 'protected_mismatched_task', hasPublicHash, hasHandoverHash };
    }
    const schemaVersion = protectedData.schemaVersion;
    if (schemaVersion !== undefined && schemaVersion !== PROTECTED_SCHEMA_VERSION) {
      return { status: 'manual_review', reason: 'protected_malformed', hasPublicHash, hasHandoverHash };
    }
    const protectedHash = protectedData.securityPinHash;
    if (!isValidSha256Hex(protectedHash)) {
      return { status: 'manual_review', reason: 'protected_malformed', hasPublicHash, hasHandoverHash };
    }

    const legacyHashes = new Set<string>();
    if (isValidSha256Hex(publicHash)) legacyHashes.add(publicHash.toLowerCase());
    if (isValidSha256Hex(handoverHash)) legacyHashes.add(handoverHash.toLowerCase());
    const plaintextHash = hashPin(plaintextPin);
    if (plaintextHash) legacyHashes.add(plaintextHash);

    if (legacyHashes.size > 1) {
      return { status: 'quarantine', reason: 'protected_conflict', hasPublicHash, hasHandoverHash };
    }
    if (legacyHashes.size === 1 && !legacyHashes.has(protectedHash.toLowerCase())) {
      return { status: 'quarantine', reason: 'protected_conflict', hasPublicHash, hasHandoverHash };
    }

    if (!hasPublicHash && !hasHandoverHash) {
      return { status: 'already_migrated', hasPublicHash, hasHandoverHash };
    }
    return { status: 'migrate', hash: protectedHash.toLowerCase(), hasPublicHash, hasHandoverHash };
  }

  if (snapshot.handover !== null &&
      typeof snapshot.handover.taskId === 'string' &&
      snapshot.handover.taskId !== snapshot.taskId) {
    return { status: 'quarantine', reason: 'mismatched_task_id', hasPublicHash, hasHandoverHash };
  }

  const validHashes = new Set<string>();
  if (isValidSha256Hex(publicHash)) validHashes.add(publicHash.toLowerCase());
  if (isValidSha256Hex(handoverHash)) validHashes.add(handoverHash.toLowerCase());
  const plaintextHash = hashPin(plaintextPin);
  if (plaintextHash) validHashes.add(plaintextHash);

  if (validHashes.size > 1) {
    return { status: 'quarantine', reason: 'conflicting_valid_hashes', hasPublicHash, hasHandoverHash };
  }
  if (validHashes.size === 1) {
    if ((hasPublicHash && !isValidSha256Hex(publicHash)) ||
        (hasHandoverHash && !isValidSha256Hex(handoverHash))) {
      return { status: 'manual_review', reason: 'malformed_hash', hasPublicHash, hasHandoverHash };
    }
    return { status: 'migrate', hash: [...validHashes][0], hasPublicHash, hasHandoverHash };
  }

  if (hasPublicHash || hasHandoverHash) {
    return { status: 'manual_review', reason: 'malformed_hash', hasPublicHash, hasHandoverHash };
  }
  return { status: 'manual_review', reason: 'missing_hash', hasPublicHash, hasHandoverHash };
}

export interface MigrationEnvironment {
  projectId?: string;
  firestoreEmulatorHost?: string;
  authEmulatorHost?: string;
  hasGoogleApplicationCredentials?: boolean;
  hasServiceAccountJson?: boolean;
  gcProjectId?: string;
  firebaseConfigProjectId?: string;
}

export function assertMigrationApplyEnvironment(env: MigrationEnvironment): void {
  if (env.projectId !== MIGRATION_PROJECT_ID ||
      env.gcProjectId && env.gcProjectId !== MIGRATION_PROJECT_ID ||
      env.firebaseConfigProjectId && env.firebaseConfigProjectId !== MIGRATION_PROJECT_ID) {
    throw new Error('Apply mode is restricted to project demo-tumaapp.');
  }
  if (!env.firestoreEmulatorHost ||
      !/^127\.0\.0\.1:\d+$/.test(env.firestoreEmulatorHost) &&
      !/^localhost:\d+$/.test(env.firestoreEmulatorHost)) {
    throw new Error('Apply mode requires a loopback FIRESTORE_EMULATOR_HOST.');
  }
  if (!env.authEmulatorHost ||
      !/^127\.0\.0\.1:\d+$/.test(env.authEmulatorHost) &&
      !/^localhost:\d+$/.test(env.authEmulatorHost)) {
    throw new Error('Apply mode requires a loopback FIREBASE_AUTH_EMULATOR_HOST.');
  }
  if (env.hasGoogleApplicationCredentials || env.hasServiceAccountJson) {
    throw new Error('Apply mode refuses external Firebase credentials.');
  }
}

interface MigrationDb {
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

export async function runLegacyPinMigration(
  db: MigrationDb,
  options: {
    mode: 'dry-run' | 'apply';
    batchLimit?: number;
    environment?: MigrationEnvironment;
    serverTimestamp?: () => unknown;
    deleteField?: () => unknown;
  }
): Promise<MigrationResult> {
  const batchLimit = Math.max(1, Math.min(options.batchLimit ?? DEFAULT_BATCH_LIMIT, MAX_BATCH_LIMIT));
  if (options.mode === 'apply') {
    assertMigrationApplyEnvironment(options.environment || {});
  }

  const taskSnapshot = await db.collection('tasks').get();
  const taskDocs = taskSnapshot.docs.slice(0, 5000);
  const result: MigrationResult = {
    mode: options.mode,
    scanned: taskDocs.length,
    wouldMigrate: 0,
    migrated: 0,
    alreadyMigrated: 0,
    manualReview: 0,
    quarantined: 0,
    batchLimit,
    remaining: 0,
    locations: { publicTaskHash: 0, handoverHash: 0 },
  };

  let writesUsed = 0;
  for (const taskDoc of taskDocs) {
    const taskRef = (db.collection('tasks') as any).doc(taskDoc.id);
    const handoverRef = taskRef.collection('secrets').doc('handover');
    const protectedRef = taskRef.collection('secrets').doc('handover_verification');
    const [taskSnap, handoverSnap, protectedSnap] = await Promise.all([
      taskRef.get(),
      handoverRef.get(),
      protectedRef.get(),
    ]);

    const snapshot: MigrationSnapshot = {
      taskId: taskDoc.id,
      task: taskSnap.exists ? taskSnap.data() : null,
      handover: handoverSnap.exists ? handoverSnap.data() : null,
      protected: protectedSnap.exists ? protectedSnap.data() : null,
    };
    if (!snapshot.task) continue;

    if (snapshot.task.securityPinHash !== undefined) result.locations.publicTaskHash++;
    if (snapshot.handover?.securityPinHash !== undefined) result.locations.handoverHash++;

    const plan = planLegacyPinMigration(snapshot);
    if (plan.status === 'already_migrated') {
      result.alreadyMigrated++;
      continue;
    }
    if (plan.status === 'manual_review') {
      result.manualReview++;
      continue;
    }
    if (plan.status === 'quarantine') {
      result.quarantined++;
      continue;
    }

    result.wouldMigrate++;
    if (options.mode !== 'apply' || writesUsed >= batchLimit) {
      if (options.mode === 'apply') result.remaining++;
      continue;
    }

    await db.runTransaction(async (transaction) => {
      const [freshTask, freshHandover, freshProtected] = await Promise.all([
        transaction.get(taskRef),
        transaction.get(handoverRef),
        transaction.get(protectedRef),
      ]);
      const freshSnapshot: MigrationSnapshot = {
        taskId: taskDoc.id,
        task: freshTask.exists ? freshTask.data() : null,
        handover: freshHandover.exists ? freshHandover.data() : null,
        protected: freshProtected.exists ? freshProtected.data() : null,
      };
      const freshPlan = planLegacyPinMigration(freshSnapshot);
      if (freshPlan.status !== 'migrate') return;

      transaction.set(protectedRef, {
        taskId: taskDoc.id,
        securityPinHash: freshPlan.hash,
        schemaVersion: PROTECTED_SCHEMA_VERSION,
        migratedFrom: [
          ...(freshSnapshot.task?.securityPinHash !== undefined ? ['public_task'] : []),
          ...(freshSnapshot.handover?.securityPinHash !== undefined ? ['handover_secret'] : []),
          ...(freshSnapshot.task?.securityPinHash === undefined &&
              freshSnapshot.handover?.securityPinHash === undefined ? ['plaintext_handover_pin'] : []),
        ],
        updatedAt: options.serverTimestamp?.(),
        migratedAt: options.serverTimestamp?.(),
      }, { merge: true });

      if (freshSnapshot.task?.securityPinHash !== undefined) {
        transaction.update(taskRef, { securityPinHash: options.deleteField?.() });
      }
      if (freshSnapshot.handover?.securityPinHash !== undefined) {
        transaction.update(handoverRef, { securityPinHash: options.deleteField?.() });
      }
    });
    result.migrated++;
    writesUsed++;
  }

  if (options.mode === 'apply') result.remaining = Math.max(0, result.wouldMigrate - result.migrated);
  return result;
}

export function initLegacyPinMigrationDb() {
  if (getApps().length) throw new Error('Existing Firebase Admin app identity is unknown; refusing to continue.');
  if (process.env.FIRESTORE_EMULATOR_HOST === undefined ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST === undefined ||
      process.env.GCLOUD_PROJECT !== MIGRATION_PROJECT_ID) {
    throw new Error('Migration CLI requires the demo-tumaapp emulator environment.');
  }
  const app = initializeApp({ projectId: MIGRATION_PROJECT_ID });
  return getFirestore(app);
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.replace(/\\/g, '/').endsWith('/migrateLegacyHandoverPin.ts');

if (isDirectExecution) {
  const argv = process.argv.slice(2);
  const mode = argv.includes('--apply') ? 'apply' : argv.includes('--dry-run') ? 'dry-run' : '';
  const projectIndex = argv.indexOf('--project');
  const limitIndex = argv.indexOf('--limit');
  const projectId = projectIndex >= 0 ? argv[projectIndex + 1] : '';
  const batchLimit = limitIndex >= 0 ? Number(argv[limitIndex + 1]) : DEFAULT_BATCH_LIMIT;

  if (!mode) {
    console.error('Use --dry-run or --apply. Apply is emulator-only.');
    process.exit(1);
  }
  if (projectId !== MIGRATION_PROJECT_ID) {
    console.error('Migration requires --project demo-tumaapp.');
    process.exit(1);
  }
  if (!Number.isFinite(batchLimit) || batchLimit < 1 || batchLimit > MAX_BATCH_LIMIT) {
    console.error(`--limit must be between 1 and ${MAX_BATCH_LIMIT}.`);
    process.exit(1);
  }

  try {
    const db = mode === 'apply' ? initLegacyPinMigrationDb() : initLegacyPinMigrationDb();
    const result = await runLegacyPinMigration(db as unknown as MigrationDb, {
      mode,
      batchLimit,
      environment: {
        projectId: MIGRATION_PROJECT_ID,
        gcProjectId: process.env.GCLOUD_PROJECT,
        firebaseConfigProjectId: undefined,
        firestoreEmulatorHost: process.env.FIRESTORE_EMULATOR_HOST,
        authEmulatorHost: process.env.FIREBASE_AUTH_EMULATOR_HOST,
        hasGoogleApplicationCredentials: process.env.GOOGLE_APPLICATION_CREDENTIALS !== undefined,
        hasServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON !== undefined,
      },
      serverTimestamp: () => FieldValue.serverTimestamp(),
      deleteField: () => FieldValue.delete(),
    });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Migration failed.');
    process.exit(1);
  }
}
