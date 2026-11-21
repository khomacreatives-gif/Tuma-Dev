const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const PROJECT_ID = 'demo-tumaapp';
const AUTH_EMULATOR = 'http://127.0.0.1:9099';
const FUNCTIONS_EMULATOR = `http://127.0.0.1:5001/${PROJECT_ID}/us-central1`;
const TEST_PASSWORD = 'Local-emulator-only-password-123!';

function decodeJwtPayload(idToken) {
  const parts = String(idToken || '').split('.');
  assert.equal(parts.length, 3, 'ID token should be a valid JWT.');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

test('authenticated runner applications persist safely in the Firebase Emulators', async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  const app = initializeApp({ projectId: PROJECT_ID }, 'runner-application-emulator-test');
  const db = getFirestore(app);
  const adminAuth = getAuth(app);
  const email = `runner-${crypto.randomUUID()}@example.test`;
  let userId;

  try {
    const signUpResponse = await fetch(
      `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=emulator-api-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password: TEST_PASSWORD,
          returnSecureToken: true,
        }),
      }
    );
    assert.equal(signUpResponse.ok, true, 'Auth Emulator should create the test account.');
    const unverifiedAuth = await signUpResponse.json();
    userId = unverifiedAuth.localId;

    await db.collection('users').doc(userId).set({
      uid: userId,
      role: 'runner',
      accountStatus: 'pending',
      fullName: 'Tadala Phiri',
      email,
    });

    const applicationRequest = {
      fullName: 'Tadala Phiri',
      phone: '+265 888 123 456',
      email,
      city: 'Lilongwe',
      homeArea: 'Area 10',
      preferredLanguage: 'Both',
      selectedTaskTypes: ['Shopping & Groceries'],
      transportMethod: 'Motorbike',
      availability: 'Flexible',
      experienceMotivation: 'Local delivery experience.',
      confirmedAccurate: true,
      understandsNoGuarantee: true,
      identityVerificationConsent: true,
      nationalIdNumber: 'must-not-be-persisted',
      dateOfBirth: '1990-01-01',
      emergencyContactPhone: '+265 999 123 456',
    };

    const submitWithToken = (idToken) => fetch(`${FUNCTIONS_EMULATOR}/submitRunnerApplication`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ data: applicationRequest }),
    });

    const unverifiedResponse = await submitWithToken(unverifiedAuth.idToken);
    assert.equal(unverifiedResponse.ok, false, 'Unverified runner token must be rejected by submitRunnerApplication.');

    await adminAuth.updateUser(userId, { emailVerified: true });
    const signInResponse = await fetch(
      `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-api-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password: TEST_PASSWORD,
          returnSecureToken: true,
        }),
      }
    );
    assert.equal(signInResponse.ok, true, 'Auth Emulator should sign in the verified test account.');
    const verifiedAuth = await signInResponse.json();
    const verifiedClaims = decodeJwtPayload(verifiedAuth.idToken);
    assert.equal(verifiedClaims.email_verified, true, 'Refreshed token must carry email_verified: true.');

    const firstResponse = await submitWithToken(verifiedAuth.idToken);
    assert.equal(firstResponse.ok, true, 'Functions Emulator should accept the verified runner application.');
    const firstResult = (await firstResponse.json()).result;
    assert.equal(firstResult.status, 'pending_review');

    const storedApplication = await db.collection('runner_applications').doc(userId).get();
    assert.equal(storedApplication.exists, true);
    assert.equal(storedApplication.get('runnerUid'), userId);
    assert.equal(storedApplication.get('status'), 'pending_review');
    assert.equal(storedApplication.get('identityVerificationConsent'), true);
    assert.equal(storedApplication.get('nationalIdNumber'), undefined);
    assert.equal(storedApplication.get('dateOfBirth'), undefined);
    assert.equal(storedApplication.get('emergencyContactPhone'), undefined);

    const secondResponse = await submitWithToken(verifiedAuth.idToken);
    assert.equal(secondResponse.ok, true);
    const secondResult = (await secondResponse.json()).result;
    assert.equal(secondResult.applicationId, firstResult.applicationId);
  } finally {
    if (userId) {
      await db.collection('runner_applications').doc(userId).delete();
      await db.collection('users').doc(userId).delete();
      await adminAuth.deleteUser(userId).catch(() => undefined);
    }
    await app.delete();
  }
});
