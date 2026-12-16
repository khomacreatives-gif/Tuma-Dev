import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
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

describe('TUMA Online Service Listing & Provider Approval Firestore Rules', () => {
  const adminUid = 'ops_admin_uid';
  const customerUid = 'customer_uid';
  const approvedProviderUid = 'provider_approved_uid';
  const suspendedProviderUid = 'provider_suspended_uid';
  const rejectedProviderUid = 'provider_rejected_uid';
  const unapprovedUserUid = 'provider_unapproved_uid';

  const approvedListingId = 'listing_approved_1';
  const staleSuspendedListingId = 'listing_stale_suspended_1';
  const suspendedListingId = 'listing_suspended_1';
  const rejectedListingId = 'listing_rejected_1';
  const pausedListingId = 'listing_paused_1';

  async function seedMarketplaceData() {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();

      await setDoc(doc(db, 'users', adminUid), {
        uid: adminUid,
        role: 'operations_admin',
        accountStatus: 'active',
        fullName: 'Ops Admin',
      });
      await setDoc(doc(db, 'users', customerUid), {
        uid: customerUid,
        role: 'customer',
        accountStatus: 'active',
        fullName: 'Customer One',
      });
      for (const uid of [
        approvedProviderUid,
        suspendedProviderUid,
        rejectedProviderUid,
        unapprovedUserUid,
      ]) {
        await setDoc(doc(db, 'users', uid), {
          uid,
          role: 'customer',
          accountStatus: 'active',
          fullName: `User ${uid}`,
        });
      }

      await setDoc(doc(db, 'online_provider_applications', `op-app-${unapprovedUserUid}`), {
        id: unapprovedUserUid,
        uid: unapprovedUserUid,
        fullName: 'Pending Provider',
        professionalDisplayName: 'Pending Studio',
        status: 'submitted',
        completedProjectsCount: 0,
        rating: 5.0,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      await setDoc(doc(db, 'online_provider_profiles', approvedProviderUid), {
        id: approvedProviderUid,
        uid: approvedProviderUid,
        professionalDisplayName: 'Approved Studio',
        status: 'approved',
        moderationVersion: 1,
        minValidListingVersion: 0,
      });
      await setDoc(doc(db, 'online_provider_profiles', suspendedProviderUid), {
        id: suspendedProviderUid,
        uid: suspendedProviderUid,
        professionalDisplayName: 'Suspended Studio',
        status: 'suspended',
        moderationVersion: 2,
        minValidListingVersion: 3,
      });
      await setDoc(doc(db, 'online_provider_profiles', rejectedProviderUid), {
        id: rejectedProviderUid,
        uid: rejectedProviderUid,
        professionalDisplayName: 'Rejected Studio',
        status: 'rejected',
        moderationVersion: 2,
        minValidListingVersion: 3,
      });

      // Legitimate active listing of approved provider
      await setDoc(doc(db, 'online_service_listings', approvedListingId), {
        id: approvedListingId,
        providerId: approvedProviderUid,
        providerName: 'Approved Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Corporate Business Plan',
        description: 'Full plan',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      // Stale active listing whose provider profile is suspended even though providerStatus wasn't updated yet
      await setDoc(doc(db, 'online_service_listings', staleSuspendedListingId), {
        id: staleSuspendedListingId,
        providerId: suspendedProviderUid,
        providerName: 'Suspended Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Stale Listing',
        description: 'Stale active doc',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      // Propagated suspended provider listing (status active but providerStatus suspended)
      await setDoc(doc(db, 'online_service_listings', suspendedListingId), {
        id: suspendedListingId,
        providerId: suspendedProviderUid,
        providerName: 'Suspended Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Suspended Provider Listing',
        description: 'Should not be listed publicly',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'suspended',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      // Rejected provider listing
      await setDoc(doc(db, 'online_service_listings', rejectedListingId), {
        id: rejectedListingId,
        providerId: rejectedProviderUid,
        providerName: 'Rejected Studio',
        categoryId: 'career_services',
        categoryTitle: 'Career Services',
        title: 'Rejected Provider Listing',
        description: 'Should not be readable publicly',
        startingPriceMWK: 8000,
        status: 'active',
        providerStatus: 'rejected',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });

      // Paused listing by approved provider
      await setDoc(doc(db, 'online_service_listings', pausedListingId), {
        id: pausedListingId,
        providerId: approvedProviderUid,
        providerName: 'Approved Studio',
        categoryId: 'design_creative',
        categoryTitle: 'Design and Creative Services',
        title: 'Paused Brand Kit',
        description: 'Owner paused',
        startingPriceMWK: 12000,
        status: 'paused',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    });
  }

  const missingProfileProviderUid = 'provider_missing_profile_uid';
  const missingProfileListingId = 'listing_missing_profile_1';

  it('blocks unauthenticated and ordinary customer collection list queries while allowing approved direct get only when parent profile is approved', { timeout: 15000 }, async () => {
    await seedMarketplaceData();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'online_service_listings', missingProfileListingId), {
        id: missingProfileListingId,
        providerId: missingProfileProviderUid,
        providerName: 'Ghost Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Missing Profile Listing',
        description: 'No parent profile exists',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();

    // Public single-doc get for active approved listing with approved parent profile succeeds
    await assertSucceeds(getDoc(doc(unauthDb, 'online_service_listings', approvedListingId)));
    await assertSucceeds(getDoc(doc(customerDb, 'online_service_listings', approvedListingId)));

    // Option A: BOTH unauthenticated and customer collection list queries MUST fail
    // even when filtering by status == 'active' and providerStatus == 'approved'
    await assertFails(
      getDocs(
        query(
          collection(unauthDb, 'online_service_listings'),
          where('status', '==', 'active'),
          where('providerStatus', '==', 'approved')
        )
      )
    );
    await assertFails(
      getDocs(
        query(
          collection(customerDb, 'online_service_listings'),
          where('status', '==', 'active'),
          where('providerStatus', '==', 'approved')
        )
      )
    );
    await assertFails(
      getDocs(
        query(collection(unauthDb, 'online_service_listings'), where('status', '==', 'active'))
      )
    );
    await assertFails(
      getDocs(
        query(collection(customerDb, 'online_service_listings'), where('status', '==', 'active'))
      )
    );
    await assertFails(getDocs(collection(unauthDb, 'online_service_listings')));
    await assertFails(getDocs(collection(customerDb, 'online_service_listings')));
  });

  it('denies public direct get on paused, suspended, stale-suspended, missing-profile, and rejected provider listings while preserving owner/admin list and get access', { timeout: 15000 }, async () => {
    await seedMarketplaceData();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'online_service_listings', missingProfileListingId), {
        id: missingProfileListingId,
        providerId: missingProfileProviderUid,
        providerName: 'Ghost Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Missing Profile Listing',
        description: 'No parent profile exists',
        startingPriceMWK: 15000,
        status: 'active',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    });

    const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
    const approvedOwnerDb = testEnv.authenticatedContext(approvedProviderUid, { email_verified: true }).firestore();
    const suspendedOwnerDb = testEnv.authenticatedContext(suspendedProviderUid, { email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext(adminUid).firestore();

    await assertFails(getDoc(doc(customerDb, 'online_service_listings', pausedListingId)));
    await assertFails(getDoc(doc(customerDb, 'online_service_listings', suspendedListingId)));
    await assertFails(getDoc(doc(customerDb, 'online_service_listings', staleSuspendedListingId)));
    await assertFails(getDoc(doc(customerDb, 'online_service_listings', rejectedListingId)));
    await assertFails(getDoc(doc(customerDb, 'online_service_listings', missingProfileListingId)));

    // Owners retain get and list access for their own listings
    await assertSucceeds(getDoc(doc(approvedOwnerDb, 'online_service_listings', pausedListingId)));
    await assertSucceeds(
      getDocs(
        query(
          collection(approvedOwnerDb, 'online_service_listings'),
          where('providerId', '==', approvedProviderUid)
        )
      )
    );
    await assertSucceeds(getDoc(doc(suspendedOwnerDb, 'online_service_listings', suspendedListingId)));
    await assertSucceeds(
      getDocs(
        query(
          collection(suspendedOwnerDb, 'online_service_listings'),
          where('providerId', '==', suspendedProviderUid)
        )
      )
    );

    // Admins retain get and collection list access across all listings
    await assertSucceeds(getDoc(doc(adminDb, 'online_service_listings', suspendedListingId)));
    await assertSucceeds(getDocs(collection(adminDb, 'online_service_listings')));
  });

  it('prevents unapproved, suspended, rejected, or foreign users from creating or forging approved listings', async () => {
    await seedMarketplaceData();

    for (const badUid of [unapprovedUserUid, suspendedProviderUid, rejectedProviderUid, customerUid]) {
      const badDb = testEnv.authenticatedContext(badUid, { email_verified: true }).firestore();
      await assertFails(
        setDoc(doc(badDb, 'online_service_listings', `forged_${badUid}`), {
          id: `forged_${badUid}`,
          providerId: badUid,
          categoryId: 'business_corporate',
          title: 'Forged Listing',
          startingPriceMWK: 10000,
          status: 'active',
          providerStatus: 'approved',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        })
      );
      // Provider cannot self-create approved profile document either
      await assertFails(
        setDoc(doc(badDb, 'online_provider_profiles', badUid), {
          id: badUid,
          uid: badUid,
          professionalDisplayName: 'Self Approved',
          status: 'approved',
        })
      );
    }

    // Approved provider cannot create listing on behalf of another provider
    const approvedDb = testEnv.authenticatedContext(approvedProviderUid, { email_verified: true }).firestore();
    await assertFails(
      setDoc(doc(approvedDb, 'online_service_listings', 'impersonated_listing'), {
        id: 'impersonated_listing',
        providerId: customerUid,
        categoryId: 'business_corporate',
        title: 'Impersonated Listing',
        startingPriceMWK: 10000,
        status: 'active',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );

    // Approved provider cannot inject admin approval metadata fields or forge mismatched providerModerationVersion when creating listing
    await assertFails(
      setDoc(doc(approvedDb, 'online_service_listings', 'listing_with_forged_meta'), {
        id: 'listing_with_forged_meta',
        providerId: approvedProviderUid,
        categoryId: 'business_corporate',
        title: 'Legit Title',
        startingPriceMWK: 10000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
        approvedBy: approvedProviderUid,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(
      setDoc(doc(approvedDb, 'online_service_listings', 'listing_missing_epoch'), {
        id: 'listing_missing_epoch',
        providerId: approvedProviderUid,
        categoryId: 'business_corporate',
        title: 'Missing Epoch Version',
        startingPriceMWK: 10000,
        status: 'active',
        providerStatus: 'approved',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
    await assertFails(
      setDoc(doc(approvedDb, 'online_service_listings', 'listing_forged_future_epoch'), {
        id: 'listing_forged_future_epoch',
        providerId: approvedProviderUid,
        categoryId: 'business_corporate',
        title: 'Forged Future Epoch',
        startingPriceMWK: 10000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 99,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      })
    );
  });

  it('prevents providers from modifying protected approval fields on applications, profiles, or listings while allowing legitimate owner & admin edits', async () => {
    await seedMarketplaceData();
    const unapprovedDb = testEnv.authenticatedContext(unapprovedUserUid, { email_verified: true }).firestore();
    const approvedDb = testEnv.authenticatedContext(approvedProviderUid, { email_verified: true }).firestore();
    const suspendedDb = testEnv.authenticatedContext(suspendedProviderUid, { email_verified: true }).firestore();
    const adminDb = testEnv.authenticatedContext(adminUid).firestore();

    // Applicant cannot self-approve application or alter adminNotes
    await assertFails(
      updateDoc(doc(unapprovedDb, 'online_provider_applications', `op-app-${unapprovedUserUid}`), {
        status: 'approved',
      })
    );
    await assertFails(
      updateDoc(doc(unapprovedDb, 'online_provider_applications', `op-app-${unapprovedUserUid}`), {
        adminNotes: 'Self approved',
      })
    );

    // Approved provider cannot alter providerStatus, providerModerationVersion, or inject admin approval fields on their listing
    await assertFails(
      updateDoc(doc(approvedDb, 'online_service_listings', approvedListingId), {
        providerStatus: 'suspended',
      })
    );
    await assertFails(
      updateDoc(doc(approvedDb, 'online_service_listings', approvedListingId), {
        providerModerationVersion: 99,
      })
    );
    await assertFails(
      updateDoc(doc(approvedDb, 'online_service_listings', approvedListingId), {
        adminNotes: 'Tampered',
      })
    );

    // Suspended provider cannot reactivate their suspended listing
    await assertFails(
      updateDoc(doc(suspendedDb, 'online_service_listings', suspendedListingId), {
        providerStatus: 'approved',
      })
    );

    // Approved provider CAN update permitted content/status fields
    await assertSucceeds(
      updateDoc(doc(approvedDb, 'online_service_listings', approvedListingId), {
        title: 'Updated Corporate Business Plan',
        status: 'paused',
        updatedAt: '2026-01-02T00:00:00.000Z',
      })
    );

    // Active admin CAN approve profile and propagate providerStatus to listings
    await assertSucceeds(
      setDoc(doc(adminDb, 'online_provider_profiles', unapprovedUserUid), {
        id: unapprovedUserUid,
        uid: unapprovedUserUid,
        professionalDisplayName: 'Newly Approved Studio',
        status: 'approved',
        moderationVersion: 1,
        minValidListingVersion: 0,
      })
    );
    await assertSucceeds(
      updateDoc(doc(adminDb, 'online_service_listings', suspendedListingId), {
        status: 'suspended',
        providerStatus: 'suspended',
        updatedAt: '2026-01-02T00:00:00.000Z',
      })
    );
  });

  it('enforces epoch invalidation on direct get, owner update, and post-reapproval creation after suspension-then-reapproval', async () => {
    await seedMarketplaceData();
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const customerDb = testEnv.authenticatedContext(customerUid, { email_verified: true }).firestore();
    const providerDb = testEnv.authenticatedContext(approvedProviderUid, { email_verified: true }).firestore();

    // Simulate an escaped pre-suspension listing (v1, active/approved) and a suspended listing,
    // after approvedProviderUid underwent v2 suspension and v3 reapproval (minValidListingVersion: 3).
    const escapedListingId = 'listing_escaped_v1';
    const suspendedOldListingId = 'listing_suspended_old_v1';
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'online_provider_profiles', approvedProviderUid), {
        id: approvedProviderUid,
        uid: approvedProviderUid,
        professionalDisplayName: 'Approved Studio',
        status: 'approved',
        moderationVersion: 3,
        minValidListingVersion: 3,
      });
      await setDoc(doc(db, 'online_service_listings', escapedListingId), {
        id: escapedListingId,
        providerId: approvedProviderUid,
        providerName: 'Approved Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Escaped Stale Epoch Listing',
        description: 'Escaped sweep during suspension',
        startingPriceMWK: 20000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
      await setDoc(doc(db, 'online_service_listings', suspendedOldListingId), {
        id: suspendedOldListingId,
        providerId: approvedProviderUid,
        providerName: 'Approved Studio',
        categoryId: 'business_corporate',
        categoryTitle: 'Business and Corporate Services',
        title: 'Previously Suspended Listing',
        description: 'Suspended at v2',
        startingPriceMWK: 20000,
        status: 'suspended',
        providerStatus: 'suspended',
        providerModerationVersion: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-02T00:00:00.000Z',
      });
    });

    // Even after provider is reapproved at v3, unauthenticated and customer direct get on escaped v1 listing MUST fail
    await assertFails(getDoc(doc(unauthDb, 'online_service_listings', escapedListingId)));
    await assertFails(getDoc(doc(customerDb, 'online_service_listings', escapedListingId)));

    // Owner CANNOT reactivate suspended listing OR update an old-epoch escaped listing OR bump its epoch version
    await assertFails(
      updateDoc(doc(providerDb, 'online_service_listings', suspendedOldListingId), {
        status: 'active',
        updatedAt: '2026-01-03T00:00:00.000Z',
      })
    );
    await assertFails(
      updateDoc(doc(providerDb, 'online_service_listings', escapedListingId), {
        title: 'Trying to keep stale listing alive',
        updatedAt: '2026-01-03T00:00:00.000Z',
      })
    );
    await assertFails(
      updateDoc(doc(providerDb, 'online_service_listings', escapedListingId), {
        providerModerationVersion: 3,
        updatedAt: '2026-01-03T00:00:00.000Z',
      })
    );

    // Provider creating a new listing with stale providerModerationVersion: 1 fails
    await assertFails(
      setDoc(doc(providerDb, 'online_service_listings', 'listing_stale_create_v1'), {
        id: 'listing_stale_create_v1',
        providerId: approvedProviderUid,
        categoryId: 'business_corporate',
        title: 'Stale Version Create',
        startingPriceMWK: 25000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 1,
        createdAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-03T00:00:00.000Z',
      })
    );

    // Legitimate new listing stamped with providerModerationVersion: 3 succeeds and is publicly readable via get
    await assertSucceeds(
      setDoc(doc(providerDb, 'online_service_listings', 'listing_valid_v3'), {
        id: 'listing_valid_v3',
        providerId: approvedProviderUid,
        categoryId: 'business_corporate',
        title: 'Valid Post-Reapproval Listing',
        startingPriceMWK: 25000,
        status: 'active',
        providerStatus: 'approved',
        providerModerationVersion: 3,
        createdAt: '2026-01-03T00:00:00.000Z',
        updatedAt: '2026-01-03T00:00:00.000Z',
      })
    );
    await assertSucceeds(getDoc(doc(unauthDb, 'online_service_listings', 'listing_valid_v3')));
    await assertSucceeds(getDoc(doc(customerDb, 'online_service_listings', 'listing_valid_v3')));
  });
});
