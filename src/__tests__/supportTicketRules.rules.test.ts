import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
} from 'firebase/firestore';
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

describe('TUMA Support Tickets & Financial Admin Security Rules', () => {
  const finAdminUid = 'fin_admin_uid';
  const inactiveFinAdminUid = 'inactive_fin_uid';
  const adminUid = 'admin_uid';
  const opsAdminUid = 'ops_admin_uid';
  const superAdminUid = 'super_admin_uid';
  const custUid = 'cust_1';
  const otherCustUid = 'cust_2';

  const finTicketId = 'ticket_fin_1';
  const genTicketId = 'ticket_gen_1';
  const opTicketId = 'ticket_op_1';
  const runnerTicketId = 'ticket_runner_1';

  async function seedTestData() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      // Seed users
      await db.collection('users').doc(finAdminUid).set({
        uid: finAdminUid,
        email: 'fin@tumamw.com',
        role: 'financial_admin',
        accountStatus: 'active',
      });
      await db.collection('users').doc(inactiveFinAdminUid).set({
        uid: inactiveFinAdminUid,
        email: 'inactivefin@tumamw.com',
        role: 'financial_admin',
        accountStatus: 'disabled',
      });
      await db.collection('users').doc(adminUid).set({
        uid: adminUid,
        email: 'admin@tumamw.com',
        role: 'admin',
        accountStatus: 'active',
      });
      await db.collection('users').doc(opsAdminUid).set({
        uid: opsAdminUid,
        email: 'ops@tumamw.com',
        role: 'operations_admin',
        accountStatus: 'active',
      });
      await db.collection('users').doc(superAdminUid).set({
        uid: superAdminUid,
        email: 'super@tumamw.com',
        role: 'super_admin',
        accountStatus: 'active',
      });
      await db.collection('users').doc(custUid).set({
        uid: custUid,
        email: 'cust1@example.com',
        role: 'customer',
        accountStatus: 'active',
      });

      // Seed tickets with categories
      await db.collection('support_tickets').doc(finTicketId).set({
        id: finTicketId,
        createdBy: custUid,
        category: 'financial',
        chatHistory: 'Payment refund issue',
        status: 'pending_admin_review',
      });
      await db.collection('support_tickets').doc(genTicketId).set({
        id: genTicketId,
        createdBy: custUid,
        category: 'general',
        chatHistory: 'General help query',
        status: 'pending_admin_review',
      });
      await db.collection('support_tickets').doc(opTicketId).set({
        id: opTicketId,
        createdBy: custUid,
        category: 'operational',
        chatHistory: 'Task delivery dispute',
        status: 'pending_admin_review',
      });
      await db.collection('support_tickets').doc(runnerTicketId).set({
        id: runnerTicketId,
        createdBy: custUid,
        category: 'runner',
        chatHistory: 'Runner onboarding help',
        status: 'pending_admin_review',
      });
    });
  }

  it('1. Active financial_admin can read a financial ticket', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(finAdminUid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'support_tickets', finTicketId)));
  });

  it('2. Active financial_admin cannot read a general ticket', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(finAdminUid, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', genTicketId)));
  });

  it('3. Active financial_admin cannot read an operational ticket', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(finAdminUid, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', opTicketId)));
  });

  it('4. Active financial_admin cannot read a runner ticket', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(finAdminUid, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', runnerTicketId)));
  });

  it('5. Inactive financial_admin cannot read financial tickets', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(inactiveFinAdminUid, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', finTicketId)));
  });

  it('6. Unauthenticated users cannot read financial tickets', async () => {
    await seedTestData();
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', finTicketId)));
  });

  it('7. Existing authorized customers can still read their own tickets', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(custUid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'support_tickets', genTicketId)));
  });

  it('8. Customers cannot read other customers tickets', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(otherCustUid, { email_verified: true }).firestore();
    await assertFails(getDoc(doc(db, 'support_tickets', genTicketId)));
  });

  it('9. Existing admin can still access authorized support tickets', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(adminUid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'support_tickets', genTicketId)));
    await assertSucceeds(getDoc(doc(db, 'support_tickets', finTicketId)));
  });

  it('10. Existing operations_admin can still access authorized support tickets', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'support_tickets', opTicketId)));
  });

  it('11. Existing super_admin retains access to all support categories', async () => {
    await seedTestData();
    const db = testEnv.authenticatedContext(superAdminUid, { email_verified: true }).firestore();
    await assertSucceeds(getDoc(doc(db, 'support_tickets', finTicketId)));
    await assertSucceeds(getDoc(doc(db, 'support_tickets', genTicketId)));
    await assertSucceeds(getDoc(doc(db, 'support_tickets', opTicketId)));
    await assertSucceeds(getDoc(doc(db, 'support_tickets', runnerTicketId)));
  });
});
