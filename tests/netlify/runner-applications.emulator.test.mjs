/**
 * Emulator integration test for GET /api/runner-applications pagination.
 *
 * Run with:
 *   firebase emulators:exec --project demo-tumaapp --only firestore \
 *     "vitest run --no-file-parallelism tests/netlify/runner-applications.emulator.test.mjs"
 *
 * Unlike runner-applications.test.mjs (mocked), this exercises the real
 * Firestore REST helper (netlify/functions/utils/firestoreRest.mjs) against
 * the Firestore emulator, proving the multi-field startAt cursor
 * ([submittedAt timestampValue, __name__ referenceValue], before:false)
 * resumes correctly for `submittedAt DESC, __name__ DESC` ordering —
 * including across equal timestamps. Auth is injected, as in the unit
 * tests; only the database layer is real.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRunnerApplicationsHandler } from '../../netlify/functions/runner-applications.mjs';
import { createFirestore } from '../../netlify/functions/utils/firestoreRest.mjs';

const PROJECT_ID = 'demo-tumaapp';
const RUN = `${Date.now()}`;

const adminAuthUser = {
  uid: 'admin-uid',
  email: 'admin@tuma.mw',
  emailVerified: true,
  role: 'operations_admin',
  profileExists: true,
  accountStatus: 'active',
};

function makeMockRequest(path = '/api/runner-applications') {
  return new Request(`http://localhost${path}`, {
    method: 'GET',
    headers: new Headers({ authorization: 'Bearer valid-token' }),
  });
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

describe('runner-applications pagination (Firestore emulator, REST helper)', () => {
  let db;
  let createdIds = [];

  beforeEach(() => {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = PROJECT_ID;
    db = createFirestore();
    createdIds = [];
  });

  afterEach(async () => {
    for (const id of createdIds) {
      try {
        await db.collection('runner_applications').doc(id).delete();
      } catch {
        // best-effort cleanup
      }
    }
    createdIds = [];
  });

  async function seed(idSuffix, submittedAt, overrides = {}) {
    const id = `b2page-${RUN}-${idSuffix}`;
    await db.collection('runner_applications').doc(id).set({
      applicationId: `APP-${id}`,
      runnerUid: id,
      fullName: `Applicant ${idSuffix}`,
      email: `${id}@test.com`,
      phone: '+265888000000',
      cityHub: 'Lilongwe',
      homeArea: 'Area 3',
      transportMethod: 'Bicycle',
      selectedTaskTypes: ['Shopping'],
      submittedAt,
      status: 'pending_review',
      experienceMotivation: 'Experienced.',
      availability: 'Full-time',
      preferredLanguage: 'English',
      ...overrides,
    });
    createdIds.push(id);
    return id;
  }

  function makeHandler() {
    return createRunnerApplicationsHandler({
      verifyToken: vi.fn().mockResolvedValue(adminAuthUser),
      getDb: () => db,
    });
  }

  it('pages through submittedAt DESC / __name__ DESC without skips or duplicates', async () => {
    const newest = new Date('2025-06-01T12:00:00.000Z');
    const older = new Date('2025-06-01T11:00:00.000Z');
    // Two docs share the newest timestamp; document ID DESC breaks the tie.
    const idA = await seed('a', newest);
    const idC = await seed('c', newest);
    const idB = await seed('b', newest);
    const idOld = await seed('z-old', older);
    const expectedOrder = [idC, idB, idA, idOld];

    const handler = makeHandler();
    const seen = [];
    let cursor = null;
    // Bounded: a correct server returns nextCursor=null on the final page,
    // so this must terminate well within the bound. The bound turns any
    // repeated-cursor regression into a fast, diagnosable failure.
    for (let page = 0; page < 10; page += 1) {
      const path = cursor
        ? `/api/runner-applications?limit=2&startAfterId=${cursor}`
        : '/api/runner-applications?limit=2';
      const res = await handler(makeMockRequest(path));
      const body = await responseJson(res);
      expect(res.status).toBe(200);
      seen.push(...body.applications.map((a) => a.runnerUid));
      cursor = body.nextCursor;
      if (cursor === null) break;
    }
    expect(cursor).toBeNull();
    expect(seen).toEqual(expectedOrder);
  }, 120000);

  it('returns no cursor on the final page, including an exactly-limit collection', async () => {
    await seed('only-1', new Date('2025-06-01T12:00:00.000Z'));
    await seed('only-2', new Date('2025-06-01T11:00:00.000Z'));

    const res = await makeHandler()(makeMockRequest('/api/runner-applications?limit=2'));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications).toHaveLength(2);
    expect(body.nextCursor).toBeNull();
  }, 120000);
});
