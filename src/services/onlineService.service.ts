import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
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
    const MAX_PAGES = 5;
    const PAGE_LIMIT = 50;
    const aggregated: OnlineServiceListing[] = [];
    let cursor: string | null = null;

    for (let page = 0; page < MAX_PAGES; page += 1) {
      const params = new URLSearchParams();
      if (categoryId && categoryId !== 'all') {
        params.set('categoryId', categoryId);
      }
      params.set('limit', String(PAGE_LIMIT));
      if (cursor) {
        params.set('cursor', cursor);
      }

      let response: Response;
      try {
        response = await fetch(`/api/online-catalogue?${params.toString()}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
      } catch {
        throw new Error('Unable to reach the online service catalogue right now. Please check your connection and try again.');
      }

      const contentType = response.headers.get('content-type') || '';
      if (response.ok && !contentType.toLowerCase().includes('application/json')) {
        throw new Error(
          'Online service catalogue backend is unavailable. Please ensure the local Firebase Functions Emulator is running on port 5001.'
        );
      }

      const rawBody = await response.text();
      let payload: Record<string, unknown> | null = null;
      if (rawBody.trim()) {
        try {
          const parsed = JSON.parse(rawBody) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            payload = parsed as Record<string, unknown>;
          }
        } catch {
          payload = null;
        }
      }

      if (!response.ok) {
        const serverMessage =
          typeof payload?.message === 'string' && payload.message.trim()
            ? payload.message.trim()
            : null;
        if (response.status === 404) {
          throw new Error(
            serverMessage || 'Online service catalogue endpoint is currently unavailable (HTTP 404).'
          );
        }
        if (response.status === 403) {
          throw new Error(
            serverMessage || 'Access to the online service catalogue was restricted (HTTP 403).'
          );
        }
        if (response.status >= 500) {
          throw new Error(
            serverMessage ||
              `The online service catalogue encountered a server error (HTTP ${response.status}). Please try again.`
          );
        }
        throw new Error(
          serverMessage || `Unable to load online service listings (HTTP ${response.status}).`
        );
      }

      if (!payload || payload.success !== true || !Array.isArray(payload.listings)) {
        throw new Error(`Online service catalogue returned an invalid response (HTTP ${response.status}).`);
      }

      aggregated.push(...(payload.listings as OnlineServiceListing[]));

      const hasMore = payload.hasMore === true;
      const nextCursor = typeof payload.nextCursor === 'string' && payload.nextCursor ? payload.nextCursor : null;
      if (!hasMore || !nextCursor) {
        break;
      }
      cursor = nextCursor;
    }

    return aggregated;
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
      handleFirestoreError(error, OperationType.LIST, 'online_provider_applications');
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
    listingData: Omit<OnlineServiceListing, 'id' | 'createdAt' | 'updatedAt' | 'providerStatus' | 'providerRating' | 'providerModerationVersion'>
  ): Promise<string> {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid || listingData.providerId !== currentUid) {
      throw new Error('Only the authenticated approved provider can create a service listing.');
    }
    try {
      const profileRef = doc(db, 'online_provider_profiles', currentUid);
      const listingId = `ols-${Date.now()}`;
      const listingRef = doc(db, 'online_service_listings', listingId);
      const validatedPrice = Math.max(5000, listingData.startingPriceMWK || 5000);
      const {
        providerStatus: _ignoredProviderStatus,
        providerRating: _ignoredProviderRating,
        providerModerationVersion: _ignoredProviderModerationVersion,
        adminNotes: _ignoredAdminNotes,
        rejectionReason: _ignoredRejectionReason,
        suspensionReason: _ignoredSuspensionReason,
        approvedBy: _ignoredApprovedBy,
        approvedAt: _ignoredApprovedAt,
        reviewedBy: _ignoredReviewedBy,
        reviewedAt: _ignoredReviewedAt,
        ...cleanListingData
      } = listingData as Record<string, unknown>;

      await runTransaction(db, async (transaction) => {
        const profileSnap = await transaction.get(profileRef);
        const profileData = profileSnap.exists() ? (profileSnap.data() as Record<string, unknown>) : null;
        if (!profileSnap.exists() || profileData?.status !== 'approved') {
          throw new Error('Only approved online service providers can publish service listings.');
        }

        const profileModerationVersion =
          typeof profileData.moderationVersion === 'number' &&
          Number.isSafeInteger(profileData.moderationVersion) &&
          profileData.moderationVersion >= 0
            ? profileData.moderationVersion
            : 0;

        const nowIso = new Date().toISOString();
        const listingDoc: OnlineServiceListing = {
          ...(cleanListingData as Omit<OnlineServiceListing, 'id' | 'createdAt' | 'updatedAt'>),
          id: listingId,
          providerId: currentUid,
          startingPriceMWK: validatedPrice,
          status: 'active',
          providerStatus: 'approved',
          providerModerationVersion: profileModerationVersion,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        transaction.set(listingRef, listingDoc);
      });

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
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.uid.startsWith('demo-')) {
      throw new Error('A verified Firebase administrator session is required.');
    }

    const token = await currentUser.getIdToken();
    const res = await fetch('/api/online-provider-status', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        providerUid,
        status,
        adminNotes: adminNotes || '',
      }),
    });

    const rawText = await res.text();
    let payload: Record<string, unknown> = {};
    try {
      payload = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      throw new Error(`Provider moderation endpoint returned an invalid response (HTTP ${res.status}).`);
    }

    if (!res.ok || payload.success === false) {
      throw new Error(
        typeof payload.message === 'string' && payload.message
          ? payload.message
          : `Unable to update online provider status (HTTP ${res.status}).`
      );
    }
  }
}
