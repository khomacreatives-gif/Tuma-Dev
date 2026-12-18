/**
 * Emulator integration test for POST /api/runner-application-review.
 *
 * Run with:
 *   firebase emulators:exec --project demo-tumaapp --only firestore \
 *     "vitest run --no-file-parallelism tests/netlify/runner-application-review.emulator.test.mjs"
 *
 * Unlike runner-application-review.test.mjs (mocked), this uses the real
 * Firebase Admin SDK Firestore transaction against the emulator, proving
 * serializable conflict handling: two administrators submitting
 * conflicting decisions concurrently produce exactly one winner, one
 * audit record, and a consistent final state. Auth is injected (token
 * verification is unit-tested with mocks); only the database layer is real.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRunnerApplicationReviewHandler } from '../../netlify/functions/runner-application-review.mjs';
import { getAdminDbAdminSDK } from '../../netlify/functions/utils/serverAuth.mjs';

const PROJECT_ID = 'demo-tumaapp';
const RUN = `${Date.now()}`;

const authUserQueue = [];
const mockVerifyToken = vi.fn().mockImplementation(async () => {
  const user = authUserQueue.shift();
  if (!user) {
    const err = new Error('No user configured');
    err.statusCode = 401;
    err.code = 'unauthenticated';
    throw err;
  }
  return user;
});

function makeMockRequest(body = {}) {
  return new Request('http://localhost/api/runner-application-review', {
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer test-token', 'content-type': 'application/json' }),
    body: JSON.stringify(body),
  });
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

describe('runner-application-review (Firestore emulator, Admin SDK transaction)', () => {
  let adminDb;
  let createdRunnerUids = [];

  beforeEach(() => {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = PROJECT_ID;
    createdRunnerUids = [];
    authUserQueue.length = 0;
    vi.clearAllMocks();
  });

  afterEach(async () => {
    if (!adminDb) return;
    for (const runnerUid of createdRunnerUids) {
      try { await adminDb.collection('runner_applications').doc(runnerUid).delete(); } catch { /* best effort */ }
      try { await adminDb.collection('users').doc(runnerUid).delete(); } catch { /* best effort */ }
      try {
        const audits = await adminDb.collection('runner_application_reviews').where('runnerUid', '==', runnerUid).get();
        for (const doc of audits.docs) await doc.ref.delete();
      } catch { /* best effort */ }
    }
    createdRunnerUids = [];
  });

  async function getDb() {
    if (!adminDb) adminDb = await getAdminDbAdminSDK();
    return adminDb;
  }

  async function seedRunner(suffix, { app = {}, user = {} } = {}) {
    const db = await getDb();
    const runnerUid = `b3rev-${RUN}-${suffix}`;
    await db.collection('runner_applications').doc(runnerUid).set({
      applicationId: `APP-${runnerUid}`,
      runnerUid,
      fullName: `Emulator Runner ${suffix}`,
      email: `${runnerUid}@test.com`,
      status: 'pending_review',
      ...app,
    });
    await db.collection('users').doc(runnerUid).set({
      role: 'runner',
      accountStatus: 'pending',
      emailVerified: true,
      identityVerificationStatus: 'approved',
      contactVerificationStatus: 'pending',
      operationalApprovalStatus: 'pending',
      email: `${runnerUid}@test.com`,
      ...user,
    });
    createdRunnerUids.push(runnerUid);
    return runnerUid;
  }

  function makeHandler(db) {
    return createRunnerApplicationReviewHandler({
      verifyToken: mockVerifyToken,
      getDbAdminSDK: async () => db,
    });
  }

  it('approves an eligible runner in a real transaction and writes one audit record', async () => {
    const db = await getDb();
    const runnerUid = await seedRunner('approve-eligible');
    authUserQueue.push({ uid: `b3rev-admin-${RUN}`, role: 'operations_admin' });

    const res = await makeHandler(db)(makeMockRequest({ runnerUid, action: 'approved' }));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, runnerUid, status: 'approved' });

    const appSnap = await db.collection('runner_applications').doc(runnerUid).get();
    expect(appSnap.get('status')).toBe('approved');
    const userSnap = await db.collection('users').doc(runnerUid).get();
    expect(userSnap.get('accountStatus')).toBe('active');
    expect(userSnap.get('operationalApprovalStatus')).toBe('approved');
    expect(userSnap.get('identityVerificationStatus')).toBe('approved');

    const audits = await db.collection('runner_application_reviews').where('runnerUid', '==', runnerUid).get();
    expect(audits.docs).toHaveLength(1);
    expect(audits.docs[0].data()).toMatchObject({
      runnerUid,
      action: 'approved',
      previousStatus: 'pending_review',
      actorUid: `b3rev-admin-${RUN}`,
    });
  }, 60000);

  it('exactly one of two concurrent conflicting decisions wins', async () => {
    const db = await getDb();
    const runnerUid = await seedRunner('concurrent');
    const handler = makeHandler(db);
    authUserQueue.push({ uid: `b3rev-admin-a-${RUN}`, role: 'operations_admin' });
    authUserQueue.push({ uid: `b3rev-admin-b-${RUN}`, role: 'admin' });

    const [resA, resB] = await Promise.all([
      handler(makeMockRequest({ runnerUid, action: 'approved' })),
      handler(makeMockRequest({ runnerUid, action: 'declined' })),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual([200, 409]);
    const winnerIsApprove = resA.status === 200;

    const appSnap = await db.collection('runner_applications').doc(runnerUid).get();
    expect(appSnap.get('status')).toBe(winnerIsApprove ? 'approved' : 'declined');

    const userSnap = await db.collection('users').doc(runnerUid).get();
    expect(userSnap.get('accountStatus')).toBe(winnerIsApprove ? 'active' : 'pending');
    expect(userSnap.get('operationalApprovalStatus')).toBe(winnerIsApprove ? 'approved' : 'rejected');

    const audits = await db.collection('runner_application_reviews').where('runnerUid', '==', runnerUid).get();
    expect(audits.docs).toHaveLength(1);
    expect(audits.docs[0].get('action')).toBe(winnerIsApprove ? 'approved' : 'declined');
  }, 90000);

  it('rejects approval when Didit identity is not approved (no writes)', async () => {
    const db = await getDb();
    const runnerUid = await seedRunner('didit-pending', { user: { identityVerificationStatus: 'in_progress' } });
    authUserQueue.push({ uid: `b3rev-admin-${RUN}`, role: 'super_admin' });

    const res = await makeHandler(db)(makeMockRequest({ runnerUid, action: 'approved' }));
    expect(res.status).toBe(409);

    const appSnap = await db.collection('runner_applications').doc(runnerUid).get();
    expect(appSnap.get('status')).toBe('pending_review');
    const userSnap = await db.collection('users').doc(runnerUid).get();
    expect(userSnap.get('accountStatus')).toBe('pending');
    const audits = await db.collection('runner_application_reviews').where('runnerUid', '==', runnerUid).get();
    expect(audits.docs).toHaveLength(0);
  }, 60000);

  it('rejects self-review with no writes', async () => {
    const db = await getDb();
    const runnerUid = await seedRunner('self');
    authUserQueue.push({ uid: runnerUid, role: 'admin' });

    const res = await makeHandler(db)(makeMockRequest({ runnerUid, action: 'approved' }));
    expect(res.status).toBe(403);

    const appSnap = await db.collection('runner_applications').doc(runnerUid).get();
    expect(appSnap.get('status')).toBe('pending_review');
    const audits = await db.collection('runner_application_reviews').where('runnerUid', '==', runnerUid).get();
    expect(audits.docs).toHaveLength(0);
  }, 60000);
});
