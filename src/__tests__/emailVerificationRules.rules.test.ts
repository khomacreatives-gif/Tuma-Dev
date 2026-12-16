import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, updateDoc, collection, query, where } from 'firebase/firestore';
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

describe('TUMA Firebase Auth email_verified Claim Firestore Rules', () => {
  const unverifiedCustomerUid = 'unverified_customer_1';
  const unverifiedRunnerUid = 'unverified_runner_1';
  const verifiedCustomerUid = 'verified_customer_1';
  const verifiedRunnerUid = 'verified_runner_1';
  const activeOpsAdminUid = 'active_ops_admin_1';
  const seededTaskId = 'task_email_gate_1';

  async function seedFixtures() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      // Even if a user document claims emailVerified: true in Firestore,
      // security rules MUST rely solely on request.auth.token.email_verified == true.
      await setDoc(doc(db, 'users', unverifiedCustomerUid), {
        uid: unverifiedCustomerUid,
        role: 'customer',
        accountStatus: 'active',
        emailVerified: true,
        fullName: 'Unverified Customer',
      });
      await setDoc(doc(db, 'users', unverifiedRunnerUid), {
        uid: unverifiedRunnerUid,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        emailVerified: true,
        activeTaskId: null,
        availability: 'available',
        fullName: 'Unverified Runner',
      });
      await setDoc(doc(db, 'users', verifiedCustomerUid), {
        uid: verifiedCustomerUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Verified Customer',
      });
      await setDoc(doc(db, 'users', verifiedRunnerUid), {
        uid: verifiedRunnerUid,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        activeTaskId: null,
        availability: 'available',
        fullName: 'Verified Runner',
      });
      await setDoc(doc(db, 'users', activeOpsAdminUid), {
        uid: activeOpsAdminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Admin',
      });

      await setDoc(doc(db, 'users', unverifiedRunnerUid, 'payouts', 'payout_1'), {
        id: 'payout_1',
        amountMWK: 6000,
        status: 'pending',
      });

      await setDoc(doc(db, 'tasks', seededTaskId), {
        id: seededTaskId,
        referenceCode: 'TUMA-VERIFY-1',
        customerId: unverifiedCustomerUid,
        createdAt: '2026-01-01T00:00:00.000Z',
        category: 'pickup_delivery',
        cityHub: 'Lilongwe',
        pickup: 'Area 10',
        destination: 'Area 3',
        estimatedFareMWK: 7500,
        fareBreakdown: {},
        hasItemBudget: false,
        status: 'request_received',
        assignedRunnerId: null,
        timeline: [],
      });

      await setDoc(doc(db, 'tasks', seededTaskId, 'secrets', 'handover'), {
        pin: '1234',
      });

      await setDoc(doc(db, 'pilotConfigurations', 'current'), {
        status: 'open',
        cityHub: 'Lilongwe',
        activeCities: ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'],
        activeAreasByCity: {
          Lilongwe: ['Lilongwe Town / City Centre', 'Area 3', 'Area 9', 'Area 10', 'Area 18', 'Area 25', 'Area 43', 'Area 47', 'Old Town', 'Kanengo'],
          Blantyre: ['Central Business District (CBD)', 'Limbe Commercial District', 'Namiwawa & Sunnyside', 'Chichiri & Masauko Chipembere Hwy', 'Nyambadwe & BCA Hill', 'Mandala & Ginnery Corner', 'Kameza & Chileka Area'],
          Zomba: ['UNIMA / Chancellor College', 'Zomba City Centre', 'Chinamwali & Matawale', 'Gymkhana & Sadzi'],
          Mzuzu: ['Katoto & Mzuzu CBD', 'Zolozolo & Luwinga Campus', 'Chibavi & Mzuzu Central Hospital'],
        },
        availableCategoryIds: [
          'grocery_market',
          'pickup_delivery',
          'pharmacy_medical',
          'document_courier',
          'queue_standing',
          'personal_errand',
          'custom_errand',
        ],
        serviceHours: ['morning', 'afternoon'],
        capacity: 'normal',
      });
    });
  }

  it('allows newly created unverified accounts to write initial profile and read own profile, but denies profile mutation and payouts reads', async () => {
    await seedFixtures();

    const freshUid = 'fresh_signup_uid';
    const freshDb = testEnv.authenticatedContext(freshUid, { email_verified: false }).firestore();

    // Registration must be able to create initial user profile before clicking email link
    await assertSucceeds(
      setDoc(doc(freshDb, 'users', freshUid), {
        uid: freshUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Fresh Customer',
      })
    );
    await assertSucceeds(getDoc(doc(freshDb, 'users', freshUid)));

    // Unverified user cannot update profile or read runner payouts
    const unverifiedRunnerDb = testEnv
      .authenticatedContext(unverifiedRunnerUid, { email_verified: false })
      .firestore();
    await assertSucceeds(getDoc(doc(unverifiedRunnerDb, 'users', unverifiedRunnerUid)));
    await assertFails(
      updateDoc(doc(unverifiedRunnerDb, 'users', unverifiedRunnerUid), {
        fullName: 'Edited Before Verification',
      })
    );
    await assertFails(
      getDoc(doc(unverifiedRunnerDb, 'users', unverifiedRunnerUid, 'payouts', 'payout_1'))
    );
  });

  it('denies unverified customers and runners from tasks, secrets, support tickets, applications, reviews, incidents, and appeals even if Firestore emailVerified=true', async () => {
    await seedFixtures();

    const unverifiedCustDb = testEnv
      .authenticatedContext(unverifiedCustomerUid, { email_verified: false })
      .firestore();
    const unverifiedRunnerDb = testEnv
      .authenticatedContext(unverifiedRunnerUid, { email_verified: false })
      .firestore();

    // Tasks read, list, create, claim, secrets
    await assertFails(getDoc(doc(unverifiedCustDb, 'tasks', seededTaskId)));
    await assertFails(
      getDocs(query(collection(unverifiedCustDb, 'tasks'), where('customerId', '==', unverifiedCustomerUid)))
    );
    await assertFails(getDoc(doc(unverifiedCustDb, 'tasks', seededTaskId, 'secrets', 'handover')));
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'tasks', 'new_unverified_task'), {
        id: 'new_unverified_task',
        referenceCode: 'TUMA-NOPE-1',
        customerId: unverifiedCustomerUid,
        category: 'pickup_delivery',
        cityHub: 'Lilongwe',
        estimatedFareMWK: 7500,
        status: 'request_received',
      })
    );

    await assertFails(getDoc(doc(unverifiedRunnerDb, 'tasks', seededTaskId)));
    await assertFails(
      getDocs(query(collection(unverifiedRunnerDb, 'tasks'), where('status', '==', 'request_received')))
    );
    await assertFails(
      updateDoc(doc(unverifiedRunnerDb, 'tasks', seededTaskId), {
        assignedRunnerId: unverifiedRunnerUid,
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        timeline: [],
      })
    );

    // Support tickets, online services, incidents, appeals
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'support_tickets', 'ticket_unverified'), {
        id: 'ticket_unverified',
        createdBy: unverifiedCustomerUid,
        message: 'Help',
      })
    );
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'online_provider_applications', `op-app-${unverifiedCustomerUid}`), {
        id: unverifiedCustomerUid,
        uid: unverifiedCustomerUid,
        status: 'submitted',
        completedProjectsCount: 0,
      })
    );
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'online_project_requests', 'opr_unverified'), {
        id: 'opr_unverified',
        customerId: unverifiedCustomerUid,
        providerId: 'prov_1',
        status: 'request_submitted',
        createdAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'online_project_reviews', 'rev_unverified'), {
        id: 'rev_unverified',
        customerId: unverifiedCustomerUid,
        rating: 5,
      })
    );
    await assertFails(
      setDoc(doc(unverifiedCustDb, 'incident_reports', 'inc_unverified'), {
        id: 'inc_unverified',
        reporterId: unverifiedCustomerUid,
      })
    );
    await assertFails(
      setDoc(doc(unverifiedRunnerDb, 'rating_appeals', 'app_unverified'), {
        id: 'app_unverified',
        runnerId: unverifiedRunnerUid,
      })
    );
  });

  it('permits verified customers/runners and preserves active administrator access without regressions', async () => {
    await seedFixtures();

    const verifiedCustDb = testEnv
      .authenticatedContext(verifiedCustomerUid, { email_verified: true })
      .firestore();
    const verifiedRunnerDb = testEnv
      .authenticatedContext(verifiedRunnerUid, { email_verified: true })
      .firestore();
    const adminDb = testEnv
      .authenticatedContext(activeOpsAdminUid)
      .firestore();

    // Task creation is server-only (allow create: if false; clients create
    // via POST /api/tasks-create), so even a verified customer cannot
    // setDoc a task directly.
    await assertFails(
      setDoc(doc(verifiedCustDb, 'tasks', 'verified_cust_task'), {
        id: 'verified_cust_task',
        referenceCode: 'TUMA-VER-2',
        customerId: verifiedCustomerUid,
        customerPhone: '+265 999 123 456',
        category: 'pickup_delivery',
        cityHub: 'Lilongwe',
        pickup: { area: 'Area 10', landmark: 'Near Crossroads Hotel' },
        destination: { area: 'Area 3', landmark: 'Near Main Post Office' },
        estimatedFareMWK: 7500,
        paymentStatus: 'pending',
        status: 'request_received',
      })
    );
    // Seed the same task server-side (as tasks-create does via Admin SDK),
    // then the verified owner can read it.
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'tasks', 'verified_cust_task'), {
        id: 'verified_cust_task',
        referenceCode: 'TUMA-VER-2',
        customerId: verifiedCustomerUid,
        customerPhone: '+265 999 123 456',
        category: 'pickup_delivery',
        cityHub: 'Lilongwe',
        pickup: { area: 'Area 10', landmark: 'Near Crossroads Hotel' },
        destination: { area: 'Area 3', landmark: 'Near Main Post Office' },
        estimatedFareMWK: 7500,
        paymentStatus: 'pending',
        status: 'request_received',
      });
    });
    await assertSucceeds(getDoc(doc(verifiedCustDb, 'tasks', 'verified_cust_task')));

    await assertSucceeds(getDoc(doc(verifiedRunnerDb, 'tasks', seededTaskId)));

    // Active administrator access remains intact
    await assertSucceeds(getDoc(doc(adminDb, 'tasks', seededTaskId)));
    await assertSucceeds(getDoc(doc(adminDb, 'users', unverifiedCustomerUid)));
  });
});
