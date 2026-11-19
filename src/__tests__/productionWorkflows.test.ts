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

  it('strictly separates customer, onboarding runner, approved active runner, suspended runner, and admin workspaces', () => {
    const customer = makeProfile({ role: 'customer', accountStatus: 'active' });
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: customer })).toBe(true);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: customer })).toBe(false);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, profile: customer })).toBe(false);
    expect(resolvePostAuthDestination(customer)).toBe('customer');

    const pendingRunner = makeProfile({
      role: 'runner',
      accountStatus: 'pending',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'in_review',
      operationalApprovalStatus: 'pending',
    });
    expect(isApprovedActiveRunner(pendingRunner)).toBe(false);
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: pendingRunner })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: pendingRunner })).toBe(true);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, profile: pendingRunner })).toBe(false);
    expect(resolvePostAuthDestination(pendingRunner)).toBe('runner_onboarding');

    const approvedRunner = makeProfile({
      role: 'runner',
      accountStatus: 'active',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });
    expect(isApprovedActiveRunner(approvedRunner)).toBe(true);
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: approvedRunner })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: approvedRunner })).toBe(true);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, profile: approvedRunner })).toBe(true);
    expect(resolvePostAuthDestination(approvedRunner)).toBe('runner_dispatch');

    const suspendedRunner = makeProfile({
      role: 'runner',
      accountStatus: 'suspended',
      contactVerificationStatus: 'verified',
      identityVerificationStatus: 'approved',
      operationalApprovalStatus: 'approved',
    });
    expect(isApprovedActiveRunner(suspendedRunner)).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: suspendedRunner })).toBe(false);
    expect(canAccessRunnerDispatchPortal({ isAuthenticated: true, isPrototypeSession: false, profile: suspendedRunner })).toBe(false);
    expect(resolvePostAuthDestination(suspendedRunner)).toBe('unauthorized');

    const opsAdmin = makeProfile({ role: 'operations_admin', accountStatus: 'active' });
    expect(canAccessCustomerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: opsAdmin })).toBe(false);
    expect(canAccessRunnerWorkspace({ isAuthenticated: true, isPrototypeSession: false, profile: opsAdmin })).toBe(false);
    expect(resolvePostAuthDestination(opsAdmin)).toBe('admin');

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

  it('publishes sanitized online_provider_profiles only when admin approves and suspends profile + listings on suspend/reject', async () => {
    mockGetDoc
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          id: 'prov-99',
          uid: 'prov-99',
          fullName: 'Dalitso Phiri',
          contactEmail: 'dalitso@private.mw',
          contactPhone: '+265999000111',
          professionalDisplayName: 'Dalitso Design Studio',
          bio: 'Brand design services',
          city: 'Lilongwe',
          country: 'Malawi',
          status: 'submitted',
          completedProjectsCount: 0,
        }),
      })
      .mockResolvedValueOnce({ exists: () => false });
    mockGetDocs.mockResolvedValueOnce({ docs: [] });

    // Rejecting a pending application must NOT write to online_provider_profiles
    await OnlineServiceService.updateApplicationStatus('prov-99', 'rejected', 'Incomplete portfolio link');
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).not.toHaveBeenCalled();

    vi.clearAllMocks();
    mockGetDoc
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          id: 'prov-99',
          uid: 'prov-99',
          fullName: 'Dalitso Phiri',
          contactEmail: 'dalitso@private.mw',
          contactPhone: '+265999000111',
          professionalDisplayName: 'Dalitso Design Studio',
          bio: 'Brand design services',
          city: 'Lilongwe',
          country: 'Malawi',
          status: 'submitted',
          completedProjectsCount: 0,
          createdAt: '2026-01-01T00:00:00.000Z',
        }),
      })
      .mockResolvedValueOnce({ exists: () => false });

    mockGetDocs.mockResolvedValueOnce({ docs: [] });

    // Approving writes application status AND performs full overwrite of sanitized public profile without PII or adminNotes
    await OnlineServiceService.updateApplicationStatus('prov-99', 'approved', 'Verified portfolio');
    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    const setCallArgs = mockSetDoc.mock.calls[0] as unknown[];
    const profTarget = setCallArgs[0] as { col: string; id: string };
    const profPayload = setCallArgs[1] as Record<string, unknown>;
    expect(setCallArgs.length).toBe(2);
    expect(profTarget).toEqual({ col: 'online_provider_profiles', id: 'prov-99' });
    expect(profPayload.status).toBe('approved');
    expect(profPayload.professionalDisplayName).toBe('Dalitso Design Studio');
    expect('adminNotes' in profPayload).toBe(false);
    expect('rejectionReason' in profPayload).toBe(false);
    expect('contactEmail' in profPayload).toBe(false);
    expect('contactPhone' in profPayload).toBe(false);
    expect('fullName' in profPayload).toBe(false);

    // Suspending a previously approved provider updates online_provider_profiles status to suspended AND suspends active listings
    vi.clearAllMocks();
    mockGetDoc
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({
          id: 'prov-99',
          uid: 'prov-99',
          professionalDisplayName: 'Dalitso Design Studio',
          status: 'approved',
        }),
      })
      .mockResolvedValueOnce({
        exists: () => true,
        data: () => ({ id: 'prov-99', status: 'approved' }),
      });
    mockGetDocs.mockResolvedValueOnce({
      docs: [
        { id: 'ols-1', data: () => ({ id: 'ols-1', providerId: 'prov-99', status: 'active' }) },
        { id: 'ols-2', data: () => ({ id: 'ols-2', providerId: 'prov-99', status: 'paused' }) },
      ],
    });
    await OnlineServiceService.updateApplicationStatus('prov-99', 'suspended', 'Policy violation');
    expect(mockUpdateDoc).toHaveBeenCalledTimes(4);
    const [profSuspendTarget, profSuspendPayload] = mockUpdateDoc.mock.calls[1] as unknown as [
      { col: string; id: string },
      Record<string, unknown>
    ];
    expect(profSuspendTarget).toEqual({ col: 'online_provider_profiles', id: 'prov-99' });
    expect(profSuspendPayload.status).toBe('suspended');

    const [listingSuspendTarget, listingSuspendPayload] = mockUpdateDoc.mock.calls[2] as unknown as [
      { col: string; id: string },
      Record<string, unknown>
    ];
    expect(listingSuspendTarget).toEqual({ col: 'online_service_listings', id: 'ols-1' });
    expect(listingSuspendPayload.status).toBe('suspended');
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
});
