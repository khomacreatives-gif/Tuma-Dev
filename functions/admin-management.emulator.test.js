const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { assignAdminRole, updateAdminAccountStatus } = require('./admin-management');

const PROJECT_ID = 'demo-tumaapp';
const AUTH_EMULATOR = 'http://127.0.0.1:9099';
const FUNCTIONS_EMULATOR = `http://127.0.0.1:5001/${PROJECT_ID}/us-central1`;

async function createAuthUser(email) {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'Local-emulator-only-password-123!',
        returnSecureToken: true,
      }),
    }
  );
  assert.equal(response.ok, true, 'Auth Emulator should create the test account.');
  return response.json();
}

async function callFunction(name, idToken, data) {
  return fetch(`${FUNCTIONS_EMULATOR}/${name}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ data }),
  });
}

test('Admin management enforces verified email and protects last active super_admin under concurrent Firestore Emulator transactions', async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  const app = initializeApp({ projectId: PROJECT_ID }, 'admin-management-emulator-test');
  const db = getFirestore(app);
  const adminAuth = getAuth(app);

  const super1Email = `super1-${crypto.randomUUID()}@example.test`;
  const super2Email = `super2-${crypto.randomUUID()}@example.test`;
  const candidateEmail = `candidate-${crypto.randomUUID()}@example.test`;

  let super1Uid;
  let super2Uid;
  let candidateUid;
  const createdAuditIds = [];

  try {
    const [super1Auth, super2Auth, candidateAuth] = await Promise.all([
      createAuthUser(super1Email),
      createAuthUser(super2Email),
      createAuthUser(candidateEmail),
    ]);
    super1Uid = super1Auth.localId;
    super2Uid = super2Auth.localId;
    candidateUid = candidateAuth.localId;

    await adminAuth.updateUser(super1Uid, { emailVerified: true });
    await adminAuth.updateUser(super2Uid, { emailVerified: true });

    await Promise.all([
      db.collection('users').doc(super1Uid).set({
        uid: super1Uid,
        email: super1Email,
        fullName: 'Emulator Super One',
        role: 'super_admin',
        accountStatus: 'active',
        emailVerified: true,
      }),
      db.collection('users').doc(super2Uid).set({
        uid: super2Uid,
        email: super2Email,
        fullName: 'Emulator Super Two',
        role: 'super_admin',
        accountStatus: 'active',
        emailVerified: true,
      }),
      db.collection('users').doc(candidateUid).set({
        uid: candidateUid,
        email: candidateEmail,
        fullName: 'Candidate User',
        role: 'customer',
        accountStatus: 'active',
        emailVerified: false,
      }),
    ]);

    // 1. Unverified candidate cannot be promoted via assignAdminRole callable
    const unverifiedRes = await callFunction('assignAdminRole', super1Auth.idToken, {
      email: candidateEmail,
      role: 'operations_admin',
    });
    assert.equal(unverifiedRes.ok, false, 'Unverified user promotion must fail.');
    const candidateBefore = await db.collection('users').doc(candidateUid).get();
    assert.equal(candidateBefore.get('role'), 'customer');

    // 2. Verify email ownership -> promotion succeeds
    await adminAuth.updateUser(candidateUid, { emailVerified: true });
    const verifiedRes = await callFunction('assignAdminRole', super1Auth.idToken, {
      email: candidateEmail,
      role: 'operations_admin',
    });
    assert.equal(verifiedRes.ok, true, 'Verified user promotion should succeed.');
    const verifiedPayload = (await verifiedRes.json()).result;
    assert.equal(verifiedPayload.role, 'operations_admin');
    if (verifiedPayload.auditId) createdAuditIds.push(verifiedPayload.auditId);

    // 3. Concurrent cross-deactivation between the two active super_admins must leave at least one active super_admin
    const crossDeactivations = await Promise.allSettled([
      updateAdminAccountStatus({
        actorUid: super1Uid,
        targetUid: super2Uid,
        accountStatus: 'disabled',
        db,
        authAdmin: adminAuth,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      }),
      updateAdminAccountStatus({
        actorUid: super2Uid,
        targetUid: super1Uid,
        accountStatus: 'disabled',
        db,
        authAdmin: adminAuth,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      }),
    ]);

    const fulfilledCross = crossDeactivations.filter((r) => r.status === 'fulfilled');
    const rejectedCross = crossDeactivations.filter((r) => r.status === 'rejected');
    assert.equal(fulfilledCross.length, 1, 'Exactly one cross-deactivation should commit.');
    assert.equal(rejectedCross.length, 1, 'The competing deactivation must abort cleanly.');
    if (fulfilledCross[0].value?.auditId) createdAuditIds.push(fulfilledCross[0].value.auditId);

    const activeSuperAdmins = await db
      .collection('users')
      .where('role', '==', 'super_admin')
      .where('accountStatus', '==', 'active')
      .get();
    const activeTestSupers = activeSuperAdmins.docs.filter(
      (doc) => doc.id === super1Uid || doc.id === super2Uid
    );
    assert.equal(activeTestSupers.length, 1, 'One active super_admin must remain after concurrent race.');

    // 4. Reactivate the disabled super_admin, then race actor deactivation vs actor assigning role
    const survivingSuperUid = activeTestSupers[0].id;
    const disabledSuperUid = survivingSuperUid === super1Uid ? super2Uid : super1Uid;
    const reactivated = await updateAdminAccountStatus({
      actorUid: survivingSuperUid,
      targetUid: disabledSuperUid,
      accountStatus: 'active',
      db,
      authAdmin: adminAuth,
      serverTimestamp: () => FieldValue.serverTimestamp(),
    });
    if (reactivated?.auditId) createdAuditIds.push(reactivated.auditId);

    const raceAssignVsDisable = await Promise.allSettled([
      assignAdminRole({
        actorUid: disabledSuperUid,
        targetEmail: candidateEmail,
        role: 'admin',
        db,
        authAdmin: adminAuth,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      }),
      updateAdminAccountStatus({
        actorUid: survivingSuperUid,
        targetUid: disabledSuperUid,
        accountStatus: 'disabled',
        db,
        authAdmin: adminAuth,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      }),
    ]);

    const disableOutcome = raceAssignVsDisable[1];
    assert.equal(disableOutcome.status, 'fulfilled');
    if (disableOutcome.value?.auditId) createdAuditIds.push(disableOutcome.value.auditId);
    if (raceAssignVsDisable[0].status === 'fulfilled' && raceAssignVsDisable[0].value?.auditId) {
      createdAuditIds.push(raceAssignVsDisable[0].value.auditId);
    }
    const disabledActorSnap = await db.collection('users').doc(disabledSuperUid).get();
    assert.equal(disabledActorSnap.get('accountStatus'), 'disabled');
  } finally {
    const deletes = [];
    for (const uid of [super1Uid, super2Uid, candidateUid]) {
      if (uid) {
        deletes.push(db.collection('users').doc(uid).delete());
        deletes.push(adminAuth.deleteUser(uid).catch(() => undefined));
      }
    }
    for (const auditId of createdAuditIds) {
      deletes.push(db.collection('admin_audit_logs').doc(auditId).delete());
    }
    await Promise.all(deletes);
    await app.delete();
  }
});
