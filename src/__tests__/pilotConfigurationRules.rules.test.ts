import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

let testEnv: RulesTestEnvironment;

const PROJECT_ID = 'demo-tumaapp';
const firestoreEmulator = new URL(
  `http://${process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8088'}`
);

const FULL_OPEN_PILOT_CONFIG = {
  status: 'open',
  cityHub: 'Lilongwe',
  activeCities: ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'],
  activeAreasByCity: {
    Lilongwe: [
      'Lilongwe Town / City Centre',
      'Area 3',
      'Area 9',
      'Area 10',
      'Area 18',
      'Area 25',
      'Area 43',
      'Area 47',
      'Old Town',
      'Kanengo',
    ],
    Blantyre: [
      'Central Business District (CBD)',
      'Limbe Commercial District',
      'Namiwawa & Sunnyside',
      'Chichiri & Masauko Chipembere Hwy',
      'Nyambadwe & BCA Hill',
      'Mandala & Ginnery Corner',
      'Kameza & Chileka Area',
    ],
    Zomba: [
      'UNIMA / Chancellor College',
      'Zomba City Centre',
      'Chinamwali & Matawale',
      'Gymkhana & Sadzi',
    ],
    Mzuzu: [
      'Katoto & Mzuzu CBD',
      'Zolozolo & Luwinga Campus',
      'Chibavi & Mzuzu Central Hospital',
    ],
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
};

function buildValidTaskPayload(uid: string, overrides: Record<string, unknown> = {}) {
  return {
    id: 'task_rules_test_1',
    referenceCode: 'TUMA-9001',
    customerId: uid,
    customerPhone: '+265 999 123 456',
    category: 'pickup_delivery',
    cityHub: 'Lilongwe',
    pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
    destination: { area: 'Old Town', landmark: 'Opposite Main Market' },
    estimatedFareMWK: 7500,
    paymentStatus: 'pending',
    status: 'request_received',
    ...overrides,
  };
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

describe('TUMA Stage 7B.1 Pilot Configuration & Task Creation Firestore Security Rules', () => {
  const customerVerifiedUid = 'cust_verified_1';
  const customerUnverifiedUid = 'cust_unverified_1';
  const runnerUid = 'runner_verified_1';
  const opsAdminUid = 'ops_admin_1';
  const superAdminUid = 'super_admin_1';
  const inactiveAdminUid = 'inactive_admin_1';

  async function seedUsersAndPilot(pilotDoc: Record<string, unknown> | null = FULL_OPEN_PILOT_CONFIG) {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      await setDoc(doc(db, 'users', customerVerifiedUid), {
        uid: customerVerifiedUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Verified Customer',
      });
      await setDoc(doc(db, 'users', customerUnverifiedUid), {
        uid: customerUnverifiedUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Unverified Customer',
      });
      await setDoc(doc(db, 'users', runnerUid), {
        uid: runnerUid,
        role: 'runner',
        cityHub: 'Lilongwe',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        fullName: 'Verified Runner',
      });
      await setDoc(doc(db, 'users', opsAdminUid), {
        uid: opsAdminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Admin',
      });
      await setDoc(doc(db, 'users', superAdminUid), {
        uid: superAdminUid,
        role: 'super_admin',
        accountStatus: 'active',
        fullName: 'Super Admin',
      });
      await setDoc(doc(db, 'users', inactiveAdminUid), {
        uid: inactiveAdminUid,
        role: 'operations_admin',
        accountStatus: 'suspended',
        fullName: 'Suspended Admin',
      });

      if (pilotDoc !== null) {
        await setDoc(doc(db, 'pilotConfigurations', 'current'), pilotDoc);
      }
    });
  }

  describe('Part 1 — Pilot Configuration (/pilotConfigurations/current) Rules (10 cases)', () => {
    it('1. Allows unauthenticated visitors to read /pilotConfigurations/current', async () => {
      await seedUsersAndPilot();
      const anonDb = testEnv.unauthenticatedContext().firestore();
      await assertSucceeds(getDoc(doc(anonDb, 'pilotConfigurations', 'current')));
    });

    it('2. Denies unauthenticated visitors from listing /pilotConfigurations or writing /pilotConfigurations/current', async () => {
      await seedUsersAndPilot();
      const anonDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDocs(collection(anonDb, 'pilotConfigurations')));
      await assertFails(setDoc(doc(anonDb, 'pilotConfigurations', 'current'), FULL_OPEN_PILOT_CONFIG));
    });

    it('3. Denies verified customers from creating or updating /pilotConfigurations/current', async () => {
      await seedUsersAndPilot();
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(setDoc(doc(custDb, 'pilotConfigurations', 'current'), FULL_OPEN_PILOT_CONFIG));
      await assertFails(updateDoc(doc(custDb, 'pilotConfigurations', 'current'), { status: 'paused' }));
    });

    it('4. Denies active runners from creating or updating /pilotConfigurations/current', async () => {
      await seedUsersAndPilot();
      const runnerDb = testEnv.authenticatedContext(runnerUid, { email_verified: true }).firestore();
      await assertFails(setDoc(doc(runnerDb, 'pilotConfigurations', 'current'), FULL_OPEN_PILOT_CONFIG));
      await assertFails(updateDoc(doc(runnerDb, 'pilotConfigurations', 'current'), { status: 'open' }));
    });

    it('5. Denies suspended or inactive operations_admin from writing /pilotConfigurations/current', async () => {
      await seedUsersAndPilot(null);
      const suspendedDb = testEnv.authenticatedContext(inactiveAdminUid, { email_verified: true }).firestore();
      await assertFails(setDoc(doc(suspendedDb, 'pilotConfigurations', 'current'), FULL_OPEN_PILOT_CONFIG));
    });

    it('6. Allows active admin/operations_admin/super_admin to write valid config with approved cities, areas, categories, and hours', async () => {
      await seedUsersAndPilot(null);
      const adminDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();
      await assertSucceeds(setDoc(doc(adminDb, 'pilotConfigurations', 'current'), FULL_OPEN_PILOT_CONFIG));

      const superDb = testEnv.authenticatedContext(superAdminUid, { email_verified: true }).firestore();
      await assertSucceeds(
        setDoc(doc(superDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          activeCities: ['Lilongwe', 'Zomba'],
          activeAreasByCity: {
            ...FULL_OPEN_PILOT_CONFIG.activeAreasByCity,
            Blantyre: [],
            Mzuzu: [],
          },
          availableCategoryIds: ['grocery_market', 'pickup_delivery'],
        })
      );
    });

    it('7. Denies admin write containing unsupported city in activeCities or unsupported cityHub', async () => {
      await seedUsersAndPilot(null);
      const adminDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          activeCities: ['Lilongwe', 'Salima'],
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          cityHub: 'Other',
        })
      );
    });

    it('8. Denies admin write with unapproved area, cross-city area mismatch, or unsupported category', async () => {
      await seedUsersAndPilot(null);
      const adminDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          activeAreasByCity: {
            ...FULL_OPEN_PILOT_CONFIG.activeAreasByCity,
            Lilongwe: ['Area 15'],
          },
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          activeAreasByCity: {
            ...FULL_OPEN_PILOT_CONFIG.activeAreasByCity,
            Blantyre: ['Area 47'],
          },
        })
      );
      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          availableCategoryIds: ['illegal_cat'],
        })
      );
    });

    it('9. Denies admin write missing required fields, combining closed with open hours, or including unexpected keys', async () => {
      await seedUsersAndPilot(null);
      const adminDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();

      const { capacity: _omitted, ...missingField } = FULL_OPEN_PILOT_CONFIG;
      await assertFails(setDoc(doc(adminDb, 'pilotConfigurations', 'current'), missingField));

      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          serviceHours: ['morning', 'closed'],
        })
      );

      await assertFails(
        setDoc(doc(adminDb, 'pilotConfigurations', 'current'), {
          ...FULL_OPEN_PILOT_CONFIG,
          rogueOverride: true,
        })
      );
    });

    it('10. Denies deletion of /pilotConfigurations/current even for super_admin', async () => {
      await seedUsersAndPilot();
      const superDb = testEnv.authenticatedContext(superAdminUid, { email_verified: true }).firestore();
      await assertFails(deleteDoc(doc(superDb, 'pilotConfigurations', 'current')));
    });
  });

  describe('Part 2 — Server-authoritative Task Creation (/tasks/{taskId}) Rules (13 cases)', () => {
    it('1. Fails closed when /pilotConfigurations/current does not exist', async () => {
      await seedUsersAndPilot(null);
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_missing_cfg'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_missing_cfg' }))
      );
    });

    it('2. Fails closed when /pilotConfigurations/current is malformed', async () => {
      await seedUsersAndPilot({ status: 'open', activeCities: ['Salima'] });
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_malformed_cfg'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_malformed_cfg' }))
      );
    });

    it('3. Denies task creation when pilot status is paused/preparing, capacity is paused, or serviceHours is closed', async () => {
      await seedUsersAndPilot({ ...FULL_OPEN_PILOT_CONFIG, status: 'paused' });
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_paused'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_paused' }))
      );

      await seedUsersAndPilot({ ...FULL_OPEN_PILOT_CONFIG, status: 'preparing' });
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_preparing'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_preparing' }))
      );

      await seedUsersAndPilot({ ...FULL_OPEN_PILOT_CONFIG, capacity: 'paused' });
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_cap_paused'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_cap_paused' }))
      );

      await seedUsersAndPilot({ ...FULL_OPEN_PILOT_CONFIG, serviceHours: ['closed'] });
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_closed_hrs'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_closed_hrs' }))
      );
    });

    it('4. Denies task creation in a disabled city', async () => {
      await seedUsersAndPilot({ ...FULL_OPEN_PILOT_CONFIG, activeCities: ['Lilongwe'] });
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_disabled_city'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_disabled_city',
            cityHub: 'Mzuzu',
            pickup: { area: 'Katoto & Mzuzu CBD', landmark: 'Main Market' },
            destination: { area: 'Zolozolo & Luwinga Campus', landmark: 'Main Gate' },
          })
        )
      );
    });

    it('5. Denies task creation when pickup or destination area is disabled or unapproved', async () => {
      await seedUsersAndPilot({
        ...FULL_OPEN_PILOT_CONFIG,
        activeAreasByCity: {
          ...FULL_OPEN_PILOT_CONFIG.activeAreasByCity,
          Lilongwe: ['Area 47', 'Old Town'],
        },
      });
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_disabled_pickup'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_disabled_pickup',
            pickup: { area: 'Kanengo', landmark: 'Industrial Park Gate' },
          })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_disabled_dest'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_disabled_dest',
            destination: { area: 'Area 18', landmark: 'Area 18 Filling Station' },
          })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_unapproved_area'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_unapproved_area',
            pickup: { area: 'Area 15', landmark: 'Corner Shop' },
          })
        )
      );
    });

    it('6. Denies task creation for a category disabled in availableCategoryIds', async () => {
      await seedUsersAndPilot({
        ...FULL_OPEN_PILOT_CONFIG,
        availableCategoryIds: ['grocery_market', 'pickup_delivery'],
      });
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_disabled_cat'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_disabled_cat',
            category: 'queue_standing',
          })
        )
      );
    });

    it('7. Denies unverified-email customers even when central pilot config is open', async () => {
      await seedUsersAndPilot();
      const unverifiedDb = testEnv.authenticatedContext(customerUnverifiedUid, { email_verified: false }).firestore();
      await assertFails(
        setDoc(
          doc(unverifiedDb, 'tasks', 'task_unverified_email'),
          buildValidTaskPayload(customerUnverifiedUid, { id: 'task_unverified_email' })
        )
      );
    });

    it('8. Denies invalid pickup or destination structures (non-map or blank landmark)', async () => {
      await seedUsersAndPilot();
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_string_pickup'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_string_pickup', pickup: 'Area 47' })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_blank_landmark'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_blank_landmark',
            destination: { area: 'Old Town', landmark: '   ' },
          })
        )
      );
    });

    it('9. Denies missing or non-Malawi customerPhone values', async () => {
      await seedUsersAndPilot();
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_bad_phone_1'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_bad_phone_1', customerPhone: '1234' })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_bad_phone_2'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_bad_phone_2', customerPhone: '+44 7700 900077' })
        )
      );
    });

    it('10. Denies spoofed payment/assignment/PIN/low-fare fields and invalid scheduled fields', async () => {
      await seedUsersAndPilot();
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_spoof_pay'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_spoof_pay', paymentStatus: 'verified' })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_spoof_runner'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_spoof_runner', assignedRunnerId: runnerUid })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_spoof_pin'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_spoof_pin', securityPin: '1234' })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_low_fare'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_low_fare', estimatedFareMWK: 100 })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_bad_sched'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_bad_sched',
            isScheduled: true,
            preferredDate: '2026-12-01',
            preferredTime: 'As soon as possible',
          })
        )
      );
    });

    it('11. Denies customer direct task creation, including forged fare or ownership fields', async () => {
      await seedUsersAndPilot();
      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_valid_lilongwe'),
          buildValidTaskPayload(customerVerifiedUid, { id: 'task_valid_lilongwe' })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_valid_blantyre'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_valid_blantyre',
            cityHub: 'Blantyre',
            category: 'pharmacy_medical',
            pickup: { area: 'Limbe Commercial District', landmark: 'Main Hardware Junction' },
            destination: { area: 'Central Business District (CBD)', landmark: 'Victoria Avenue Clocktower' },
            estimatedFareMWK: 8500,
          })
        )
      );
      await assertFails(
        setDoc(
          doc(custDb, 'tasks', 'task_forged_fare_owner'),
          buildValidTaskPayload(customerVerifiedUid, {
            id: 'task_forged_fare_owner',
            customerId: 'another_customer',
            estimatedFareMWK: 1,
          })
        )
      );
    });

    it('12. Denies runner and unauthenticated direct task creation', async () => {
      await seedUsersAndPilot();
      const runnerDb = testEnv.authenticatedContext(runnerUid, { email_verified: true }).firestore();
      const anonDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(
        setDoc(doc(runnerDb, 'tasks', 'task_runner_direct'), buildValidTaskPayload(runnerUid, { id: 'task_runner_direct' }))
      );
      await assertFails(
        setDoc(doc(anonDb, 'tasks', 'task_anon_direct'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_anon_direct' }))
      );
    });

    it('13. Denies direct client writes to /tasks/{taskId}/secrets/handover while allowing verified owner read', async () => {
      await seedUsersAndPilot();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, 'tasks', 'task_secret_check'), buildValidTaskPayload(customerVerifiedUid, { id: 'task_secret_check' }));
        await setDoc(doc(db, 'tasks', 'task_secret_check', 'secrets', 'handover'), {
          taskId: 'task_secret_check',
          securityPin: '4821',
        });
        await setDoc(doc(db, 'tasks', 'task_secret_check', 'secrets', 'handover_verification'), {
          taskId: 'task_secret_check',
          securityPinHash: '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4',
        });
      });

      const custDb = testEnv.authenticatedContext(customerVerifiedUid, { email_verified: true }).firestore();
      const otherCustDb = testEnv.authenticatedContext(customerUnverifiedUid, { email_verified: true }).firestore();
      const runnerDb = testEnv.authenticatedContext(runnerUid, { email_verified: true }).firestore();
      const opsDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();
      const anonDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_secret_check', 'secrets', 'handover'), {
          taskId: 'task_secret_check',
          securityPin: '9999',
        })
      );
      await assertSucceeds(getDoc(doc(custDb, 'tasks', 'task_secret_check', 'secrets', 'handover')));
      await assertFails(getDoc(doc(otherCustDb, 'tasks', 'task_secret_check', 'secrets', 'handover')));
      await assertFails(getDoc(doc(runnerDb, 'tasks', 'task_secret_check', 'secrets', 'handover')));
      await assertFails(getDoc(doc(opsDb, 'tasks', 'task_secret_check', 'secrets', 'handover')));
      await assertFails(getDoc(doc(anonDb, 'tasks', 'task_secret_check', 'secrets', 'handover')));
      await assertFails(getDoc(doc(custDb, 'tasks', 'task_secret_check', 'secrets', 'handover_verification')));
      await assertFails(getDoc(doc(runnerDb, 'tasks', 'task_secret_check', 'secrets', 'handover_verification')));
      await assertFails(getDoc(doc(opsDb, 'tasks', 'task_secret_check', 'secrets', 'handover_verification')));
      await assertFails(getDoc(doc(anonDb, 'tasks', 'task_secret_check', 'secrets', 'handover_verification')));
      await assertFails(
        setDoc(doc(custDb, 'tasks', 'task_secret_check', 'secrets', 'handover_verification'), {
          taskId: 'task_secret_check',
          securityPinHash: 'forged',
        })
      );
    });
  });
});
