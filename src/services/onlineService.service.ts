import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import {
  OnlineServiceCategory,
  OnlineServiceListing,
  OnlineServiceProviderProfile,
  OnlineProviderApplicationStatus,
} from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path,
  };
  console.error('Firestore Error in OnlineServiceService: ', JSON.stringify(errInfo));
  throw new Error(errInfo.error || 'Firestore operation failed.');
}

export const ONLINE_SERVICE_CATEGORIES: OnlineServiceCategory[] = [
  {
    id: 'business_corporate',
    title: 'Business and Corporate Services',
    shortDescription: 'Professional business plans, proposals, company profiles, reports, and feasibility studies.',
    fullDescription: 'Expert business documentation and corporate advisory services tailored for Malawian enterprises, SMEs, and startups seeking funding or formal incorporation.',
    iconName: 'Briefcase',
    basePriceMWK: 15000,
    popularExamples: ['Business Plans', 'Company Profiles', 'Tender & Bid Documents', 'Feasibility Studies'],
  },
  {
    id: 'career_services',
    title: 'Career Services',
    shortDescription: 'Professional CV and résumé writing, cover letters, and LinkedIn profile optimization.',
    fullDescription: 'Stand out to top employers and international organizations with polished, recruiter-approved career documents and interview coaching.',
    iconName: 'FileText',
    basePriceMWK: 8000,
    popularExamples: ['Executive Résumé', 'Cover Letters', 'LinkedIn Profile Polish', 'Interview Preparation'],
  },
  {
    id: 'design_creative',
    title: 'Design and Creative Services',
    shortDescription: 'Graphic design, logo & brand identity, presentation design, and marketing collateral.',
    fullDescription: 'Eye-catching visual designs and professional brand assets created by top Malawian creative professionals.',
    iconName: 'Palette',
    basePriceMWK: 12000,
    popularExamples: ['Logo & Brand Identity', 'Pitch Deck Presentations', 'Social Media Graphics', 'Flyers & Brochures'],
  },
  {
    id: 'admin_data',
    title: 'Administrative and Data Services',
    shortDescription: 'Data entry, data cleaning, transcription, virtual assistance, and spreadsheet preparation.',
    fullDescription: 'Reliable back-office support, accurate data entry, financial spreadsheet modeling, and transcription services.',
    iconName: 'Database',
    basePriceMWK: 7000,
    popularExamples: ['Data Cleaning & Entry', 'Audio Transcription', 'Advanced Excel Modeling', 'Document Proofreading'],
  },
  {
    id: 'research_learning',
    title: 'Research and Learning Support',
    shortDescription: 'Legitimate research guidance, study notes, educational tutoring, and presentation feedback.',
    fullDescription: 'Ethical academic tutoring, literature research guidance, and structured learning support. Compliant with strict academic integrity standards.',
    iconName: 'GraduationCap',
    basePriceMWK: 10000,
    popularExamples: ['Research Guidance', 'Subject Tutoring', 'Study Notes & Summaries', 'Presentation Feedback'],
  },
];

export type OnlineProviderApplicationInput = Omit<
  OnlineServiceProviderProfile,
  'id' | 'status' | 'rating' | 'completedProjectsCount' | 'createdAt' | 'updatedAt'
>;

export class OnlineServiceService {
  public static async getCategories(): Promise<OnlineServiceCategory[]> {
    try {
      const snap = await getDocs(collection(db, 'online_service_categories'));
      if (snap.empty) {
        return ONLINE_SERVICE_CATEGORIES;
      }
      return snap.docs.map((d) => d.data() as OnlineServiceCategory);
    } catch {
      return ONLINE_SERVICE_CATEGORIES;
    }
  }

  public static async getListings(categoryId?: string): Promise<OnlineServiceListing[]> {
    try {
      const ref = collection(db, 'online_service_listings');
      const q = query(
        ref,
        where('status', '==', 'active'),
        where('providerStatus', '==', 'approved')
      );
      const snap = await getDocs(q);
      let listings = snap.docs.map((d) => d.data() as OnlineServiceListing);

      if (categoryId && categoryId !== 'all') {
        listings = listings.filter((l) => l.categoryId === categoryId);
      }
      return listings;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'online_service_listings');
    }
  }

  public static async getListingById(listingId: string): Promise<OnlineServiceListing | null> {
    try {
      const docRef = doc(db, 'online_service_listings', listingId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as OnlineServiceListing;
      }
      return null;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `online_service_listings/${listingId}`);
    }
  }

  public static async getMyProviderApplication(uid: string): Promise<OnlineServiceProviderProfile | null> {
    try {
      const appRef = doc(db, 'online_provider_applications', `op-app-${uid}`);
      const snap = await getDoc(appRef);
      if (!snap.exists()) return null;
      return snap.data() as OnlineServiceProviderProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `online_provider_applications/op-app-${uid}`);
    }
  }

  public static async listProviderApplications(): Promise<OnlineServiceProviderProfile[]> {
    try {
      const snap = await getDocs(collection(db, 'online_provider_applications'));
      const apps = snap.docs.map((d) => d.data() as OnlineServiceProviderProfile);
      return apps.sort((a, b) => {
        const aTime = Date.parse(a.updatedAt || a.createdAt || '') || 0;
        const bTime = Date.parse(b.updatedAt || b.createdAt || '') || 0;
        return bTime - aTime;
      });
    } catch (error) {
      try {
        const currentUid = auth.currentUser?.uid;
        if (currentUid) {
          const q = query(collection(db, 'online_provider_applications'), where('uid', '==', currentUid));
          const snap = await getDocs(q);
          return snap.docs.map((d) => d.data() as OnlineServiceProviderProfile);
        }
      } catch {}
      return [];
    }
  }

  public static async submitProviderApplication(applicationData: OnlineProviderApplicationInput): Promise<string> {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) {
      throw new Error('Please sign in to submit an online service provider application.');
    }
    if (applicationData.uid && applicationData.uid !== currentUid) {
      throw new Error('Authenticated account does not match the applicant profile.');
    }

    const appId = `op-app-${currentUid}`;
    const appRef = doc(db, 'online_provider_applications', appId);
    const nowIso = new Date().toISOString();

    let existingSnap;
    try {
      existingSnap = await getDoc(appRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `online_provider_applications/${appId}`);
    }

    if (existingSnap.exists()) {
      const existing = existingSnap.data() as OnlineServiceProviderProfile;
      if (
        existing.status === 'under_review' ||
        existing.status === 'approved' ||
        existing.status === 'suspended'
      ) {
        throw new Error(
          `Your online provider application is currently "${existing.status.replace('_', ' ')}" and cannot be overwritten.`
        );
      }

      const updatePayload: Record<string, unknown> = {
        fullName: applicationData.fullName,
        professionalDisplayName: applicationData.professionalDisplayName,
        bio: applicationData.bio,
        city: applicationData.city,
        country: applicationData.country,
        expertiseAreas: applicationData.expertiseAreas,
        servicesOffered: applicationData.servicesOffered,
        experienceSummary: applicationData.experienceSummary,
        portfolioSamples: applicationData.portfolioSamples,
        preferredLanguage: applicationData.preferredLanguage,
        availability: applicationData.availability,
        contactEmail: applicationData.contactEmail,
        contactPhone: applicationData.contactPhone,
        status: 'submitted',
        updatedAt: nowIso,
      };
      if (applicationData.avatarUrl) {
        updatePayload.avatarUrl = applicationData.avatarUrl;
      }

      try {
        await updateDoc(appRef, updatePayload);
        return appId;
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `online_provider_applications/${appId}`);
      }
    }

    const profileDoc: OnlineServiceProviderProfile = {
      ...applicationData,
      id: currentUid,
      uid: currentUid,
      status: 'submitted',
      rating: 5.0,
      completedProjectsCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    delete profileDoc.adminNotes;
    delete profileDoc.rejectionReason;
    if (!profileDoc.avatarUrl) {
      delete profileDoc.avatarUrl;
    }

    try {
      await setDoc(appRef, profileDoc);
      return appId;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `online_provider_applications/${appId}`);
    }
  }

  public static async createServiceListing(
    listingData: Omit<OnlineServiceListing, 'id' | 'createdAt' | 'updatedAt'>
  ): Promise<string> {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid || listingData.providerId !== currentUid) {
      throw new Error('Only the authenticated approved provider can create a service listing.');
    }
    try {
      const listingId = `ols-${Date.now()}`;
      const validatedPrice = Math.max(5000, listingData.startingPriceMWK || 5000);

      const listingDoc: OnlineServiceListing & { providerStatus?: string } = {
        ...listingData,
        id: listingId,
        providerId: currentUid,
        startingPriceMWK: validatedPrice,
        status: 'active',
        providerStatus: 'approved',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, 'online_service_listings', listingId), listingDoc);
      return listingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_service_listings');
    }
  }

  public static async updateApplicationStatus(
    providerUid: string,
    status: OnlineProviderApplicationStatus,
    adminNotes?: string
  ): Promise<void> {
    const appRef = doc(db, 'online_provider_applications', `op-app-${providerUid}`);
    let appSnap;
    try {
      appSnap = await getDoc(appRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `online_provider_applications/op-app-${providerUid}`);
    }

    if (!appSnap.exists()) {
      throw new Error('Online provider application not found.');
    }

    const appData = appSnap.data() as OnlineServiceProviderProfile;
    const nowIso = new Date().toISOString();
    const cleanedNotes = adminNotes || '';

    try {
      await updateDoc(appRef, {
        status,
        adminNotes: cleanedNotes,
        updatedAt: nowIso,
      });

      const profRef = doc(db, 'online_provider_profiles', providerUid);
      if (status === 'approved') {
        const existingProfSnap = await getDoc(profRef);
        const preservedCreatedAt = existingProfSnap.exists()
          ? existingProfSnap.data()?.createdAt || appData.createdAt || nowIso
          : appData.createdAt || nowIso;
        const publicProfile: Record<string, unknown> = {
          id: providerUid,
          uid: providerUid,
          professionalDisplayName: appData.professionalDisplayName,
          bio: appData.bio || '',
          city: appData.city,
          country: appData.country || 'Malawi',
          expertiseAreas: Array.isArray(appData.expertiseAreas) ? appData.expertiseAreas : [],
          servicesOffered: Array.isArray(appData.servicesOffered) ? appData.servicesOffered : [],
          experienceSummary: appData.experienceSummary || '',
          portfolioSamples: Array.isArray(appData.portfolioSamples) ? appData.portfolioSamples : [],
          preferredLanguage: appData.preferredLanguage || 'English',
          availability: appData.availability || '',
          rating: typeof appData.rating === 'number' ? appData.rating : 5.0,
          completedProjectsCount:
            typeof appData.completedProjectsCount === 'number' ? appData.completedProjectsCount : 0,
          status: 'approved',
          createdAt: preservedCreatedAt,
          updatedAt: nowIso,
        };
        if (appData.avatarUrl) {
          publicProfile.avatarUrl = appData.avatarUrl;
        }
        // Full overwrite (without merge: true) strips any legacy PII or adminNotes fields
        await setDoc(profRef, publicProfile);

        // Propagate approved providerStatus to all listings of this provider
        const listingsSnap = await getDocs(
          query(collection(db, 'online_service_listings'), where('providerId', '==', providerUid))
        );
        await Promise.all(
          listingsSnap.docs.map((listingDoc) =>
            updateDoc(doc(db, 'online_service_listings', listingDoc.id), {
              providerStatus: 'approved',
              updatedAt: nowIso,
            })
          )
        );
      } else {
        const profSnap = await getDoc(profRef);
        if (profSnap.exists()) {
          await updateDoc(profRef, {
            status,
            updatedAt: nowIso,
          });
        }

        if (status === 'suspended' || status === 'rejected' || status === 'under_review' || status === 'submitted') {
          const listingsSnap = await getDocs(
            query(collection(db, 'online_service_listings'), where('providerId', '==', providerUid))
          );
          await Promise.all(
            listingsSnap.docs.map((listingDoc) =>
              updateDoc(doc(db, 'online_service_listings', listingDoc.id), {
                status: 'suspended',
                providerStatus: status,
                updatedAt: nowIso,
              })
            )
          );
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_provider_applications/op-app-${providerUid}`);
    }
  }
}
