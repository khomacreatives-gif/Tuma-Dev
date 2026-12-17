/**
 * Tests for the runner-applications handler factory (GET listing).
 *
 * Mocked/unit tests only: the fake DB below faithfully emulates the
 * documented ordering contract — submittedAt DESC, document ID DESC,
 * startAfter(snapshot) resuming strictly after the cursor position, and
 * limit — so pagination behaviour can be verified without Firebase. The
 * Firestore REST cursor encoding itself is covered against the real
 * emulator in runner-applications.emulator.test.mjs (when run).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRunnerApplicationsHandler } from '../../netlify/functions/runner-applications.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';
import { createFirestore, buildStructuredQuery } from '../../netlify/functions/utils/firestoreRest.mjs';

const adminAuthUser = {
  uid: 'admin-uid',
  email: 'admin@tuma.mw',
  emailVerified: true,
  role: 'operations_admin',
  profileExists: true,
  accountStatus: 'active',
};

function makeMockRequest(path = '/api/runner-applications', method = 'GET', authHeader = 'Bearer valid-token') {
  return new Request(`http://localhost${path}`, {
    method,
    headers: new Headers({
      ...(authHeader ? { authorization: authHeader } : {}),
      'content-type': 'application/json',
    }),
  });
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function docTime(doc) {
  const value = doc.data()?.submittedAt;
  if (value instanceof Date) return value.getTime();
  if (value && typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value === 'string') {
    const time = new Date(value).getTime();
    return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
  }
  return Number.NEGATIVE_INFINITY;
}

/**
 * In-memory fake implementing collection().orderBy().orderBy().limit()
 * .startAfter(snapshot).get() with submittedAt DESC / document id DESC
 * ordering, plus users doc lookups. Records the requested query limit,
 * cursor and any attempted writes so tests can assert has-more fetching
 * and the no-writes-on-GET guarantee.
 */
function makeMockDb(docs = [], users = {}, { failQuery = false } = {}) {
  const state = { queryLimit: null, startAfterId: null, writes: 0, cursorLookups: [] };

  const countWrite = () => {
    state.writes += 1;
    return Promise.resolve();
  };

  function makeQuery() {
    const queryState = { limit: null, startAfterDoc: null };
    const query = {
      orderBy: () => query,
      limit: (n) => {
        queryState.limit = n;
        return query;
      },
      startAfter: (doc) => {
        queryState.startAfterDoc = doc;
        state.startAfterId = doc?.id ?? null;
        return query;
      },
      get: async () => {
        if (failQuery) throw new Error('FAKE-FIRESTORE-SECRET-DETAIL');
        state.queryLimit = queryState.limit;
        let rows = [...docs];
        rows.sort((a, b) => {
          const timeDiff = docTime(b) - docTime(a);
          if (timeDiff !== 0) return timeDiff;
          if (a.id === b.id) return 0;
          return a.id > b.id ? -1 : 1; // document ID DESC
        });
        if (queryState.startAfterDoc) {
          const cursor = queryState.startAfterDoc;
          const cursorTime = docTime(cursor);
          rows = rows.filter((doc) => {
            const time = docTime(doc);
            return time < cursorTime || (time === cursorTime && doc.id < cursor.id);
          });
        }
        if (queryState.limit !== null) rows = rows.slice(0, queryState.limit);
        return { docs: rows, empty: rows.length === 0 };
      },
    };
    return query;
  }

  const writeMethods = { set: countWrite, update: countWrite, delete: countWrite, create: countWrite };

  const db = {
    __state: state,
    collection: (name) => {
      if (name === 'runner_applications') {
        return {
          orderBy: () => makeQuery().orderBy(),
          doc: (id) => ({
            ...writeMethods,
            get: async () => {
              state.cursorLookups.push(id);
              const found = docs.find((d) => d.id === id);
              if (found) return found;
              return { exists: false, data: () => undefined };
            },
          }),
        };
      }
      if (name === 'users') {
        return {
          doc: (id) => ({
            ...writeMethods,
            get: async () => {
              const userData = users[id];
              if (userData) {
                return { exists: true, get: (field) => userData[field] };
              }
              return { exists: false };
            },
          }),
        };
      }
      return {};
    },
  };
  return db;
}

function makeAppDoc(id, submittedAtIso, overrides = {}) {
  const data = {
    applicationId: `APP-${id}`,
    runnerUid: id,
    fullName: `Applicant ${id}`,
    email: `${id}@test.com`,
    phone: '+265888000000',
    cityHub: 'Lilongwe',
    homeArea: 'Area 3',
    transportMethod: 'Bicycle',
    selectedTaskTypes: ['Shopping'],
    submittedAt: { toDate: () => new Date(submittedAtIso) },
    status: 'pending_review',
    experienceMotivation: 'Experienced.',
    availability: 'Full-time',
    preferredLanguage: 'English',
    ...overrides,
  };
  return {
    id,
    exists: true,
    data: () => data,
    get: (field) => data[field],
  };
}

/** N docs newest-first: runner-000 newest, each next one a minute older. */
function makeDocs(count) {
  const base = new Date('2025-06-01T12:00:00.000Z').getTime();
  return Array.from({ length: count }, (_, i) => {
    const id = `runner-${String(i).padStart(3, '0')}`;
    return makeAppDoc(id, new Date(base - i * 60_000).toISOString());
  });
}

function makeHandler(db) {
  return createRunnerApplicationsHandler({
    verifyToken: vi.fn().mockResolvedValue(adminAuthUser),
    getDb: () => db,
  });
}

describe('createRunnerApplicationsHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unsupported HTTP methods (e.g. POST without operation)', async () => {
    const handler = createRunnerApplicationsHandler({
      verifyToken: vi.fn().mockResolvedValue(adminAuthUser),
      getDb: vi.fn(),
    });
    const res = await handler(makeMockRequest('/api/runner-applications', 'POST'));
    const body = await responseJson(res);
    expect(res.status).toBe(405);
    expect(body.error).toBe('method-not-allowed');
  });

  it('rejects unauthenticated requests', async () => {
    const handler = createRunnerApplicationsHandler({
      verifyToken: vi.fn().mockRejectedValue(new ServerAuthError(401, 'unauthenticated', 'Missing auth')),
      getDb: vi.fn(),
    });
    const res = await handler(makeMockRequest('/api/runner-applications', 'GET', ''));
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('rejects unauthorized roles (customer/runner)', async () => {
    const handler = createRunnerApplicationsHandler({
      verifyToken: vi.fn().mockRejectedValue(new ServerAuthError(403, 'permission-denied', 'Unauthorized')),
      getDb: vi.fn(),
    });
    const res = await handler(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it.each(['0', '-1', '201', '9999', 'abc', '1.5', ''])(
    'rejects invalid pagination limit %j',
    async (limit) => {
      const handler = createRunnerApplicationsHandler({
        verifyToken: vi.fn().mockResolvedValue(adminAuthUser),
        getDb: vi.fn(),
      });
      const res = await handler(makeMockRequest(`/api/runner-applications?limit=${encodeURIComponent(limit)}`));
      const body = await responseJson(res);
      expect(res.status).toBe(400);
      expect(body.error).toBe('invalid-argument');
    }
  );

  it('succeeds for authorized administrator and returns application list', async () => {
    const mockAppDoc = makeAppDoc('runner-uid-1', '2025-01-01T00:00:00.000Z', {
      applicationId: 'APP-1001',
      fullName: 'Test Applicant',
    });
    const db = makeMockDb([mockAppDoc], {
      'runner-uid-1': {
        identityVerificationStatus: 'approved',
        contactVerificationStatus: 'verified',
        operationalApprovalStatus: 'pending',
      },
    });

    const res = await makeHandler(db)(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(Array.isArray(body.applications)).toBe(true);
    expect(body.applications.length).toBe(1);
    expect(body.applications[0].id).toBe('APP-1001');
    expect(body.applications[0].applicantName).toBe('Test Applicant');
    expect(body.applications[0].identityStatus).toBe('approved');
    // Single record: no extra row behind it, so no continuation cursor.
    expect(body.nextCursor).toBeNull();
  });

  it('defaults to a page size of 50 and fetches limit + 1', async () => {
    const db = makeMockDb(makeDocs(60));
    const res = await makeHandler(db)(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications).toHaveLength(50);
    expect(body.applications[0].runnerUid).toBe('runner-000');
    expect(body.applications[49].runnerUid).toBe('runner-049');
    // 60 > 50, so another page exists and the cursor is the last returned id.
    expect(body.nextCursor).toBe('runner-049');
    expect(db.__state.queryLimit).toBe(51);
  });

  it('accepts the maximum limit of 200', async () => {
    const db = makeMockDb(makeDocs(3));
    const res = await makeHandler(db)(makeMockRequest('/api/runner-applications?limit=200'));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications).toHaveLength(3);
    expect(body.nextCursor).toBeNull();
    expect(db.__state.queryLimit).toBe(201);
  });

  it('returns an empty array and no cursor for an empty collection', async () => {
    const db = makeMockDb([]);
    const res = await makeHandler(db)(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications).toEqual([]);
    expect(body.nextCursor).toBeNull();
  });

  it('returns a continuation cursor only when another page exists', async () => {
    const db = makeMockDb(makeDocs(3));
    const res = await makeHandler(db)(makeMockRequest('/api/runner-applications?limit=2'));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications.map((a) => a.runnerUid)).toEqual(['runner-000', 'runner-001']);
    expect(body.nextCursor).toBe('runner-001');
    expect(db.__state.queryLimit).toBe(3);
  });

  it('continues from the cursor and reports the final page with no cursor', async () => {
    const db = makeMockDb(makeDocs(3));
    const handler = makeHandler(db);

    const page1 = await responseJson(await handler(makeMockRequest('/api/runner-applications?limit=2')));
    expect(page1.nextCursor).toBe('runner-001');

    const res2 = await handler(
      makeMockRequest(`/api/runner-applications?limit=2&startAfterId=${page1.nextCursor}`)
    );
    const page2 = await responseJson(res2);
    expect(res2.status).toBe(200);
    expect(page2.applications.map((a) => a.runnerUid)).toEqual(['runner-002']);
    expect(page2.nextCursor).toBeNull();
  });

  it('walks every page without duplicates or gaps', async () => {
    const docs = makeDocs(5);
    const db = makeMockDb(docs);
    const handler = makeHandler(db);

    const seen = [];
    let cursor = null;
    do {
      const path = cursor
        ? `/api/runner-applications?limit=2&startAfterId=${cursor}`
        : '/api/runner-applications?limit=2';
      const body = await responseJson(await handler(makeMockRequest(path)));
      seen.push(...body.applications.map((a) => a.runnerUid));
      cursor = body.nextCursor;
    } while (cursor !== null);

    expect(seen).toEqual(docs.map((d) => d.id));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('treats exactly `limit` records with nothing behind them as the final page', async () => {
    const db = makeMockDb(makeDocs(2));
    const res = await makeHandler(db)(makeMockRequest('/api/runner-applications?limit=2'));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.applications).toHaveLength(2);
    expect(body.nextCursor).toBeNull();
    expect(db.__state.queryLimit).toBe(3);
  });

  it('orders equal timestamps by document ID descending across pages', async () => {
    const iso = '2025-06-01T12:00:00.000Z';
    const docs = [makeAppDoc('eq-a', iso), makeAppDoc('eq-c', iso), makeAppDoc('eq-b', iso)];
    const db = makeMockDb(docs);
    const handler = makeHandler(db);

    const seen = [];
    let cursor = null;
    do {
      const path = cursor
        ? `/api/runner-applications?limit=1&startAfterId=${cursor}`
        : '/api/runner-applications?limit=1';
      const body = await responseJson(await handler(makeMockRequest(path)));
      seen.push(...body.applications.map((a) => a.runnerUid));
      cursor = body.nextCursor;
    } while (cursor !== null);

    expect(seen).toEqual(['eq-c', 'eq-b', 'eq-a']);
  });

  it.each(['../users/admin-uid', 'a/b', '..', 'bad id!', 'x'.repeat(200)])(
    'rejects malformed cursor %j before querying',
    async (cursor) => {
      const db = makeMockDb(makeDocs(2));
      const res = await makeHandler(db)(
        makeMockRequest(`/api/runner-applications?startAfterId=${encodeURIComponent(cursor)}`)
      );
      const body = await responseJson(res);
      expect(res.status).toBe(400);
      expect(body.error).toBe('invalid-argument');
      expect(body.message).toMatch(/Invalid pagination cursor/);
      expect(db.__state.queryLimit).toBeNull();
    }
  );

  it('rejects a nonexistent cursor', async () => {
    const db = makeMockDb(makeDocs(2));
    const res = await makeHandler(db)(
      makeMockRequest('/api/runner-applications?startAfterId=missing-uid-1')
    );
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
    expect(body.message).toMatch(/does not exist/);
  });

  it('rejects a cursor that only exists in an unrelated collection', async () => {
    const db = makeMockDb(makeDocs(2), {
      'user-only-1': { identityVerificationStatus: 'approved' },
    });
    const res = await makeHandler(db)(
      makeMockRequest('/api/runner-applications?startAfterId=user-only-1')
    );
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
    // Lookup stayed inside runner_applications.
    expect(db.__state.cursorLookups).toEqual(['user-only-1']);
  });

  it('rejects a cursor document without a valid submittedAt', async () => {
    const docs = [makeAppDoc('runner-000', '2025-06-01T12:00:00.000Z'), makeAppDoc('no-ts-uid', undefined, { submittedAt: undefined })];
    const db = makeMockDb(docs);
    const res = await makeHandler(db)(
      makeMockRequest('/api/runner-applications?startAfterId=no-ts-uid')
    );
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
    expect(body.message).toMatch(/submittedAt/);
  });

  it('falls back to "Pending review" for unknown or missing statuses (old callable behaviour)', async () => {
    const docs = [
      makeAppDoc('runner-000', '2025-06-01T12:00:00.000Z', { status: 'mystery_status' }),
      makeAppDoc('runner-001', '2025-06-01T11:00:00.000Z', { status: undefined }),
    ];
    const db = makeMockDb(docs);
    const body = await responseJson(await makeHandler(db)(makeMockRequest()));
    expect(body.applications.map((a) => a.status)).toEqual(['Pending review', 'Pending review']);
  });

  it('excludes sensitive fields from responses', async () => {
    const doc = makeAppDoc('runner-000', '2025-06-01T12:00:00.000Z', {
      diditRawPayload: { secret: 'SECRET-DIDIT' },
      identityDocumentContents: 'SECRET-DOCUMENT',
      handoverPinHash: 'SECRET-PINHASH',
      authToken: 'SECRET-TOKEN',
      serverSecret: 'SECRET-SERVER',
    });
    const db = makeMockDb([doc]);
    const res = await makeHandler(db)(makeMockRequest());
    const raw = JSON.stringify(await responseJson(res));
    expect(raw).not.toContain('SECRET-');

    const body = JSON.parse(raw);
    expect(Object.keys(body.applications[0]).sort()).toEqual([
      'applicantName',
      'availability',
      'cityHub',
      'contactArea',
      'contactVerificationStatus',
      'email',
      'experienceSummary',
      'id',
      'idType',
      'identityStatus',
      'languages',
      'operationalApprovalStatus',
      'phone',
      'preferredTaskTypes',
      'runnerUid',
      'status',
      'submittedDate',
      'transportMethod',
    ]);
  });

  it('performs no Firestore writes on GET (first page or continuation)', async () => {
    const db = makeMockDb(makeDocs(3));
    const handler = makeHandler(db);
    const page1 = await responseJson(await handler(makeMockRequest('/api/runner-applications?limit=1')));
    await handler(makeMockRequest(`/api/runner-applications?limit=1&startAfterId=${page1.nextCursor}`));
    expect(db.__state.writes).toBe(0);
  });

  it('returns a safe generic error when the Firestore read fails', async () => {
    const db = makeMockDb(makeDocs(1), {}, { failQuery: true });
    const res = await makeHandler(db)(makeMockRequest());
    const body = await responseJson(res);
    expect(res.status).toBe(500);
    expect(body.error).toBe('internal');
    expect(body.message).toBe('Could not load runner applications right now. Please try again.');
    expect(JSON.stringify(body)).not.toContain('FAKE-FIRESTORE-SECRET-DETAIL');
  });
});

describe('firestoreRest startAfter cursor encoding (unit)', () => {
  const savedProjectId = process.env.FIREBASE_PROJECT_ID;

  beforeEach(() => {
    process.env.FIREBASE_PROJECT_ID = 'test-project-paging';
    delete process.env.GCLOUD_PROJECT;
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GCP_PROJECT;
    delete process.env.FIREBASE_CONFIG;
  });

  afterEach(() => {
    if (savedProjectId === undefined) delete process.env.FIREBASE_PROJECT_ID;
    else process.env.FIREBASE_PROJECT_ID = savedProjectId;
  });

  it('emits one startAt value per orderBy field: [timestampValue, referenceValue]', () => {
    const db = createFirestore();
    // Helper-style snapshot: data() decodes timestamps to Date.
    const snapshot = {
      id: 'runner-1',
      data: () => ({ submittedAt: new Date('2025-01-02T03:04:05.000Z') }),
    };
    const query = db.collection('runner_applications')
      .orderBy('submittedAt', 'desc')
      .orderBy('__name__', 'desc')
      .limit(51)
      .startAfter(snapshot);

    const { structuredQuery, parentPath } = buildStructuredQuery('runner_applications', query);
    expect(parentPath).toBe('');
    expect(structuredQuery.limit).toBe(51);
    expect(structuredQuery.startAt).toEqual({
      values: [
        { timestampValue: '2025-01-02T03:04:05.000Z' },
        { referenceValue: 'projects/test-project-paging/databases/(default)/documents/runner_applications/runner-1' },
      ],
      before: false,
    });
  });

  it('decodes Admin-SDK-style Timestamp values (toDate) to timestampValue', () => {
    const db = createFirestore();
    const snapshot = {
      id: 'runner-2',
      data: () => ({ submittedAt: { toDate: () => new Date('2025-02-03T04:05:06.000Z') } }),
    };
    const query = db.collection('runner_applications')
      .orderBy('submittedAt', 'desc')
      .orderBy('__name__', 'desc')
      .startAfter(snapshot);

    const { structuredQuery } = buildStructuredQuery('runner_applications', query);
    expect(structuredQuery.startAt.values[0]).toEqual({ timestampValue: '2025-02-03T04:05:06.000Z' });
    expect(structuredQuery.startAt.values[1]).toEqual({
      referenceValue: 'projects/test-project-paging/databases/(default)/documents/runner_applications/runner-2',
    });
  });

  it('keeps the legacy reference-only cursor for a string cursor', () => {
    const db = createFirestore();
    const query = db.collection('runner_applications')
      .orderBy('__name__', 'desc')
      .startAfter('runner-3');

    const { structuredQuery } = buildStructuredQuery('runner_applications', query);
    expect(structuredQuery.startAt.values).toEqual([
      { referenceValue: 'projects/test-project-paging/databases/(default)/documents/runner_applications/runner-3' },
    ]);
  });
});
