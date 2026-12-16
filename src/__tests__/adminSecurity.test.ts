import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { TumaUser } from '../context/AuthContext';
import type { UserProfile } from '../types';
import {
  isActiveSuperAdminProfile,
  resolveAuthorizedSuperAdminActor,
} from '../lib/opsAuthorization';
import {
  DEFAULT_SUPER_ADMIN_EMAIL,
  runSuperAdminBootstrap,
} from '../../scripts/bootstrapSuperAdmin';

const mockGetIdToken = vi.fn(async () => 'firebase-id-token-super');
const mockSendPasswordResetEmail = vi.fn(async () => undefined);
const mockUpdateDoc = vi.fn(async () => undefined);
const mockDoc = vi.fn((_db, col: string, id: string) => ({ col, id }));
const mockHttpsCallable = vi.fn();

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    sendPasswordResetEmail: (...args: unknown[]) => (mockSendPasswordResetEmail as (...a: unknown[]) => Promise<void>)(...args),
  };
});

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (...args: unknown[]) => (mockDoc as (...a: unknown[]) => unknown)(...args),
    updateDoc: (...args: unknown[]) => (mockUpdateDoc as (...a: unknown[]) => Promise<void>)(...args),
    serverTimestamp: () => 'SERVER_TS',
  };
});

vi.mock('firebase/functions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/functions')>();
  return {
    ...actual,
    httpsCallable: (...args: unknown[]) => (mockHttpsCallable as (...a: unknown[]) => unknown)(...args),
  };
});

vi.mock('../lib/firebase', () => ({
  auth: {
    currentUser: {
      uid: 'super-uid-1',
      email: 'info@tumamw.com',
      getIdToken: () => mockGetIdToken(),
    },
  },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
  googleProvider: {},
}));

import { AuthService } from '../services/auth.service';
import { AdminManagementService } from '../services/adminManagement.service';

function makeFirebaseUser(overrides: Partial<TumaUser> = {}): TumaUser {
  return {
    uid: 'super-uid-1',
    email: 'info@tumamw.com',
    displayName: 'Owner',
    emailVerified: true,
    ...overrides,
  } as TumaUser;
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'super-uid-1',
    role: 'super_admin',
    fullName: 'TUMA Owner',
    email: 'info@tumamw.com',
    accountStatus: 'active',
    emailVerified: true,
    ...overrides,
  };
}

function installMockBrowserStorage() {
  const backing = new Map<string, string>();
  const storage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, val: string) => {
      backing.set(key, val);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => backing.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { dispatchEvent: vi.fn() },
    configurable: true,
    writable: true,
  });
  if (typeof globalThis.CustomEvent === 'undefined') {
    Object.defineProperty(globalThis, 'CustomEvent', {
      value: class CustomEvent {
        type: string;
        constructor(type: string) {
          this.type = type;
        }
      },
      configurable: true,
      writable: true,
    });
  }
  return backing;
}

describe('Super Admin Authorization, Session Hardening & Bootstrap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installMockBrowserStorage();
    // Emulator-injected project env (GCLOUD_PROJECT etc. under
    // emulators:exec) would conflict with the bootstrap test's target.
    for (const key of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT', 'FIREBASE_CONFIG', 'FIREBASE_PROJECT_ID']) {
      delete process.env[key];
    }
  });

  it('authorizes strictly active, non-demo super_admin profiles and rejects all other roles/statuses', () => {
    const ok = resolveAuthorizedSuperAdminActor({
      user: makeFirebaseUser(),
      profile: makeProfile(),
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(ok.ok).toBe(true);
    expect(isActiveSuperAdminProfile(makeProfile())).toBe(true);

    for (const role of ['customer', 'runner', 'admin', 'operations_admin'] as const) {
      expect(
        resolveAuthorizedSuperAdminActor({
          user: makeFirebaseUser(),
          profile: makeProfile({ role }),
          isAuthenticated: true,
          isPrototypeSession: false,
        }).ok
      ).toBe(false);
      expect(isActiveSuperAdminProfile(makeProfile({ role }))).toBe(false);
    }

    for (const status of ['pending', 'disabled', 'suspended'] as const) {
      expect(
        resolveAuthorizedSuperAdminActor({
          user: makeFirebaseUser(),
          profile: makeProfile({ accountStatus: status }),
          isAuthenticated: true,
          isPrototypeSession: false,
        }).ok
      ).toBe(false);
      expect(isActiveSuperAdminProfile(makeProfile({ accountStatus: status }))).toBe(false);
    }

    expect(
      resolveAuthorizedSuperAdminActor({
        user: makeFirebaseUser({ uid: 'demo-super_admin-1' }),
        profile: makeProfile({ uid: 'demo-super_admin-1' }),
        isAuthenticated: true,
        isPrototypeSession: true,
      }).ok
    ).toBe(false);
  });

  it('blocks demo authentication for administrator roles and discards tampered admin localStorage sessions', () => {
    for (const role of ['admin', 'operations_admin', 'super_admin', 'financial_admin'] as const) {
      expect(() => AuthService.signInDemo(role, 'Fake Admin', 'fake@tumamw.com')).toThrow(
        /Demo sessions cannot grant administrator access/i
      );

      localStorage.setItem(
        'tuma_auth_session',
        JSON.stringify({
          uid: `demo-${role}-1`,
          email: 'tampered@tumamw.com',
          displayName: 'Tampered',
          profile: makeProfile({ uid: `demo-${role}-1`, role }),
        })
      );
      expect(AuthService.getStoredDemoSession()).toBeNull();
      expect(localStorage.getItem('tuma_auth_session')).toBeNull();
    }
  });

  it('strips privileged role and status fields from client updateUserProfile calls', async () => {
    await AuthService.updateUserProfile('cust-uid-1', {
      fullName: 'Updated Name',
      cityHub: 'Blantyre',
      role: 'super_admin',
      accountStatus: 'active',
      operationalApprovalStatus: 'approved',
    } as Partial<UserProfile>);

    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
    const [, payload] = mockUpdateDoc.mock.calls[0] as unknown as [unknown, Record<string, unknown>];
    expect(payload.fullName).toBe('Updated Name');
    expect(payload.cityHub).toBe('Blantyre');
    expect('role' in payload).toBe(false);
    expect('accountStatus' in payload).toBe(false);
    expect('operationalApprovalStatus' in payload).toBe(false);
  });

  it('initiates Firebase password reset only after server confirmation and reports delivery status truthfully', async () => {
    // AdminManagementService now calls /api/admin-management directly
    // (Netlify-only); mock fetch instead of the old Firebase callable.
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      success: true,
      targetUid: 'ops-uid-9',
      email: 'ops9@tumamw.com',
      fullName: 'Ops Nine',
      role: 'operations_admin',
      accountStatus: 'active',
      previousRole: 'customer',
      auditId: 'audit-99',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));

    const resultOk = await AdminManagementService.assignAdminRole('ops9@tumamw.com', 'operations_admin', {
      sendPasswordReset: true,
    });
    expect(mockSendPasswordResetEmail).toHaveBeenCalledWith(expect.anything(), 'ops9@tumamw.com');
    expect(resultOk.passwordResetInitiated).toBe(true);
    expect(resultOk.passwordResetError).toBeUndefined();

    // Verify truthful error propagation if Firebase Auth password reset fails
    mockSendPasswordResetEmail.mockRejectedValueOnce({ code: 'auth/operation-not-allowed' });
    const resultFail = await AdminManagementService.assignAdminRole('ops9@tumamw.com', 'admin', {
      sendPasswordReset: true,
    });
    expect(resultFail.success).toBe(true);
    expect(resultFail.passwordResetInitiated).toBe(false);
    expect(resultFail.passwordResetError).toMatch(/Email\/Password/i);
    vi.unstubAllGlobals();
  });

  it('bootstraps info@tumamw.com idempotently without hardcoded passwords and preserves non-role profile fields', async () => {
    const users = new Map<string, Record<string, unknown>>();
    const audits = new Map<string, Record<string, unknown>>();
    let createdCount = 0;

    const authStore = new Map<string, { uid: string; email: string; displayName?: string; emailVerified?: boolean }>();

    const deps = {
      authAdmin: {
        getUserByEmail: async (email: string) => {
          const found = authStore.get(email.toLowerCase());
          if (!found) {
            const err = new Error('not found') as Error & { code?: string };
            err.code = 'auth/user-not-found';
            throw err;
          }
          return found;
        },
        createUser: async (props: { email: string; displayName?: string; emailVerified?: boolean }) => {
          createdCount += 1;
          expect('password' in props).toBe(false);
          const created = {
            uid: `boot-uid-${createdCount}`,
            email: props.email,
            displayName: props.displayName,
            emailVerified: props.emailVerified,
          };
          authStore.set(props.email.toLowerCase(), created);
          return created;
        },
      },
      db: {
        // Match the emulators:exec environment (GCLOUD_PROJECT=demo-tumaapp):
        // the credentials-vs-target project check requires the mocked app's
        // projectId to equal the explicit target project.
        app: { options: { projectId: 'tuma-staging' } },
        collection: (name: string) => ({
          doc: (id: string) => ({
            _col: name,
            _id: id,
            get: async () => {
              const target = name === 'users' ? users : audits;
              const data = target.get(id);
              return { exists: Boolean(data), data: () => (data ? { ...data } : undefined) };
            },
          }),
        }),
        runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
          const ops: Array<() => void> = [];
          const tx = {
            get: async (ref: { get: () => Promise<unknown> }) => ref.get(),
            set: (ref: { _col: string; _id: string }, data: Record<string, unknown>) => {
              ops.push(() => {
                (ref._col === 'users' ? users : audits).set(ref._id, data);
              });
            },
            create: (ref: { _col: string; _id: string }, data: Record<string, unknown>) => {
              ops.push(() => {
                (ref._col === 'users' ? users : audits).set(ref._id, data);
              });
            },
            update: (ref: { _col: string; _id: string }, data: Record<string, unknown>) => {
              ops.push(() => {
                const target = ref._col === 'users' ? users : audits;
                target.set(ref._id, { ...(target.get(ref._id) || {}), ...data });
              });
            },
          };
          const out = await fn(tx);
          for (const op of ops) op();
          return out;
        },
      },
      serverTimestamp: () => 'SERVER_TS',
    };

    // Rejects non-info@tumamw.com emails
    await expect(runSuperAdminBootstrap(deps, { email: 'someoneelse@tumamw.com' })).rejects.toThrow(
      /restricted to info@tumamw\.com/i
    );

    // Dry run when missing
    const dryMissing = await runSuperAdminBootstrap(deps, {
      email: DEFAULT_SUPER_ADMIN_EMAIL,
      targetProjectId: 'tuma-staging',
      dryRun: true,
    });
    expect(dryMissing.status).toBe('dry_run_missing_auth');
    expect(createdCount).toBe(0);

    // Pre-seed existing Auth user + partial customer profile with custom phone/cityHub
    authStore.set('info@tumamw.com', {
      uid: 'owner-uid-1',
      email: 'info@tumamw.com',
      displayName: 'TUMA Founder',
      emailVerified: true,
    });
    users.set('owner-uid-1', {
      uid: 'owner-uid-1',
      role: 'customer',
      accountStatus: 'pending',
      fullName: 'Founder Name',
      phoneNumber: '+265888000999',
      cityHub: 'Blantyre',
    });

    const firstRun = await runSuperAdminBootstrap(deps, {
      email: DEFAULT_SUPER_ADMIN_EMAIL,
      targetProjectId: 'tuma-staging',
      confirm: true,
    });
    expect(firstRun.status).toBe('bootstrapped');
    expect(firstRun.updatedProfileDoc).toBe(true);
    expect(users.get('owner-uid-1')?.role).toBe('super_admin');
    expect(users.get('owner-uid-1')?.accountStatus).toBe('active');
    expect(users.get('owner-uid-1')?.fullName).toBe('Founder Name');
    expect(users.get('owner-uid-1')?.phoneNumber).toBe('+265888000999');
    expect(users.get('owner-uid-1')?.cityHub).toBe('Blantyre');
    expect(audits.size).toBe(1);

    // Re-running is strictly idempotent
    const secondRun = await runSuperAdminBootstrap(deps, {
      email: DEFAULT_SUPER_ADMIN_EMAIL,
      targetProjectId: 'tuma-staging',
      confirm: true,
    });
    expect(secondRun.status).toBe('already_bootstrapped');
    expect(audits.size).toBe(1);
  });

  it('contains zero hardcoded default passwords, standalone demo OTPs, fake 2FA claims, or email-string role checks in runtime code', () => {
    const root = process.cwd();
    const scanDirs = ['src', 'functions', 'netlify', 'scripts'];
    const forbiddenDefaultPass = ['Admin', '123'].join('');
    const forbiddenDemoCode = ['Demo ', 'code:'].join('');
    const forbidden2faActive = ['2FA ', 'Active'].join('');
    const forbidden2faVerified = ['2FA ', 'Verified'].join('');
    const forbidden2faProtected = ['2FA ', 'Protected'].join('');
    const standaloneOtpRegex = new RegExp(`(?<!\\d)${['123', '456'].join('')}(?!\\d)`);
    const emailRoleGuessRegex = /email\??\.includes\(/;

    function walk(dir: string): string[] {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      const files: string[] = [];
      for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === 'dist') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          files.push(...walk(full));
        } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
          files.push(full);
        }
      }
      return files;
    }

    for (const dir of scanDirs) {
      const absDir = path.join(root, dir);
      if (!fs.existsSync(absDir)) continue;
      for (const file of walk(absDir)) {
        const content = fs.readFileSync(file, 'utf8');
        expect(content.includes(forbiddenDefaultPass), `Found default password literal in ${file}`).toBe(false);
        expect(content.includes(forbiddenDemoCode), `Found demo code literal in ${file}`).toBe(false);
        expect(content.includes(forbidden2faActive), `Found fake MFA-active label in ${file}`).toBe(false);
        expect(content.includes(forbidden2faVerified), `Found fake MFA-verified label in ${file}`).toBe(false);
        expect(content.includes(forbidden2faProtected), `Found fake MFA-protected label in ${file}`).toBe(false);
        expect(standaloneOtpRegex.test(content), `Found standalone demo OTP in ${file}`).toBe(false);
        expect(emailRoleGuessRegex.test(content), `Found email-string role guess in ${file}`).toBe(false);
      }
    }
  });
});
