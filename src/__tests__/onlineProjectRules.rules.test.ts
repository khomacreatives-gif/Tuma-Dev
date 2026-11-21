import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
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

describe('TUMA Priority 3: Online Project Workflow & Financial Security Rules', () => {
  const customerUid = 'cust_1001';
  const otherCustomerUid = 'cust_9999';
  const providerUid = 'prov_2002';
  const otherProviderUid = 'prov_8888';
  const adminUid = 'admin_7777';

  const requestId = 'opr-101';
  const quotationId = 'oqt-101';
  const projectId = 'olp-101';

  async function seedBaseProjectData() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      // Seed verified user profiles
      await db.collection('users').doc(customerUid).set({
        uid: customerUid,
        email: 'customer@example.com',
        role: 'customer',
        accountStatus: 'active',
      });
      await db.collection('users').doc(providerUid).set({
        uid: providerUid,
        email: 'provider@example.com',
        role: 'runner',
        accountStatus: 'active',
      });
      await db.collection('users').doc(adminUid).set({
        uid: adminUid,
        email: 'admin@tumamw.com',
        role: 'super_admin',
        accountStatus: 'active',
      });

      // Seed project request
      await db.collection('online_project_requests').doc(requestId).set({
        id: requestId,
        providerId: providerUid,
        customerId: customerUid,
        customerName: 'Customer One',
        title: 'Logo Design',
        description: 'Need a professional corporate logo',
        deliverables: ['Logo PNG', 'Vector SVG'],
        customerRequirements: 'Modern aesthetic',
        status: 'request_submitted',
        createdAt: '2026-11-20T00:00:00.000Z',
        updatedAt: '2026-11-20T00:00:00.000Z',
      });

      // Seed quotation
      await db.collection('online_quotations').doc(quotationId).set({
        id: quotationId,
        requestId: requestId,
        providerId: providerUid,
        providerName: 'Creative Provider',
        customerId: customerUid,
        professionalFeeMWK: 20000,
        tumaServiceFeeMWK: 5000,
        totalAmountMWK: 25000,
        scopeOfWork: 'Brand Identity Logo',
        deliverables: ['Logo PNG'],
        estimatedCompletionDays: 3,
        includedRevisions: 2,
        validityExpiryDate: '2026-12-01T00:00:00.000Z',
        termsAndConditions: 'Standard Terms',
        status: 'pending',
        versionNumber: 1,
        createdAt: '2026-11-20T00:00:00.000Z',
        updatedAt: '2026-11-20T00:00:00.000Z',
      });
    });
  }

  // ==========================================
  // 1. ONLINE PROJECT REQUESTS
  // ==========================================
  describe('Online Project Requests Security', () => {
    it('allows verified customer to submit a project request', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertSucceeds(
        setDoc(doc(db, 'online_project_requests', 'opr-new'), {
          id: 'opr-new',
          providerId: providerUid,
          customerId: customerUid,
          customerName: 'Customer One',
          title: 'CV Polish',
          description: 'Polish executive CV',
          deliverables: ['PDF CV'],
          customerRequirements: 'Executive template',
          status: 'request_submitted',
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        })
      );
    });

    it('denies unverified email user from creating a request', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: false }).firestore();

      await assertFails(
        setDoc(doc(db, 'online_project_requests', 'opr-unverified'), {
          id: 'opr-unverified',
          providerId: providerUid,
          customerId: customerUid,
          title: 'Unverified Request',
          description: 'Should fail',
          status: 'request_submitted',
        })
      );
    });

    it('denies user from creating a request under another customerId', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(db, 'online_project_requests', 'opr-hijack'), {
          id: 'opr-hijack',
          providerId: providerUid,
          customerId: otherCustomerUid,
          title: 'Hijacked Request',
          description: 'Should fail',
          status: 'request_submitted',
        })
      );
    });
  });

  // ==========================================
  // 2. ONLINE QUOTATIONS
  // ==========================================
  describe('Online Quotations Security & Price Invariants', () => {
    it('allows verified provider to create a quotation with valid fee arithmetic', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(providerUid, { email_verified: true }).firestore();

      await assertSucceeds(
        setDoc(doc(db, 'online_quotations', 'oqt-new'), {
          id: 'oqt-new',
          requestId: requestId,
          providerId: providerUid,
          providerName: 'Creative Provider',
          customerId: customerUid,
          professionalFeeMWK: 40000,
          tumaServiceFeeMWK: 6000, // 15% of 40000 is 6000
          totalAmountMWK: 46000,
          scopeOfWork: 'Web Design',
          deliverables: ['Figma design'],
          estimatedCompletionDays: 5,
          includedRevisions: 3,
          validityExpiryDate: '2026-12-01T00:00:00.000Z',
          termsAndConditions: 'Terms',
          status: 'pending',
          versionNumber: 1,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        })
      );
    });

    it('denies quotation creation if tumaServiceFeeMWK is under minimum K5,000', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(providerUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(db, 'online_quotations', 'oqt-invalid-fee'), {
          id: 'oqt-invalid-fee',
          requestId: requestId,
          providerId: providerUid,
          customerId: customerUid,
          professionalFeeMWK: 10000,
          tumaServiceFeeMWK: 1500, // 15% is 1500, but minimum is K5,000!
          totalAmountMWK: 11500,
          status: 'pending',
        })
      );
    });

    it('denies customer from modifying quotation fees or terms', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertFails(
        updateDoc(doc(db, 'online_quotations', quotationId), {
          professionalFeeMWK: 5000, // Attempting to lower agreed price!
          totalAmountMWK: 10000,
        })
      );
    });
  });

  // ==========================================
  // 3. ONLINE PROJECTS FINANCIAL & WORKFLOW LOCKDOWN
  // ==========================================
  describe('Online Projects Pricing & Workflow Security', () => {
    it('allows customer to create project matching stored quotation figures', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertSucceeds(
        setDoc(doc(db, 'online_projects', projectId), {
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          providerName: 'Creative Provider',
          customerId: customerUid,
          customerName: 'Customer One',
          title: 'Brand Identity Logo',
          description: 'Standard Terms',
          status: 'quotation_accepted',
          professionalFeeMWK: 20000, // Exact match with quotationId
          tumaServiceFeeMWK: 5000,  // Exact match
          totalAmountMWK: 25000,    // Exact match
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,         // Exact match with quotation includedRevisions
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        })
      );
    });

    it('denies customer from creating a project with forged/manipulated prices', async () => {
      await seedBaseProjectData();
      const db = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(db, 'online_projects', 'olp-forged'), {
          id: 'olp-forged',
          requestId: requestId,
          quotationId: quotationId, // Quotation has professionalFeeMWK = 20000
          providerId: providerUid,
          customerId: customerUid,
          title: 'Forged Price Project',
          description: 'Manipulated fee',
          status: 'quotation_accepted',
          professionalFeeMWK: 100, // Forged price!
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 5100,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        })
      );
    });

    it('denies both parties from modifying agreed financial figures post-creation', async () => {
      await seedBaseProjectData();
      // Seed project
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          customerId: customerUid,
          title: 'Brand Identity Logo',
          status: 'in_progress',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

      const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
      const providerDb = testEnv.authenticatedContext(providerUid, { email_verified: true }).firestore();

      // Customer attempt to lower fee
      await assertFails(
        updateDoc(doc(customerDb, 'online_projects', projectId), {
          professionalFeeMWK: 1000,
          totalAmountMWK: 6000,
        })
      );

      // Provider attempt to raise fee
      await assertFails(
        updateDoc(doc(providerDb, 'online_projects', projectId), {
          professionalFeeMWK: 50000,
          totalAmountMWK: 55000,
        })
      );
    });

    it('denies customer or provider from adding paymentStatus or providerEarnings when absent from document', async () => {
      await seedBaseProjectData();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'in_progress',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

      const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
      const providerDb = testEnv.authenticatedContext(providerUid, { email_verified: true }).firestore();

      // Customer attempt to add paymentStatus: 'verified' to document where it is absent
      await assertFails(
        updateDoc(doc(customerDb, 'online_projects', projectId), {
          paymentStatus: 'verified',
        })
      );

      // Provider attempt to add paymentStatus: 'paid' to document where it is absent
      await assertFails(
        updateDoc(doc(providerDb, 'online_projects', projectId), {
          paymentStatus: 'paid',
        })
      );

      // Provider attempt to add providerEarnings
      await assertFails(
        updateDoc(doc(providerDb, 'online_projects', projectId), {
          providerEarnings: 20000,
        })
      );
    });

    it('denies operations_admin, admin, and super_admin from modifying financial or payment verification fields via client SDK', async () => {
      await seedBaseProjectData();
      const opsAdminUid = 'ops_admin_uid';
      const finAdminUid = 'fin_admin_uid';

      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await db.collection('users').doc(opsAdminUid).set({
          uid: opsAdminUid,
          email: 'ops@tumamw.com',
          role: 'operations_admin',
          accountStatus: 'active',
        });
        await db.collection('users').doc(finAdminUid).set({
          uid: finAdminUid,
          email: 'finance@tumamw.com',
          role: 'financial_admin',
          accountStatus: 'active',
        });
        await db.collection('online_projects').doc(projectId).set({
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'in_progress',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

      const opsAdminDb = testEnv.authenticatedContext(opsAdminUid, { email_verified: true }).firestore();
      const superAdminDb = testEnv.authenticatedContext(adminUid, { email_verified: true }).firestore();
      const finAdminDb = testEnv.authenticatedContext(finAdminUid, { email_verified: true }).firestore();

      // ops_admin attempt to forge paymentStatus -> MUST FAIL
      await assertFails(
        updateDoc(doc(opsAdminDb, 'online_projects', projectId), {
          paymentStatus: 'verified',
        })
      );

      // ops_admin attempt to alter professionalFeeMWK -> MUST FAIL
      await assertFails(
        updateDoc(doc(opsAdminDb, 'online_projects', projectId), {
          professionalFeeMWK: 1000,
          totalAmountMWK: 6000,
        })
      );

      // super_admin attempt to forge paymentStatus via client SDK -> MUST FAIL
      await assertFails(
        updateDoc(doc(superAdminDb, 'online_projects', projectId), {
          paymentStatus: 'verified',
        })
      );

      // financial_admin attempt to manage project -> MUST FAIL (no project management authority)
      await assertFails(
        updateDoc(doc(finAdminDb, 'online_projects', projectId), {
          status: 'disputed',
        })
      );

      // ops_admin attempt to DELETE project document via client SDK -> MUST FAIL (record integrity protected)
      await assertFails(
        deleteDoc(doc(opsAdminDb, 'online_projects', projectId))
      );

      // super_admin attempt to DELETE project document via client SDK -> MUST FAIL (record integrity protected)
      await assertFails(
        deleteDoc(doc(superAdminDb, 'online_projects', projectId))
      );

      // financial_admin attempt to DELETE project document via client SDK -> MUST FAIL
      await assertFails(
        deleteDoc(doc(finAdminDb, 'online_projects', projectId))
      );

      // ops_admin performing legitimate operational status transition (dispute triage) -> MUST SUCCEED
      await assertSucceeds(
        updateDoc(doc(opsAdminDb, 'online_projects', projectId), {
          status: 'disputed',
          updatedAt: '2026-11-20T05:00:00.000Z',
        })
      );
    });

    it('denies provider from self-setting project status to completed or paid', async () => {
      await seedBaseProjectData();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'submitted_for_review',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          deliveries: [],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

      const providerDb = testEnv.authenticatedContext(providerUid, { email_verified: true }).firestore();

      await assertFails(
        updateDoc(doc(providerDb, 'online_projects', projectId), {
          status: 'completed',
        })
      );

      await assertFails(
        updateDoc(doc(providerDb, 'online_projects', projectId), {
          paymentStatus: 'verified',
        })
      );
    });

    it('allows customer to accept delivery and complete project when submitted_for_review', async () => {
      await seedBaseProjectData();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          requestId: requestId,
          quotationId: quotationId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'submitted_for_review',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          deliveries: [{ id: 'del-1', version: 1, status: 'pending_review' }],
          revisionCount: 0,
          maxRevisions: 2,
          createdAt: '2026-11-20T00:00:00.000Z',
          updatedAt: '2026-11-20T00:00:00.000Z',
        });
      });

      const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertSucceeds(
        updateDoc(doc(customerDb, 'online_projects', projectId), {
          status: 'completed',
          deliveries: [{ id: 'del-1', version: 1, status: 'accepted' }],
          completedAt: '2026-11-20T01:00:00.000Z',
          updatedAt: '2026-11-20T01:00:00.000Z',
        })
      );
    });
  });

  // ==========================================
  // 4. REVIEWS & RATING INTEGRITY
  // ==========================================
  describe('Online Project Reviews Security', () => {
    it('allows customer to submit review only for a completed project they own', async () => {
      await seedBaseProjectData();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'completed',
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          maxRevisions: 2,
        });
      });

      const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertSucceeds(
        setDoc(doc(customerDb, 'online_project_reviews', 'rev-101'), {
          id: 'rev-101',
          projectId: projectId,
          providerId: providerUid,
          customerId: customerUid,
          customerName: 'Customer One',
          rating: 5,
          feedbackText: 'Outstanding work!',
          createdAt: '2026-11-20T02:00:00.000Z',
        })
      );
    });

    it('denies customer from reviewing an incomplete project', async () => {
      await seedBaseProjectData();
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().collection('online_projects').doc(projectId).set({
          id: projectId,
          providerId: providerUid,
          customerId: customerUid,
          status: 'in_progress', // Not completed yet!
          professionalFeeMWK: 20000,
          tumaServiceFeeMWK: 5000,
          totalAmountMWK: 25000,
          maxRevisions: 2,
        });
      });

      const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

      await assertFails(
        setDoc(doc(customerDb, 'online_project_reviews', 'rev-premature'), {
          id: 'rev-premature',
          projectId: projectId,
          providerId: providerUid,
          customerId: customerUid,
          customerName: 'Customer One',
          rating: 5,
          feedbackText: 'Premature review',
          createdAt: '2026-11-20T02:00:00.000Z',
        })
      );
    });
  });
});
