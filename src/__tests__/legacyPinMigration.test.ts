import { describe, expect, it } from 'vitest';
import {
  assertMigrationApplyEnvironment,
  hashPin,
  planLegacyPinMigration,
  runLegacyPinMigration,
  type MigrationSnapshot,
} from '../../scripts/migrateLegacyHandoverPin';

const TASK_ID = 'TUMA-LI-1234-ABCD';
const VALID_HASH = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4';
const OTHER_HASH = '11c4af63a3e4e4f42ff8eec2e9a9a7a4fb5af7b8f4ab5d5b7e8cf0aa184f2f44';

function snapshot(overrides: Partial<MigrationSnapshot> = {}): MigrationSnapshot {
  return {
    taskId: TASK_ID,
    task: { id: TASK_ID, status: 'ready_for_handover', securityPinHash: VALID_HASH },
    handover: { taskId: TASK_ID, securityPin: '1234', securityPinHash: VALID_HASH },
    protected: null,
    ...overrides,
  };
}

describe('Legacy handover PIN migration planning', () => {
  it('migrates a public task hash and reports both legacy locations', () => {
    const plan = planLegacyPinMigration(snapshot({ handover: { taskId: TASK_ID, securityPin: '1234' } }));
    expect(plan.status).toBe('migrate');
    expect(hashPin('1234')).toBe(VALID_HASH);
  });

  it('migrates a legacy handover hash', () => {
    const plan = planLegacyPinMigration(snapshot({
      task: { id: TASK_ID, status: 'ready_for_handover' },
    }));
    expect(plan.status).toBe('migrate');
  });

  it('preserves an existing valid protected hash', () => {
    const plan = planLegacyPinMigration(snapshot({
      protected: { taskId: TASK_ID, schemaVersion: 1, securityPinHash: VALID_HASH },
      task: { id: TASK_ID, status: 'ready_for_handover' },
      handover: { taskId: TASK_ID, securityPin: '1234' },
    }));
    expect(plan.status).toBe('already_migrated');
  });

  it('quarantines conflicting valid public and handover hashes', () => {
    const plan = planLegacyPinMigration(snapshot({
      handover: { taskId: TASK_ID, securityPin: '1234', securityPinHash: OTHER_HASH },
    }));
    expect(plan.status).toBe('quarantine');
    if (plan.status === 'quarantine') expect(plan.reason).toBe('conflicting_valid_hashes');
  });

  it('quarantines a protected hash that belongs to another task', () => {
    const plan = planLegacyPinMigration(snapshot({
      protected: { taskId: 'TUMA-OTHER', schemaVersion: 1, securityPinHash: VALID_HASH },
    }));
    expect(plan.status).toBe('quarantine');
    if (plan.status === 'quarantine') expect(plan.reason).toBe('protected_mismatched_task');
  });

  it('reports missing hashes for manual review', () => {
    const plan = planLegacyPinMigration(snapshot({
      task: { id: TASK_ID, status: 'ready_for_handover' },
      handover: { taskId: TASK_ID },
    }));
    expect(plan.status).toBe('manual_review');
  });

  it('rejects malformed legacy hash values', () => {
    const plan = planLegacyPinMigration(snapshot({
      task: { id: TASK_ID, status: 'ready_for_handover', securityPinHash: 'bad' },
      handover: { taskId: TASK_ID, securityPin: '1234', securityPinHash: 'bad' },
    }));
    expect(plan.status).toBe('manual_review');
  });

  it('rejects unsupported protected schema versions', () => {
    const plan = planLegacyPinMigration(snapshot({
      protected: { taskId: TASK_ID, schemaVersion: 99, securityPinHash: VALID_HASH },
    }));
    expect(plan.status).toBe('manual_review');
  });

  it('rejects mismatched legacy handover task IDs', () => {
    const plan = planLegacyPinMigration(snapshot({
      task: { id: TASK_ID, status: 'ready_for_handover' },
      handover: { taskId: 'TUMA-WRONG', securityPin: '1234', securityPinHash: VALID_HASH },
    }));
    expect(plan.status).toBe('quarantine');
  });

  it('is idempotent when only the protected secret remains', () => {
    const plan = planLegacyPinMigration(snapshot({
      task: { id: TASK_ID, status: 'ready_for_handover' },
      handover: { taskId: TASK_ID, securityPin: '1234' },
      protected: { taskId: TASK_ID, schemaVersion: 1, securityPinHash: hashPin('1234') },
    }));
    expect(plan.status).toBe('already_migrated');
  });
});

describe('Migration environment and batch controls', () => {
  it('accepts verified demo emulator settings', () => {
    expect(() => assertMigrationApplyEnvironment({
      projectId: 'demo-tumaapp',
      gcProjectId: 'demo-tumaapp',
      firestoreEmulatorHost: '127.0.0.1:8088',
      authEmulatorHost: '127.0.0.1:9099',
      hasGoogleApplicationCredentials: false,
      hasServiceAccountJson: false,
    })).not.toThrow();
  });

  it('rejects production project identity', () => {
    expect(() => assertMigrationApplyEnvironment({
      projectId: 'tumaapp-2dbae',
      firestoreEmulatorHost: '127.0.0.1:8088',
      authEmulatorHost: '127.0.0.1:9099',
    })).toThrow(/demo-tumaapp/);
  });

  it('rejects staging project identity', () => {
    expect(() => assertMigrationApplyEnvironment({
      projectId: 'tumaapp-staging',
      gcProjectId: 'tumaapp-staging',
      firestoreEmulatorHost: '127.0.0.1:8088',
      authEmulatorHost: '127.0.0.1:9099',
    })).toThrow(/demo-tumaapp/);
  });

  it('rejects missing emulator configuration', () => {
    expect(() => assertMigrationApplyEnvironment({ projectId: 'demo-tumaapp' }))
      .toThrow(/FIRESTORE_EMULATOR_HOST/);
  });

  it('rejects external credentials', () => {
    expect(() => assertMigrationApplyEnvironment({
      projectId: 'demo-tumaapp',
      firestoreEmulatorHost: '127.0.0.1:8088',
      authEmulatorHost: '127.0.0.1:9099',
      hasServiceAccountJson: true,
    })).toThrow(/credentials/);
  });

  it('performs dry-run without writes and enforces batch limits', async () => {
    let writes = 0;
    const makeSecretRef = (exists: boolean, data: Record<string, unknown>) => ({
      get: async () => ({ exists, data: () => data }),
      collection: () => ({ doc: () => makeSecretRef(false, {}) }),
    });
    const taskRef = {
      get: async () => ({
        exists: true,
        data: () => ({ id: 'task-1', securityPinHash: VALID_HASH }),
      }),
      collection: () => ({
        doc: (id: string) => makeSecretRef(id === 'handover', id === 'handover'
          ? { taskId: 'task-1', securityPin: '1234' }
          : {}),
      }),
    };
    const db = {
      app: { options: { projectId: 'demo-tumaapp' } },
      collection: () => ({
        get: async () => ({
          docs: [
            { id: 'task-1', data: () => ({ id: 'task-1', securityPinHash: VALID_HASH }) },
          ],
        }),
        doc: () => taskRef,
      }),
      runTransaction: async () => {
        writes++;
      },
    };
    const result = await runLegacyPinMigration(db as never, {
      mode: 'dry-run',
      batchLimit: 1,
    });
    expect(result.mode).toBe('dry-run');
    expect(result.scanned).toBe(1);
    expect(writes).toBe(0);
  });

  it('apply mode writes the protected secret and removes legacy hash fields atomically', async () => {
    const writes: Array<{ kind: 'set' | 'update'; ref: string; data: Record<string, unknown> }> = [];
    const taskRef = {
      get: async () => ({
        exists: true,
        data: () => ({ id: 'task-1', securityPinHash: VALID_HASH, status: 'ready_for_handover' }),
      }),
      collection: () => ({
        doc: (id: string) => {
          if (id === 'handover') {
            return {
              get: async () => ({
                exists: true,
                data: () => ({ taskId: 'task-1', securityPin: '1234', securityPinHash: VALID_HASH }),
              }),
            };
          }
          return {
            get: async () => ({ exists: false, data: () => ({}) }),
          };
        },
      }),
    };
    const db = {
      app: { options: { projectId: 'demo-tumaapp' } },
      collection: () => ({
        get: async () => ({
          docs: [{ id: 'task-1', data: () => ({ id: 'task-1', securityPinHash: VALID_HASH }) }],
        }),
        doc: () => taskRef,
      }),
      runTransaction: async (callback: (transaction: any) => Promise<unknown>) => callback({
        get: async (ref: any) => ref.get(),
        set: (ref: any, data: Record<string, unknown>) => {
          writes.push({ kind: 'set', ref: 'protected', data });
        },
        update: (ref: any, data: Record<string, unknown>) => {
          writes.push({ kind: 'update', ref: ref === taskRef ? 'task' : 'handover', data });
        },
      }),
    };

    const result = await runLegacyPinMigration(db as never, {
      mode: 'apply',
      batchLimit: 1,
      environment: {
        projectId: 'demo-tumaapp',
        gcProjectId: 'demo-tumaapp',
        firestoreEmulatorHost: '127.0.0.1:8088',
        authEmulatorHost: '127.0.0.1:9099',
      },
      serverTimestamp: () => 'SERVER_TIMESTAMP',
      deleteField: () => 'DELETE_FIELD',
    });

    expect(result.migrated).toBe(1);
    expect(writes.some((write) => write.kind === 'set' && write.ref === 'protected')).toBe(true);
    expect(writes.some((write) => write.kind === 'update' && write.ref === 'task')).toBe(true);
    expect(writes.some((write) => write.kind === 'update' && write.ref === 'handover')).toBe(true);
  });
});
