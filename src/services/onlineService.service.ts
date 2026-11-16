import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  setDoc, 
  updateDoc, 
  query, 
  where, 
  orderBy, 
  serverTimestamp 
} from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { 
  OnlineServiceCategory, 
  OnlineServiceListing, 
  OnlineServiceProviderProfile, 
  OnlineProviderApplicationStatus 
} from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
    },
    operationType,
    path
  };
  console.error('Firestore Error in OnlineServiceService: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const ONLINE_SERVICE_CATEGORIES: OnlineServiceCategory[] = [
  {
    id: 'business_corporate',
    title: 'Business and Corporate Services',
    shortDescription: 'Professional business plans, proposals, company profiles, reports, and feasibility studies.',
    fullDescription: 'Expert business documentation and corporate advisory services tailored for Malawian enterprises, SMEs, and startups seeking funding or formal incorporation.',
    iconName: 'Briefcase',
    basePriceMWK: 15000,
    popularExamples: ['Business Plans', 'Company Profiles', 'Tender & Bid Documents', 'Feasibility Studies']
  },
  {
    id: 'career_services',
    title: 'Career Services',
    shortDescription: 'Professional CV and résumé writing, cover letters, and LinkedIn profile optimization.',
    fullDescription: 'Stand out to top employers and international organizations with polished, recruiter-approved career documents and interview coaching.',
    iconName: 'FileText',
    basePriceMWK: 8000,
    popularExamples: ['Executive Résumé', 'Cover Letters', 'LinkedIn Profile Polish', 'Interview Preparation']
  },
  {
    id: 'design_creative',
    title: 'Design and Creative Services',
    shortDescription: 'Graphic design, logo & brand identity, presentation design, and marketing collateral.',
    fullDescription: 'Eye-catching visual designs and professional brand assets created by top Malawian creative professionals.',
    iconName: 'Palette',
    basePriceMWK: 12000,
    popularExamples: ['Logo & Brand Identity', 'Pitch Deck Presentations', 'Social Media Graphics', 'Flyers & Brochures']
  },
  {
    id: 'admin_data',
    title: 'Administrative and Data Services',
    shortDescription: 'Data entry, data cleaning, transcription, virtual assistance, and spreadsheet preparation.',
    fullDescription: 'Reliable back-office support, accurate data entry, financial spreadsheet modeling, and transcription services.',
    iconName: 'Database',
    basePriceMWK: 7000,
    popularExamples: ['Data Cleaning & Entry', 'Audio Transcription', 'Advanced Excel Modeling', 'Document Proofreading']
  },
  {
    id: 'research_learning',
    title: 'Research and Learning Support',
    shortDescription: 'Legitimate research guidance, study notes, educational tutoring, and presentation feedback.',
    fullDescription: 'Ethical academic tutoring, literature research guidance, and structured learning support. Compliant with strict academic integrity standards.',
    iconName: 'GraduationCap',
    basePriceMWK: 10000,
    popularExamples: ['Research Guidance', 'Subject Tutoring', 'Study Notes & Summaries', 'Presentation Feedback']
  }
];

export const DEMO_ONLINE_LISTINGS: OnlineServiceListing[] = [
  {
    id: 'ols-101',
    providerId: 'prov-malawi-01',
    providerName: 'Chikondi Phiri',
    providerAvatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    providerRating: 4.9,
    categoryId: 'business_corporate',
    categoryTitle: 'Business and Corporate Services',
    title: 'Comprehensive Business Plan & Financial Projections for Malawian SMEs',
    description: 'Get a bank-ready business plan complete with 3-year cash flow projections, market analysis, and executive summary tailored for National Bank, FDH, or investor pitching.',
    scopeOfWork: 'Detailed review of business concept, financial modeling in Excel, and 25-page comprehensive PDF business plan document.',
    deliverables: ['Full Business Plan PDF', 'Excel Financial Model', 'Pitch Deck Outline'],
    turnaroundTime: '5 Business Days',
    startingPriceMWK: 45000,
    revisionsIncluded: 3,
    customerRequirements: 'Brief description of your business idea, target market, and initial capital requirements.',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ols-102',
    providerId: 'prov-malawi-02',
    providerName: 'Tadala Banda',
    providerAvatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    providerRating: 4.8,
    categoryId: 'career_services',
    categoryTitle: 'Career Services',
    title: 'Executive CV, Cover Letter & LinkedIn Overhaul',
    description: 'Transform your CV into an engaging, achievement-oriented professional document that passes ATS scanners and impresses hiring managers.',
    scopeOfWork: 'One-on-one consultation, complete CV rewrite, custom cover letter template, and LinkedIn profile optimization guide.',
    deliverables: ['Optimized CV (Word & PDF)', 'Tailored Cover Letter', 'LinkedIn Optimization Checklist'],
    turnaroundTime: '2 Business Days',
    startingPriceMWK: 12000,
    revisionsIncluded: 2,
    customerRequirements: 'Current CV or work history details, target job roles, and career goals.',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ols-103',
    providerId: 'prov-malawi-03',
    providerName: 'Madalitso Moyo',
    providerAvatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150',
    providerRating: 5.0,
    categoryId: 'design_creative',
    categoryTitle: 'Design and Creative Services',
    title: 'Modern Brand Identity & Logo Package for African Businesses',
    description: 'Professional logo design, color palette selection, typography guidelines, and social media starter kit to establish your brand.',
    scopeOfWork: 'Discovery call, 3 initial logo concepts, vector source files, and brand style guide.',
    deliverables: ['Vector Logo Files (AI, EPS, PNG, SVG)', 'Brand Guidelines PDF', 'Social Media Profile Banners'],
    turnaroundTime: '4 Business Days',
    startingPriceMWK: 25000,
    revisionsIncluded: 4,
    customerRequirements: 'Brand values, preferred colors, and examples of logos you admire.',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ols-104',
    providerId: 'prov-malawi-04',
    providerName: 'Chimwemwe Nkhoma',
    providerAvatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150',
    providerRating: 4.9,
    categoryId: 'admin_data',
    categoryTitle: 'Administrative and Data Services',
    title: 'Advanced Excel Spreadsheet Automation & Data Cleaning',
    description: 'Custom spreadsheet creation with automated formulas, pivot tables, charts, and data cleaning for inventory, payroll, or sales tracking.',
    scopeOfWork: 'Requirements analysis, custom spreadsheet development, formula validation, and user walkthrough.',
    deliverables: ['Fully Functional Excel Workbook (.xlsx)', 'PDF User Instructions'],
    turnaroundTime: '3 Business Days',
    startingPriceMWK: 15000,
    revisionsIncluded: 2,
    customerRequirements: 'Sample data files and specific reporting needs.',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  },
  {
    id: 'ols-105',
    providerId: 'prov-malawi-05',
    providerName: 'Dr. Kondwani Manda',
    providerAvatarUrl: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=150',
    providerRating: 5.0,
    categoryId: 'research_learning',
    categoryTitle: 'Research and Learning Support',
    title: 'Ethical Academic Research Guidance & Literature Review Support',
    description: 'Professional guidance on research methodology, literature review structuring, citation formatting (APA/Harvard), and constructive feedback.',
    scopeOfWork: 'Review of research proposal, structural feedback notes, methodology suggestions, and citation check.',
    deliverables: ['Detailed Feedback Report', 'Annotated Outline & Bibliography Suggestions'],
    turnaroundTime: '5 Business Days',
    startingPriceMWK: 30000,
    revisionsIncluded: 2,
    customerRequirements: 'Research topic, thesis statement, and university guidelines. (Strictly adheres to academic integrity policies: no ghostwriting or plagiarism).',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  }
];

export class OnlineServiceService {
  public static async getCategories(): Promise<OnlineServiceCategory[]> {
    try {
      const snap = await getDocs(collection(db, 'online_service_categories'));
      if (snap.empty) {
        return ONLINE_SERVICE_CATEGORIES;
      }
      return snap.docs.map(d => d.data() as OnlineServiceCategory);
    } catch (error) {
      console.warn('Using fallback categories due to Firestore fetch or offline state');
      return ONLINE_SERVICE_CATEGORIES;
    }
  }

  public static async getListings(categoryId?: string): Promise<OnlineServiceListing[]> {
    try {
      const ref = collection(db, 'online_service_listings');
      let q = query(ref, where('status', '==', 'active'));
      const snap = await getDocs(q);
      let listings = snap.empty 
        ? DEMO_ONLINE_LISTINGS 
        : snap.docs.map(d => d.data() as OnlineServiceListing);

      if (categoryId && categoryId !== 'all') {
        listings = listings.filter(l => l.categoryId === categoryId);
      }
      return listings;
    } catch (error) {
      console.warn('Using fallback listings due to Firestore fetch or offline state');
      let listings = DEMO_ONLINE_LISTINGS;
      if (categoryId && categoryId !== 'all') {
        listings = listings.filter(l => l.categoryId === categoryId);
      }
      return listings;
    }
  }

  public static async getListingById(listingId: string): Promise<OnlineServiceListing | null> {
    try {
      const docRef = doc(db, 'online_service_listings', listingId);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        return snap.data() as OnlineServiceListing;
      }
      return DEMO_ONLINE_LISTINGS.find(l => l.id === listingId) || null;
    } catch (error) {
      return DEMO_ONLINE_LISTINGS.find(l => l.id === listingId) || null;
    }
  }

  public static async submitProviderApplication(applicationData: Omit<OnlineServiceProviderProfile, 'id' | 'status' | 'rating' | 'completedProjectsCount' | 'createdAt' | 'updatedAt'>): Promise<string> {
    try {
      const uid = auth.currentUser?.uid || applicationData.uid;
      if (!uid) {
        throw new Error('User must be authenticated to apply as an online service provider.');
      }

      const appId = `op-app-${uid}`;
      const profileDoc: OnlineServiceProviderProfile = {
        ...applicationData,
        id: uid,
        uid,
        status: 'submitted',
        rating: 5.0,
        completedProjectsCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'online_provider_applications', appId), profileDoc);
      await setDoc(doc(db, 'online_provider_profiles', uid), profileDoc, { merge: true });
      return appId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_provider_applications');
      return '';
    }
  }

  public static async createServiceListing(listingData: Omit<OnlineServiceListing, 'id' | 'createdAt' | 'updatedAt'>): Promise<string> {
    try {
      const listingId = `ols-${Date.now()}`;
      // Enforce minimum K5,000 service fee rule
      const validatedPrice = Math.max(5000, listingData.startingPriceMWK || 5000);

      const listingDoc: OnlineServiceListing = {
        ...listingData,
        id: listingId,
        startingPriceMWK: validatedPrice,
        status: 'active', // Approved provider listings go live or pending approval
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await setDoc(doc(db, 'online_service_listings', listingId), listingDoc);
      return listingId;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'online_service_listings');
      return '';
    }
  }

  public static async updateApplicationStatus(providerUid: string, status: OnlineProviderApplicationStatus, adminNotes?: string): Promise<void> {
    try {
      const appRef = doc(db, 'online_provider_applications', `op-app-${providerUid}`);
      const profRef = doc(db, 'online_provider_profiles', providerUid);

      await updateDoc(appRef, { status, adminNotes: adminNotes || '', updatedAt: new Date().toISOString() });
      await updateDoc(profRef, { status, adminNotes: adminNotes || '', updatedAt: new Date().toISOString() });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `online_provider_applications/op-app-${providerUid}`);
    }
  }
}
