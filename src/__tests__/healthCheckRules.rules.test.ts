import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertFails,
} from '@firebase/rules-unit-testing';
import { serverTimestamp } from 'firebase/firestore';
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

describe('TUMA Health-Check Collection Lockdown (/_health_check/{checkId})', () => {
  const probeDocId = 'health_probe_1';
  const customerUid = 'hc_customer_1';
  const runnerUid = 'hc_runner_1';
  const disabledAdminUid = 'hc_disabled_admin_1';
  const activeAdminUid = 'hc_active_admin_1';

  async function seedHealthCheckAndUsers() {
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
      await db.collection('users').doc(disabledAdminUid).set({
        uid: disabledAdminUid,
        role: 'operations_admin',
        accountStatus: 'disabled',
        fullName: 'Disabled Admin',
      });
      await db.collection('users').doc(activeAdminUid).set({
        uid: activeAdminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Active Ops Admin',
      });
      await db.collection('_health_check').doc(probeDocId).set({
        testId: probeDocId,
        status: 'healthy',
        initiatedBy: 'server_admin_health_check',
        serverCreatedAt: serverTimestamp(),
      });
    });
  }

  it('denies unauthenticated users from reading, listing, creating, updating, or deleting _health_check documents', async () => {
    await seedHealthCheckAndUsers();
    const unauthDb = testEnv.unauthenticatedContext().firestore();

    await assertFails(unauthDb.collection('_health_check').doc(probeDocId).get());
    await assertFails(unauthDb.collection('_health_check').get());
    await assertFails(
      unauthDb.collection('_health_check').doc('unauth_write').set({
        testId: 'unauth_write',
        status: 'tampered',
      })
    );
    await assertFails(
      unauthDb.collection('_health_check').doc(probeDocId).update({
        status: 'tampered',
      })
    );
    await assertFails(unauthDb.collection('_health_check').doc(probeDocId).delete());
  });

  it('denies authenticated customers, runners, disabled admins, and client SDK sessions from reading, creating, updating, or deleting _health_check documents', async () => {
    await seedHealthCheckAndUsers();

    for (const uid of [customerUid, runnerUid, disabledAdminUid, activeAdminUid]) {
      const clientDb = testEnv.authenticatedContext(uid).firestore();

      await assertFails(clientDb.collection('_health_check').doc(probeDocId).get());
      await assertFails(clientDb.collection('_health_check').get());
      await assertFails(
        clientDb.collection('_health_check').doc(`client_write_${uid}`).set({
          testId: `client_write_${uid}`,
          status: 'healthy',
        })
      );
      await assertFails(
        clientDb.collection('_health_check').doc(probeDocId).update({
          status: 'modified_by_client',
        })
      );
      await assertFails(clientDb.collection('_health_check').doc(probeDocId).delete());
    }
  });
});
