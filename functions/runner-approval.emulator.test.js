const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const PROJECT_ID = 'demo-tumaapp';
const AUTH_EMULATOR = 'http://127.0.0.1:9099';
const FUNCTIONS_EMULATOR = `http://127.0.0.1:5001/${PROJECT_ID}/us-central1`;

async function createAuthUser(email) {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Local-emulator-only-password-123!', returnSecureToken: true }),
    }
  );
  assert.equal(response.ok, true, 'Auth Emulator should create the test account.');
  return response.json();
}

async function signInAuthUser(email) {
  const response = await fetch(
    `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'Local-emulator-only-password-123!', returnSecureToken: true }),
    }
  );
  assert.equal(response.ok, true, 'Auth Emulator should sign in the verified test account.');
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

test('Operations approval persists separately from Didit identity status', async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  const app = initializeApp({ projectId: PROJECT_ID }, 'runner-approval-emulator-test');
  const db = getFirestore(app);
  const adminAuth = getAuth(app);
  const adminEmail = `ops-${crypto.randomUUID()}@example.test`;
  const runnerEmail = `runner-${crypto.randomUUID()}@example.test`;
  let runnerUid;
  let adminUid;
  let testRunnerUid;

  try {
    const auth = await createAuthUser(adminEmail);
    adminUid = auth.localId;
    const runnerAuth = await createAuthUser(runnerEmail);
    runnerUid = runnerAuth.localId;
    await db.collection('users').doc(adminUid).set({
      uid: adminUid,
      role: 'operations_admin',
      accountStatus: 'active',
      fullName: 'Local Operations Admin',
    });
    await db.collection('users').doc(runnerUid).set({
      uid: runnerUid,
      role: 'runner',
      accountStatus: 'pending',
      contactVerificationStatus: 'pending',
      identityVerificationStatus: 'in_progress',
      operationalApprovalStatus: 'pending',
      fullName: 'Local Test Runner',
    });
    await db.collection('runner_applications').doc(runnerUid).set({
      applicationId: crypto.randomUUID(),
      runnerUid,
      status: 'pending_review',
      fullName: 'Local Test Runner',
      phone: '+265 888 123 456',
      cityHub: 'Lilongwe',
      homeArea: 'Area 10',
      preferredLanguage: 'English',
      selectedTaskTypes: ['Shopping & Groceries'],
      transportMethod: 'Bicycle',
      availability: 'Flexible',
      experienceMotivation: 'Local emulator test application.',
      submittedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await db.collection('runner_verifications').doc(runnerUid).set({
      runnerUid,
      provider: 'didit',
      workflowId: '35a0f030-cb78-49ef-8bf9-606851a8aff1',
      sessionId: '80f51672-24dc-44b2-94f8-a9af68a567a5',
      providerStatus: 'In Progress',
      identityStatus: 'in_progress',
    });

    const listResponse = await callFunction('listRunnerApplications', auth.idToken, {});
    assert.equal(listResponse.ok, true, 'Operations should load persisted runner applications.');
    const listResult = (await listResponse.json()).result;
    const listedRunner = listResult.applications.find((application) => application.runnerUid === runnerUid);
    assert.ok(listedRunner, 'The newly submitted application should appear in the Operations list.');
    assert.equal(listedRunner.identityStatus, 'in_progress');
    assert.equal(listedRunner.contactVerificationStatus, 'pending');

    const reviewResponse = await callFunction('reviewRunnerApplication', auth.idToken, {
      runnerUid,
      action: 'approved',
    });
    assert.equal(reviewResponse.ok, true, 'Operations review should be persisted.');
    const runner = await db.collection('users').doc(runnerUid).get();
    assert.equal(runner.get('accountStatus'), 'active');
    assert.equal(runner.get('operationalApprovalStatus'), 'approved');
    assert.equal(runner.get('contactVerificationStatus'), 'pending');
    assert.equal(runner.get('identityVerificationStatus'), 'in_progress');

    const application = await db.collection('runner_applications').doc(runnerUid).get();
    assert.equal(application.get('status'), 'approved');
    const unverifiedStatusResponse = await callFunction('getRunnerVerificationStatus', runnerAuth.idToken, {});
    assert.equal(unverifiedStatusResponse.ok, false, 'Unverified runner token must be denied verification status.');
    await adminAuth.updateUser(runnerUid, { emailVerified: true });
    const verifiedRunnerAuth = await signInAuthUser(runnerEmail);
    const verifiedContactResponse = await callFunction(
      'getRunnerVerificationStatus',
      verifiedRunnerAuth.idToken,
      {}
    );
    assert.equal(verifiedContactResponse.ok, true);
    const verifiedContactStatus = (await verifiedContactResponse.json()).result;
    assert.equal(verifiedContactStatus.accountStatus, 'active');
    assert.equal(verifiedContactStatus.contactVerificationStatus, 'verified');
    assert.equal(verifiedContactStatus.identityStatus, 'in_progress');
    assert.equal(verifiedContactStatus.operationalApprovalStatus, 'approved');
    const verifiedContactProfile = await db.collection('users').doc(runnerUid).get();
    assert.equal(verifiedContactProfile.get('contactVerificationStatus'), 'verified');
    const audit = await db.collection('runner_application_reviews')
      .where('runnerUid', '==', runnerUid)
      .get();
    assert.equal(audit.size, 1);
    assert.equal(audit.docs[0].get('actorUid'), adminUid);

    const testRunnerResponse = await callFunction('createEmulatorTestRunner', auth.idToken, {
      fullName: 'Emulator Runner',
      cityHub: 'Lilongwe',
      phoneNumber: '+265 888 123 456',
      transport: 'Bicycle',
    });
    assert.equal(testRunnerResponse.ok, true, 'Synthetic test runners should be emulator-only and usable locally.');
    const testRunnerResult = (await testRunnerResponse.json()).result;
    testRunnerUid = testRunnerResult.profile.uid;
    const testRunner = await db.collection('users').doc(testRunnerUid).get();
    assert.equal(testRunner.get('syntheticEmulatorProfile'), true);
    assert.equal(testRunner.get('identityVerificationStatus'), 'approved');
    assert.equal(testRunner.get('contactVerificationStatus'), 'verified');
    assert.equal(testRunner.get('operationalApprovalStatus'), 'approved');
  } finally {
    if (testRunnerUid) await db.collection('users').doc(testRunnerUid).delete();
    if (runnerUid) {
      await db.collection('runner_applications').doc(runnerUid).delete();
      await db.collection('runner_verifications').doc(runnerUid).delete();
      await db.collection('users').doc(runnerUid).delete();
      await adminAuth.deleteUser(runnerUid);
    }
    if (adminUid) {
      await db.collection('users').doc(adminUid).delete();
      await adminAuth.deleteUser(adminUid);
    }
    const auditDocs = await db.collection('runner_application_reviews')
      .where('runnerUid', '==', runnerUid)
      .get();
    await Promise.all(auditDocs.docs.map((doc) => doc.ref.delete()));
    await app.delete();
  }
});
