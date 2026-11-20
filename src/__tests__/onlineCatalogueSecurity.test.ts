import { describe, expect, it, vi, afterEach } from 'vitest';
import { createOnlineCatalogueHandler } from '@netlify-functions/online-catalogue.mjs';
import { createOnlineProviderStatusHandler } from '@netlify-functions/online-provider-status.mjs';
import { ServerAuthError } from '@netlify-functions/utils/serverAuth.mjs';

interface MockCollections {
  users: Map<string, Record<string, unknown>>;
  online_provider_applications: Map<string, Record<string, unknown>>;
  online_provider_profiles: Map<string, Record<string, unknown>>;
  online_service_listings: Map<string, Record<string, unknown>>;
  online_provider_moderation_recoveries: Map<string, Record<string, unknown>>;
}

interface MockDocRef {
  _colName: keyof MockCollections;
  _id: string;
  id: string;
  get: () => Promise<ReturnType<typeof Object>>;
  set: (data: Record<string, unknown>) => Promise<void>;
  update: (data: Record<string, unknown>) => Promise<void>;
}

function makeMockDb(
  seed: Partial<Record<keyof MockCollections, Record<string, Record<string, unknown>>>> = {},
  options?: {
    throwOnQuery?: Error;
    onBeforeListingChunkTx?: (ctx: { chunkIndex: number; db: ReturnType<typeof makeMockDb> }) => Promise<void>;
    onBeforeListingChunkCommit?: (ctx: { chunkIndex: number }) => Promise<void>;
  }
) {
  const collections: MockCollections = {
    users: new Map(Object.entries(seed.users || {})),
    online_provider_applications: new Map(Object.entries(seed.online_provider_applications || {})),
    online_provider_profiles: new Map(Object.entries(seed.online_provider_profiles || {})),
    online_service_listings: new Map(Object.entries(seed.online_service_listings || {})),
    online_provider_moderation_recoveries: new Map(
      Object.entries(seed.online_provider_moderation_recoveries || {})
    ),
  };

  let getAllCallCount = 0;
  let listingChunkTxCount = 0;
  const docWriteSeq = new Map<string, number>();

  function docKey(colName: keyof MockCollections, id: string) {
    return `${colName}/${id}`;
  }

  function getSeq(colName: keyof MockCollections, id: string) {
    return docWriteSeq.get(docKey(colName, id)) || 0;
  }

  function bumpSeq(colName: keyof MockCollections, id: string) {
    const key = docKey(colName, id);
    docWriteSeq.set(key, (docWriteSeq.get(key) || 0) + 1);
  }

  function makeSnap(id: string, data: Record<string, unknown> | undefined) {
    return {
      id,
      exists: data !== undefined && data !== null,
      data: () => (data ? structuredClone(data) : undefined),
      get: (field: string) => (data ? data[field] : undefined),
    };
  }

  function makeQuery(
    colName: keyof MockCollections,
    filters: Array<{ field: string; op: string; value: unknown }> = [],
    orderField: string | null = null,
    cursorId: string | null = null,
    limitVal: number | null = null
  ) {
    return {
      where(field: string, op: string, value: unknown) {
        return makeQuery(colName, [...filters, { field, op, value }], orderField, cursorId, limitVal);
      },
      orderBy(field: string) {
        return makeQuery(colName, filters, field, cursorId, limitVal);
      },
      startAfter(cursor: string) {
        return makeQuery(colName, filters, orderField, cursor, limitVal);
      },
      limit(n: number) {
        return makeQuery(colName, filters, orderField, cursorId, n);
      },
      async get() {
        if (options?.throwOnQuery) {
          throw options.throwOnQuery;
        }
        let entries = Array.from(collections[colName].entries()).filter(([, docData]) =>
          filters.every(({ field, op, value }) => (op === '==' ? docData?.[field] === value : false))
        );
        entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        if (cursorId) {
          entries = entries.filter(([id]) => id > cursorId);
        }
        if (typeof limitVal === 'number') {
          entries = entries.slice(0, limitVal);
        }
        return {
          docs: entries.map(([id, data]) => makeSnap(id, data)),
        };
      },
    };
  }

  function makeDocRef(colName: keyof MockCollections, id: string): MockDocRef {
    return {
      _colName: colName,
      _id: id,
      id,
      async get() {
        return makeSnap(id, collections[colName].get(id));
      },
      async set(data: Record<string, unknown>) {
        collections[colName].set(id, structuredClone(data));
        bumpSeq(colName, id);
      },
      async update(data: Record<string, unknown>) {
        const existing = collections[colName].get(id);
        if (!existing) throw new Error(`Missing doc ${colName}/${id}`);
        collections[colName].set(id, { ...existing, ...structuredClone(data) });
        bumpSeq(colName, id);
      },
    };
  }

  const db = {
    collections,
    get getAllCallCount() {
      return getAllCallCount;
    },
    collection(colName: keyof MockCollections) {
      if (!collections[colName]) {
        collections[colName] = new Map();
      }
      const base = makeQuery(colName);
      return {
        ...base,
        doc(id: string) {
          return makeDocRef(colName, id);
        },
      };
    },
    async getAll(...refs: Array<{ _colName: keyof MockCollections; _id: string }>) {
      getAllCallCount += 1;
      return refs.map((ref) => makeSnap(ref._id, collections[ref._colName].get(ref._id)));
    },
    async runTransaction<T>(fn: (tx: {
      get: (ref: { _colName: keyof MockCollections; _id: string }) => Promise<ReturnType<typeof makeSnap>>;
      getAll: (...refs: Array<{ _colName: keyof MockCollections; _id: string }>) => Promise<Array<ReturnType<typeof makeSnap>>>;
      set: (ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) => void;
      update: (ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) => void;
    }) => Promise<T>): Promise<T> {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const ops: Array<{ type: 'set' | 'update'; ref: { _colName: keyof MockCollections; _id: string }; data: Record<string, unknown> }> = [];
        const readSeqs = new Map<string, number>();
        let touchesListingWrites = false;
        const tx = {
          async get(ref: { _colName: keyof MockCollections; _id: string }) {
            readSeqs.set(docKey(ref._colName, ref._id), getSeq(ref._colName, ref._id));
            return makeSnap(ref._id, collections[ref._colName].get(ref._id));
          },
          async getAll(...refs: Array<{ _colName: keyof MockCollections; _id: string }>) {
            if (refs.some((r) => r._colName === 'online_service_listings')) {
              const chunkIdx = listingChunkTxCount;
              listingChunkTxCount += 1;
              if (options?.onBeforeListingChunkTx) {
                await options.onBeforeListingChunkTx({ chunkIndex: chunkIdx, db });
              }
            }
            return refs.map((ref) => {
              readSeqs.set(docKey(ref._colName, ref._id), getSeq(ref._colName, ref._id));
              return makeSnap(ref._id, collections[ref._colName].get(ref._id));
            });
          },
          set(ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) {
            if (ref._colName === 'online_service_listings') touchesListingWrites = true;
            ops.push({ type: 'set', ref, data: structuredClone(data) });
          },
          update(ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) {
            if (ref._colName === 'online_service_listings') touchesListingWrites = true;
            ops.push({ type: 'update', ref, data: structuredClone(data) });
          },
        };

        const result = await fn(tx);

        let conflict = false;
        for (const [key, seqAtRead] of readSeqs.entries()) {
          if ((docWriteSeq.get(key) || 0) !== seqAtRead) {
            conflict = true;
            break;
          }
        }
        if (conflict) {
          continue;
        }

        if (touchesListingWrites && options?.onBeforeListingChunkCommit) {
          await options.onBeforeListingChunkCommit({ chunkIndex: listingChunkTxCount - 1 });
        }

        for (const op of ops) {
          const store = collections[op.ref._colName];
          if (op.type === 'set') {
            store.set(op.ref._id, op.data);
          } else {
            const existing = store.get(op.ref._id);
            if (!existing) throw new Error(`Missing doc ${op.ref._colName}/${op.ref._id}`);
            store.set(op.ref._id, { ...existing, ...op.data });
          }
          bumpSeq(op.ref._colName, op.ref._id);
        }

        return result;
      }
      throw Object.assign(new Error('ABORTED: Transaction contention'), { code: 'aborted' });
    },
    batch() {
      const ops: Array<{ type: 'set' | 'update'; ref: { _colName: keyof MockCollections; _id: string }; data: Record<string, unknown> }> = [];
      return {
        set(ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) {
          ops.push({ type: 'set', ref, data: structuredClone(data) });
        },
        update(ref: { _colName: keyof MockCollections; _id: string }, data: Record<string, unknown>) {
          ops.push({ type: 'update', ref, data: structuredClone(data) });
        },
        async commit() {
          for (const op of ops) {
            const store = collections[op.ref._colName];
            if (op.type === 'set') {
              store.set(op.ref._id, op.data);
            } else {
              const existing = store.get(op.ref._id);
              if (!existing) throw new Error(`Missing doc ${op.ref._colName}/${op.ref._id}`);
              store.set(op.ref._id, { ...existing, ...op.data });
            }
          }
        },
      };
    },
  };

  return db;
}

describe('Server-Mediated Online Service Catalogue Endpoint Security', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function makeRichCatalogueDb() {
    return makeMockDb({
      online_provider_profiles: {
        prov_approved: {
          id: 'prov_approved',
          uid: 'prov_approved',
          professionalDisplayName: 'Chisomo Corporate Advisory',
          avatarUrl: 'https://tumamw.com/avatars/chisomo.png',
          rating: 4.95,
          status: 'approved',
        },
        prov_suspended: {
          id: 'prov_suspended',
          uid: 'prov_suspended',
          professionalDisplayName: 'Suspended Provider',
          status: 'suspended',
        },
        prov_rejected: {
          id: 'prov_rejected',
          uid: 'prov_rejected',
          professionalDisplayName: 'Rejected Provider',
          status: 'rejected',
        },
        prov_pending: {
          id: 'prov_pending',
          uid: 'prov_pending',
          professionalDisplayName: 'Pending Provider',
          status: 'submitted',
        },
        prov_malformed: {
          id: 'prov_malformed',
          uid: 'prov_malformed',
          professionalDisplayName: 'Malformed Profile',
          // missing status field
        },
        prov_mismatched_uid: {
          id: 'prov_mismatched_uid',
          uid: 'other_uid',
          professionalDisplayName: 'Mismatched Profile',
          status: 'approved',
        },
      },
      online_service_listings: {
        ols_01_valid: {
          id: 'ols_01_valid',
          providerId: 'prov_approved',
          providerName: 'Stale Old Name',
          categoryId: 'business_corporate',
          categoryTitle: 'Business and Corporate Services',
          title: 'Investor Business Plan',
          description: 'Complete investor-ready plan',
          scopeOfWork: 'Executive summary + 3-year projections',
          deliverables: ['PDF Plan', 'Financial Model'],
          turnaroundTime: '4 days',
          startingPriceMWK: 25000,
          revisionsIncluded: 2,
          customerRequirements: 'Business concept',
          status: 'active',
          providerStatus: 'approved',
          adminNotes: 'INTERNAL_ADMIN_NOTE_DO_NOT_LEAK',
          rejectionReason: 'OLD_INTERNAL_REASON',
          suspensionReason: 'OLD_SUSPENSION',
          approvedBy: 'admin_uid_secret',
          reviewedBy: 'ops_uid_secret',
          contactEmail: 'chisomo@private.mw',
          contactPhone: '+265999888777',
          fullName: 'Private Real Name',
          createdAt: '2026-02-01T00:00:00.000Z',
          updatedAt: '2026-02-02T00:00:00.000Z',
        },
        ols_02_stale_suspended: {
          id: 'ols_02_stale_suspended',
          providerId: 'prov_suspended',
          providerName: 'Suspended Provider',
          categoryId: 'business_corporate',
          categoryTitle: 'Business and Corporate Services',
          title: 'Stale Suspended Listing',
          description: 'Should never appear',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_03_stale_rejected: {
          id: 'ols_03_stale_rejected',
          providerId: 'prov_rejected',
          providerName: 'Rejected Provider',
          categoryId: 'business_corporate',
          title: 'Stale Rejected Listing',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_04_stale_pending: {
          id: 'ols_04_stale_pending',
          providerId: 'prov_pending',
          providerName: 'Pending Provider',
          categoryId: 'business_corporate',
          title: 'Stale Pending Listing',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_05_missing_profile: {
          id: 'ols_05_missing_profile',
          providerId: 'prov_missing_doc',
          providerName: 'Ghost Provider',
          categoryId: 'business_corporate',
          title: 'Missing Parent Profile Listing',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_06_malformed_profile: {
          id: 'ols_06_malformed_profile',
          providerId: 'prov_malformed',
          providerName: 'Malformed Provider',
          categoryId: 'business_corporate',
          title: 'Malformed Parent Profile Listing',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_07_mismatched_uid: {
          id: 'ols_07_mismatched_uid',
          providerId: 'prov_mismatched_uid',
          providerName: 'Mismatched Provider',
          categoryId: 'business_corporate',
          title: 'Mismatched Profile Listing',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'approved',
        },
        ols_08_paused_approved: {
          id: 'ols_08_paused_approved',
          providerId: 'prov_approved',
          providerName: 'Chisomo Corporate Advisory',
          categoryId: 'business_corporate',
          title: 'Paused Listing',
          startingPriceMWK: 15000,
          status: 'paused',
          providerStatus: 'approved',
        },
        ols_09_suspended_listing: {
          id: 'ols_09_suspended_listing',
          providerId: 'prov_approved',
          providerName: 'Chisomo Corporate Advisory',
          categoryId: 'business_corporate',
          title: 'Admin Suspended Listing',
          startingPriceMWK: 15000,
          status: 'suspended',
          providerStatus: 'approved',
        },
        ols_10_unapproved_provider_status: {
          id: 'ols_10_unapproved_provider_status',
          providerId: 'prov_approved',
          providerName: 'Chisomo Corporate Advisory',
          categoryId: 'business_corporate',
          title: 'Unapproved Provider Status Field',
          startingPriceMWK: 15000,
          status: 'active',
          providerStatus: 'submitted',
        },
      },
    });
  }

  it('returns only active listings with verified approved parent profile and excludes suspended, rejected, pending, missing, malformed, and inactive listings', async () => {
    const db = makeRichCatalogueDb();
    const handler = createOnlineCatalogueHandler({ getDb: () => db, documentIdFieldPath: '__name__' });

    const req = new Request('https://tumamw.com/api/online-catalogue', {
      method: 'GET',
      headers: { Origin: 'https://tumamw.com' },
    });
    const res = await handler(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://tumamw.com');
    expect(res.headers.get('Cache-Control')).toBe('no-store');

    const body = (await res.json()) as {
      success: boolean;
      listings: Array<Record<string, unknown>>;
      hasMore: boolean;
      nextCursor: string | null;
    };

    expect(body.success).toBe(true);
    expect(body.listings).toHaveLength(1);
    expect(body.listings[0].id).toBe('ols_01_valid');
    expect(body.listings[0].providerName).toBe('Chisomo Corporate Advisory');
    expect(body.listings[0].providerRating).toBe(4.95);
    expect(body.hasMore).toBe(false);
    expect(body.nextCursor).toBeNull();
    // Batch lookup used db.getAll once (no N+1 per-listing individual reads)
    expect(db.getAllCallCount).toBe(1);
  });

  it('strips sensitive, internal, admin, and PII fields from public listing payloads', async () => {
    const db = makeRichCatalogueDb();
    const handler = createOnlineCatalogueHandler({ getDb: () => db, documentIdFieldPath: '__name__' });

    const res = await handler(new Request('https://tumamw.com/api/online-catalogue', { method: 'GET' }));
    const body = (await res.json()) as { listings: Array<Record<string, unknown>> };
    const serialized = JSON.stringify(body.listings[0]);

    for (const sensitiveKey of [
      'adminNotes',
      'rejectionReason',
      'suspensionReason',
      'approvedBy',
      'reviewedBy',
      'contactEmail',
      'contactPhone',
      'fullName',
    ]) {
      expect(sensitiveKey in body.listings[0]).toBe(false);
    }
    expect(serialized).not.toContain('INTERNAL_ADMIN_NOTE');
    expect(serialized).not.toContain('chisomo@private.mw');
    expect(serialized).not.toContain('+265999888777');
    expect(serialized).not.toContain('Private Real Name');
  });

  it('supports cursor pagination cleanly and enforces maximum limit', async () => {
    const listingsSeed: Record<string, Record<string, unknown>> = {};
    for (let i = 1; i <= 5; i += 1) {
      listingsSeed[`ols_0${i}`] = {
        id: `ols_0${i}`,
        providerId: 'prov_approved',
        categoryId: 'design_creative',
        categoryTitle: 'Design and Creative Services',
        title: `Service ${i}`,
        description: 'Desc',
        startingPriceMWK: 10000 + i * 1000,
        status: 'active',
        providerStatus: 'approved',
      };
    }

    const db = makeMockDb({
      online_provider_profiles: {
        prov_approved: {
          id: 'prov_approved',
          uid: 'prov_approved',
          professionalDisplayName: 'Design Hub',
          status: 'approved',
        },
      },
      online_service_listings: listingsSeed,
    });
    const handler = createOnlineCatalogueHandler({ getDb: () => db, documentIdFieldPath: '__name__' });

    const page1Res = await handler(
      new Request('https://tumamw.com/api/online-catalogue?categoryId=design_creative&limit=2')
    );
    expect(page1Res.status).toBe(200);
    const page1 = (await page1Res.json()) as {
      listings: Array<{ id: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(page1.listings.map((l) => l.id)).toEqual(['ols_01', 'ols_02']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('ols_02');

    const page2Res = await handler(
      new Request(
        `https://tumamw.com/api/online-catalogue?categoryId=design_creative&limit=2&cursor=${page1.nextCursor}`
      )
    );
    const page2 = (await page2Res.json()) as {
      listings: Array<{ id: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(page2.listings.map((l) => l.id)).toEqual(['ols_03', 'ols_04']);
    expect(page2.hasMore).toBe(true);
    expect(page2.nextCursor).toBe('ols_04');

    const page3Res = await handler(
      new Request(
        `https://tumamw.com/api/online-catalogue?categoryId=design_creative&limit=2&cursor=${page2.nextCursor}`
      )
    );
    const page3 = (await page3Res.json()) as {
      listings: Array<{ id: string }>;
      hasMore: boolean;
      nextCursor: string | null;
    };
    expect(page3.listings.map((l) => l.id)).toEqual(['ols_05']);
    expect(page3.hasMore).toBe(false);
    expect(page3.nextCursor).toBeNull();
  });

  it('rejects invalid parameters with 400 and enforces strict CORS and read-only methods', async () => {
    const db = makeRichCatalogueDb();
    const handler = createOnlineCatalogueHandler({ getDb: () => db, documentIdFieldPath: '__name__' });

    for (const badQuery of [
      '?categoryId=hacked_category',
      '?limit=0',
      '?limit=51',
      '?limit=abc',
      '?limit=1.5',
      '?cursor=../etc/passwd',
      '?categoryId=design_creative&categoryId=career_services',
    ]) {
      const res = await handler(new Request(`https://tumamw.com/api/online-catalogue${badQuery}`));
      expect(res.status).toBe(400);
    }

    // Disallowed CORS origin is rejected without wildcard ACAO
    const forbiddenOriginRes = await handler(
      new Request('https://tumamw.com/api/online-catalogue', {
        method: 'GET',
        headers: { Origin: 'https://evil-attacker.example' },
      })
    );
    expect(forbiddenOriginRes.status).toBe(403);
    expect(forbiddenOriginRes.headers.get('Access-Control-Allow-Origin')).toBeNull();

    // Allowed www origin receives explicit origin reflection + OPTIONS preflight 204
    const preflightRes = await handler(
      new Request('https://www.tumamw.com/api/online-catalogue', {
        method: 'OPTIONS',
        headers: { Origin: 'https://www.tumamw.com' },
      })
    );
    expect(preflightRes.status).toBe(204);
    expect(preflightRes.headers.get('Access-Control-Allow-Origin')).toBe('https://www.tumamw.com');

    // Non-GET methods rejected with 405
    const postRes = await handler(new Request('https://tumamw.com/api/online-catalogue', { method: 'POST' }));
    expect(postRes.status).toBe(405);
  });

  it('sanitizes internal Firestore errors so stack traces and internal details never leak', async () => {
    const db = makeMockDb(
      {},
      {
        throwOnQuery: new Error(
          'FAILED_PRECONDITION: The query requires an index at projects/tumaapp-2dbae/databases/(default)/indexes/secret'
        ),
      }
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const handler = createOnlineCatalogueHandler({ getDb: () => db, documentIdFieldPath: '__name__' });
    const res = await handler(new Request('https://tumamw.com/api/online-catalogue'));
    expect(res.status).toBe(500);
    const bodyText = await res.text();
    expect(bodyText).not.toContain('FAILED_PRECONDITION');
    expect(bodyText).not.toContain('tumaapp-2dbae');
    expect(bodyText).not.toContain('indexes/secret');
  });
});

describe('Server-Side Online Provider Status Moderation Endpoint Security', () => {
  it('denies unauthenticated and non-admin callers while allowing active operations/super admins to atomically suspend listings', async () => {
    const db = makeMockDb({
      users: {
        ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
        cust_1: { uid: 'cust_1', role: 'customer', accountStatus: 'active' },
      },
      online_provider_applications: {
        'op-app-prov_1': {
          id: 'prov_1',
          uid: 'prov_1',
          fullName: 'Secret Name',
          contactEmail: 'secret@tuma.mw',
          professionalDisplayName: 'Studio One',
          city: 'Lilongwe',
          status: 'approved',
        },
      },
      online_provider_profiles: {
        prov_1: {
          id: 'prov_1',
          uid: 'prov_1',
          professionalDisplayName: 'Studio One',
          status: 'approved',
        },
      },
      online_service_listings: {
        ols_1: { id: 'ols_1', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
      },
    });

    const unauthHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => {
        throw new ServerAuthError(401, 'unauthenticated', 'Missing token.');
      },
      getDb: () => db,
    });
    const unauthRes = await unauthHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerUid: 'prov_1', status: 'suspended' }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const customerHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => {
        throw new ServerAuthError(403, 'permission-denied', 'Role required.');
      },
      getDb: () => db,
    });
    const custRes = await customerHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer cust-token' },
        body: JSON.stringify({ providerUid: 'prov_1', status: 'suspended' }),
      })
    );
    expect(custRes.status).toBe(403);

    const adminHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => ({
        uid: 'ops_1',
        role: 'operations_admin',
        accountStatus: 'active',
      }),
      getDb: () => db,
    });
    const adminRes = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({ providerUid: 'prov_1', status: 'suspended', adminNotes: 'Suspended by ops' }),
      })
    );
    expect(adminRes.status).toBe(200);
    const adminBody = (await adminRes.json()) as { moderationVersion: number };
    expect(adminBody.moderationVersion).toBe(1);
    expect(db.collections.online_provider_profiles.get('prov_1')?.status).toBe('suspended');
    expect(db.collections.online_provider_profiles.get('prov_1')?.moderationVersion).toBe(1);
    expect(db.collections.online_service_listings.get('ols_1')?.status).toBe('suspended');
    expect(db.collections.online_service_listings.get('ols_1')?.providerStatus).toBe('suspended');
  });

  it('ignores client-supplied moderationVersion, increments server version, and returns 409 when superseded concurrently', async () => {
    let triggeredSupersede = false;
    let adminHandlerRef: ((req: Request) => Promise<Response>) | null = null;

    const db = makeMockDb(
      {
        users: {
          ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
          ops_2: { uid: 'ops_2', role: 'super_admin', accountStatus: 'active' },
        },
        online_provider_applications: {
          'op-app-prov_1': {
            id: 'prov_1',
            uid: 'prov_1',
            professionalDisplayName: 'Studio One',
            status: 'submitted',
          },
        },
        online_service_listings: {
          ols_1: { id: 'ols_1', providerId: 'prov_1', status: 'active', providerStatus: 'submitted' },
        },
      },
      {
        async onBeforeListingChunkTx() {
          if (triggeredSupersede || !adminHandlerRef) return;
          triggeredSupersede = true;
          const supersedeRes = await adminHandlerRef(
            new Request('https://tumamw.com/api/online-provider-status', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
              body: JSON.stringify({
                providerUid: 'prov_1',
                status: 'suspended',
                moderationVersion: 999,
              }),
            })
          );
          expect(supersedeRes.status).toBe(200);
          const supersedeJson = (await supersedeRes.json()) as { moderationVersion: number };
          expect(supersedeJson.moderationVersion).toBe(2);
        },
      }
    );

    const adminHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => ({
        uid: 'ops_1',
        role: 'operations_admin',
        accountStatus: 'active',
      }),
      getDb: () => db,
    });
    adminHandlerRef = adminHandler;

    // Attempt stale approval with a forged client moderationVersion: 999
    const approveRes = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({
          providerUid: 'prov_1',
          status: 'approved',
          moderationVersion: 999,
        }),
      })
    );

    expect(approveRes.status).toBe(409);
    const approveBody = (await approveRes.json()) as { success: boolean; error: string };
    expect(approveBody.success).toBe(false);
    expect(approveBody.error).toBe('aborted');
    expect(db.collections.online_provider_profiles.get('prov_1')?.status).toBe('suspended');
    expect(db.collections.online_provider_profiles.get('prov_1')?.moderationVersion).toBe(2);
    expect(db.collections.online_service_listings.get('ols_1')?.status).toBe('suspended');
    expect(db.collections.online_service_listings.get('ols_1')?.providerStatus).toBe('suspended');
  });

  it('returns sanitized 500 and records recovery document when listing chunk propagation fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = makeMockDb(
      {
        users: {
          ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
        },
        online_provider_applications: {
          'op-app-prov_1': {
            id: 'prov_1',
            uid: 'prov_1',
            professionalDisplayName: 'Studio One',
            status: 'approved',
            moderationVersion: 3,
          },
        },
        online_provider_profiles: {
          prov_1: {
            id: 'prov_1',
            uid: 'prov_1',
            professionalDisplayName: 'Studio One',
            status: 'approved',
            moderationVersion: 3,
          },
        },
        online_service_listings: {
          ols_1: { id: 'ols_1', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
        },
      },
      {
        async onBeforeListingChunkCommit() {
          throw new Error('SECRET_INTERNAL_STACK projects/tumaapp-2dbae/token=abc');
        },
      }
    );

    const adminHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => ({
        uid: 'ops_1',
        role: 'operations_admin',
        accountStatus: 'active',
      }),
      getDb: () => db,
    });

    const res = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({ providerUid: 'prov_1', status: 'suspended' }),
      })
    );

    expect(res.status).toBe(500);
    const bodyText = await res.text();
    expect(bodyText).not.toContain('SECRET_INTERNAL_STACK');
    expect(bodyText).not.toContain('token=abc');
    expect(db.collections.online_provider_profiles.get('prov_1')?.status).toBe('suspended');
    expect(db.collections.online_provider_profiles.get('prov_1')?.moderationVersion).toBe(4);
    expect(db.collections.online_provider_moderation_recoveries.get('prov_1_v4')?.status).toBe(
      'pending_recovery'
    );
  });

  it('supports authenticated admin recovery action with stale-version rejection, denies unauthorized callers, and exposes no PII', async () => {
    const db = makeMockDb({
      users: {
        ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      },
      online_provider_applications: {
        'op-app-prov_1': {
          id: 'prov_1',
          uid: 'prov_1',
          professionalDisplayName: 'Studio One',
          contactEmail: 'private@studio.mw',
          contactPhone: '+265999000111',
          status: 'suspended',
          moderationVersion: 4,
        },
      },
      online_provider_profiles: {
        prov_1: {
          id: 'prov_1',
          uid: 'prov_1',
          professionalDisplayName: 'Studio One',
          status: 'suspended',
          moderationVersion: 4,
        },
      },
      online_provider_moderation_recoveries: {
        prov_1_v4: {
          providerUid: 'prov_1',
          moderationVersion: 4,
          status: 'pending_recovery',
          lastCommittedListingId: null,
        },
      },
      online_service_listings: {
        ols_01: { id: 'ols_01', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
        ols_02: { id: 'ols_02', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
        ols_03: { id: 'ols_03', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
      },
    });

    const unauthHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => {
        throw new ServerAuthError(401, 'unauthenticated', 'Auth required.');
      },
      getDb: () => db,
      documentIdFieldPath: '__name__',
    });
    const unauthRes = await unauthHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'recover',
          providerUid: 'prov_1',
          expectedModerationVersion: 4,
        }),
      })
    );
    expect(unauthRes.status).toBe(401);

    const customerHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => {
        throw new ServerAuthError(403, 'permission-denied', 'Ops admin required.');
      },
      getDb: () => db,
      documentIdFieldPath: '__name__',
    });
    const custRes = await customerHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer cust-token' },
        body: JSON.stringify({
          action: 'recover',
          providerUid: 'prov_1',
          expectedModerationVersion: 4,
        }),
      })
    );
    expect(custRes.status).toBe(403);

    const adminHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => ({
        uid: 'ops_1',
        role: 'operations_admin',
        accountStatus: 'active',
      }),
      getDb: () => db,
      documentIdFieldPath: '__name__',
    });

    // Stale expectedModerationVersion rejected with 409 aborted
    const staleRes = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({
          action: 'recover',
          providerUid: 'prov_1',
          expectedModerationVersion: 3,
        }),
      })
    );
    expect(staleRes.status).toBe(409);

    // Paginated recovery step 1 (2 of 3)
    const page1Res = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({
          action: 'recover',
          providerUid: 'prov_1',
          expectedModerationVersion: 4,
          maxListingsPerRun: 2,
        }),
      })
    );
    expect(page1Res.status).toBe(200);
    const page1Text = await page1Res.text();
    expect(page1Text).not.toContain('private@studio.mw');
    expect(page1Text).not.toContain('+265999000111');
    const page1 = JSON.parse(page1Text) as {
      hasMore: boolean;
      nextCursor: string;
      updatedListingsCount: number;
      recoveryStatus: string;
    };
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBe('ols_02');
    expect(page1.updatedListingsCount).toBe(2);
    expect(page1.recoveryStatus).toBe('in_progress');

    // Paginated recovery step 2 (remaining 1)
    const page2Res = await adminHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({
          action: 'recover',
          providerUid: 'prov_1',
          expectedModerationVersion: 4,
          cursor: page1.nextCursor,
          maxListingsPerRun: 2,
        }),
      })
    );
    expect(page2Res.status).toBe(200);
    const page2 = (await page2Res.json()) as {
      hasMore: boolean;
      nextCursor: string | null;
      updatedListingsCount: number;
      recoveryStatus: string;
    };
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    expect(page2.updatedListingsCount).toBe(1);
    expect(page2.recoveryStatus).toBe('resolved');
    expect(db.collections.online_service_listings.get('ols_03')?.status).toBe('suspended');
    expect(db.collections.online_provider_moderation_recoveries.get('prov_1_v4')?.status).toBe(
      'resolved'
    );
  });

  it('prevents escaped create-during-suspension listings from becoming visible on /api/online-catalogue after reapproval while allowing new post-reapproval listings', async () => {
    let injectEscapedListings = false;
    const db = makeMockDb(
      {
        users: {
          ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
        },
        online_provider_applications: {
          'op-app-prov_race': {
            id: 'prov_race',
            uid: 'prov_race',
            professionalDisplayName: 'Race Safe Studio',
            status: 'approved',
            moderationVersion: 1,
            minValidListingVersion: 0,
          },
        },
        online_provider_profiles: {
          prov_race: {
            id: 'prov_race',
            uid: 'prov_race',
            professionalDisplayName: 'Race Safe Studio',
            status: 'approved',
            moderationVersion: 1,
            minValidListingVersion: 0,
          },
        },
        online_service_listings: {
          ols_existing: {
            id: 'ols_existing',
            providerId: 'prov_race',
            categoryId: 'business_corporate',
            title: 'Pre-Suspension Advisory',
            startingPriceMWK: 15000,
            status: 'active',
            providerStatus: 'approved',
            providerModerationVersion: 1,
          },
        },
      },
      {
        async onBeforeListingChunkTx({ db: mockDb }) {
          if (!injectEscapedListings) return;
          injectEscapedListings = false;
          // Create multiple racing listings AFTER suspension sweep query already captured existing IDs
          await mockDb.collection('online_service_listings').doc('ols_escaped_1').set({
            id: 'ols_escaped_1',
            providerId: 'prov_race',
            categoryId: 'business_corporate',
            title: 'Escaped Listing 1',
            startingPriceMWK: 20000,
            status: 'active',
            providerStatus: 'approved',
            providerModerationVersion: 1,
          });
          await mockDb.collection('online_service_listings').doc('ols_escaped_2').set({
            id: 'ols_escaped_2',
            providerId: 'prov_race',
            categoryId: 'business_corporate',
            title: 'Escaped Listing 2',
            startingPriceMWK: 25000,
            status: 'active',
            providerStatus: 'approved',
            providerModerationVersion: 1,
          });
        },
      }
    );

    const statusHandler = createOnlineProviderStatusHandler({
      verifyToken: async () => ({
        uid: 'ops_1',
        role: 'operations_admin',
        accountStatus: 'active',
      }),
      getDb: () => db,
      documentIdFieldPath: '__name__',
    });
    const catalogueHandler = createOnlineCatalogueHandler({
      getDb: () => db,
      documentIdFieldPath: '__name__',
    });

    // Step 4-5: Suspend prov_race while ols_escaped_1 and ols_escaped_2 escape the sweep
    injectEscapedListings = true;
    const suspendRes = await statusHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({ providerUid: 'prov_race', status: 'suspended' }),
      })
    );
    expect(suspendRes.status).toBe(200);
    expect(db.collections.online_service_listings.get('ols_escaped_1')?.status).toBe('active');
    expect(db.collections.online_service_listings.get('ols_escaped_2')?.status).toBe('active');

    // Step 7-8: Reapprove prov_race (v3)
    const reapproveRes = await statusHandler(
      new Request('https://tumamw.com/api/online-provider-status', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ops-token' },
        body: JSON.stringify({ providerUid: 'prov_race', status: 'approved' }),
      })
    );
    expect(reapproveRes.status).toBe(200);
    const reapproveBody = (await reapproveRes.json()) as { moderationVersion: number };
    expect(reapproveBody.moderationVersion).toBe(3);

    // Escaped listings must NOT be visible on /api/online-catalogue and must be reconciled to suspended
    const catAfterReapprove = await catalogueHandler(
      new Request('https://tumamw.com/api/online-catalogue?categoryId=all&limit=20')
    );
    const catBody1 = (await catAfterReapprove.json()) as { listings: Array<{ id: string }> };
    expect(catBody1.listings).toHaveLength(0);
    expect(db.collections.online_service_listings.get('ols_escaped_1')?.status).toBe('suspended');
    expect(db.collections.online_service_listings.get('ols_escaped_2')?.status).toBe('suspended');

    // Even if an escaped v1 active listing were still sitting on disk (e.g. skipped by a sweep),
    // minValidListingVersion: 3 strictly prevents /api/online-catalogue from exposing it
    await db.collection('online_service_listings').doc('ols_unreconciled_v1').set({
      id: 'ols_unreconciled_v1',
      providerId: 'prov_race',
      categoryId: 'business_corporate',
      title: 'Unreconciled Stale Epoch Listing',
      startingPriceMWK: 25000,
      status: 'active',
      providerStatus: 'approved',
      providerModerationVersion: 1,
    });
    const catWithStaleEpoch = await catalogueHandler(
      new Request('https://tumamw.com/api/online-catalogue?categoryId=all&limit=20')
    );
    const catBody2 = (await catWithStaleEpoch.json()) as { listings: Array<{ id: string }> };
    expect(catBody2.listings).toHaveLength(0);

    // Legitimate listing created after reapproval (stamped with providerModerationVersion: 3) IS exposed
    await db.collection('online_service_listings').doc('ols_post_reapprove_v3').set({
      id: 'ols_post_reapprove_v3',
      providerId: 'prov_race',
      categoryId: 'business_corporate',
      title: 'Valid Post-Reapproval Listing',
      startingPriceMWK: 30000,
      status: 'active',
      providerStatus: 'approved',
      providerModerationVersion: 3,
    });
    const catAfterLegit = await catalogueHandler(
      new Request('https://tumamw.com/api/online-catalogue?categoryId=all&limit=20')
    );
    const catBody3 = (await catAfterLegit.json()) as { listings: Array<{ id: string }> };
    expect(catBody3.listings.map((l) => l.id)).toEqual(['ols_post_reapprove_v3']);
  });
});


