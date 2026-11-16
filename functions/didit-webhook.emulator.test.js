const crypto = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { canonicalizeDiditPayload } = require('./didit-webhook');

const PROJECT_ID = 'demo-tumaapp';
const AUTH_EMULATOR = 'http://127.0.0.1:9099';
const FUNCTIONS_EMULATOR = `http://127.0.0.1:5001/${PROJECT_ID}/us-central1`;
const TEST_WEBHOOK_SECRET = 'local-synthetic-webhook-secret';
const WORKFLOW_ID = '35a0f030-cb78-49ef-8bf9-606851a8aff1';

function signPayload(payload, timestamp) {
  return crypto.createHmac('sha256', TEST_WEBHOOK_SECRET)
    .update(canonicalizeDiditPayload(payload), 'utf8')
    .digest('hex');
}

test('signed Didit status webhooks update only the linked verification and deduplicate events', async () => {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
  const app = initializeApp({ projectId: PROJECT_ID }, 'didit-webhook-emulator-test');
  const db = getFirestore(app);
  const email = `runner-${crypto.randomUUID()}@example.test`;
  let userId;
  const sessionId = '80f51672-24dc-44b2-94f8-a9af68a567a5';
  const eventId = 'fa276d97-3045-4855-bcf9-dd4328b9b8cb';

  try {
    const signUpResponse = await fetch(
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
    assert.equal(signUpResponse.ok, true);
    const auth = await signUpResponse.json();
    userId = auth.localId;

    await db.collection('users').doc(userId).set({
      uid: userId,
      role: 'runner',
      accountStatus: 'pending',
      contactVerificationStatus: 'pending',
      identityVerificationStatus: 'not_started',
      operationalApprovalStatus: 'pending',
      fullName: 'Tadala Phiri',
    });
    await db.collection('runner_applications').doc(userId).set({
      runnerUid: userId,
      status: 'pending_review',
      identityVerificationConsent: true,
    });
    await db.collection('runner_verifications').doc(userId).set({
      runnerUid: userId,
      provider: 'didit',
      workflowId: WORKFLOW_ID,
      sessionId,
      providerStatus: 'In Progress',
      identityStatus: 'in_progress',
    });

    const timestamp = Math.floor(Date.now() / 1000);
    const payload = {
      event_id: eventId,
      session_id: sessionId,
      status: 'Approved',
      webhook_type: 'status.updated',
      timestamp,
      created_at: timestamp,
      environment: 'sandbox',
      workflow_id: WORKFLOW_ID,
      vendor_data: userId,
      decision: { national_id_number: 'must-not-be-persisted' },
    };
    const request = () => fetch(`${FUNCTIONS_EMULATOR}/diditWebhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Timestamp': String(timestamp),
        'X-Signature-V2': signPayload(payload, timestamp),
      },
      body: JSON.stringify(payload),
    });

    const firstResponse = await request();
    assert.equal(firstResponse.status, 200);
    assert.equal((await firstResponse.json()).success, true);

    const verification = await db.collection('runner_verifications').doc(userId).get();
    assert.equal(verification.get('providerStatus'), 'Approved');
    assert.equal(verification.get('identityStatus'), 'approved');
    const runnerProfile = await db.collection('users').doc(userId).get();
    assert.equal(runnerProfile.get('identityVerificationStatus'), 'approved');
    assert.equal(runnerProfile.get('contactVerificationStatus'), 'pending');
    assert.equal(runnerProfile.get('operationalApprovalStatus'), 'pending');
    assert.equal(runnerProfile.get('accountStatus'), 'pending');

    const event = await db.collection('didit_webhook_events').doc(eventId).get();
    assert.equal(event.exists, true);
    assert.equal(event.get('providerStatus'), 'Approved');
    assert.equal(event.get('decision'), undefined);

    const duplicateResponse = await request();
    assert.equal(duplicateResponse.status, 200);
    assert.equal((await duplicateResponse.json()).duplicate, true);

    const staleEventId = 'bc3e2732-3bc1-4d64-9a7a-f211db7f9945';
    const stalePayload = {
      ...payload,
      event_id: staleEventId,
      status: 'In Progress',
      created_at: timestamp - 1,
    };
    const staleResponse = await fetch(`${FUNCTIONS_EMULATOR}/diditWebhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Timestamp': String(timestamp),
        'X-Signature-V2': signPayload(stalePayload, timestamp),
      },
      body: JSON.stringify(stalePayload),
    });
    assert.equal(staleResponse.status, 200);
    assert.equal((await staleResponse.json()).stale, true);
    const unchangedVerification = await db.collection('runner_verifications').doc(userId).get();
    assert.equal(unchangedVerification.get('providerStatus'), 'Approved');
  } finally {
    if (userId) {
      await db.collection('didit_webhook_events').doc(eventId).delete();
      await db.collection('didit_webhook_events').doc('bc3e2732-3bc1-4d64-9a7a-f211db7f9945').delete();
      await db.collection('runner_verifications').doc(userId).delete();
      await db.collection('runner_applications').doc(userId).delete();
      await db.collection('users').doc(userId).delete();
    }
    await app.delete();
  }
});
