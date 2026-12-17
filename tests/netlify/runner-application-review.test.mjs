/**
 * Mocked/unit tests for POST /api/runner-application-review.
 *
 * The fake Admin SDK below implements genuine transaction semantics for
 * testing purposes: reads/writes are buffered inside runTransaction and
 * applied atomically only if the callback succeeds — a validation throw
 * applies nothing. It does NOT prove Firestore serializable isolation;
 * that is covered against the real emulator in
 * runner-application-review.emulator.test.mjs.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRunnerApplicationReviewHandler } from '../../netlify/functions/runner-application-review.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

const ADMIN_UID = 'admin-uid-1';

function makeFakeAdminDb({ applications = {}, users = {}, reviews = {}, failReads = false } = {}) {
  const maps = {
    runner_applications: new Map(Object.entries(applications)),
    users: new Map(Object.entries(users)),
    runner_application_reviews: new Map(Object.entries(reviews)),
  };
  const state = { txCalls: 0, ops: [], appliedWrites: 0 };

  function makeRef(collectionName, id) {
    return { collectionName, id, path: `${collectionName}/${id}` };
  }

  function snapshot(ref) {
    const data = maps[ref.collectionName]?.get(ref.id);
    return {
      exists: data !== undefined,
      id: ref.id,
      data: () => (data === undefined ? undefined : { ...data }),
      get: (field) => data?.[field],
    };
  }

  const db = {
    __maps: maps,
    __state: state,
    collection(name) {
      return {
        doc: (id) => makeRef(name, id),
      };
    },
    async runTransaction(callback) {
      state.txCalls += 1;
      const buffered = [];
      const tx = {
        get: async (ref) => {
          state.ops.push(`get:${ref.path}`);
          if (failReads) throw new Error('FAKE-READ-FAIL-DETAIL');
          return snapshot(ref);
        },
        update: (ref, data) => {
          state.ops.push(`update:${ref.path}`);
          buffered.push({ type: 'update', ref, data });
        },
        create: (ref, data) => {
          state.ops.push(`create:${ref.path}`);
          if (maps[ref.collectionName]?.has(ref.id)) {
            throw new Error(`already exists: ${ref.path}`);
          }
          buffered.push({ type: 'create', ref, data });
        },
        set: (ref, data) => {
          state.ops.push(`set:${ref.path}`);
          buffered.push({ type: 'set', ref, data });
        },
      };

      const result = await callback(tx);

      for (const write of buffered) {
        const map = maps[write.ref.collectionName];
        if (write.type === 'update') {
          map.set(write.ref.id, { ...(map.get(write.ref.id) || {}), ...write.data });
        } else {
          map.set(write.ref.id, { ...write.data });
        }
        state.appliedWrites += 1;
      }
      return result;
    },
  };
  return db;
}

function appDoc(overrides = {}) {
  return {
    applicationId: 'APP-1001',
    runnerUid: 'runner-1',
    fullName: 'Test Runner',
    email: 'runner@test.com',
    status: 'pending_review',
    ...overrides,
  };
}

function userDoc(overrides = {}) {
  return {
    role: 'runner',
    accountStatus: 'pending',
    emailVerified: true,
    identityVerificationStatus: 'approved',
    contactVerificationStatus: 'pending',
    operationalApprovalStatus: 'pending',
    email: 'runner@test.com',
    ...overrides,
  };
}

function seededDb({ app = {}, user = {}, failReads = false } = {}) {
  return makeFakeAdminDb({
    applications: app === null ? {} : { 'runner-1': appDoc(app) },
    users: user === null ? {} : { 'runner-1': userDoc(user) },
    failReads,
  });
}

function makeRequest(body, { method = 'POST', rawBody } = {}) {
  return new Request('http://localhost/api/runner-application-review', {
    method,
    headers: { 'content-type': 'application/json', authorization: 'Bearer valid-admin-token' },
    body: rawBody !== undefined ? rawBody : JSON.stringify(body),
  });
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function makeHandler({ db, authUser = { uid: ADMIN_UID, role: 'operations_admin' }, verifyImpl } = {}) {
  const verifyToken = vi.fn(async (...args) => {
    if (verifyImpl) return verifyImpl(...args);
    return authUser;
  });
  const handler = createRunnerApplicationReviewHandler({
    verifyToken,
    getDbAdminSDK: vi.fn(async () => db),
  });
  return { handler, verifyToken };
}

function totalAudits(db) {
  return db.__maps.runner_application_reviews.size;
}

function onlyAudit(db) {
  const [audit] = [...db.__maps.runner_application_reviews.values()];
  return audit;
}

describe('runner-application-review handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires POST', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest(undefined, { method: 'GET', rawBody: undefined }));
    const body = await responseJson(res);
    expect(res.status).toBe(405);
    expect(body.error).toBe('method-not-allowed');
    expect(db.__state.txCalls).toBe(0);
  });

  it('rejects unauthenticated requests', async () => {
    const db = seededDb();
    const { handler } = makeHandler({
      db,
      verifyImpl: async () => { throw new ServerAuthError(401, 'unauthenticated', 'Missing auth'); },
    });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
    expect(db.__state.txCalls).toBe(0);
  });

  it('rejects unauthorized/suspended administrators and requests the established admin policy', async () => {
    const db = seededDb();
    const { handler, verifyToken } = makeHandler({
      db,
      verifyImpl: async () => { throw new ServerAuthError(403, 'permission-denied', 'An active user account is required for this operation.'); },
    });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
    expect(verifyToken).toHaveBeenCalledWith(expect.anything(), {
      requireProfile: true,
      requireActive: true,
      allowedRoles: ['operations_admin', 'admin', 'super_admin'],
    });
    expect(db.__state.txCalls).toBe(0);
  });

  it('rejects malformed JSON, runner UID, and actions without starting a transaction', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });

    let res = await handler(makeRequest(undefined, { rawBody: '{not json' }));
    expect(res.status).toBe(400);

    for (const runnerUid of ['', 'bad id!', '../users/admin', 'x'.repeat(200), 42, undefined]) {
      res = await handler(makeRequest({ runnerUid, action: 'approved' }));
      expect(res.status).toBe(400);
      expect((await responseJson(res)).error).toBe('invalid-argument');
    }
    for (const action of ['', 'approve', 'APPROVED', undefined, 1]) {
      res = await handler(makeRequest({ runnerUid: 'runner-1', action }));
      expect(res.status).toBe(400);
    }
    expect(db.__state.txCalls).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it('prevents self-review for every action and writes nothing', async () => {
    for (const action of ['approved', 'declined', 'needs_follow_up']) {
      const db = seededDb();
      const before = structuredClone([...db.__maps.runner_applications.entries()]);
      const { handler } = makeHandler({ db, authUser: { uid: 'runner-1', role: 'admin' } });
      const res = await handler(makeRequest({ runnerUid: 'runner-1', action }));
      const body = await responseJson(res);
      expect(res.status).toBe(403);
      expect(body.error).toBe('permission-denied');
      expect(db.__state.txCalls).toBe(0);
      expect([...db.__maps.runner_applications.entries()]).toEqual(before);
      expect(totalAudits(db)).toBe(0);
    }
  });

  it.each([
    ['application missing', { app: null, user: {} }],
    ['user missing', { app: {}, user: null }],
    ['user is not a runner', { app: {}, user: { role: 'customer' } }],
    ['application runnerUid mismatch', { app: { runnerUid: 'someone-else' }, user: {} }],
  ])('returns 404 when %s', async (_label, seed) => {
    const db = seededDb(seed);
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(404);
    expect(body.error).toBe('not-found');
    expect(db.__state.appliedWrites).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it.each(['approved', 'declined'])('rejects repeated review when application already %s', async (status) => {
    const db = seededDb({ app: { status } });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(409);
    expect(body.error).toBe('failed-precondition');
    expect(db.__state.appliedWrites).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it('approves an eligible runner: activates account, preserves Didit fields, writes audit', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved', actorUid: 'attacker-uid' }));
    const body = await responseJson(res);

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, runnerUid: 'runner-1', status: 'approved' });

    const app = db.__maps.runner_applications.get('runner-1');
    expect(app.status).toBe('approved');
    expect(app.reviewedByUid).toBe(ADMIN_UID);
    expect(app.reviewedAt).toBeDefined();

    const user = db.__maps.users.get('runner-1');
    expect(user.accountStatus).toBe('active');
    expect(user.operationalApprovalStatus).toBe('approved');
    // Didit-owned and contact fields are never rewritten by review.
    expect(user.identityVerificationStatus).toBe('approved');
    expect(user.contactVerificationStatus).toBe('pending');

    const audit = onlyAudit(db);
    expect(totalAudits(db)).toBe(1);
    expect(audit).toMatchObject({
      runnerUid: 'runner-1',
      applicationId: 'APP-1001',
      actorUid: ADMIN_UID,
      action: 'approved',
      previousStatus: 'pending_review',
    });
    expect(audit.createdAt).toBeDefined();
    expect(JSON.stringify(body)).not.toContain('attacker-uid');

    // All reads precede all writes inside the transaction.
    const ops = db.__state.ops;
    const firstWrite = ops.findIndex((op) => !op.startsWith('get:'));
    expect(firstWrite).toBeGreaterThan(0);
    expect(ops.slice(0, firstWrite).every((op) => op.startsWith('get:'))).toBe(true);
  });

  it('approves from needs_follow_up and records previousStatus', async () => {
    const db = seededDb({ app: { status: 'needs_follow_up' }, user: { accountStatus: 'pending' } });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    expect(res.status).toBe(200);
    expect(onlyAudit(db).previousStatus).toBe('needs_follow_up');
    expect(db.__maps.users.get('runner-1').accountStatus).toBe('active');
  });

  it.each(['pending', 'in_progress', 'in_review', 'declined', 'not_started', undefined])(
    'does not activate when Didit identity status is %j',
    async (identityVerificationStatus) => {
      const db = seededDb({ user: { identityVerificationStatus } });
      const { handler } = makeHandler({ db });
      const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
      const body = await responseJson(res);
      expect(res.status).toBe(409);
      expect(body.error).toBe('failed-precondition');
      expect(db.__maps.runner_applications.get('runner-1').status).toBe('pending_review');
      expect(db.__maps.users.get('runner-1').accountStatus).toBe('pending');
      expect(db.__state.appliedWrites).toBe(0);
      expect(totalAudits(db)).toBe(0);
    }
  );

  it.each([false, undefined])('does not activate when emailVerified is %j', async (emailVerified) => {
    const db = seededDb({ user: { emailVerified } });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    expect(res.status).toBe(409);
    expect(db.__maps.users.get('runner-1').accountStatus).toBe('pending');
    expect(db.__state.appliedWrites).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it.each(['suspended', 'disabled'])('does not reactivate a %s account through approval', async (accountStatus) => {
    const db = seededDb({ user: { accountStatus } });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(409);
    expect(body.message).toMatch(/cannot be reactivated/);
    const user = db.__maps.users.get('runner-1');
    expect(user.accountStatus).toBe(accountStatus);
    expect(user.operationalApprovalStatus).toBe('pending');
    expect(db.__state.appliedWrites).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it('declines: records rejection without activating', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'declined' }));
    expect(res.status).toBe(200);
    expect(db.__maps.runner_applications.get('runner-1').status).toBe('declined');
    const user = db.__maps.users.get('runner-1');
    expect(user.accountStatus).toBe('pending');
    expect(user.operationalApprovalStatus).toBe('rejected');
    expect(onlyAudit(db)).toMatchObject({ action: 'declined', previousStatus: 'pending_review' });
  });

  it('requests follow-up: operational status stays pending, account not activated', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'needs_follow_up' }));
    expect(res.status).toBe(200);
    expect(db.__maps.runner_applications.get('runner-1').status).toBe('needs_follow_up');
    const user = db.__maps.users.get('runner-1');
    expect(user.accountStatus).toBe('pending');
    expect(user.operationalApprovalStatus).toBe('pending');
    expect(onlyAudit(db).action).toBe('needs_follow_up');
  });

  it('preserves suspended account status on decline (never silently un-suspends)', async () => {
    const db = seededDb({ user: { accountStatus: 'suspended' } });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'declined' }));
    expect(res.status).toBe(200);
    const user = db.__maps.users.get('runner-1');
    expect(user.accountStatus).toBe('suspended');
    expect(user.operationalApprovalStatus).toBe('rejected');
    expect(totalAudits(db)).toBe(1);
  });

  it('rejects a second decision after a completed approval (repeat transition)', async () => {
    const db = seededDb();
    const { handler } = makeHandler({ db });
    const first = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    expect(first.status).toBe(200);

    const second = await handler(makeRequest({ runnerUid: 'runner-1', action: 'declined' }));
    expect(second.status).toBe(409);
    expect(db.__maps.runner_applications.get('runner-1').status).toBe('approved');
    expect(db.__maps.users.get('runner-1').accountStatus).toBe('active');
    expect(totalAudits(db)).toBe(1);
  });

  it('returns a safe generic 500 and applies no writes when transaction reads fail', async () => {
    const db = seededDb({ failReads: true });
    const { handler } = makeHandler({ db });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(500);
    expect(body.error).toBe('internal');
    expect(body.message).toBe('Could not review runner application right now. Please try again.');
    expect(JSON.stringify(body)).not.toContain('FAKE-READ-FAIL-DETAIL');
    expect(db.__state.appliedWrites).toBe(0);
    expect(totalAudits(db)).toBe(0);
  });

  it('returns a safe generic 500 when Admin SDK init fails', async () => {
    const handler = createRunnerApplicationReviewHandler({
      verifyToken: async () => ({ uid: ADMIN_UID, role: 'admin' }),
      getDbAdminSDK: async () => { throw new Error('FAKE-CONFIG-DETAIL'); },
    });
    const res = await handler(makeRequest({ runnerUid: 'runner-1', action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('FAKE-CONFIG-DETAIL');
  });
});
