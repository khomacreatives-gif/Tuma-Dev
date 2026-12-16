import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertFails,
} from '@firebase/rules-unit-testing';
import * as fs from 'fs';
import * as path from 'path';

let testEnv: RulesTestEnvironment;

const PROJECT_ID = 'demo-tumaapp';
const firestoreEmulator = new URL(
  `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8088'}`
);

beforeAll(async () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: firestoreEmulator.hostname,
      port: Number(firestoreEmulator.port),
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

describe('TUMA Task Submission Idempotency Rules (/taskSubmissionIdempotency/{key})', () => {
  const sampleKey = '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab317';
  const customerUid = 'idem_customer_1';
  const runnerUid = 'idem_runner_1';
  const adminUid = 'idem_admin_1';

  async function seedIdempotencyAndUsers() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('users').doc(customerUid).set({
        uid: customerUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Customer One',
      });
      await db.collection('users').doc(runnerUid).set({
        uid: runnerUid,
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        fullName: 'Runner One',
      });
      await db.collection('users').doc(adminUid).set({
        uid: adminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Admin',
      });
      await db.collection('taskSubmissionIdempotency').doc(sampleKey).set({
        customerUid,
        payloadFingerprint: 'abc123fingerprint',
        taskId: 'TUMA-LI-1234-ABCD',
        referenceCode: 'TUMA-1234',
      });
    });
  }

  it('denies unauthenticated clients from reading, listing, creating, updating, or deleting idempotency records', async () => {
    await seedIdempotencyAndUsers();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(unauthDb.collection('taskSubmissionIdempotency').doc(sampleKey).get());
    await assertFails(unauthDb.collection('taskSubmissionIdempotency').get());
    await assertFails(
      unauthDb.collection('taskSubmissionIdempotency').doc('new-key').set({
        customerUid,
        payloadFingerprint: 'tamper',
      })
    );
    await assertFails(
      unauthDb.collection('taskSubmissionIdempotency').doc(sampleKey).update({
        taskId: 'TUMA-TAMPER',
      })
    );
    await assertFails(unauthDb.collection('taskSubmissionIdempotency').doc(sampleKey).delete());
  });

  it('denies authenticated verified customers, runners, and admins from reading, creating, updating, or deleting idempotency records', async () => {
    await seedIdempotencyAndUsers();

    const contexts = [
      testEnv.authenticatedContext(customerUid, { email_verified: true }),
      testEnv.authenticatedContext(runnerUid, { email_verified: true }),
      testEnv.authenticatedContext(adminUid, { email_verified: true }),
    ];

    for (const ctx of contexts) {
      const db = ctx.firestore();
      await assertFails(db.collection('taskSubmissionIdempotency').doc(sampleKey).get());
      await assertFails(db.collection('taskSubmissionIdempotency').get());
      await assertFails(
        db.collection('taskSubmissionIdempotency').doc('client-created-key').set({
          customerUid,
          payloadFingerprint: 'client-fp',
          taskId: 'TUMA-LI-9999-XXXX',
          referenceCode: 'TUMA-9999',
        })
      );
      await assertFails(
        db.collection('taskSubmissionIdempotency').doc(sampleKey).update({
          payloadFingerprint: 'tampered',
        })
      );
      await assertFails(db.collection('taskSubmissionIdempotency').doc(sampleKey).delete());
    }
  });
});
