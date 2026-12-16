import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createTasksCreateHandler } from '../../netlify/functions/tasks-create.mjs';

const require = createRequire(import.meta.url);
const pilot = require('../../functions/pilot-availability.js');

const KEY_1 = '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab317';

const basePayload = {
  cityHub: 'Lilongwe',
  category: 'pickup_delivery',
  description: 'Collect sealed parcel from Gate 2 and deliver to Civic Offices',
  customerPhone: '+265 999 112 233',
  pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
  destination: { area: 'Old Town', landmark: 'Civic Offices' },
  travelDistanceRange: 'short_trip',
  urgency: 'standard',
  paymentPreference: 'mobile_money',
  hasItemBudget: false,
};

function makeRequest(body: unknown, idempotencyKey = KEY_1): Request {
  return new Request('https://tuma.test/api/tasks-create', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
  });
}

function customerAuth(uid = 'customer-uid-1', fullName = 'Chisomo Banda') {
  return async () =>
    ({
      uid,
      email: `${uid}@example.mw`,
      emailVerified: true,
      profile: { role: 'customer', accountStatus: 'active', fullName },
    }) as never;
}

/**
 * In-memory Firestore mock with optimistic-concurrency version tracking.
 * Models transaction read-set contention and automatic retry when two concurrent
 * transactions overlap on the same document. Note: this simulates Firestore
 * transaction retries in-memory and does not replace real Firestore emulator
 * verification.
 */
function createContentionAwareMemoryDb(options: {
  onFirstIdempotencyRead?: (attempt: number) => Promise<void>;
} = {}) {
  const docs = new Map<string, Record<string, unknown>>();
  const versions = new Map<string, number>();

  docs.set('pilotConfigurations/current', { ...pilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION });
  versions.set('pilotConfigurations/current', 1);

  const getVersion = (path: string) => versions.get(path) ?? 0;

  const makeRef = (path: string): any => ({
    __path: path,
    get: async () => {
      const data = docs.get(path);
      return {
        exists: Boolean(data),
        data: () => (data ? { ...data } : undefined),
      };
    },
    set: async (data: Record<string, unknown>) => {
      if (docs.has(path)) {
        throw new Error(`Document already exists: ${path}`);
      }
      docs.set(path, { ...data });
      versions.set(path, getVersion(path) + 1);
    },
    collection: (subName: string) => ({
      doc: (subId: string) => makeRef(`${path}/${subName}/${subId}`),
    }),
  });

  const countByPrefix = (prefix: string) => {
    let count = 0;
    for (const key of docs.keys()) {
      if (key.startsWith(prefix)) count++;
    }
    return count;
  };

  const countTasks = () => {
    let count = 0;
    for (const key of docs.keys()) {
      if (key.startsWith('tasks/') && !key.includes('/secrets/')) count++;
    }
    return count;
  };

  const countSecrets = () => {
    let count = 0;
    for (const key of docs.keys()) {
      if (key.startsWith('tasks/') && (
        key.endsWith('/secrets/handover') ||
        key.endsWith('/secrets/handover_verification')
      )) count++;
    }
    return count;
  };

  const countIdempotencyRecords = () => countByPrefix('taskSubmissionIdempotency/');

  let idempotencyReadAttempt = 0;

  function makeBatch() {
    const ops: Array<{ type: 'set'; ref: { __path: string }; data: Record<string, unknown> }> = [];
    return {
      set: (ref: { __path: string }, data: Record<string, unknown>) => {
        ops.push({ type: 'set', ref, data: { ...data } });
      },
      commit: async () => {
        for (const op of ops) {
          if (docs.has(op.ref.__path)) {
            throw new Error(`Document already exists: ${op.ref.__path}`);
          }
          docs.set(op.ref.__path, op.data);
          versions.set(op.ref.__path, getVersion(op.ref.__path) + 1);
        }
        ops.length = 0;
      },
    };
  }

  const db = {
    docs,
    countTasks,
    countSecrets,
    countIdempotencyRecords,
    collection: (name: string) => ({
      doc: (id: string) => makeRef(`${name}/${id}`),
    }),
    batch: () => makeBatch(),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const maxAttempts = 5;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const readVersions = new Map<string, number>();
        const pendingCreates: Array<{ path: string; data: Record<string, unknown> }> = [];
        let wroteInTx = false;

        const tx = {
          get: async (ref: { __path: string }) => {
            if (wroteInTx) {
              throw new Error('Firestore transactions require all reads to be executed before all writes.');
            }
            if (!readVersions.has(ref.__path)) {
              readVersions.set(ref.__path, getVersion(ref.__path));
            }
            const data = docs.get(ref.__path);
            const snap = {
              exists: Boolean(data),
              data: () => (data ? { ...data } : undefined),
            };
            if (ref.__path.startsWith('taskSubmissionIdempotency/') && options.onFirstIdempotencyRead) {
              idempotencyReadAttempt++;
              await options.onFirstIdempotencyRead(idempotencyReadAttempt);
            }
            return snap;
          },
          set: (ref: { __path: string }, data: Record<string, unknown>) => {
            wroteInTx = true;
            pendingCreates.push({ path: ref.__path, data: { ...data } });
          },
          create: (ref: { __path: string }, data: Record<string, unknown>) => {
            wroteInTx = true;
            pendingCreates.push({ path: ref.__path, data: { ...data } });
          },
        };

        const result = await fn(tx);

        // Check optimistic concurrency for all read documents
        let conflict = false;
        for (const [path, seenVersion] of readVersions.entries()) {
          if (getVersion(path) !== seenVersion) {
            conflict = true;
            break;
          }
        }
        if (conflict) {
          continue;
        }

        for (const write of pendingCreates) {
          if (docs.has(write.path)) {
            throw new Error(`Document already exists: ${write.path}`);
          }
        }
        for (const write of pendingCreates) {
          docs.set(write.path, write.data);
          versions.set(write.path, getVersion(write.path) + 1);
        }
        return result;
      }
      throw new Error('Transaction failed after max contention retries.');
    },
  };

  return db;
}

describe('tasks-create idempotency (replay, concurrency, integrity, conflicts, lost response)', () => {
  it('A. Replay: creates 1 task/secret/idempotency record on first call and replays original task without new PIN on second call', async () => {
    const db = createContentionAwareMemoryDb();
    const handler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: customerAuth('customer-uid-1'),
    });

    const firstRes = await handler(makeRequest(basePayload, KEY_1));
    expect(firstRes.status).toBe(201);
    const firstJson = await firstRes.json();
    expect(firstJson.success).toBe(true);
    expect(firstJson.replayed).toBe(false);
    expect(firstJson.task.id).toMatch(/^TUMA-/);
    expect(firstJson.task.securityPin).toBeUndefined();

    expect(db.countTasks()).toBe(1);
    expect(db.countSecrets()).toBe(2);
    expect(db.countIdempotencyRecords()).toBe(1);
    expect(db.docs.get(`tasks/${firstJson.task.id}`)?.securityPinHash).toBeUndefined();
    expect(db.docs.get(`tasks/${firstJson.task.id}/secrets/handover`)?.securityPinHash).toBeUndefined();
    expect(String(db.docs.get(`tasks/${firstJson.task.id}/secrets/handover_verification`)?.securityPinHash))
      .toMatch(/^[a-f0-9]{64}$/);

    const originalSecret = {
      ...db.docs.get(`tasks/${firstJson.task.id}/secrets/handover`),
    };

    const secondRes = await handler(makeRequest(basePayload, KEY_1));
    expect(secondRes.status).toBe(200);
    const secondJson = await secondRes.json();
    expect(secondJson.success).toBe(true);
    expect(secondJson.replayed).toBe(true);
    expect(secondJson.task.id).toBe(firstJson.task.id);
    expect(secondJson.task.referenceCode).toBe(firstJson.task.referenceCode);
    expect(secondJson.task.securityPin).toBeUndefined();

    expect(db.countTasks()).toBe(1);
    expect(db.countSecrets()).toBe(2);
    expect(db.countIdempotencyRecords()).toBe(1);
    expect(db.docs.get(`tasks/${firstJson.task.id}/secrets/handover`)).toEqual(originalSecret);
  });

  it('B. Concurrency: two simultaneous submissions with the same key contend, retry safely, and resolve to exactly 1 task/secret/idempotency record', async () => {
    let releaseBarrier!: () => void;
    const barrierPromise = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });
    let firstTwoReadsSeen = 0;

    const db = createContentionAwareMemoryDb({
      onFirstIdempotencyRead: async (attempt) => {
        // Hold the first two concurrent transactions after they both read the empty
        // idempotency document so both race to commit, forcing contention retry.
        if (attempt <= 2) {
          firstTwoReadsSeen++;
          if (firstTwoReadsSeen === 2) {
            releaseBarrier();
          }
          await barrierPromise;
        }
      },
    });

    const handler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: customerAuth('customer-uid-1'),
    });

    const [res1, res2] = await Promise.all([
      handler(makeRequest(basePayload, KEY_1)),
      handler(makeRequest(basePayload, KEY_1)),
    ]);

    const json1 = await res1.json();
    const json2 = await res2.json();

    expect([res1.status, res2.status].sort()).toEqual([200, 201]);
    expect(json1.success).toBe(true);
    expect(json2.success).toBe(true);
    expect(json1.task.id).toBe(json2.task.id);
    expect(json1.task.referenceCode).toBe(json2.task.referenceCode);
    expect([json1.replayed, json2.replayed].sort()).toEqual([false, true]);

    expect(db.countTasks()).toBe(1);
    expect(db.countSecrets()).toBe(2);
    expect(db.countIdempotencyRecords()).toBe(1);
  });

  describe('C. Replay integrity failures (fail closed, 0 replacement tasks/secrets)', () => {
    async function seedSuccessfulTask() {
      const db = createContentionAwareMemoryDb();
      const handler = createTasksCreateHandler({
        getDb: () => db as never,
        getAdminTransactionDb: () => db as never,
        verifyToken: customerAuth('customer-uid-1'),
      });
      const res = await handler(makeRequest(basePayload, KEY_1));
      const json = await res.json();
      expect(res.status).toBe(201);
      return { db, handler, taskId: json.task.id as string };
    }

    it('fails closed when idempotency record exists but task document is missing', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      db.docs.delete(`tasks/${taskId}`);

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(0);
    });

    it('fails closed when task exists but private handover secret is missing', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      db.docs.delete(`tasks/${taskId}/secrets/handover`);

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(1);
      expect(db.countSecrets()).toBe(1);
    });

    it('fails closed when private secret has a mismatched taskId', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      const secret = db.docs.get(`tasks/${taskId}/secrets/handover`)!;
      db.docs.set(`tasks/${taskId}/secrets/handover`, { ...secret, taskId: 'TUMA-WRONG-TASK' });

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(1);
      expect(db.countSecrets()).toBe(2);
    });

    it('fails closed when protected verification hash differs from the handover PIN', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      const verification = db.docs.get(`tasks/${taskId}/secrets/handover_verification`)!;
      db.docs.set(`tasks/${taskId}/secrets/handover_verification`, {
        ...verification,
        securityPinHash: 'tampered-hash',
      });

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(1);
    });

    it('fails closed when task belongs to another customer', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      const task = db.docs.get(`tasks/${taskId}`)!;
      db.docs.set(`tasks/${taskId}`, { ...task, customerId: 'other-customer-uid' });

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(1);
    });

    it('fails closed when task referenceCode does not match idempotency record', async () => {
      const { db, handler, taskId } = await seedSuccessfulTask();
      const task = db.docs.get(`tasks/${taskId}`)!;
      db.docs.set(`tasks/${taskId}`, { ...task, referenceCode: 'TUMA-0000' });

      const res = await handler(makeRequest(basePayload, KEY_1));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('IDEMPOTENCY_REPLAY_ERROR');
      expect(db.countTasks()).toBe(1);
    });
  });

  it('D. Conflicts: same key with different customer or different payload returns HTTP 409 without creating extra tasks', async () => {
    const db = createContentionAwareMemoryDb();
    const customer1Handler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: customerAuth('customer-uid-1'),
    });
    const customer2Handler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: customerAuth('customer-uid-2'),
    });

    const firstRes = await customer1Handler(makeRequest(basePayload, KEY_1));
    expect(firstRes.status).toBe(201);

    const payloadConflictRes = await customer1Handler(
      makeRequest({ ...basePayload, description: 'Changed errand description' }, KEY_1)
    );
    expect(payloadConflictRes.status).toBe(409);
    expect((await payloadConflictRes.json()).error).toBe('IDEMPOTENCY_PAYLOAD_CONFLICT');

    const customerConflictRes = await customer2Handler(makeRequest(basePayload, KEY_1));
    expect(customerConflictRes.status).toBe(409);
    expect((await customerConflictRes.json()).error).toBe('IDEMPOTENCY_CUSTOMER_CONFLICT');

    expect(db.countTasks()).toBe(1);
    expect(db.countSecrets()).toBe(2);
    expect(db.countIdempotencyRecords()).toBe(1);
  });

  it('E. Lost-response simulation: server commits on first request, client loses response, retry returns original task', async () => {
    const db = createContentionAwareMemoryDb();
    const handler = createTasksCreateHandler({
      getDb: () => db as never,
      getAdminTransactionDb: () => db as never,
      verifyToken: customerAuth('customer-uid-1'),
    });

    // Simulate server committing successfully while the client drops the HTTP response
    let committedTaskId: string | undefined;
    const lostResponseClientCall = async () => {
      const serverResponse = await handler(makeRequest(basePayload, KEY_1));
      const serverJson = await serverResponse.clone().json();
      committedTaskId = serverJson.task.id;
      throw new Error('Simulated network drop before client received HTTP 201 response');
    };

    await expect(lostResponseClientCall()).rejects.toThrow('Simulated network drop');
    expect(committedTaskId).toMatch(/^TUMA-/);
    expect(db.countTasks()).toBe(1);

    // Client retries with the exact same key and payload
    const retryRes = await handler(makeRequest(basePayload, KEY_1));
    expect(retryRes.status).toBe(200);
    const retryJson = await retryRes.json();
    expect(retryJson.success).toBe(true);
    expect(retryJson.replayed).toBe(true);
    expect(retryJson.task.id).toBe(committedTaskId);
    expect(retryJson.task.securityPin).toBeUndefined();
    expect(db.countTasks()).toBe(1);
    expect(db.countSecrets()).toBe(2);
    expect(db.countIdempotencyRecords()).toBe(1);
  });
});
