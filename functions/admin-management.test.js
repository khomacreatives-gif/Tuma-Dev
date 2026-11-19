const test = require('node:test');
const assert = require('node:assert/strict');
const {
  listAdminAccounts,
  assignAdminRole,
  updateAdminAccountStatus,
} = require('./admin-management');

function createMockDb(initial = {}) {
  const store = {
    users: new Map(Object.entries(initial.users || {})),
    admin_audit_logs: new Map(Object.entries(initial.admin_audit_logs || {})),
  };

  function makeSnap(id, data) {
    return {
      id,
      exists: Boolean(data),
      data: () => (data ? { ...data } : undefined),
      get: (field) => (data ? data[field] : undefined),
    };
  }

  function makeQuery(colName, filters = [], sortField = null, sortDir = 'asc', limitCount = null) {
    return {
      where(field, op, value) {
        return makeQuery(colName, [...filters, { field, op, value }], sortField, sortDir, limitCount);
      },
      orderBy(field, dir = 'asc') {
        return makeQuery(colName, filters, field, dir, limitCount);
      },
      limit(count) {
        return makeQuery(colName, filters, sortField, sortDir, count);
      },
      async get() {
        const col = store[colName] || new Map();
        let docs = Array.from(col.entries()).map(([id, data]) => makeSnap(id, data));
        for (const f of filters) {
          docs = docs.filter((snap) => {
            const val = snap.get(f.field);
            if (f.op === '==') return val === f.value;
            if (f.op === 'in') return Array.isArray(f.value) && f.value.includes(val);
            return false;
          });
        }
        if (sortField) {
          docs.sort((a, b) => {
            const av = String(a.get(sortField) || '');
            const bv = String(b.get(sortField) || '');
            return sortDir === 'desc' ? bv.localeCompare(av) : av.localeCompare(bv);
          });
        }
        if (typeof limitCount === 'number') {
          docs = docs.slice(0, limitCount);
        }
        return { docs };
      },
    };
  }

  return {
    store,
    collection(name) {
      if (!store[name]) store[name] = new Map();
      const baseQuery = makeQuery(name);
      return {
        ...baseQuery,
        doc(id) {
          return {
            _col: name,
            _id: id,
            async get() {
              return makeSnap(id, store[name].get(id));
            },
          };
        },
      };
    },
    async runTransaction(fn) {
      const writes = [];
      let hasWritten = false;
      const tx = {
        async get(target) {
          if (hasWritten) {
            throw new Error('Firestore transactions require all reads to execute before all writes.');
          }
          if (target && typeof target.get === 'function' && !target._col) {
            return target.get();
          }
          return makeSnap(target._id, store[target._col].get(target._id));
        },
        set(ref, data) {
          hasWritten = true;
          writes.push({ op: 'set', ref, data: { ...data } });
        },
        create(ref, data) {
          hasWritten = true;
          if (store[ref._col].has(ref._id)) {
            throw new Error(`Document ${ref._col}/${ref._id} already exists`);
          }
          writes.push({ op: 'set', ref, data: { ...data } });
        },
        update(ref, patch) {
          hasWritten = true;
          writes.push({ op: 'update', ref, patch: { ...patch } });
        },
      };
      const result = await fn(tx);
      for (const w of writes) {
        if (w.op === 'set') {
          store[w.ref._col].set(w.ref._id, w.data);
        } else if (w.op === 'update') {
          const prev = store[w.ref._col].get(w.ref._id) || {};
          store[w.ref._col].set(w.ref._id, { ...prev, ...w.patch });
        }
      }
      return result;
    },
  };
}

function createMockAuthAdmin(usersByEmail = {}) {
  const revoked = [];
  return {
    revoked,
    async getUserByEmail(email) {
      const normalized = email.trim().toLowerCase();
      const user = usersByEmail[normalized];
      if (!user) {
        const err = new Error('User not found');
        err.code = 'auth/user-not-found';
        throw err;
      }
      return user;
    },
    async revokeRefreshTokens(uid) {
      revoked.push(uid);
    },
  };
}

const serverTimestamp = () => '2026-06-01T10:00:00.000Z';

test('rejects unauthenticated, demo, non-super_admin, and inactive super_admin callers', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', role: 'super_admin', accountStatus: 'active' },
      ops_1: { uid: 'ops_1', email: 'ops@tumamw.com', role: 'operations_admin', accountStatus: 'active' },
      admin_1: { uid: 'admin_1', email: 'admin@tumamw.com', role: 'admin', accountStatus: 'active' },
      cust_1: { uid: 'cust_1', email: 'cust@example.com', role: 'customer', accountStatus: 'active' },
      disabled_super: { uid: 'disabled_super', email: 'oldsuper@tumamw.com', role: 'super_admin', accountStatus: 'disabled' },
    },
  });
  const authAdmin = createMockAuthAdmin({});

  for (const [actorUid, expectedCode] of [
    [null, 'unauthenticated'],
    ['demo-admin-1', 'unauthenticated'],
    ['cust_1', 'permission-denied'],
    ['ops_1', 'permission-denied'],
    ['admin_1', 'permission-denied'],
    ['disabled_super', 'permission-denied'],
    ['missing_uid', 'permission-denied'],
  ]) {
    await assert.rejects(
      () => listAdminAccounts({ actorUid, db }),
      (err) => err.code === expectedCode
    );
    await assert.rejects(
      () =>
        assignAdminRole({
          actorUid,
          targetEmail: 'candidate@tumamw.com',
          role: 'operations_admin',
          db,
          authAdmin,
          serverTimestamp,
        }),
      (err) => err.code === expectedCode
    );
  }
});

test('assignAdminRole rejects unregistered email, invalid role, and self-modification', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', role: 'super_admin', accountStatus: 'active' },
    },
  });
  const authAdmin = createMockAuthAdmin({
    'info@tumamw.com': { uid: 'super_1', email: 'info@tumamw.com', emailVerified: true },
  });

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'unregistered@tumamw.com',
        role: 'operations_admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'not-found'
  );

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'info@tumamw.com',
        role: 'finance_admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'invalid-argument'
  );

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'info@tumamw.com',
        role: 'admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition'
  );
});

test('active super_admin assigns existing user and records immutable audit log', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', fullName: 'Owner', role: 'super_admin', accountStatus: 'active' },
      staff_1: { uid: 'staff_1', email: 'staff@tumamw.com', fullName: 'Staff Ops', phoneNumber: '+265999000111', role: 'customer', accountStatus: 'active', cityHub: 'Blantyre' },
    },
  });
  const authAdmin = createMockAuthAdmin({
    'staff@tumamw.com': { uid: 'staff_1', email: 'staff@tumamw.com', displayName: 'Staff Ops', emailVerified: true, disabled: false },
    'new_user@tumamw.com': { uid: 'new_uid_2', email: 'new_user@tumamw.com', displayName: 'New Dispatch', emailVerified: true, disabled: false },
  });

  // Update existing Firestore profile preserving phoneNumber and cityHub
  const res1 = await assignAdminRole({
    actorUid: 'super_1',
    targetEmail: 'STAFF@tumamw.com',
    role: 'operations_admin',
    db,
    authAdmin,
    serverTimestamp,
  });

  assert.equal(res1.success, true);
  assert.equal(res1.role, 'operations_admin');
  assert.equal(db.store.users.get('staff_1').phoneNumber, '+265999000111');
  assert.equal(db.store.users.get('staff_1').cityHub, 'Blantyre');
  assert.equal(db.store.users.get('staff_1').role, 'operations_admin');

  // Create profile doc when verified Auth user exists without Firestore profile
  const res2 = await assignAdminRole({
    actorUid: 'super_1',
    targetEmail: 'new_user@tumamw.com',
    role: 'admin',
    db,
    authAdmin,
    serverTimestamp,
  });

  assert.equal(res2.success, true);
  assert.equal(db.store.users.get('new_uid_2').role, 'admin');
  assert.equal(db.store.users.get('new_uid_2').accountStatus, 'active');
  assert.equal(db.store.users.get('new_uid_2').emailVerified, true);

  const listing = await listAdminAccounts({ actorUid: 'super_1', db });
  assert.equal(listing.admins.length, 3);
  assert.equal(listing.auditLogs.length, 2);
});

test('assignAdminRole rejects unverified, disabled, and email-mismatched Auth users with zero Firestore or audit writes', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', fullName: 'Owner', role: 'super_admin', accountStatus: 'active' },
      unverified_1: { uid: 'unverified_1', email: 'unverified@tumamw.com', fullName: 'Unverified', role: 'customer', accountStatus: 'active' },
      disabled_1: { uid: 'disabled_1', email: 'disabled@tumamw.com', fullName: 'Disabled', role: 'customer', accountStatus: 'active' },
      mismatch_1: { uid: 'mismatch_1', email: 'requested@tumamw.com', fullName: 'Mismatch', role: 'customer', accountStatus: 'active' },
    },
  });
  const authAdmin = createMockAuthAdmin({
    'unverified@tumamw.com': { uid: 'unverified_1', email: 'unverified@tumamw.com', emailVerified: false, disabled: false },
    'disabled@tumamw.com': { uid: 'disabled_1', email: 'disabled@tumamw.com', emailVerified: true, disabled: true },
    'requested@tumamw.com': { uid: 'mismatch_1', email: 'other@tumamw.com', emailVerified: true, disabled: false },
  });

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'unverified@tumamw.com',
        role: 'operations_admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition' && /verify their email/i.test(err.message)
  );
  assert.equal(db.store.users.get('unverified_1').role, 'customer');

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'disabled@tumamw.com',
        role: 'admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition' && /disabled/i.test(err.message)
  );
  assert.equal(db.store.users.get('disabled_1').role, 'customer');

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'requested@tumamw.com',
        role: 'admin',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition' && /does not match/i.test(err.message)
  );
  assert.equal(db.store.users.get('mismatch_1').role, 'customer');
  assert.equal(db.store.admin_audit_logs.size, 0);
});

test('revalidates acting super_admin inside transaction for both assignAdminRole and updateAdminAccountStatus', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', role: 'super_admin', accountStatus: 'active' },
      target_1: { uid: 'target_1', email: 'ops@tumamw.com', role: 'operations_admin', accountStatus: 'active' },
    },
  });
  const authAdmin = createMockAuthAdmin({
    'ops@tumamw.com': { uid: 'target_1', email: 'ops@tumamw.com', emailVerified: true, disabled: false },
  });

  // Simulate actor losing active status right after pre-check, right when transaction begins
  const baseRunTransaction = db.runTransaction.bind(db);
  const raceDeactivateDb = {
    collection: db.collection.bind(db),
    async runTransaction(fn) {
      db.store.users.set('super_1', {
        uid: 'super_1',
        email: 'info@tumamw.com',
        role: 'super_admin',
        accountStatus: 'disabled',
      });
      return baseRunTransaction(fn);
    },
  };

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'ops@tumamw.com',
        role: 'admin',
        db: raceDeactivateDb,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'permission-denied'
  );
  assert.equal(db.store.users.get('target_1').role, 'operations_admin');
  assert.equal(db.store.admin_audit_logs.size, 0);

  // Restore active super_admin, then simulate role demotion right before updateAdminAccountStatus transaction runs
  db.store.users.set('super_1', {
    uid: 'super_1',
    email: 'info@tumamw.com',
    role: 'super_admin',
    accountStatus: 'active',
  });
  const raceDemoteDb = {
    collection: db.collection.bind(db),
    async runTransaction(fn) {
      db.store.users.set('super_1', {
        uid: 'super_1',
        email: 'info@tumamw.com',
        role: 'operations_admin',
        accountStatus: 'active',
      });
      return baseRunTransaction(fn);
    },
  };

  await assert.rejects(
    () =>
      updateAdminAccountStatus({
        actorUid: 'super_1',
        targetUid: 'target_1',
        accountStatus: 'disabled',
        db: raceDemoteDb,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'permission-denied'
  );
  assert.equal(db.store.users.get('target_1').accountStatus, 'active');
  assert.equal(db.store.admin_audit_logs.size, 0);
  assert.deepEqual(authAdmin.revoked, []);
});

test('prevents self-deactivation and prevents demoting or deactivating the last active super_admin', async () => {
  const db = createMockDb({
    users: {
      super_1: { uid: 'super_1', email: 'info@tumamw.com', role: 'super_admin', accountStatus: 'active' },
      super_2: { uid: 'super_2', email: 'backup@tumamw.com', role: 'super_admin', accountStatus: 'active' },
    },
  });
  const authAdmin = createMockAuthAdmin({
    'backup@tumamw.com': { uid: 'super_2', email: 'backup@tumamw.com', emailVerified: true, disabled: false },
  });

  // Cannot deactivate self
  await assert.rejects(
    () =>
      updateAdminAccountStatus({
        actorUid: 'super_1',
        targetUid: 'super_1',
        accountStatus: 'disabled',
        db,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition'
  );

  // Can deactivate second active super_admin when another active super_admin remains
  const deactivateRes = await updateAdminAccountStatus({
    actorUid: 'super_1',
    targetUid: 'super_2',
    accountStatus: 'disabled',
    db,
    authAdmin,
    serverTimestamp,
  });
  assert.equal(deactivateRes.success, true);
  assert.equal(deactivateRes.accountStatus, 'disabled');
  assert.deepEqual(authAdmin.revoked, ['super_2']);

  // Now if super_2 tries to act (disabled), denied; and if super_2 reactivated and super_1 disabled, last super_admin cannot be demoted by super_2
  await updateAdminAccountStatus({
    actorUid: 'super_1',
    targetUid: 'super_2',
    accountStatus: 'active',
    db,
    authAdmin,
    serverTimestamp,
  });

  // Remove super_1 manually to simulate single remaining active super_admin scenario
  db.store.users.set('super_1', {
    uid: 'super_1',
    email: 'info@tumamw.com',
    role: 'super_admin',
    accountStatus: 'disabled',
  });
  // Now super_2 is the ONLY active super_admin; a third active super_admin test:
  db.store.users.set('super_3', {
    uid: 'super_3',
    email: 'ops3@tumamw.com',
    role: 'super_admin',
    accountStatus: 'active',
  });
  // Disable super_3 -> works because super_2 is still active
  await updateAdminAccountStatus({
    actorUid: 'super_2',
    targetUid: 'super_3',
    accountStatus: 'disabled',
    db,
    authAdmin,
    serverTimestamp,
  });

  // Demoting super_2 succeeds when super_1 is active
  db.store.users.set('super_1', { uid: 'super_1', email: 'info@tumamw.com', role: 'super_admin', accountStatus: 'active' });
  const demoteRes = await assignAdminRole({
    actorUid: 'super_1',
    targetEmail: 'backup@tumamw.com',
    role: 'operations_admin',
    db,
    authAdmin,
    serverTimestamp,
  });
  assert.equal(demoteRes.role, 'operations_admin');

  // Verify transaction guard when no other active super_admin exists at transaction check time
  db.store.users.set('super_2', { uid: 'super_2', email: 'backup@tumamw.com', role: 'super_admin', accountStatus: 'active' });
  const baseCollection = db.collection.bind(db);
  const raceDb = {
    collection(name) {
      const col = baseCollection(name);
      if (name !== 'users') return col;
      return {
        ...col,
        where(field, op, value) {
          const q = col.where(field, op, value);
          return {
            ...q,
            where(f2, o2, v2) {
              const q2 = q.where(f2, o2, v2);
              return {
                ...q2,
                async get() {
                  const res = await q2.get();
                  return {
                    docs: res.docs.filter((doc) => doc.id === 'super_2'),
                  };
                },
              };
            },
          };
        },
      };
    },
    runTransaction: db.runTransaction.bind(db),
  };

  await assert.rejects(
    () =>
      assignAdminRole({
        actorUid: 'super_1',
        targetEmail: 'backup@tumamw.com',
        role: 'admin',
        db: raceDb,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition' && /last active super_admin/.test(err.message)
  );

  await assert.rejects(
    () =>
      updateAdminAccountStatus({
        actorUid: 'super_1',
        targetUid: 'super_2',
        accountStatus: 'disabled',
        db: raceDb,
        authAdmin,
        serverTimestamp,
      }),
    (err) => err.code === 'failed-precondition' && /last active super_admin/.test(err.message)
  );
});
