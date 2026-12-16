const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

function loadAuthClaimsWithMockHttpsError() {
  const origLoad = Module._load;
  Module._load = function mockedLoad(request, parent, isMain) {
    if (request === 'firebase-functions/v2/https') {
      return {
        HttpsError: class HttpsError extends Error {
          constructor(code, message) {
            super(message);
            this.code = code;
          }
        },
      };
    }
    return origLoad.apply(this, arguments);
  };

  try {
    delete require.cache[require.resolve('./auth-claims')];
    return require('./auth-claims');
  } finally {
    Module._load = origLoad;
  }
}

function loadFunctionsIndexForCallableEmailGateTest() {
  const origLoad = Module._load;
  const collections = new Map();
  const dbCalls = { collection: 0, transaction: 0 };
  const getCol = (name) => {
    let col = collections.get(name);
    if (!col) {
      col = new Map();
      collections.set(name, col);
    }
    return col;
  };
  const makeSnap = (data) => ({
    exists: Boolean(data),
    data: () => (data ? { ...data } : undefined),
    get: (field) => (data ? data[field] : undefined),
  });
  const db = {
    collection: (name) => {
      dbCalls.collection++;
      return {
        doc: (id) => ({
          get: async () => makeSnap(getCol(name).get(id)),
        }),
      };
    },
    runTransaction: async (fn) => {
      dbCalls.transaction++;
      return fn({ get: async (ref) => ref.get(), set: () => {}, update: () => {} });
    },
  };

  Module._load = function mockedLoad(request, parent, isMain) {
    if (request === 'firebase-admin/app') {
      return { initializeApp: () => ({}) };
    }
    if (request === 'firebase-admin/auth') {
      return { getAuth: () => ({}) };
    }
    if (request === 'firebase-admin/firestore') {
      return {
        getFirestore: () => db,
        FieldValue: { serverTimestamp: () => 'SERVER_TS' },
        FieldPath: { documentId: () => '__name__' },
      };
    }
    if (request === 'firebase-functions/v2/https') {
      return {
        onCall: (_optsOrFn, maybeFn) => (typeof maybeFn === 'function' ? maybeFn : _optsOrFn),
        onRequest: (_optsOrFn, maybeFn) => (typeof maybeFn === 'function' ? maybeFn : _optsOrFn),
        HttpsError: class HttpsError extends Error {
          constructor(code, message) {
            super(message);
            this.code = code;
          }
        },
      };
    }
    if (request === 'firebase-functions/params') {
      return { defineSecret: (name) => ({ value: () => process.env[name] || '' }) };
    }
    return origLoad.apply(this, arguments);
  };

  try {
    delete require.cache[require.resolve('./auth-claims')];
    delete require.cache[require.resolve('./index.js')];
    return { functionsIndex: require('./index.js'), getCol, dbCalls };
  } finally {
    Module._load = origLoad;
  }
}

test('requireVerifiedEmailClaim rejects unauthenticated requests with unauthenticated error', () => {
  const { requireVerifiedEmailClaim } = loadAuthClaimsWithMockHttpsError();
  assert.throws(
    () => requireVerifiedEmailClaim({ auth: null }),
    (err) => err?.code === 'unauthenticated'
  );
  assert.throws(
    () => requireVerifiedEmailClaim({}),
    (err) => err?.code === 'unauthenticated'
  );
});

test('requireVerifiedEmailClaim rejects authenticated users when token.email_verified !== true', () => {
  const { requireVerifiedEmailClaim } = loadAuthClaimsWithMockHttpsError();
  assert.throws(
    () =>
      requireVerifiedEmailClaim({
        auth: {
          uid: 'user-1',
          token: { email_verified: false },
        },
      }),
    (err) => err?.code === 'permission-denied'
  );

  assert.throws(
    () =>
      requireVerifiedEmailClaim({
        auth: {
          uid: 'user-2',
          token: {},
        },
      }),
    (err) => err?.code === 'permission-denied'
  );
});

test('requireVerifiedEmailClaim returns uid when token.email_verified === true', () => {
  const { requireVerifiedEmailClaim } = loadAuthClaimsWithMockHttpsError();
  const uid = requireVerifiedEmailClaim({
    auth: {
      uid: 'verified-user-1',
      token: { email_verified: true },
    },
  });
  assert.equal(uid, 'verified-user-1');
});

test('Cloud Functions callables reject unverified email tokens even if Firestore user doc has emailVerified: true', async () => {
  const { functionsIndex, getCol, dbCalls } = loadFunctionsIndexForCallableEmailGateTest();
  getCol('users').set('cust-unverified', {
    uid: 'cust-unverified',
    role: 'customer',
    accountStatus: 'active',
    emailVerified: true,
  });
  getCol('users').set('runner-unverified', {
    uid: 'runner-unverified',
    role: 'runner',
    accountStatus: 'active',
    contactVerificationStatus: 'verified',
    identityVerificationStatus: 'approved',
    operationalApprovalStatus: 'approved',
    emailVerified: true,
  });

  await assert.rejects(
    () =>
      functionsIndex.createPaySchanguPaymentIntent({
        auth: { uid: 'cust-unverified', token: { email_verified: false } },
        data: { taskId: 'task-1' },
      }),
    (err) => err?.code === 'failed-precondition' &&
      /LEGACY_PAYMENT_INITIALIZATION_RETIRED/.test(err.message)
  );
  assert.equal(dbCalls.collection, 0);
  assert.equal(dbCalls.transaction, 0);

  await assert.rejects(
    () =>
      functionsIndex.verifyHandoverPin({
        auth: { uid: 'runner-unverified', token: { email_verified: false } },
        data: { taskId: 'task-1', pin: '1234' },
      }),
    (err) => err?.code === 'failed-precondition' &&
      /LEGACY_HANDOVER_CALLABLE_RETIRED/.test(err.message)
  );

  await assert.rejects(
    () =>
      functionsIndex.submitRunnerApplication({
        auth: { uid: 'runner-unverified', token: { email_verified: false } },
        data: {},
      }),
    (err) => err?.code === 'permission-denied' && /verify your .*email/i.test(err.message)
  );
});

test('retired verifyHandoverPin callable fails closed without Firestore reads or writes', async () => {
  const { functionsIndex, dbCalls } = loadFunctionsIndexForCallableEmailGateTest();

  await assert.rejects(
    () =>
      functionsIndex.verifyHandoverPin({
        auth: { uid: 'verified-runner', token: { email_verified: true } },
        data: { taskId: 'synthetic-task', pin: '1234' },
      }),
    (err) =>
      err?.code === 'failed-precondition' &&
      /LEGACY_HANDOVER_CALLABLE_RETIRED/.test(err.message) &&
      !/securityPin|securityPinHash|handover_verification|taskData|payout/i.test(err.message)
  );

  await assert.rejects(
    () =>
      functionsIndex.verifyHandoverPin({
        auth: null,
        data: { taskId: 'synthetic-task', pin: '1234' },
      }),
    (err) =>
      err?.code === 'failed-precondition' &&
      /LEGACY_HANDOVER_CALLABLE_RETIRED/.test(err.message)
  );

  assert.equal(dbCalls.collection, 0);
  assert.equal(dbCalls.transaction, 0);
});
