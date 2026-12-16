import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import * as fs from 'fs';
import * as path from 'path';

let testEnv: RulesTestEnvironment;

const PROJECT_ID = 'demo-tumaapp';
const firestoreEmulator = new URL(
  `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8088'}`
);

// Clean denial assertion helper that ensures failures are standard permission denials
// and not masked by expression-limit exhaustion
async function assertCleanSecurityDenial(promise: Promise<unknown>) {
  let error: unknown;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }

  expect(error).toBeDefined();
  expect((error as { code?: string }).code).toBe('permission-denied');
  expect(String((error as { message?: string }).message ?? ''))
    .not.toContain('maximum of 1000 expressions');
}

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

describe('TUMA Runner & Operations Task Authorization Rules', () => {
  const taskId = 'task_auth_test_100';
  const customerId = 'customer_auth_100';
  const runner1Id = 'runner_auth_lilongwe_1';
  const runner2Id = 'runner_auth_lilongwe_2';
  const runnerBlantyreId = 'runner_auth_blantyre_1';
  const opsAdminId = 'ops_admin_auth_1';

  async function seedBaseUsers() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      // Customer
      await db.collection('users').doc(customerId).set({
        uid: customerId,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Customer Test',
      });

      // Runner 1: Approved, active, Lilongwe
      await db.collection('users').doc(runner1Id).set({
        uid: runner1Id,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        activeTaskId: null,
        availability: 'available',
        fullName: 'Runner One',
      });

      // Runner 2: Approved, active, Lilongwe
      await db.collection('users').doc(runner2Id).set({
        uid: runner2Id,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        activeTaskId: null,
        availability: 'available',
        fullName: 'Runner Two',
      });

      // Runner Blantyre: Approved, active, Blantyre
      await db.collection('users').doc(runnerBlantyreId).set({
        uid: runnerBlantyreId,
        role: 'runner',
        cityHub: 'Blantyre',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        activeTaskId: null,
        availability: 'available',
        fullName: 'Blantyre Runner',
      });

      // Operations Admin
      await db.collection('users').doc(opsAdminId).set({
        uid: opsAdminId,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Lead',
      });
    });
  }

  async function seedTask(overrides: Record<string, unknown> = {}) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await db.collection('tasks').doc(taskId).set({
        id: taskId,
        referenceCode: 'TUMA-TEST-100',
        customerId,
        createdAt: '2026-11-22T10:00:00Z',
        category: 'pickup_delivery',
        cityHub: 'Lilongwe',
        pickup: { area: 'Area 10', landmark: 'House 12' },
        destination: { area: 'Area 3', landmark: 'Office 4' },
        estimatedFareMWK: 5000,
        fareBreakdown: { baseFare: 5000 },
        hasItemBudget: false,
        status: 'request_received',
        assignedRunnerId: null,
        paymentPreference: 'mobile_money',
        paymentStatus: 'verified',
        timeline: [],
        ...overrides,
      });
    });
  }

  describe('Runner Permissions', () => {
    beforeEach(async () => {
      await seedBaseUsers();
    });

    it('eligible, operationally approved Runner can claim an unassigned task and persists state', async () => {
      await seedTask();
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const claimPayload = {
        assignedRunnerId: runner1Id,
        assignedRunnerName: 'Runner One',
        assignedRunnerPhone: null,
        assignedRunnerTransport: 'Motorbike',
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      };
      await assertSucceeds(runnerDb.collection('tasks').doc(taskId).update(claimPayload));

      // Verify persisted state
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const snap = await context.firestore().collection('tasks').doc(taskId).get();
        const data = snap.data();
        expect(data?.status).toBe('runner_assigned');
        expect(data?.assignedRunnerId).toBe(runner1Id);
        expect(data?.assignedRunnerName).toBe('Runner One');
      });
    });

    it('Runner who is not operationally approved cannot claim (clean denial)', async () => {
      await seedTask();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('users').doc(runner1Id).update({
          operationalApprovalStatus: 'pending',
        });
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const claimPayload = {
        assignedRunnerId: runner1Id,
        assignedRunnerName: 'Runner One',
        assignedRunnerPhone: null,
        assignedRunnerTransport: 'Motorbike',
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      };
      await assertFails(runnerDb.collection('tasks').doc(taskId).update(claimPayload));
    });

    it('suspended or inactive Runner cannot claim', async () => {
      await seedTask();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('users').doc(runner1Id).update({
          accountStatus: 'suspended',
        });
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const claimPayload = {
        assignedRunnerId: runner1Id,
        assignedRunnerName: 'Runner One',
        assignedRunnerPhone: null,
        assignedRunnerTransport: 'Motorbike',
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      };
      await assertFails(runnerDb.collection('tasks').doc(taskId).update(claimPayload));
    });

    it('offline Runner cannot claim when availability is required', async () => {
      await seedTask();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('users').doc(runner1Id).update({
          availability: 'offline',
        });
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const claimPayload = {
        assignedRunnerId: runner1Id,
        assignedRunnerName: 'Runner One',
        assignedRunnerPhone: null,
        assignedRunnerTransport: 'Motorbike',
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      };
      await assertFails(runnerDb.collection('tasks').doc(taskId).update(claimPayload));
    });

    it('Runner cannot claim a task outside their permitted city', async () => {
      await seedTask({ cityHub: 'Lilongwe' });
      const blantyreDb = testEnv.authenticatedContext(runnerBlantyreId, { email_verified: true }).firestore();
      const claimPayload = {
        assignedRunnerId: runnerBlantyreId,
        assignedRunnerName: 'Blantyre Runner',
        assignedRunnerPhone: null,
        assignedRunnerTransport: 'Motorbike',
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      };
      await assertFails(blantyreDb.collection('tasks').doc(taskId).update(claimPayload));
    });

    it('Runner cannot modify immutable task fields (e.g. estimatedFareMWK or customerId)', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      await assertFails(
        runnerDb.collection('tasks').doc(taskId).update({
          estimatedFareMWK: 10000,
          status: 'heading_to_pickup',
        })
      );
    });

    it('Runner cannot make unauthorized status transitions (skipping heading_to_pickup)', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      // Attempting to jump directly from runner_assigned to completed
      await assertFails(
        runnerDb.collection('tasks').doc(taskId).update({
          status: 'completed',
        })
      );
    });

    it('assigned Runner can still perform each permitted operational progress transition', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const taskRef = runnerDb.collection('tasks').doc(taskId);

      await assertSucceeds(taskRef.update({ status: 'heading_to_pickup' }));
      await assertSucceeds(taskRef.update({ status: 'in_progress' }));
      await assertSucceeds(taskRef.update({ status: 'ready_for_handover' }));
    });

    it('Runner cannot complete directly or forge any server-only handover confirmation fields', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'ready_for_handover',
        handoverStatus: 'awaiting_runner_pin',
        failedPinAttempts: 0,
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const taskRef = runnerDb.collection('tasks').doc(taskId);

      await assertFails(taskRef.update({ status: 'completed' }));
      await assertFails(taskRef.update({ handoverStatus: 'handover_confirmed' }));
      await assertFails(taskRef.update({ securityPinHash: 'forged-pin-hash' }));
      await assertFails(taskRef.update({ completedAt: '2026-11-22T12:00:00Z' }));
      await assertFails(taskRef.update({ handoverEvents: [{ label: 'PIN verified' }] }));
      await assertFails(taskRef.update({ failedPinAttempts: 1 }));

      await testEnv.withSecurityRulesDisabled(async (context) => {
        const task = await context.firestore().collection('tasks').doc(taskId).get();
        expect(task.data()?.status).toBe('ready_for_handover');
        expect(task.data()?.handoverStatus).toBe('awaiting_runner_pin');
      });
    });

    it('customer and unauthenticated clients cannot mark a task completed', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'ready_for_handover',
      });
      const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(customerDb.collection('tasks').doc(taskId).update({ status: 'completed' }));
      await assertFails(unauthDb.collection('tasks').doc(taskId).update({ status: 'completed' }));
    });

    it('customer acknowledgment remains available but cannot forge PIN-confirmed handover status', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'ready_for_handover',
        handoverStatus: 'awaiting_customer_review',
      });
      const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
      const taskRef = customerDb.collection('tasks').doc(taskId);

      await assertSucceeds(taskRef.update({
        handoverCustomerConfirmed: true,
        handoverStatus: 'customer_confirmed',
      }));
      await assertFails(taskRef.update({ handoverStatus: 'handover_confirmed' }));
      await assertFails(taskRef.update({
        handoverCustomerConfirmed: true,
        handoverStatus: 'handover_confirmed',
      }));
    });

    it('customers, assigned runners, and eligible same-city runners retain task read access', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
      const assignedRunnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      const opsDb = testEnv.authenticatedContext(opsAdminId, { email_verified: true }).firestore();

      await assertSucceeds(customerDb.collection('tasks').doc(taskId).get());
      await assertSucceeds(assignedRunnerDb.collection('tasks').doc(taskId).get());
      await assertSucceeds(opsDb.collection('tasks').doc(taskId).get());

      await seedTask({ status: 'request_received', assignedRunnerId: null });
      await assertSucceeds(assignedRunnerDb.collection('tasks').doc(taskId).get());
    });

    it('Runner cannot modify another Runner assigned task', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const runner2Db = testEnv.authenticatedContext(runner2Id, { email_verified: true }).firestore();
      await assertFails(
        runner2Db.collection('tasks').doc(taskId).update({
          status: 'heading_to_pickup',
        })
      );
    });
  });

  describe('Operations Permissions', () => {
    beforeEach(async () => {
      await seedBaseUsers();
    });

    it('authorized Operations Admin can assign an unassigned task to an eligible runner and persists state', async () => {
      await seedTask();
      const opsDb = testEnv.authenticatedContext(opsAdminId, { email_verified: true }).firestore();
      const assignPayload = {
        assignedRunnerId: runner1Id,
        assignedRunnerName: 'Runner One',
        status: 'runner_assigned',
        assignmentAudit: {
          assignedByUid: opsAdminId,
          assignedAt: '2026-11-22T11:00:00Z',
        },
      };
      await assertSucceeds(opsDb.collection('tasks').doc(taskId).update(assignPayload));

      // Verify persisted state
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const snap = await context.firestore().collection('tasks').doc(taskId).get();
        const data = snap.data();
        expect(data?.status).toBe('runner_assigned');
        expect(data?.assignedRunnerId).toBe(runner1Id);
        expect(data?.assignmentAudit?.assignedByUid).toBe(opsAdminId);
      });
    });

    it('ordinary Customer cannot perform Operations-only updates (e.g. assignmentAudit)', async () => {
      await seedTask();
      const customerDb = testEnv.authenticatedContext(customerId, { email_verified: true }).firestore();
      await assertFails(
        customerDb.collection('tasks').doc(taskId).update({
          assignedRunnerId: runner1Id,
          assignmentAudit: {
            assignedByUid: customerId,
          },
        })
      );
    });

    it('Runner cannot perform Operations-only updates (e.g. assignmentAudit or reassignment)', async () => {
      await seedTask({
        assignedRunnerId: runner1Id,
        status: 'runner_assigned',
      });
      const runnerDb = testEnv.authenticatedContext(runner1Id, { email_verified: true }).firestore();
      await assertFails(
        runnerDb.collection('tasks').doc(taskId).update({
          assignedRunnerId: runner2Id,
          assignmentAudit: {
            assignedByUid: runner1Id,
          },
        })
      );
    });

    it('unauthorized role cannot assign or reassign a task (verified clean denial)', async () => {
      await seedTask();
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertCleanSecurityDenial(
        unauthDb.collection('tasks').doc(taskId).update({
          assignedRunnerId: runner1Id,
          status: 'runner_assigned',
        })
      );
    });

    it('Operations Admin cannot violate immutable task fields (e.g. customerId or referenceCode)', async () => {
      await seedTask();
      const opsDb = testEnv.authenticatedContext(opsAdminId, { email_verified: true }).firestore();
      await assertFails(
        opsDb.collection('tasks').doc(taskId).update({
          customerId: 'tampered_customer_id',
          status: 'runner_assigned',
        })
      );
    });
  });
});
