import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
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
      rules: rules,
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

describe('TUMA Clarification Audit Security Rules & Migration', () => {
  const taskId = 'task_test_123';
  const customerId = 'customer_uid_456';
  const runnerId = 'runner_uid_789';
  const adminId = 'admin_uid_001';
  const otherUserId = 'other_user_uid_999';

  // Seed helper for initial test data
  async function seedTestData() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      
      // Seed users
      await db.collection('users').doc(adminId).set({
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Admin',
      });

      await db.collection('users').doc(customerId).set({
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Test Customer',
      });

      await db.collection('users').doc(runnerId).set({
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        fullName: 'Test Runner',
      });

      await db.collection('users').doc(otherUserId).set({
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Other User',
      });

      // Seed task
      await db.collection('tasks').doc(taskId).set({
        id: taskId,
        referenceCode: 'TUMA-1234',
        customerId: customerId,
        assignedRunnerId: runnerId,
        category: 'errand',
        cityHub: 'Lilongwe',
        estimatedFareMWK: 2500,
        status: 'heading_to_pickup',
        clarificationStatus: 'pending',
        clarification: {
          id: 'clar_1',
          taskId: taskId,
          category: 'item_specification',
          categoryLabel: 'Item Details',
          runnerNote: 'Which exact brand?',
          requestedAt: new Date().toISOString(),
          status: 'pending',
        },
      });
    });
  }

  it('1. Unauthenticated users cannot read or create clarification audits', async () => {
    await seedTestData();
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const auditRef = unauthDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');

    await assertFails(auditRef.get());
    await assertFails(
      auditRef.set({
        id: 'audit_1',
        taskId: taskId,
        action: 'ops_dismissal',
        actorUid: 'anon',
        actorName: 'Anonymous',
        actorRole: 'admin',
        channel: 'phone_call',
        notes: 'Dismissed clarifying question via phone call.',
        createdAt: serverTimestamp(),
      })
    );
  });

  it('2. Unauthorized regular users (non-customer, non-assigned runner) cannot read clarification audits', async () => {
    await seedTestData();
    const otherUserDb = testEnv.authenticatedContext(otherUserId, { email_verified: true }).firestore();
    const auditRef = otherUserDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');

    await assertFails(auditRef.get());
  });

  it('3. Task customer and assigned runner can read clarification audits', async () => {
    await seedTestData();
    // Seed an audit first
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1').set({
        id: 'audit_1',
        taskId: taskId,
        action: 'ops_dismissal',
        actorUid: adminId,
        actorName: 'Ops Admin',
        actorRole: 'operations_admin',
        channel: 'phone_call',
        notes: 'Dismissed clarifying question via phone call.',
        createdAt: serverTimestamp(),
      });
    });

    const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
    const runnerDb = testEnv.authenticatedContext(runnerId, { email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext(adminId).firestore();

    const auditRef = customerDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');
    await assertSucceeds(auditRef.get());

    const runnerAuditRef = runnerDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');
    await assertSucceeds(runnerAuditRef.get());

    const adminAuditRef = adminDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');
    await assertSucceeds(adminAuditRef.get());
  });

  it('4. Non-admin users cannot create clarification audits', async () => {
    await seedTestData();
    const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
    const auditRef = customerDb.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1');

    await assertFails(
      customerDb.runTransaction(async (transaction) => {
        transaction.set(auditRef, {
          id: 'audit_1',
          taskId: taskId,
          action: 'ops_dismissal',
          actorUid: customerId,
          actorName: 'Test Customer',
          actorRole: 'customer',
          channel: 'phone_call',
          notes: 'Customer trying to audit',
          createdAt: serverTimestamp(),
        });
      })
    );
  });

  it('5. Admin can create valid ops_dismissal audit with correct parent task transition', async () => {
    await seedTestData();
    const adminDb = testEnv.authenticatedContext(adminId).firestore();
    const taskRef = adminDb.collection('tasks').doc(taskId);
    const auditRef = taskRef.collection('clarification_audits').doc('audit_1');

    await assertSucceeds(
      adminDb.runTransaction(async (transaction) => {
        transaction.update(taskRef, {
          status: 'heading_to_pickup',
          clarificationStatus: 'resolved',
          clarification: {
            id: 'clar_1',
            taskId: taskId,
            category: 'item_specification',
            categoryLabel: 'Item Details',
            runnerNote: 'Which exact brand?',
            requestedAt: new Date().toISOString(),
            status: 'resolved',
            customerResponse: 'Dismissed by ops',
            customerRespondedAt: new Date().toISOString(),
            customerResponseChoice: 'dismissed',
          },
          updatedAt: new Date().toISOString(),
        });

        transaction.set(auditRef, {
          id: 'audit_1',
          taskId: taskId,
          action: 'ops_dismissal',
          actorUid: adminId,
          actorName: 'Ops Admin',
          actorRole: 'operations_admin',
          channel: 'phone_call',
          notes: 'Dismissed clarification after speaking with customer.',
          createdAt: serverTimestamp(),
        });
      })
    );
  });

  it('6. Admin can create valid ops_resolution audit with matching answer and parent task transition', async () => {
    await seedTestData();
    const adminDb = testEnv.authenticatedContext(adminId).firestore();
    const taskRef = adminDb.collection('tasks').doc(taskId);
    const auditRef = taskRef.collection('clarification_audits').doc('audit_2');
    const answerText = 'Gold Crown flour 2kg';

    await assertSucceeds(
      adminDb.runTransaction(async (transaction) => {
        transaction.update(taskRef, {
          status: 'heading_to_pickup',
          clarificationStatus: 'resolved',
          clarification: {
            id: 'clar_1',
            taskId: taskId,
            category: 'item_specification',
            categoryLabel: 'Item Details',
            runnerNote: 'Which exact brand?',
            requestedAt: new Date().toISOString(),
            status: 'resolved',
            customerResponse: answerText,
            customerRespondedAt: new Date().toISOString(),
            customerResponseChoice: 'resolved_by_ops',
          },
          updatedAt: new Date().toISOString(),
        });

        transaction.set(auditRef, {
          id: 'audit_2',
          taskId: taskId,
          action: 'ops_resolution',
          actorUid: adminId,
          actorName: 'Ops Admin',
          actorRole: 'operations_admin',
          channel: 'whatsapp',
          notes: 'Resolved via WhatsApp with customer.',
          answer: answerText,
          createdAt: serverTimestamp(),
        });
      })
    );
  });

  it('7. Admin ops_resolution audit fails if answer does not match parent task clarification customerResponse', async () => {
    await seedTestData();
    const adminDb = testEnv.authenticatedContext(adminId).firestore();
    const taskRef = adminDb.collection('tasks').doc(taskId);
    const auditRef = taskRef.collection('clarification_audits').doc('audit_3');

    await assertFails(
      adminDb.runTransaction(async (transaction) => {
        transaction.update(taskRef, {
          status: 'heading_to_pickup',
          clarificationStatus: 'resolved',
          clarification: {
            id: 'clar_1',
            taskId: taskId,
            category: 'item_specification',
            categoryLabel: 'Item Details',
            runnerNote: 'Which exact brand?',
            requestedAt: new Date().toISOString(),
            status: 'resolved',
            customerResponse: 'Different answer',
            customerRespondedAt: new Date().toISOString(),
          },
          updatedAt: new Date().toISOString(),
        });

        transaction.set(auditRef, {
          id: 'audit_3',
          taskId: taskId,
          action: 'ops_resolution',
          actorUid: adminId,
          actorName: 'Ops Admin',
          actorRole: 'operations_admin',
          channel: 'phone_call',
          notes: 'Resolved with notes length valid.',
          answer: 'Mismatch answer',
          createdAt: serverTimestamp(),
        });
      })
    );
  });

  it('8. Clarification audit documents are strictly immutable (update and delete denied)', async () => {
    await seedTestData();
    const adminDb = testEnv.authenticatedContext(adminId).firestore();
    const taskRef = adminDb.collection('tasks').doc(taskId);
    const auditRef = taskRef.collection('clarification_audits').doc('audit_1');

    // Seed audit first
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('tasks').doc(taskId).collection('clarification_audits').doc('audit_1').set({
        id: 'audit_1',
        taskId: taskId,
        action: 'ops_dismissal',
        actorUid: adminId,
        actorName: 'Ops Admin',
        actorRole: 'operations_admin',
        channel: 'phone_call',
        notes: 'Initial audit note.',
        createdAt: serverTimestamp(),
      });
    });

    await assertFails(
      auditRef.update({
        notes: 'Attempted modification',
      })
    );

    await assertFails(auditRef.delete());
  });

  it('9. Runner self-registration cannot create an active or approved profile', async () => {
    const runnerDb = testEnv.authenticatedContext('new_runner').firestore();
    const runnerRef = runnerDb.collection('users').doc('new_runner');

    await assertFails(runnerRef.set({
      uid: 'new_runner',
      role: 'runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
      fullName: 'New Runner',
    }));

    await assertSucceeds(runnerRef.set({
      uid: 'new_runner',
      role: 'runner',
      accountStatus: 'pending',
      contactVerificationStatus: 'pending',
      identityVerificationStatus: 'not_started',
      operationalApprovalStatus: 'pending',
      fullName: 'New Runner',
    }));
    await assertFails(runnerRef.update({
      operationalApprovalStatus: 'approved',
    }));
    await assertFails(runnerRef.update({
      identityVerificationStatus: 'approved',
    }));
    await assertFails(runnerRef.update({
      contactVerificationStatus: 'verified',
    }));
  });

  it('10. Didit approval alone cannot authorize a task claim', async () => {
    const runnerDb = testEnv.authenticatedContext(runnerId, { email_verified: true }).firestore();
    const taskRef = runnerDb.collection('tasks').doc('claim_test');
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('users').doc(runnerId).set({
        uid: runnerId,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'pending',
      });
      await db.collection('tasks').doc('claim_test').set({
        id: 'claim_test',
        referenceCode: 'TUMA-CLAIM-TEST',
        customerId,
        createdAt: new Date().toISOString(),
        category: 'errand',
        cityHub: 'Lilongwe',
        pickup: 'Area 10',
        destination: 'Area 3',
        estimatedFareMWK: 2500,
        fareBreakdown: {},
        hasItemBudget: false,
        status: 'request_received',
        assignedRunnerId: null,
        paymentPreference: 'mobile_money',
        paymentStatus: 'verified',
        timeline: [],
      });
    });

    const claim = {
      assignedRunnerId: runnerId,
      assignedRunnerName: 'Test Runner',
      assignedRunnerPhone: null,
      assignedRunnerTransport: 'Bicycle',
      status: 'runner_assigned',
      statusLabel: 'Runner assigned',
      timeline: [],
    };
    await assertFails(taskRef.update(claim));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().collection('users').doc(runnerId).update({
        operationalApprovalStatus: 'approved',
      });
    });
    await assertSucceeds(taskRef.update(claim));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().collection('users').doc(runnerId).update({
        identityVerificationStatus: 'in_progress',
      });
      await context.firestore().collection('tasks').doc('claim_test').update({
        assignedRunnerId: null,
        status: 'request_received',
      });
    });
    await assertFails(taskRef.update(claim));
  });

  it('11. Approved eligible runner claim succeeds while all ineligible runner and customer claims are denied', async () => {
    const claimTaskId = 'claim_eligibility_test';
    const blantyreRunnerId = 'runner_blantyre_1';
    const claimPayloadFor = (uid: string) => ({
      assignedRunnerId: uid,
      assignedRunnerName: 'Runner Candidate',
      assignedRunnerPhone: null,
      assignedRunnerTransport: 'Motorbike (Kabaza)',
      status: 'runner_assigned',
      statusLabel: 'Runner assigned',
      timeline: [],
    });

    const resetClaimTask = async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('tasks').doc(claimTaskId).set({
          id: claimTaskId,
          referenceCode: 'TUMA-CLAIM-ELIG',
          customerId,
          createdAt: new Date().toISOString(),
          category: 'errand',
          cityHub: 'Lilongwe',
          pickup: 'Area 10',
          destination: 'Area 3',
          estimatedFareMWK: 2500,
          fareBreakdown: {},
          hasItemBudget: false,
          status: 'request_received',
          assignedRunnerId: null,
          paymentPreference: 'mobile_money',
          paymentStatus: 'verified',
          timeline: [],
        });
      });
    };

    const seedRunner = async (uid: string, overrides: Record<string, unknown> = {}) => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('users').doc(uid).set({
          uid,
          role: 'runner',
          cityHub: 'Lilongwe',
          accountStatus: 'active',
          contactVerificationStatus: 'verified',
          identityVerificationStatus: 'approved',
          operationalApprovalStatus: 'approved',
          activeTaskId: null,
          availability: 'available',
          ...overrides,
        });
      });
    };

    await resetClaimTask();

    // Customer cannot claim own or any task as runner
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().collection('users').doc(customerId).set({
        uid: customerId,
        role: 'customer',
        accountStatus: 'active',
      });
    });
    const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
    await assertFails(customerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(customerId)));

    // Mismatched cityHub runner denied
    await seedRunner(blantyreRunnerId, { cityHub: 'Blantyre' });
    const blantyreDb = testEnv.authenticatedContext(blantyreRunnerId, { email_verified: true }).firestore();
    await assertFails(blantyreDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(blantyreRunnerId)));

    // Pending contact verification denied
    await seedRunner(runnerId, { contactVerificationStatus: 'pending' });
    const runnerDb = testEnv.authenticatedContext(runnerId, { email_verified: true }).firestore();
    await assertFails(runnerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(runnerId)));

    // Suspended account denied
    await seedRunner(runnerId, { accountStatus: 'suspended' });
    await assertFails(runnerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(runnerId)));

    // Busy / offline availability denied
    await seedRunner(runnerId, { availability: 'offline' });
    await assertFails(runnerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(runnerId)));

    // Runner already holding an active task denied
    await seedRunner(runnerId, { activeTaskId: 'existing-active-task' });
    await assertFails(runnerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(runnerId)));

    // Fully approved, active, available runner in matching city with no active task succeeds
    await seedRunner(runnerId);
    await assertSucceeds(runnerDb.collection('tasks').doc(claimTaskId).update(claimPayloadFor(runnerId)));
  });

  it('denies unauthenticated task claiming and preserves task state unchanged', async () => {
    const claimTaskId = 'unauth_claim_test';
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().collection('tasks').doc(claimTaskId).set({
        id: claimTaskId,
        referenceCode: 'TUMA-UNAUTH-CLAIM',
        customerId,
        createdAt: new Date().toISOString(),
        category: 'errand',
        cityHub: 'Lilongwe',
        pickup: 'Area 10',
        destination: 'Area 3',
        estimatedFareMWK: 2500,
        fareBreakdown: {},
        hasItemBudget: false,
        status: 'request_received',
        assignedRunnerId: null,
        timeline: [],
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const taskRef = unauthDb.collection('tasks').doc(claimTaskId);

    const claimPayload = {
      assignedRunnerId: 'some_runner_uid',
      assignedRunnerName: 'Attacker Runner',
      status: 'runner_assigned',
      statusLabel: 'Runner assigned',
      timeline: [],
    };

    await assertFails(taskRef.update(claimPayload));

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const snap = await context.firestore().collection('tasks').doc(claimTaskId).get();
      const data = snap.data();
      expect(data?.status).toBe('request_received');
      expect(data?.assignedRunnerId).toBeNull();
    });
  });
});
