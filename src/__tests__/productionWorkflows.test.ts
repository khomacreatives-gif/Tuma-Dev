import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserProfile } from '../types';
import * as workspaceAccess from '../lib/workspaceAccess';

const {
  canAccessCustomerWorkspace,
  canAccessRunnerDispatchPortal,
  canAccessRunnerWorkspace,
  isApprovedActiveRunner,
  isDemoModeAllowed,
  resolvePostAuthDestination,
} = workspaceAccess;

let mockCurrentUser: {
  uid: string;
  email: string;
  emailVerified?: boolean;
  isAnonymous?: boolean;
  getIdToken: () => Promise<string>;
} | null = {
  uid: 'user-uid-1',
  email: 'user@tuma.mw',
  emailVerified: true,
  isAnonymous: false,
  getIdToken: async () => 'firebase-id-token-123',
};

const mockGetDoc = vi.fn();
const mockSetDoc = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const mockUpdateDoc = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const mockGetDocs = vi.fn();
const mockDoc = vi.fn((_db: unknown, col: string, id: string) => ({ col, id }));
const mockCollection = vi.fn((_db: unknown, col: string) => ({ col }));
const mockQuery = vi.fn((ref: unknown, ...constraints: unknown[]) => ({ ref, constraints }));
const mockWhere = vi.fn((field: string, op: string, value: unknown) => ({ field, op, value }));

const mockRunTransaction = vi.fn(
  async (
    _db: unknown,
    updateFn: (tx: {
      get: (...args: unknown[]) => Promise<unknown>;
      set: (...args: unknown[]) => Promise<void>;
    }) => Promise<unknown>
  ) =>
    updateFn({
      get: (...args: unknown[]) => (mockGetDoc as (...a: unknown[]) => Promise<unknown>)(...args),
      set: (...args: unknown[]) => (mockSetDoc as (...a: unknown[]) => Promise<void>)(...args),
    })
);

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (...args: unknown[]) => (mockDoc as (...a: unknown[]) => unknown)(...args),
    collection: (...args: unknown[]) => (mockCollection as (...a: unknown[]) => unknown)(...args),
    query: (...args: unknown[]) => (mockQuery as (...a: unknown[]) => unknown)(...args),
    where: (...args: unknown[]) => (mockWhere as (...a: unknown[]) => unknown)(...args),
    getDoc: (...args: unknown[]) => (mockGetDoc as (...a: unknown[]) => Promise<unknown>)(...args),
    getDocs: (...args: unknown[]) => (mockGetDocs as (...a: unknown[]) => Promise<unknown>)(...args),
    setDoc: (...args: unknown[]) => (mockSetDoc as (...a: unknown[]) => Promise<void>)(...args),
    updateDoc: (...args: unknown[]) => (mockUpdateDoc as (...a: unknown[]) => Promise<void>)(...args),
    runTransaction: (...args: unknown[]) =>
      (mockRunTransaction as (...a: unknown[]) => Promise<unknown>)(...args),
    serverTimestamp: () => 'SERVER_TS',
  };
});

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
  googleProvider: {},
}));

import { AuthService } from '../services/auth.service';
import { OnlineServiceService } from '../services/onlineService.service';
import { PaymentService } from '../services/payment.service';

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'user-uid-1',
    role: 'customer',
    fullName: 'Chifundo Banda',
    email: 'chifundo@tuma.mw',
    accountStatus: 'active',
    emailVerified: true,
    ...overrides,
  };
}

describe('TUMA Production Workflows, Role Separation & Checkout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = {
      uid: 'user-uid-1',
      email: 'user@tuma.mw',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'firebase-id-token-123',
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('strictly separates customer, onboarding runner, approved active runner, suspended runner, and admin workspaces and requires verified email for non-admins', () => {
    const customer = makeProfile({ role: 'customer', accountStatus: 'active' });
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: customer })).toBe(true);
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: false, profile: customer })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: customer })).toBe(false);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: customer })).toBe(false);
    expect(resolvePostAuthDestination(customer, { emailVerified: true })).toBe('customer');
    expect(resolvePostAuthDestination(customer, { emailVerified: false })).toBe('email_verification_required');

    const pendingRunner = makeProfile({
      role: 'runner',
      accountStatus: 'pending',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'in_review',
      operationalApprovalStatus: 'pending',
    });
    expect(isApprovedActiveRunner(pendingRunner)).toBe(false);
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: pendingRunner })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: pendingRunner })).toBe(true);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: false, profile: pendingRunner })).toBe(false);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: pendingRunner })).toBe(false);
    expect(resolvePostAuthDestination(pendingRunner, { emailVerified: true })).toBe('runner_onboarding');
    expect(resolvePostAuthDestination(pendingRunner, { emailVerified: false })).toBe('email_verification_required');

    const approvedRunner = makeProfile({
      role: 'runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });
    expect(isApprovedActiveRunner(approvedRunner)).toBe(true);
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: approvedRunner })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: approvedRunner })).toBe(true);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: approvedRunner })).toBe(true);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, emailVerified: false, profile: approvedRunner })).toBe(false);
    expect(resolvePostAuthDestination(approvedRunner, { emailVerified: true })).toBe('runner_dispatch');
    expect(resolvePostAuthDestination(approvedRunner, { emailVerified: false })).toBe('email_verification_required');

    const suspendedRunner = makeProfile({
      role: 'runner',
      accountStatus: 'suspended',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });
    expect(isApprovedActiveRunner(suspendedRunner)).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: suspendedRunner })).toBe(false);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: suspendedRunner })).toBe(false);
    expect(resolvePostAuthDestination(suspendedRunner, { emailVerified: true })).toBe('unauthorized');

    const opsAdmin = makeProfile({ role: 'operations_admin', accountStatus: 'active' });
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: opsAdmin })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, emailVerified: true, profile: opsAdmin })).toBe(false);
    expect(resolvePostAuthDestination(opsAdmin, { emailVerified: false })).toBe('admin');

    expect(isDemoModeAllowed({ DEV: false, MODE: 'production' })).toBe(false);
    expect(isDemoModeAllowed({ DEV: true, MODE: 'development' })).toBe(true);
  });

  it('blocks AuthService.signInDemo in production mode while preserving admin role rejection', () => {
    vi.spyOn(workspaceAccess, 'isDemoModeAllowed').mockReturnValue(false);

    expect(() => AuthService.signInDemo('admin')).toThrow(
      /Demo sessions cannot grant administrator access/i
    );
    expect(() => AuthService.signInDemo('customer')).toThrow(
      /Demo sessions are disabled in production/i
    );
    expect(() => AuthService.signInDemo('runner')).toThrow(
      /Demo sessions are disabled in production/i
    );
  });

  it('handles OnlineServiceService.submitProviderApplication initial submit, resubmit, and status locks safely', async () => {
    const baseInput = {
      uid: 'user-uid-1',
      fullName: 'Grace Mvula',
      professionalDisplayName: 'Mvula Business Advisory',
      bio: 'Business plans and feasibility studies in Lilongwe.',
      city: 'Lilongwe',
      country: 'Malawi',
      expertiseAreas: ['business_corporate'],
      servicesOffered: ['Business Plans'],
      experienceSummary: '6 years preparing corporate proposals.',
      portfolioSamples: [{ title: 'Corporate Business Plan', url: 'https://example.com/portfolio' }],
      preferredLanguage: 'English' as const,
      availability: 'available' as const,
      contactEmail: 'grace@tuma.mw',
      contactPhone: '+265999112233',
    };

    // 1. Unauthenticated caller rejected
    mockCurrentUser = null;
    await expect(OnlineServiceService.submitProviderApplication(baseInput)).rejects.toThrow(
      /Please sign in/i
    );
    mockCurrentUser = {
      uid: 'user-uid-1',
      email: 'grace@tuma.mw',
      emailVerified: true,
      getIdToken: async () => 'token',
    };

    // 2. Initial creation creates op-app-uid without touching online_provider_profiles
    mockGetDoc.mockResolvedValueOnce({ exists: () => false });
    const appId = await OnlineServiceService.submitProviderApplication(baseInput);
    expect(appId).toBe('op-app-user-uid-1');
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [setTarget, setPayload] = mockSetDoc.mock.calls[0] as unknown as [
      { col: string; id: string },
      Record<string, unknown>
    ];
    expect(setTarget).toEqual({ col: 'online_provider_applications', id: 'op-app-user-uid-1' });
    expect(setPayload.status).toBe('submitted');
    expect(setPayload.completedProjectsCount).toBe(0);
    expect(mockSetDoc.mock.calls.some(([t]) => (t as { col: string }).col === 'online_provider_profiles')).toBe(false);

    // 3. Resubmission on rejected application uses updateDoc without mutating createdAt or completedProjectsCount
    vi.clearAllMocks();
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ uid: 'user-uid-1', status: 'rejected', createdAt: '2026-01-01T00:00:00.000Z' }),
    });
    await OnlineServiceService.submitProviderApplication(baseInput);
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const [updTarget, updPayload] = mockUpdateDoc.mock.calls[0] as unknown as [
      { col: string; id: string },
      Record<string, unknown>
    ];
    expect(updTarget).toEqual({ col: 'online_provider_applications', id: 'op-app-user-uid-1' });
    expect(updPayload.status).toBe('submitted');
    expect('createdAt' in updPayload).toBe(false);
    expect('completedProjectsCount' in updPayload).toBe(false);

    // 4. Blocks overwrite when under_review or approved
    for (const lockedStatus of ['under_review', 'approved'] as const) {
      vi.clearAllMocks();
      mockGetDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ uid: 'user-uid-1', status: lockedStatus }),
      });
      await expect(OnlineServiceService.submitProviderApplication(baseInput)).rejects.toThrow(
        /cannot be overwritten/i
      );
      expect(mockSetDoc).not.toHaveBeenCalled();
      expect(mockUpdateDoc).not.toHaveBeenCalled();
    }
  });

  it('delegates OnlineServiceService.updateApplicationStatus to server-side admin moderation endpoint without client-side writes', async () => {
    mockCurrentUser = null;
    await expect(
      OnlineServiceService.updateApplicationStatus('prov-99', 'approved', 'Verified')
    ).rejects.toThrow(/administrator session is required/i);

    mockCurrentUser = {
      uid: 'admin-uid-1',
      email: 'ops@tumamw.com',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'admin-token-xyz',
    };

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/api/online-provider-status');
      expect(init?.method).toBe('PATCH');
      expect((init?.headers as Record<string, string>)?.Authorization).toBe('Bearer admin-token-xyz');
      const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      if (body.status === 'rejected') {
        return new Response(JSON.stringify({ success: true, status: 'rejected' }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true, status: body.status }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await OnlineServiceService.updateApplicationStatus('prov-99', 'rejected', 'Incomplete portfolio link');
    await OnlineServiceService.updateApplicationStatus('prov-99', 'approved', 'Verified portfolio');
    await OnlineServiceService.updateApplicationStatus('prov-99', 'suspended', 'Policy violation');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(mockUpdateDoc).not.toHaveBeenCalled();
    expect(mockSetDoc).not.toHaveBeenCalled();

    // Server permission rejection surfaces error cleanly
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, error: 'permission-denied', message: 'Active admin role required.' }),
        { status: 403 }
      )
    );
    await expect(
      OnlineServiceService.updateApplicationStatus('prov-99', 'approved', 'Unauthorized')
    ).rejects.toThrow(/Active admin role required/i);
  });

  it('completes task and runner promotion PayChangu checkouts via /api/paychangu-init without requiring VITE_PAYCHANGU_PUBLIC_KEY', async () => {
    vi.stubEnv('VITE_PAYCHANGU_PUBLIC_KEY', '');
    vi.stubEnv('VITE_PAYCHANGU_CALLBACK_URL', '');

    const assignMock = vi.fn();
    vi.stubGlobal('window', {
      location: {
        origin: 'https://tumamw.com',
        assign: assignMock,
      },
    });

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      if (body.paymentType === 'runner_promotion') {
        return new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-PROMO-1',
            amountMWK: 7500,
            checkout_url: 'https://checkout.paychangu.com/promo-session',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          tx_ref: 'TUMA-TASK-1',
          amountMWK: 6500,
          checkout_url: 'https://checkout.paychangu.com/task-session',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const taskCheckout = await PaymentService.openPayChanguCheckout({
      taskId: 'task-doc-1',
      taskReference: 'TUMA-1001',
      customerName: 'Chifundo Banda',
      customerEmail: 'chifundo@tuma.mw',
      amountMWK: 6500,
    });

    expect(taskCheckout).toEqual({
      txRef: 'TUMA-TASK-1',
      amountMWK: 6500,
      redirected: true,
    });
    expect(assignMock).toHaveBeenCalledWith('https://checkout.paychangu.com/task-session');

    const promoCheckout = await PaymentService.startRunnerPromotionCheckout({
      planKey: 'weekly',
      runnerName: 'Vetted Runner',
      runnerEmail: 'runner@tuma.mw',
    });

    expect(promoCheckout).toEqual({
      txRef: 'TUMA-PROMO-1',
      amountMWK: 7500,
      checkoutUrl: 'https://checkout.paychangu.com/promo-session',
    });
    expect(assignMock).toHaveBeenCalledWith('https://checkout.paychangu.com/promo-session');

    const promoInitCall = fetchMock.mock.calls[1];
    expect(promoInitCall[0]).toBe('/api/paychangu-init');
    expect((promoInitCall[1]?.headers as Record<string, string>)?.Authorization).toBe(
      'Bearer firebase-id-token-123'
    );
  });

  it('loads public listings via server-mediated /api/online-catalogue with no insecure Firestore fallback, and strips forged approval fields in createServiceListing', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toBe('/api/online-catalogue?categoryId=business_corporate&limit=50');
      return new Response(
        JSON.stringify({
          success: true,
          listings: [
            {
              id: 'ols-approved',
              providerId: 'prov-approved',
              categoryId: 'business_corporate',
              status: 'active',
              providerStatus: 'approved',
              title: 'Approved Business Plan',
            },
          ],
          hasMore: false,
          nextCursor: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const listings = await OnlineServiceService.getListings('business_corporate');
    expect(listings).toHaveLength(1);
    expect(listings[0].id).toBe('ols-approved');
    expect(mockGetDocs).not.toHaveBeenCalled();

    // When the server catalogue endpoint fails, getListings MUST throw cleanly and NEVER fall back to client Firestore list
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ success: false, message: 'Service temporarily unavailable.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } }
      )
    );
    await expect(OnlineServiceService.getListings('business_corporate')).rejects.toThrow(
      /Service temporarily unavailable/i
    );
    expect(mockGetDocs).not.toHaveBeenCalled();

    // Unapproved provider is rejected before writing a listing
    vi.clearAllMocks();
    mockCurrentUser = {
      uid: 'prov-pending',
      email: 'pending@tuma.mw',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'token-pending',
    };
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ uid: 'prov-pending', status: 'submitted' }),
    });

    await expect(
      OnlineServiceService.createServiceListing({
        providerId: 'prov-pending',
        providerName: 'Pending Studio',
        categoryId: 'design_creative',
        categoryTitle: 'Design and Creative Services',
        title: 'Logo Design',
        description: 'Logo creation',
        scopeOfWork: '3 concepts',
        deliverables: ['SVG', 'PNG'],
        turnaroundTime: '3 days',
        startingPriceMWK: 15000,
        revisionsIncluded: 2,
        customerRequirements: 'Brand name',
        status: 'active',
      })
    ).rejects.toThrow(/Only approved online service providers/i);
    expect(mockSetDoc).not.toHaveBeenCalled();

    // Approved provider listing strips injected approval/admin fields and stamps providerModerationVersion from transaction read
    vi.clearAllMocks();
    mockCurrentUser = {
      uid: 'prov-approved',
      email: 'approved@tuma.mw',
      emailVerified: true,
      isAnonymous: false,
      getIdToken: async () => 'token-approved',
    };
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ uid: 'prov-approved', status: 'approved', moderationVersion: 3, minValidListingVersion: 3 }),
    });

    await OnlineServiceService.createServiceListing({
      providerId: 'prov-approved',
      providerName: 'Approved Studio',
      categoryId: 'design_creative',
      categoryTitle: 'Design and Creative Services',
      title: 'Brand Kit',
      description: 'Complete identity',
      scopeOfWork: 'Logo and guide',
      deliverables: ['PDF', 'SVG'],
      turnaroundTime: '5 days',
      startingPriceMWK: 20000,
      revisionsIncluded: 2,
      customerRequirements: 'Brief',
      status: 'paused',
      adminNotes: 'forged',
      approvedBy: 'self',
      providerRating: 5,
    } as never);

    expect(mockRunTransaction).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const [, writtenDoc] = mockSetDoc.mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>
    ];
    expect(writtenDoc.status).toBe('active');
    expect(writtenDoc.providerStatus).toBe('approved');
    expect(writtenDoc.providerModerationVersion).toBe(3);
    expect('adminNotes' in writtenDoc).toBe(false);
    expect('approvedBy' in writtenDoc).toBe(false);
    expect('providerRating' in writtenDoc).toBe(false);

    // If provider is concurrently suspended before transaction commits/reads profile, creation aborts without writing listing
    vi.clearAllMocks();
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ uid: 'prov-approved', status: 'suspended', moderationVersion: 4, minValidListingVersion: 5 }),
    });
    await expect(
      OnlineServiceService.createServiceListing({
        providerId: 'prov-approved',
        providerName: 'Approved Studio',
        categoryId: 'design_creative',
        categoryTitle: 'Design and Creative Services',
        title: 'Concurrent Suspended Attempt',
        description: 'Should abort',
        scopeOfWork: 'Logo',
        deliverables: ['SVG'],
        turnaroundTime: '3 days',
        startingPriceMWK: 20000,
        revisionsIncluded: 1,
        customerRequirements: 'Brief',
        status: 'active',
      })
    ).rejects.toThrow(/Only approved online service providers/i);
    expect(mockSetDoc).not.toHaveBeenCalled();
  });
});

