/**
 * Regression tests for the REST-backed Firestore `WriteBatch`.
 *
 * Firestore's `:commit` endpoint REPLACES a document when a write carries no
 * `updateMask`. Because `runTransaction()` funnels every write through
 * `db.batch()`, a missing mask silently deleted every field not present in the
 * write payload — which wiped runner profiles (role, accountStatus, contact and
 * identity verification) the moment a task was claimed.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ENV_KEYS = [
  'FIRESTORE_EMULATOR_HOST',
  'FIREBASE_AUTH_EMULATOR_HOST',
  'GCLOUD_PROJECT',
  'FIREBASE_PROJECT_ID',
  'TUMA_EMULATOR_INTEGRATION_TEST_MODE',
  'FIREBASE_CONFIG',
];

const originalEnv = { ...process.env };

beforeEach(() => {
  process.env = { ...originalEnv };
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.GCLOUD_PROJECT = 'demo-tumaapp';
  process.env.FIREBASE_PROJECT_ID = 'demo-tumaapp';
  process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
  delete process.env.FIREBASE_CONFIG;
});

afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

type CommitWrite = {
  update?: { name: string; fields: Record<string, unknown>; };
  updateMask?: { fieldPaths: string[] };
  delete?: string;
};

/** Captures the body sent to the Firestore :commit endpoint. */
async function captureCommit(
  build: (db: any) => Promise<unknown>
): Promise<CommitWrite[]> {
  const bodies: CommitWrite[][] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any) => {
    const url = String(input);
    if (url.includes(':commit')) {
      bodies.push(JSON.parse(init.body).writes);
    }
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  const { getAdminDb } = await import('@netlify-functions/utils/serverAuth.mjs');
  const db = getAdminDb();
  await build(db);

  if (bodies.length !== 1) {
    throw new Error(`expected exactly one :commit call, got ${bodies.length}`);
  }
  return bodies[0];
}

describe('REST Firestore WriteBatch field masks', () => {
  it('sends an updateMask for transaction.update()', async () => {
    const writes = await captureCommit(async (db) => {
      const ref = db.collection('users').doc('runner-1');
      await db.runTransaction(async (tx: any) => {
        tx.update(ref, { availability: 'busy', activeTaskId: 'task-1' });
        return null;
      });
    });

    expect(writes).toHaveLength(1);
    expect(writes[0].updateMask?.fieldPaths?.sort()).toEqual(['activeTaskId', 'availability']);
    expect(Object.keys(writes[0].update!.fields).sort()).toEqual(['activeTaskId', 'availability']);
  });

  it('sends an updateMask for set(..., { merge: true })', async () => {
    const writes = await captureCommit(async (db) => {
      const ref = db.collection('users').doc('runner-1');
      await db.runTransaction(async (tx: any) => {
        tx.set(ref, { displayName: 'New Name' }, { merge: true });
        return null;
      });
    });

    expect(writes[0].updateMask?.fieldPaths).toEqual(['displayName']);
  });

  it('omits the updateMask for a full replace via set()', async () => {
    const writes = await captureCommit(async (db) => {
      const ref = db.collection('users').doc('runner-1');
      await db.runTransaction(async (tx: any) => {
        tx.set(ref, { role: 'runner' });
        return null;
      });
    });

    expect(writes[0].updateMask).toBeUndefined();
  });

  it('includes server-timestamp transform paths in the mask', async () => {
    const writes = await captureCommit(async (db) => {
      const { FieldValue } = await import('@netlify-functions/utils/serverAuth.mjs');
      const ref = db.collection('users').doc('runner-1');
      await db.runTransaction(async (tx: any) => {
        tx.update(ref, { availability: 'busy', updatedAt: FieldValue.serverTimestamp() });
        return null;
      });
    });

    expect(writes[0].updateMask?.fieldPaths?.sort()).toEqual(['availability', 'updatedAt']);
  });

  it('skips a no-op partial write instead of replacing the document', async () => {
    const bodies: CommitWrite[][] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: any, init: any) => {
      if (String(input).includes(':commit')) bodies.push(JSON.parse(init.body).writes);
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const { getAdminDb } = await import('@netlify-functions/utils/serverAuth.mjs');
    const db = getAdminDb();
    await db.runTransaction(async (tx: any) => {
      tx.update(db.collection('users').doc('runner-1'), {});
      return null;
    });

    expect(bodies).toHaveLength(0);
  });
});
