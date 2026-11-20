const test = require('node:test');
const assert = require('node:assert/strict');
const {
  LISTING_PROPAGATION_CHUNK_SIZE,
  OnlineCatalogueError,
  listPublicOnlineListings,
  updateOnlineProviderStatusServer,
  recoverOnlineProviderListings,
} = require('./online-catalogue');

function createMockFirestore(initial = {}, options = {}) {
  const collections = {
    users: new Map(Object.entries(initial.users || {})),
    online_provider_applications: new Map(Object.entries(initial.online_provider_applications || {})),
    online_provider_profiles: new Map(Object.entries(initial.online_provider_profiles || {})),
    online_service_listings: new Map(Object.entries(initial.online_service_listings || {})),
    online_provider_moderation_recoveries: new Map(
      Object.entries(initial.online_provider_moderation_recoveries || {})
    ),
  };

  let transactionCount = 0;
  let listingChunkTxCount = 0;
  let maxWritesPerTransactionSeen = 0;
  const docWriteSeq = new Map();
  const txHooks = {
    onBeforeListingChunkTx: options.onBeforeListingChunkTx || null,
    onBeforeListingChunkCommit: options.onBeforeListingChunkCommit || null,
  };

  function docKey(colName, id) {
    return `${colName}/${id}`;
  }

  function bumpSeq(colName, id) {
    const key = docKey(colName, id);
    docWriteSeq.set(key, (docWriteSeq.get(key) || 0) + 1);
  }

  function getSeq(colName, id) {
    return docWriteSeq.get(docKey(colName, id)) || 0;
  }

  function makeSnap(id, data) {
    return {
      id,
      exists: data !== undefined && data !== null,
      data: () => (data ? structuredClone(data) : undefined),
      get: (field) => (data && typeof data === 'object' ? data[field] : undefined),
    };
  }

  function makeDocRef(colName, id) {
    return {
      _colName: colName,
      _id: id,
      id,
      async get() {
        return makeSnap(id, collections[colName].get(id));
      },
      async set(data) {
        collections[colName].set(id, structuredClone(data));
        bumpSeq(colName, id);
      },
      async update(data) {
        const prev = collections[colName].get(id);
        if (!prev) throw new Error(`Missing document ${colName}/${id}`);
        collections[colName].set(id, { ...prev, ...structuredClone(data) });
        bumpSeq(colName, id);
      },
    };
  }

  function makeQuery(colName, filters = [], orderField = null, cursorId = null, limitVal = null) {
    return {
      where(field, op, value) {
        return makeQuery(colName, [...filters, { field, op, value }], orderField, cursorId, limitVal);
      },
      orderBy(field) {
        return makeQuery(colName, filters, field, cursorId, limitVal);
      },
      startAfter(cursor) {
        return makeQuery(colName, filters, orderField, cursor, limitVal);
      },
      limit(n) {
        return makeQuery(colName, filters, orderField, cursorId, n);
      },
      async get() {
        const store = collections[colName] || new Map();
        let entries = Array.from(store.entries()).filter(([, docData]) =>
          filters.every(({ field, op, value }) => {
            if (op === '==') return docData && docData[field] === value;
            return false;
          })
        );

        if (orderField === '__name__' || orderField === null) {
          entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        }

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

  const db = {
    collections,
    txHooks,
    stats: () => ({
      transactionCount,
      listingChunkTxCount,
      maxWritesPerTransactionSeen,
    }),
    collection(colName) {
      if (!collections[colName]) collections[colName] = new Map();
      const base = makeQuery(colName);
      return {
        ...base,
        doc(id) {
          return makeDocRef(colName, id);
        },
      };
    },
    async getAll(...refs) {
      return refs.map((ref) => makeSnap(ref._id, collections[ref._colName].get(ref._id)));
    },
    async runTransaction(fn) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        transactionCount += 1;
        const ops = [];
        const readSeqs = new Map();
        let touchesListingWrites = false;
        const tx = {
          async get(ref) {
            readSeqs.set(docKey(ref._colName, ref._id), getSeq(ref._colName, ref._id));
            const store = collections[ref._colName] || new Map();
            return makeSnap(ref._id, store.get(ref._id));
          },
          async getAll(...refs) {
            if (refs.some((r) => r._colName === 'online_service_listings')) {
              const currentChunkIdx = listingChunkTxCount;
              listingChunkTxCount += 1;
              if (typeof txHooks.onBeforeListingChunkTx === 'function') {
                await txHooks.onBeforeListingChunkTx({ chunkIndex: currentChunkIdx, refs, db });
              }
            }
            return refs.map((ref) => {
              readSeqs.set(docKey(ref._colName, ref._id), getSeq(ref._colName, ref._id));
              const store = collections[ref._colName] || new Map();
              return makeSnap(ref._id, store.get(ref._id));
            });
          },
          set(ref, data) {
            if (ref._colName === 'online_service_listings') touchesListingWrites = true;
            ops.push({ type: 'set', ref, data: structuredClone(data) });
          },
          update(ref, data) {
            if (ref._colName === 'online_service_listings') touchesListingWrites = true;
            ops.push({ type: 'update', ref, data: structuredClone(data) });
          },
        };

        // Buffered ops are NOT applied if fn(tx) throws (simulating atomic transaction rollback)
        const result = await fn(tx);

        // Optimistic concurrency conflict check (matches Firestore read-set invalidation + retry)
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

        if (touchesListingWrites && typeof txHooks.onBeforeListingChunkCommit === 'function') {
          await txHooks.onBeforeListingChunkCommit({
            chunkIndex: listingChunkTxCount - 1,
            ops,
            db,
          });
        }

        if (ops.length > maxWritesPerTransactionSeen) {
          maxWritesPerTransactionSeen = ops.length;
        }

        for (const op of ops) {
          if (!collections[op.ref._colName]) collections[op.ref._colName] = new Map();
          const store = collections[op.ref._colName];
          if (op.type === 'set') {
            store.set(op.ref._id, op.data);
          } else {
            const prev = store.get(op.ref._id);
            if (!prev) throw new Error(`Missing document ${op.ref._colName}/${op.ref._id}`);
            store.set(op.ref._id, { ...prev, ...op.data });
          }
          bumpSeq(op.ref._colName, op.ref._id);
        }

        return result;
      }
      const contentionErr = new Error('ABORTED: Transaction contention limit exceeded.');
      contentionErr.code = 'aborted';
      throw contentionErr;
    },
    batch() {
      const ops = [];
      return {
        set(ref, data) {
          ops.push({ type: 'set', ref, data: structuredClone(data) });
        },
        update(ref, data) {
          ops.push({ type: 'update', ref, data: structuredClone(data) });
        },
        async commit() {
          for (const op of ops) {
            const store = collections[op.ref._colName];
            if (op.type === 'set') {
              store.set(op.ref._id, op.data);
            } else {
              const prev = store.get(op.ref._id);
              if (!prev) throw new Error(`Missing document ${op.ref._colName}/${op.ref._id}`);
              store.set(op.ref._id, { ...prev, ...op.data });
            }
          }
        },
      };
    },
  };

  return db;
}

test('listPublicOnlineListings verifies authoritative provider profiles and strips sensitive fields', async () => {
  const db = createMockFirestore({
    online_provider_profiles: {
      prov_approved: {
        id: 'prov_approved',
        uid: 'prov_approved',
        professionalDisplayName: 'Verified Advisory',
        status: 'approved',
        rating: 4.9,
      },
      prov_suspended: {
        id: 'prov_suspended',
        uid: 'prov_suspended',
        professionalDisplayName: 'Suspended Studio',
        status: 'suspended',
      },
      prov_malformed: {
        id: 'prov_malformed',
        uid: 'prov_malformed',
        professionalDisplayName: 'Malformed Studio',
        // missing status field
      },
    },
    online_service_listings: {
      listing_1: {
        id: 'listing_1',
        providerId: 'prov_approved',
        providerName: 'Stale Name',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Corporate Plan',
        description: 'Detailed business plan',
        scopeOfWork: 'Full financial model',
        deliverables: ['PDF'],
        turnaroundTime: '3 days',
        startingPriceMWK: 20000,
        revisionsIncluded: 2,
        customerRequirements: 'Brief',
        status: 'active',
        providerStatus: 'approved',
        adminNotes: 'SECRET ADMIN NOTE',
        contactEmail: 'private@example.com',
      },
      listing_2_stale_suspended: {
        id: 'listing_2_stale_suspended',
        providerId: 'prov_suspended',
        categoryId: 'business_corporate',
        title: 'Stale Suspended Listing',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
      },
      listing_3_missing_profile: {
        id: 'listing_3_missing_profile',
        providerId: 'prov_nonexistent',
        categoryId: 'business_corporate',
        title: 'Orphan Listing',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
      },
      listing_4_malformed_profile: {
        id: 'listing_4_malformed_profile',
        providerId: 'prov_malformed',
        categoryId: 'business_corporate',
        title: 'Malformed Profile Listing',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
      },
      listing_5_paused: {
        id: 'listing_5_paused',
        providerId: 'prov_approved',
        categoryId: 'business_corporate',
        title: 'Paused Listing',
        startingPriceMWK: 15000,
        status: 'paused',
        providerStatus: 'approved',
      },
    },
  });

  const res = await listPublicOnlineListings({ db, categoryId: 'business_corporate', limit: 20 });
  assert.equal(res.listings.length, 1);
  assert.equal(res.listings[0].id, 'listing_1');
  assert.equal(res.listings[0].providerName, 'Verified Advisory');
  assert.equal('adminNotes' in res.listings[0], false);
  assert.equal('contactEmail' in res.listings[0], false);
  assert.equal(res.hasMore, false);
});

test('listPublicOnlineListings rejects invalid parameters cleanly', async () => {
  const db = createMockFirestore();
  await assert.rejects(
    () => listPublicOnlineListings({ db, categoryId: 'unknown_cat' }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 400
  );
  await assert.rejects(
    () => listPublicOnlineListings({ db, limit: 100 }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 400
  );
  await assert.rejects(
    () => listPublicOnlineListings({ db, cursor: 'bad/cursor' }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 400
  );
});

test('updateOnlineProviderStatusServer enforces active admin role, increments moderationVersion from legacy 0, and suspends listings', async () => {
  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      cust_1: { uid: 'cust_1', role: 'customer', accountStatus: 'active' },
      disabled_admin: { uid: 'disabled_admin', role: 'admin', accountStatus: 'disabled' },
    },
    online_provider_applications: {
      'op-app-prov_1': {
        id: 'prov_1',
        uid: 'prov_1',
        fullName: 'Private Full Name',
        contactEmail: 'prov1@private.mw',
        contactPhone: '+265999111222',
        professionalDisplayName: 'Studio One',
        city: 'Lilongwe',
        status: 'submitted',
        // legacy doc without moderationVersion
      },
    },
    online_service_listings: {
      ols_1: { id: 'ols_1', providerId: 'prov_1', status: 'active', providerStatus: 'approved' },
      ols_2: { id: 'ols_2', providerId: 'prov_1', status: 'paused', providerStatus: 'approved' },
    },
  });

  await assert.rejects(
    () =>
      updateOnlineProviderStatusServer({
        actorUid: 'cust_1',
        providerUid: 'prov_1',
        status: 'approved',
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 403
  );

  await assert.rejects(
    () =>
      updateOnlineProviderStatusServer({
        actorUid: 'disabled_admin',
        providerUid: 'prov_1',
        status: 'approved',
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 403
  );

  const approveResult = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_1',
    status: 'approved',
    adminNotes: 'Verified KYC and samples',
    db,
  });
  assert.equal(approveResult.status, 'approved');
  assert.equal(approveResult.moderationVersion, 1);
  assert.equal(approveResult.updatedListingsCount, 2);

  const publishedProfile = db.collections.online_provider_profiles.get('prov_1');
  assert.equal(publishedProfile.status, 'approved');
  assert.equal(publishedProfile.moderationVersion, 1);
  assert.equal('contactEmail' in publishedProfile, false);
  assert.equal('adminNotes' in publishedProfile, false);

  const suspendResult = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_1',
    status: 'suspended',
    adminNotes: 'Policy breach',
    db,
  });
  assert.equal(suspendResult.status, 'suspended');
  assert.equal(suspendResult.moderationVersion, 2);
  assert.equal(db.collections.online_provider_profiles.get('prov_1').status, 'suspended');
  assert.equal(db.collections.online_provider_profiles.get('prov_1').moderationVersion, 2);
  assert.equal(db.collections.online_service_listings.get('ols_1').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_1').providerStatus, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_2').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_2').providerStatus, 'suspended');
});

test('concurrent moderation: superseding suspend aborts older approve propagation cleanly without overwriting newer decision', async () => {
  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      ops_2: { uid: 'ops_2', role: 'super_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_race': {
        id: 'prov_race',
        uid: 'prov_race',
        professionalDisplayName: 'Race Studio',
        status: 'submitted',
      },
    },
    online_service_listings: {
      ols_a: {
        id: 'ols_a',
        providerId: 'prov_race',
        categoryId: 'business_corporate',
        title: 'Service A',
        startingPriceMWK: 15000,
        status: 'suspended',
        providerStatus: 'submitted',
      },
      ols_b: {
        id: 'ols_b',
        providerId: 'prov_race',
        categoryId: 'business_corporate',
        title: 'Service B',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'submitted',
      },
    },
  });

  // Simulate ops_2 issuing a newer 'suspend' right before ops_1's listing propagation chunk runs.
  let triggeredConcurrentSuspend = false;
  const originalConsoleWarn = console.warn;
  console.warn = () => {};
  try {
    db.txHooks.onBeforeListingChunkTx = async ({ db: mockDb }) => {
      if (triggeredConcurrentSuspend) return;
      triggeredConcurrentSuspend = true;
      // Clear hook temporarily so the inner concurrent suspend completes cleanly
      mockDb.txHooks.onBeforeListingChunkTx = null;
      const suspendRes = await updateOnlineProviderStatusServer({
        actorUid: 'ops_2',
        providerUid: 'prov_race',
        status: 'suspended',
        adminNotes: 'Urgent fraud flag',
        db: mockDb,
      });
      assert.equal(suspendRes.moderationVersion, 2);
      assert.equal(suspendRes.status, 'suspended');
    };

    await assert.rejects(
      () =>
        updateOnlineProviderStatusServer({
          actorUid: 'ops_1',
          providerUid: 'prov_race',
          status: 'approved',
          adminNotes: 'Delayed approval',
          db,
        }),
      (err) => err instanceof OnlineCatalogueError && err.statusCode === 409 && err.code === 'aborted'
    );
  } finally {
    console.warn = originalConsoleWarn;
  }

  // Authoritative profile, application, and ALL listings must match the newer suspend (v2)
  assert.equal(db.collections.online_provider_profiles.get('prov_race').status, 'suspended');
  assert.equal(db.collections.online_provider_profiles.get('prov_race').moderationVersion, 2);
  assert.equal(db.collections.online_provider_applications.get('op-app-prov_race').status, 'suspended');
  assert.equal(db.collections.online_provider_applications.get('op-app-prov_race').moderationVersion, 2);
  assert.equal(db.collections.online_service_listings.get('ols_a').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_a').providerStatus, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_b').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_b').providerStatus, 'suspended');

  // Public catalogue must not expose suspended provider's listings
  const catalogue = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(catalogue.listings.length, 0);
});

test('partial failure recovery: chunk 0 commits, chunk 1 fails with bounded log + durable recovery doc, and obsolete recovery version is rejected', async () => {
  const listings = {};
  for (let i = 0; i < 460; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    listings[id] = {
      id,
      providerId: 'prov_large',
      categoryId: 'business_corporate',
      title: `Listing ${i}`,
      startingPriceMWK: 20000,
      status: 'active',
      providerStatus: 'approved',
    };
  }

  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      ops_2: { uid: 'ops_2', role: 'super_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_large': {
        id: 'prov_large',
        uid: 'prov_large',
        professionalDisplayName: 'Large Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_provider_profiles: {
      prov_large: {
        id: 'prov_large',
        uid: 'prov_large',
        professionalDisplayName: 'Large Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_service_listings: listings,
  });

  // Fail chunk 1 (second chunk of 3: chunk 0 = 200, chunk 1 = 200, chunk 2 = 60)
  db.txHooks.onBeforeListingChunkCommit = async ({ chunkIndex }) => {
    if (chunkIndex === 1) {
      const err = new Error('Simulated Firestore DEADLINE_EXCEEDED with secret internal/path token=xyz');
      err.code = 'deadline-exceeded';
      throw err;
    }
  };

  const loggedErrors = [];
  const originalConsoleError = console.error;
  console.error = (...args) => {
    loggedErrors.push(args.map((a) => String(a)).join(' '));
  };

  try {
    await assert.rejects(
      () =>
        updateOnlineProviderStatusServer({
          actorUid: 'ops_1',
          providerUid: 'prov_large',
          status: 'suspended',
          adminNotes: 'Policy suspension',
          db,
        }),
      (err) =>
        err instanceof OnlineCatalogueError &&
        err.statusCode === 500 &&
        !err.message.includes('token=xyz') &&
        !err.message.includes('internal/path')
    );
  } finally {
    console.error = originalConsoleError;
  }

  // Authoritative profile is immediately suspended (v2) so public catalogue hides all 460 listings
  assert.equal(db.collections.online_provider_profiles.get('prov_large').status, 'suspended');
  assert.equal(db.collections.online_provider_profiles.get('prov_large').moderationVersion, 2);
  const publicRes = await listPublicOnlineListings({ db, categoryId: 'all', limit: 50 });
  assert.equal(publicRes.listings.length, 0);

  // Chunk 0 (0..199) succeeded; Chunk 1 (200..399) rolled back; Chunk 2 (400..459) never ran
  assert.equal(db.collections.online_service_listings.get('ols_0000').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_0199').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_0200').status, 'active');
  assert.equal(db.collections.online_service_listings.get('ols_0459').status, 'active');

  // Structured error log was bounded and free of raw error message / tokens
  assert.equal(loggedErrors.length, 1);
  assert.equal(loggedErrors[0].includes('token=xyz'), false);
  const parsedLog = JSON.parse(
    loggedErrors[0].replace('[OnlineProviderModeration] Partial listing propagation failure: ', '')
  );
  assert.equal(parsedLog.providerUid, 'prov_large');
  assert.equal(parsedLog.moderationVersion, 2);
  assert.equal(parsedLog.failedChunkIndex, 1);
  assert.equal(parsedLog.totalChunks, 3);
  assert.equal(parsedLog.affectedListingIds.length, 25);
  assert.equal(parsedLog.affectedListingIdsTruncated, true);
  assert.equal(parsedLog.remainingListingsCount, 260);
  assert.equal(parsedLog.remainingListingIds.length, 25);
  assert.equal(parsedLog.errorCategory, 'deadline-exceeded');

  // Durable recovery record exists and identifies all 260 remaining listing IDs
  const recoveryDoc = db.collections.online_provider_moderation_recoveries.get('prov_large_v2');
  assert.ok(recoveryDoc);
  assert.equal(recoveryDoc.status, 'pending_recovery');
  assert.equal(recoveryDoc.moderationVersion, 2);
  assert.equal(recoveryDoc.remainingListingsCount, 260);
  assert.equal(recoveryDoc.remainingListingIds.length, 260);

  // Remove injected failure and test recovery
  db.txHooks.onBeforeListingChunkCommit = null;

  // Reject obsolete recovery version (v1) cleanly
  await assert.rejects(
    () =>
      recoverOnlineProviderListings({
        actorUid: 'ops_2',
        providerUid: 'prov_large',
        expectedModerationVersion: 1,
        listingIds: recoveryDoc.remainingListingIds,
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 409 && err.code === 'aborted'
  );

  // Valid recovery for active v2 completes all remaining 260 listings and marks recovery resolved
  const recoveryResult = await recoverOnlineProviderListings({
    actorUid: 'ops_2',
    providerUid: 'prov_large',
    expectedModerationVersion: 2,
    listingIds: recoveryDoc.remainingListingIds,
    db,
  });
  assert.equal(recoveryResult.success, true);
  assert.equal(recoveryResult.moderationVersion, 2);
  assert.equal(recoveryResult.updatedListingsCount, 260);

  for (let i = 0; i < 460; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    assert.equal(db.collections.online_service_listings.get(id).status, 'suspended');
    assert.equal(db.collections.online_service_listings.get(id).providerStatus, 'suspended');
  }
  assert.equal(
    db.collections.online_provider_moderation_recoveries.get('prov_large_v2').status,
    'resolved'
  );
});

test('large provider (>450 listings): chunks writes strictly <= 200 per transaction and aborts remaining chunks if superseded mid-run', async () => {
  const listings = {};
  for (let i = 0; i < 460; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    listings[id] = {
      id,
      providerId: 'prov_mega',
      categoryId: 'design_creative',
      title: `Mega Service ${i}`,
      startingPriceMWK: 15000,
      status: 'active',
      providerStatus: 'submitted',
    };
  }

  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      ops_2: { uid: 'ops_2', role: 'super_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_mega': {
        id: 'prov_mega',
        uid: 'prov_mega',
        professionalDisplayName: 'Mega Agency',
        status: 'submitted',
      },
    },
    online_service_listings: listings,
  });

  // Full approval across 460 listings => 3 chunk transactions (200 + 200 + 60)
  const approveRes = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_mega',
    status: 'approved',
    adminNotes: 'Bulk catalog verified',
    db,
  });
  assert.equal(approveRes.moderationVersion, 1);
  assert.equal(approveRes.updatedListingsCount, 460);
  const stats = db.stats();
  assert.equal(stats.listingChunkTxCount, 3);
  assert.ok(stats.maxWritesPerTransactionSeen <= LISTING_PROPAGATION_CHUNK_SIZE);
  assert.ok(stats.maxWritesPerTransactionSeen < 500);

  for (let i = 0; i < 460; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    assert.equal(db.collections.online_service_listings.get(id).providerStatus, 'approved');
    assert.equal(db.collections.online_service_listings.get(id).status, 'active');
  }

  // Now simulate another moderation (rejected v2) interrupted before its 3rd chunk (chunkIndex 2 of v2)
  // by an even newer moderation (approved v3) without executing chunk propagation via direct version advance
  let chunkSeenForV2 = 0;
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    db.txHooks.onBeforeListingChunkTx = async ({ db: mockDb }) => {
      chunkSeenForV2 += 1;
      // On chunk 2 (the 3rd chunk, 0-based index 2), simulate a newer moderation version written atomically
      if (chunkSeenForV2 === 3) {
        mockDb.txHooks.onBeforeListingChunkTx = null;
        await mockDb.collection('online_provider_profiles').doc('prov_mega').update({
          status: 'approved',
          moderationVersion: 3,
        });
        await mockDb.collection('online_provider_applications').doc('op-app-prov_mega').update({
          status: 'approved',
          moderationVersion: 3,
        });
      }
    };

    await assert.rejects(
      () =>
        updateOnlineProviderStatusServer({
          actorUid: 'ops_2',
          providerUid: 'prov_mega',
          status: 'suspended',
          adminNotes: 'Temporary hold',
          db,
        }),
      (err) => err instanceof OnlineCatalogueError && err.statusCode === 409 && err.code === 'aborted'
    );
  } finally {
    console.warn = originalWarn;
  }

  // First 400 listings updated by chunks 0 & 1 of v2, last 60 listings NOT modified by aborted chunk 2!
  assert.equal(db.collections.online_service_listings.get('ols_0000').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_0399').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_0400').status, 'active');
  assert.equal(db.collections.online_service_listings.get('ols_0459').status, 'active');
});

test('recovery > 5,000 listings: bounded recovery doc + cursor-paginated recovery restores all 5,350 listings without omissions or duplicates', async () => {
  const TOTAL = 5350;
  const listings = {};
  for (let i = 0; i < TOTAL; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    listings[id] = {
      id,
      providerId: 'prov_5350',
      categoryId: 'business_corporate',
      title: `Service ${i}`,
      startingPriceMWK: 15000,
      status: 'active',
      providerStatus: 'approved',
    };
  }

  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
      cust_1: { uid: 'cust_1', role: 'customer', accountStatus: 'active' },
      disabled_admin: { uid: 'disabled_admin', role: 'admin', accountStatus: 'disabled' },
    },
    online_provider_applications: {
      'op-app-prov_5350': {
        id: 'prov_5350',
        uid: 'prov_5350',
        professionalDisplayName: 'Scale Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_provider_profiles: {
      prov_5350: {
        id: 'prov_5350',
        uid: 'prov_5350',
        professionalDisplayName: 'Scale Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_service_listings: listings,
  });

  // Fail chunk 1 (after chunk 0 commits ols_0000..ols_0199)
  db.txHooks.onBeforeListingChunkCommit = async ({ chunkIndex }) => {
    if (chunkIndex === 1) {
      const err = new Error('Simulated timeout mid-page');
      err.code = 'deadline-exceeded';
      throw err;
    }
  };

  const origErr = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      () =>
        updateOnlineProviderStatusServer({
          actorUid: 'ops_1',
          providerUid: 'prov_5350',
          status: 'suspended',
          adminNotes: 'Bulk suspend',
          db,
        }),
      (err) => err instanceof OnlineCatalogueError && err.statusCode === 500
    );
  } finally {
    console.error = origErr;
  }

  db.txHooks.onBeforeListingChunkCommit = null;

  const recoveryDoc = db.collections.online_provider_moderation_recoveries.get('prov_5350_v2');
  assert.ok(recoveryDoc);
  assert.equal(recoveryDoc.status, 'pending_recovery');
  assert.equal(recoveryDoc.lastCommittedListingId, 'ols_0199');
  assert.equal(recoveryDoc.remainingListingIdsTruncated, true);
  assert.ok(recoveryDoc.remainingListingIds.length <= 5000);

  // Unauthorized recovery attempts are rejected before touching listings
  await assert.rejects(
    () =>
      recoverOnlineProviderListings({
        actorUid: '',
        providerUid: 'prov_5350',
        expectedModerationVersion: 2,
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 401
  );
  await assert.rejects(
    () =>
      recoverOnlineProviderListings({
        actorUid: 'cust_1',
        providerUid: 'prov_5350',
        expectedModerationVersion: 2,
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 403
  );
  await assert.rejects(
    () =>
      recoverOnlineProviderListings({
        actorUid: 'disabled_admin',
        providerUid: 'prov_5350',
        expectedModerationVersion: 2,
        db,
      }),
    (err) => err instanceof OnlineCatalogueError && err.statusCode === 403
  );

  // Run cursor-paginated recovery (maxListingsPerRun = 1000) without passing listingIds:
  // Should resume from lastCommittedListingId ('ols_0199') across 6 bounded pages covering ols_0200..ols_5349 (5,150 docs)
  let cursor;
  let totalRecoveredInPages = 0;
  let pageCount = 0;
  const pageSizes = [];
  while (true) {
    const res = await recoverOnlineProviderListings({
      actorUid: 'ops_1',
      providerUid: 'prov_5350',
      expectedModerationVersion: 2,
      cursor,
      maxListingsPerRun: 1000,
      db,
    });
    pageCount += 1;
    totalRecoveredInPages += res.updatedListingsCount;
    pageSizes.push(res.updatedListingsCount);
    if (!res.hasMore) {
      assert.equal(res.nextCursor, null);
      assert.equal(res.recoveryStatus, 'resolved');
      break;
    }
    assert.equal(res.recoveryStatus, 'in_progress');
    assert.ok(res.nextCursor);
    cursor = res.nextCursor;
  }

  assert.equal(pageCount, 6);
  assert.deepEqual(pageSizes, [1000, 1000, 1000, 1000, 1000, 150]);
  assert.equal(totalRecoveredInPages, TOTAL - 200);
  assert.equal(
    db.collections.online_provider_moderation_recoveries.get('prov_5350_v2').status,
    'resolved'
  );

  // Verify ALL 5,350 listings were suspended with zero omissions
  for (let i = 0; i < TOTAL; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    const doc = db.collections.online_service_listings.get(id);
    assert.equal(doc.status, 'suspended', `Expected ${id} to be suspended`);
    assert.equal(doc.providerStatus, 'suspended', `Expected ${id} providerStatus suspended`);
  }
});

test('recovery when caller passes truncated 5,000-ID array from recovery doc continues paginated tail beyond index 5,000', async () => {
  const TOTAL = 5250;
  const listings = {};
  const truncatedIds = [];
  for (let i = 0; i < TOTAL; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    listings[id] = {
      id,
      providerId: 'prov_tail',
      categoryId: 'design_creative',
      title: `Tail ${i}`,
      startingPriceMWK: 10000,
      status: 'active',
      providerStatus: 'approved',
    };
    if (i < 5000) truncatedIds.push(id);
  }

  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_tail': {
        id: 'prov_tail',
        uid: 'prov_tail',
        professionalDisplayName: 'Tail Studio',
        status: 'suspended',
        moderationVersion: 2,
      },
    },
    online_provider_profiles: {
      prov_tail: {
        id: 'prov_tail',
        uid: 'prov_tail',
        professionalDisplayName: 'Tail Studio',
        status: 'suspended',
        moderationVersion: 2,
      },
    },
    online_provider_moderation_recoveries: {
      prov_tail_v2: {
        providerUid: 'prov_tail',
        moderationVersion: 2,
        status: 'pending_recovery',
        remainingListingsCount: 5000,
        remainingListingIds: truncatedIds,
        remainingListingIdsTruncated: true,
      },
    },
    online_service_listings: listings,
  });

  const res = await recoverOnlineProviderListings({
    actorUid: 'ops_1',
    providerUid: 'prov_tail',
    expectedModerationVersion: 2,
    listingIds: truncatedIds,
    db,
  });

  assert.equal(res.updatedListingsCount, TOTAL);
  assert.equal(res.hasMore, false);
  assert.equal(res.recoveryStatus, 'resolved');
  assert.equal(db.collections.online_service_listings.get('ols_5249').status, 'suspended');
});

test('listing creation during concurrent suspension & suspension-then-reapproval lifecycle preserves public catalogue safety', async () => {
  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_life': {
        id: 'prov_life',
        uid: 'prov_life',
        professionalDisplayName: 'Lifecycle Advisory',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_provider_profiles: {
      prov_life: {
        id: 'prov_life',
        uid: 'prov_life',
        professionalDisplayName: 'Lifecycle Advisory',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_service_listings: {
      ols_active: {
        id: 'ols_active',
        providerId: 'prov_life',
        categoryId: 'business_corporate',
        title: 'Active Plan',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
      },
      ols_paused: {
        id: 'ols_paused',
        providerId: 'prov_life',
        categoryId: 'business_corporate',
        title: 'Paused Plan',
        startingPriceMWK: 15000,
        status: 'paused',
        providerStatus: 'approved',
      },
      ols_pending: {
        id: 'ols_pending',
        providerId: 'prov_life',
        categoryId: 'business_corporate',
        title: 'Pending Plan',
        startingPriceMWK: 15000,
        status: 'pending_approval',
        providerStatus: 'approved',
      },
    },
  });

  // Simulate concurrent listing creation racing right after chunk 0 of suspension begins
  db.txHooks.onBeforeListingChunkTx = async ({ db: mockDb }) => {
    mockDb.txHooks.onBeforeListingChunkTx = null;
    await mockDb.collection('online_service_listings').doc('ols_concurrent_new').set({
      id: 'ols_concurrent_new',
      providerId: 'prov_life',
      categoryId: 'business_corporate',
      title: 'Concurrent Listing',
      startingPriceMWK: 20000,
      status: 'active',
      providerStatus: 'approved',
    });
  };

  const suspendRes = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_life',
    status: 'suspended',
    adminNotes: 'Audit hold',
    db,
  });
  assert.equal(suspendRes.moderationVersion, 2);

  // Even though ols_concurrent_new still has stale status:'active', providerStatus:'approved',
  // authoritative profile check completely hides ALL listings of prov_life
  const publicDuringSuspension = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(publicDuringSuspension.listings.length, 0);

  // Also remove ols_concurrent_new (simulating strict creation denial) and keep only ols_active/paused/pending
  // then reapprove prov_life -> suspended/paused/pending listings MUST stay inactive (status !== 'active')
  db.collections.online_service_listings.delete('ols_concurrent_new');
  const reapproveRes = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_life',
    status: 'approved',
    adminNotes: 'Cleared after audit',
    db,
  });
  assert.equal(reapproveRes.moderationVersion, 3);
  assert.equal(db.collections.online_service_listings.get('ols_active').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_paused').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_pending').status, 'suspended');

  const publicAfterReapproval = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(publicAfterReapproval.listings.length, 0);
});

test('P0 create-during-suspension race: escaped active listings created during suspension never resurface on reapproval and are quarantined', async () => {
  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_race_ep': {
        id: 'prov_race_ep',
        uid: 'prov_race_ep',
        professionalDisplayName: 'Epoch Advisory',
        status: 'approved',
        moderationVersion: 1,
        minValidListingVersion: 0,
      },
    },
    online_provider_profiles: {
      prov_race_ep: {
        id: 'prov_race_ep',
        uid: 'prov_race_ep',
        professionalDisplayName: 'Epoch Advisory',
        status: 'approved',
        moderationVersion: 1,
        minValidListingVersion: 0,
      },
    },
    online_service_listings: {
      ols_existing_1: {
        id: 'ols_existing_1',
        providerId: 'prov_race_ep',
        categoryId: 'business_corporate',
        title: 'Existing Advisory Plan',
        startingPriceMWK: 20000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
      },
    },
  });

  // Steps 3-5: During suspension transition AFTER Step 1 profile transition (v2) committed
  // and AFTER Step 2 query snapshot ran, simulate multiple racing creations that escape the sweep
  // with stale status:'active', providerStatus:'approved', providerModerationVersion: 1.
  db.txHooks.onBeforeListingChunkTx = async ({ db: mockDb }) => {
    mockDb.txHooks.onBeforeListingChunkTx = null;
    assert.equal(mockDb.collections.online_provider_profiles.get('prov_race_ep').status, 'suspended');
    assert.equal(mockDb.collections.online_provider_profiles.get('prov_race_ep').moderationVersion, 2);
    assert.equal(
      mockDb.collections.online_provider_profiles.get('prov_race_ep').minValidListingVersion,
      3
    );

    await mockDb.collection('online_service_listings').doc('ols_escaped_race_1').set({
      id: 'ols_escaped_race_1',
      providerId: 'prov_race_ep',
      categoryId: 'business_corporate',
      title: 'Escaped Racing Listing 1',
      startingPriceMWK: 25000,
      status: 'active',
      providerStatus: 'approved',
      providerModerationVersion: 1,
    });
    await mockDb.collection('online_service_listings').doc('ols_escaped_race_2').set({
      id: 'ols_escaped_race_2',
      providerId: 'prov_race_ep',
      categoryId: 'business_corporate',
      title: 'Escaped Racing Listing 2',
      startingPriceMWK: 30000,
      status: 'active',
      providerStatus: 'approved',
      providerModerationVersion: 1,
    });
  };

  // Step 4-5: Suspension completes without touching ols_escaped_race_1 or ols_escaped_race_2
  const suspendRes = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_race_ep',
    status: 'suspended',
    adminNotes: 'Compliance review hold',
    db,
  });
  assert.equal(suspendRes.moderationVersion, 2);
  assert.equal(suspendRes.updatedListingsCount, 1);

  // Step 6: Verify both escaped listings still have status:'active' & providerStatus:'approved' on disk
  assert.equal(db.collections.online_service_listings.get('ols_existing_1').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_1').status, 'active');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_1').providerStatus, 'approved');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_2').status, 'active');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_2').providerStatus, 'approved');

  // Verify zero public exposure during suspension
  const publicDuringSuspend = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(publicDuringSuspend.listings.length, 0);

  // Even BEFORE reapproval sweep reconciles escaped docs (e.g. direct epoch check right after Step 1),
  // if profile jumps to v3 approved with minValidListingVersion: 3, escaped v1 listings remain hidden!
  db.txHooks.onBeforeListingChunkTx = async ({ db: mockDb }) => {
    mockDb.txHooks.onBeforeListingChunkTx = null;
    const preSweepCatalog = await listPublicOnlineListings({ db: mockDb, categoryId: 'all', limit: 20 });
    assert.equal(preSweepCatalog.listings.length, 0);
  };

  // Step 7: Reapprove provider (v3)
  const reapproveRes = await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_race_ep',
    status: 'approved',
    adminNotes: 'Reapproved after compliance clearance',
    db,
  });
  assert.equal(reapproveRes.moderationVersion, 3);
  assert.equal(db.collections.online_provider_profiles.get('prov_race_ep').status, 'approved');
  assert.equal(db.collections.online_provider_profiles.get('prov_race_ep').moderationVersion, 3);
  assert.equal(db.collections.online_provider_profiles.get('prov_race_ep').minValidListingVersion, 3);

  // Step 8: Escaped listings are NOT publicly visible AND were quarantined to status:'suspended'
  const publicAfterReapproval = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(publicAfterReapproval.listings.length, 0);
  assert.equal(db.collections.online_service_listings.get('ols_existing_1').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_1').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_1').providerStatus, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_2').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_escaped_race_2').providerStatus, 'suspended');

  // Legitimate new listing created AFTER reapproval is stamped with moderationVersion 3 and IS visible
  await db.collection('online_service_listings').doc('ols_legit_post_v3').set({
    id: 'ols_legit_post_v3',
    providerId: 'prov_race_ep',
    categoryId: 'business_corporate',
    title: 'Post-Reapproval Business Strategy',
    startingPriceMWK: 35000,
    status: 'active',
    providerStatus: 'approved',
    providerModerationVersion: 3,
  });

  const publicAfterNewCreate = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(publicAfterNewCreate.listings.length, 1);
  assert.equal(publicAfterNewCreate.listings[0].id, 'ols_legit_post_v3');
});

test('interrupted suspension recovery + reapproval: recovered and escaped listings stay quarantined while only new epoch listings appear', async () => {
  const listings = {};
  for (let i = 0; i < 250; i += 1) {
    const id = `ols_${String(i).padStart(4, '0')}`;
    listings[id] = {
      id,
      providerId: 'prov_int_rec',
      categoryId: 'design_creative',
      title: `Design ${i}`,
      startingPriceMWK: 15000,
      status: 'active',
      providerStatus: 'approved',
      providerModerationVersion: 1,
    };
  }

  const db = createMockFirestore({
    users: {
      ops_1: { uid: 'ops_1', role: 'operations_admin', accountStatus: 'active' },
    },
    online_provider_applications: {
      'op-app-prov_int_rec': {
        id: 'prov_int_rec',
        uid: 'prov_int_rec',
        professionalDisplayName: 'Recover Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_provider_profiles: {
      prov_int_rec: {
        id: 'prov_int_rec',
        uid: 'prov_int_rec',
        professionalDisplayName: 'Recover Studio',
        status: 'approved',
        moderationVersion: 1,
      },
    },
    online_service_listings: listings,
  });

  // Interrupt suspension chunk 1 AND inject a concurrent v1 escaped listing
  db.txHooks.onBeforeListingChunkCommit = async ({ chunkIndex }) => {
    if (chunkIndex === 1) {
      await db.collection('online_service_listings').doc('ols_9999_escaped').set({
        id: 'ols_9999_escaped',
        providerId: 'prov_int_rec',
        categoryId: 'design_creative',
        title: 'Escaped Mid-Interruption',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
      });
      throw Object.assign(new Error('Interrupted chunk'), { code: 'deadline-exceeded' });
    }
  };

  const origErr = console.error;
  console.error = () => {};
  try {
    await assert.rejects(
      () =>
        updateOnlineProviderStatusServer({
          actorUid: 'ops_1',
          providerUid: 'prov_int_rec',
          status: 'suspended',
          adminNotes: 'Interrupted hold',
          db,
        }),
      (err) => err instanceof OnlineCatalogueError && err.statusCode === 500
    );
  } finally {
    console.error = origErr;
  }

  db.txHooks.onBeforeListingChunkCommit = null;

  // Recover v2 without passing listingIds (cursor scan from lastCommittedListingId picks up ols_0200..ols_0249 + ols_9999_escaped)
  const recRes = await recoverOnlineProviderListings({
    actorUid: 'ops_1',
    providerUid: 'prov_int_rec',
    expectedModerationVersion: 2,
    db,
  });
  assert.equal(recRes.recoveryStatus, 'resolved');
  assert.equal(db.collections.online_service_listings.get('ols_0249').status, 'suspended');
  assert.equal(db.collections.online_service_listings.get('ols_9999_escaped').status, 'suspended');

  // Reapprove v3 -> zero listings resurface
  await updateOnlineProviderStatusServer({
    actorUid: 'ops_1',
    providerUid: 'prov_int_rec',
    status: 'approved',
    adminNotes: 'Restored',
    db,
  });
  const afterReapprove = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(afterReapprove.listings.length, 0);

  // New v3 listing appears cleanly
  await db.collection('online_service_listings').doc('ols_fresh_v3').set({
    id: 'ols_fresh_v3',
    providerId: 'prov_int_rec',
    categoryId: 'design_creative',
    title: 'Fresh Post-Reapproval Brand Kit',
    startingPriceMWK: 22000,
    status: 'active',
    providerStatus: 'approved',
    providerModerationVersion: 3,
  });
  const afterNew = await listPublicOnlineListings({ db, categoryId: 'all', limit: 20 });
  assert.equal(afterNew.listings.length, 1);
  assert.equal(afterNew.listings[0].id, 'ols_fresh_v3');
});


