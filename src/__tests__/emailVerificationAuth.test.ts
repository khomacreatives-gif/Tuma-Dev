import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCreateUserWithEmailAndPassword = vi.fn();
const mockSendEmailVerification = vi.fn();
const mockSignOut = vi.fn();
const mockSetDoc = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const mockGetDoc = vi.fn();
const mockUpdateDoc = vi.fn<(...args: unknown[]) => Promise<void>>(async () => undefined);
const mockDoc = vi.fn((_db: unknown, col: string, id: string) => ({ col, id }));

let mockCurrentUser: {
  uid: string;
  email: string;
  emailVerified: boolean;
  reload: ReturnType<typeof vi.fn>;
  getIdToken: ReturnType<typeof vi.fn>;
} | null = null;

vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: (...args: unknown[]) =>
    mockCreateUserWithEmailAndPassword(...args),
  signInWithEmailAndPassword: vi.fn(),
  signOut: (...args: unknown[]) => mockSignOut(...args),
  sendPasswordResetEmail: vi.fn(),
  sendEmailVerification: (...args: unknown[]) => mockSendEmailVerification(...args),
  onAuthStateChanged: vi.fn(() => () => undefined),
}));

vi.mock('firebase/firestore', () => ({
  doc: (...args: unknown[]) => mockDoc(...(args as [unknown, string, string])),
  getDoc: (...args: unknown[]) => mockGetDoc(...args),
  setDoc: (...args: unknown[]) => mockSetDoc(...args),
  updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
  serverTimestamp: () => 'SERVER_TS',
}));

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return mockCurrentUser;
    },
  },
  db: { __mockDb: true },
  googleProvider: {},
}));

const mockUseAuth = vi.fn();
vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

import { AuthService } from '../services/auth.service';
import { EmailVerificationRequiredCard } from '../components/auth/EmailVerificationRequiredCard';

describe('TUMA Priority 2 Registration & Email Verification Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = null;
  });

  it('creates customer profile before sending verification email and reports explicit sent outcome', async () => {
    const callOrder: string[] = [];
    const createdUser = {
      uid: 'cust-reg-1',
      email: 'newcust@tumamw.com',
      emailVerified: false,
      reload: vi.fn(async () => undefined),
      getIdToken: vi.fn(async () => 'id-token'),
    };
    mockCreateUserWithEmailAndPassword.mockResolvedValue({ user: createdUser });
    mockSetDoc.mockImplementation(async () => {
      callOrder.push('setDoc');
    });
    mockSendEmailVerification.mockImplementation(async () => {
      callOrder.push('sendEmailVerification');
    });

    const result = await AuthService.registerCustomer({
      email: 'newcust@tumamw.com',
      password: 'Password123!',
      fullName: 'New Customer',
      phoneNumber: '+265999000111',
      cityHub: 'Lilongwe',
    });

    expect(callOrder).toEqual(['setDoc', 'sendEmailVerification']);
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(result.profile.uid).toBe('cust-reg-1');
    expect(result.profile.role).toBe('customer');
    expect(result.emailVerification).toMatchObject({
      status: 'sent',
    });
    expect(result.emailVerification.message).toContain('newcust@tumamw.com');
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('persists runner profile and never silently ignores sendEmailVerification failure', async () => {
    const createdUser = {
      uid: 'runner-reg-1',
      email: 'newrunner@tumamw.com',
      emailVerified: false,
      reload: vi.fn(async () => undefined),
      getIdToken: vi.fn(async () => 'id-token'),
    };
    mockCreateUserWithEmailAndPassword.mockResolvedValue({ user: createdUser });
    mockSendEmailVerification.mockRejectedValue(
      Object.assign(new Error('Too many requests'), { code: 'auth/too-many-requests' })
    );

    const result = await AuthService.registerRunner({
      email: 'newrunner@tumamw.com',
      password: 'Password123!',
      fullName: 'New Runner',
      phoneNumber: '+265888111222',
    });

    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(result.profile.role).toBe('runner');
    expect(result.profile.accountStatus).toBe('pending');
    expect(result.emailVerification.status).toBe('failed');
    expect(result.emailVerification.code).toBe('auth/too-many-requests');
    expect(result.emailVerification.message).toMatch(/Too many verification email requests/i);
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it('reloads user before resending, handles already_verified with token refresh, and throws mapped errors on resend failure', async () => {
    // 1. Signed-out guard
    await expect(AuthService.verifyEmail()).rejects.toMatchObject({
      code: 'auth/no-current-user',
    });

    // 2. Reload detects user already verified -> force token refresh without resending
    mockCurrentUser = {
      uid: 'u-verified-1',
      email: 'verified@tumamw.com',
      emailVerified: false,
      reload: vi.fn(async () => {
        if (mockCurrentUser) mockCurrentUser.emailVerified = true;
      }),
      getIdToken: vi.fn(async () => 'fresh-verified-jwt'),
    };
    const alreadyRes = await AuthService.verifyEmail();
    expect(alreadyRes.status).toBe('already_verified');
    expect(mockCurrentUser.reload).toHaveBeenCalledTimes(1);
    expect(mockCurrentUser.getIdToken).toHaveBeenCalledWith(true);
    expect(mockSendEmailVerification).not.toHaveBeenCalled();

    // 3. Unverified user network error throws mapped error cleanly
    mockCurrentUser = {
      uid: 'u-unverified-1',
      email: 'unverified@tumamw.com',
      emailVerified: false,
      reload: vi.fn(async () => undefined),
      getIdToken: vi.fn(async () => 'jwt'),
    };
    mockSendEmailVerification.mockRejectedValueOnce(
      Object.assign(new Error('Network error'), { code: 'auth/network-request-failed' })
    );
    await expect(AuthService.verifyEmail()).rejects.toMatchObject({
      code: 'auth/network-request-failed',
      message: expect.stringMatching(/Network error while sending the verification email/i),
    });
  });

  it('refreshes verification status by reloading Firebase Auth user and refreshing ID token only once verified', async () => {
    mockCurrentUser = {
      uid: 'u-refresh-1',
      email: 'refresh@tumamw.com',
      emailVerified: false,
      reload: vi.fn(async () => undefined),
      getIdToken: vi.fn(async () => 'fresh-jwt'),
    };

    const stillUnverified = await AuthService.refreshVerificationStatus();
    expect(stillUnverified).toEqual({
      emailVerified: false,
      email: 'refresh@tumamw.com',
    });
    expect(mockCurrentUser.reload).toHaveBeenCalledTimes(1);
    expect(mockCurrentUser.getIdToken).not.toHaveBeenCalled();

    mockCurrentUser.reload.mockImplementationOnce(async () => {
      if (mockCurrentUser) mockCurrentUser.emailVerified = true;
    });
    const nowVerified = await AuthService.refreshVerificationStatus();
    expect(nowVerified).toEqual({
      emailVerified: true,
      email: 'refresh@tumamw.com',
    });
    expect(mockCurrentUser.getIdToken).toHaveBeenCalledWith(true);
  });

  it('renders EmailVerificationRequiredCard with clear verification status, failure alert, resend, refresh, and sign-out actions', () => {
    mockUseAuth.mockReturnValue({
      user: { uid: 'u-1', email: 'pending@tumamw.com', emailVerified: false },
      profile: { uid: 'u-1', email: 'pending@tumamw.com', role: 'customer', accountStatus: 'active' },
      emailVerified: false,
      checkingVerification: false,
      refreshVerificationStatus: vi.fn(),
      resendVerificationEmail: vi.fn(),
      signOut: vi.fn(),
    });

    const html = renderToStaticMarkup(
      React.createElement(EmailVerificationRequiredCard, {
        initialVerificationOutcome: {
          status: 'failed',
          code: 'auth/too-many-requests',
          message: 'Verification email rate limited; please retry shortly.',
        },
      })
    );

    expect(html).toContain('Email Verification Required');
    expect(html).toContain('pending@tumamw.com');
    expect(html).toContain('Verification email rate limited; please retry shortly.');
    expect(html).toContain('I&#x27;ve Verified — Check Status');
    expect(html).toContain('Resend Verification Email');
    expect(html).toContain('Sign Out');
  });
});
