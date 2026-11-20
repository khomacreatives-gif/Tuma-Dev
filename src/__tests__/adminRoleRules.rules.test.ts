import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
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

describe('TUMA Administrator Role & Audit Log Firestore Rules', () => {
  const superAdminUid = 'super_admin_uid_1';
  const inactiveSuperUid = 'super_admin_inactive_uid';
  const opsAdminUid = 'ops_admin_uid_1';
  const adminUid = 'admin_uid_1';
  const customerUid = 'customer_uid_1';
  const runnerUid = 'runner_uid_1';

  async function seedRoles() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('users').doc(superAdminUid).set({
        uid: superAdminUid,
        role: 'super_admin',
        accountStatus: 'active',
        fullName: 'TUMA Super Admin',
      });
      await db.collection('users').doc(inactiveSuperUid).set({
        uid: inactiveSuperUid,
        role: 'super_admin',
        accountStatus: 'disabled',
        fullName: 'Disabled Super Admin',
      });
      await db.collection('users').doc(opsAdminUid).set({
        uid: opsAdminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Lead',
      });
      await db.collection('users').doc(adminUid).set({
        uid: adminUid,
        role: 'admin',
        accountStatus: 'active',
        fullName: 'General Admin',
      });
      await db.collection('users').doc(customerUid).set({
        uid: customerUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Standard Customer',
      });
      await db.collection('users').doc(runnerUid).set({
        uid: runnerUid,
        role: 'runner',
        accountStatus: 'active',
        fullName: 'Active Runner',
      });
      await db.collection('admin_audit_logs').doc('log_1').set({
        id: 'log_1',
        action: 'admin_assigned',
        actorUid: superAdminUid,
        targetUid: opsAdminUid,
        newRole: 'operations_admin',
        createdAt: serverTimestamp(),
      });
    });
  }

  it('prevents any user from self-creating an admin, operations_admin, or super_admin profile', async () => {
    for (const role of ['admin', 'operations_admin', 'super_admin'] as const) {
      const attackerDb = testEnv.authenticatedContext(`attacker_${role}`).firestore();
      await assertFails(
        attackerDb.collection('users').doc(`attacker_${role}`).set({
          uid: `attacker_${role}`,
          role,
          accountStatus: 'active',
          fullName: 'Self Assigned Admin',
        })
      );
    }
  });

  it('prevents customers, runners, ops admins, and even super_admins from mutating role or accountStatus via client SDK', async () => {
    await seedRoles();

    const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
    await assertFails(
      customerDb.collection('users').doc(customerUid).update({ role: 'super_admin' })
    );
    await assertFails(
      customerDb.collection('users').doc(customerUid).update({ accountStatus: 'disabled' })
    );

    const runnerDb = testEnv.authenticatedContext(runnerUid, { email_verified: true }).firestore();
    await assertFails(
      runnerDb.collection('users').doc(runnerUid).update({ role: 'operations_admin' })
    );

    const opsDb = testEnv.authenticatedContext(opsAdminUid).firestore();
    await assertFails(
      opsDb.collection('users').doc(opsAdminUid).update({ role: 'super_admin' })
    );

    // Client-side user doc updates on other users are also denied; admin role changes must run server-side via Admin SDK
    const superDb = testEnv.authenticatedContext(superAdminUid).firestore();
    await assertFails(
      superDb.collection('users').doc(customerUid).update({ role: 'operations_admin' })
    );

    // Non-privileged profile updates by verified owner still succeed
    await assertSucceeds(
      customerDb.collection('users').doc(customerUid).update({ fullName: 'Updated Customer Name' })
    );
  });

  it('allows only active super_admin to read admin_audit_logs and denies all client writes', async () => {
    await seedRoles();

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
    const opsDb = testEnv.authenticatedContext(opsAdminUid).firestore();
    const adminDb = testEnv.authenticatedContext(adminUid).firestore();
    const inactiveSuperDb = testEnv.authenticatedContext(inactiveSuperUid).firestore();
    const activeSuperDb = testEnv.authenticatedContext(superAdminUid).firestore();

    await assertFails(unauthDb.collection('admin_audit_logs').doc('log_1').get());
    await assertFails(customerDb.collection('admin_audit_logs').doc('log_1').get());
    await assertFails(opsDb.collection('admin_audit_logs').doc('log_1').get());
    await assertFails(adminDb.collection('admin_audit_logs').doc('log_1').get());
    await assertFails(inactiveSuperDb.collection('admin_audit_logs').doc('log_1').get());

    await assertSucceeds(activeSuperDb.collection('admin_audit_logs').doc('log_1').get());

    await assertFails(
      activeSuperDb.collection('admin_audit_logs').doc('log_forged').set({
        id: 'log_forged',
        action: 'admin_assigned',
      })
    );
    await assertFails(activeSuperDb.collection('admin_audit_logs').doc('log_1').delete());
  });

  it('denies deactivated/disabled admins from reading other users profiles', async () => {
    await seedRoles();

    const inactiveSuperDb = testEnv.authenticatedContext(inactiveSuperUid).firestore();
    await assertFails(inactiveSuperDb.collection('users').doc(customerUid).get());

    const activeSuperDb = testEnv.authenticatedContext(superAdminUid).firestore();
    await assertSucceeds(activeSuperDb.collection('users').doc(customerUid).get());
  });
});
