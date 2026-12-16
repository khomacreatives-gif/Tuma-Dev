import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import {
  ServerAuthError,
  verifyFirebaseToken,
  validateEmulatorIntegrationTestGuard,
} from '@netlify-functions/utils/serverAuth.mjs';
import { createAdminManagementHandler } from '@netlify-functions/admin-management.mjs';

function makeRequest(token?: string, method = 'GET'): Request {
  const headers = new Headers();
  if (token !== undefined) {
    headers.set('Authorization', token.startsWith('Bearer ') || token === 'Basic abc' ? token : `Bearer ${token}`);
  }
  return new Request('https://tumamw.com/api/admin-management', {
    method,
    headers,
  });
}

const SYNTHETIC_PRIVATE_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
  type: 'pkcs8',
  format: 'pem',
}).toString();

async function getAdminDbAdminSDK(): Promise<unknown> {
  const serverAuthModule = await import('@netlify-functions/utils/serverAuth.mjs') as any;
  return serverAuthModule.getAdminDbAdminSDK();
}

function makeDeps({
  verifyImpl,
  profileDoc,
  dbError,
}: {
  verifyImpl?: (token: string, checkRevoked?: boolean) => Promise<Record<string, unknown>>;
  profileDoc?: { exists: boolean; data?: () => Record<string, unknown> | undefined } | null;
  dbError?: Error;
}) {
  const verifyIdToken = vi.fn(
    verifyImpl ||
      (async () => ({
        uid: 'uid-active-1',
        email: 'user@tumamw.com',
        email_verified: true,
      }))
  );

  const db = {
    collection: (name: string) => {
      expect(name).toBe('users');
      return {
        doc: (_uid: string) => ({
          get: async () => {
            if (dbError) throw dbError;
            if (!profileDoc) return { exists: false, data: () => undefined };
            return profileDoc;
          },
        }),
      };
    },
  };

  return {
    authAdmin: { verifyIdToken },
    db,
  };
}

describe('Netlify serverAuth middleware (verifyFirebaseToken)', () => {
  it('verifies active valid users with checkRevoked = true and returns live Firestore role/status', async () => {
    const deps = makeDeps({
      profileDoc: {
        exists: true,
        data: () => ({ role: 'super_admin', accountStatus: 'active' }),
      },
    });

    const user = await verifyFirebaseToken(makeRequest('valid-jwt-token'), {
      requireProfile: true,
      requireActive: true,
      allowedRoles: ['super_admin'],
      deps,
    });

    expect(deps.authAdmin.verifyIdToken).toHaveBeenCalledWith('valid-jwt-token', true);
    expect(user).toEqual({
      uid: 'uid-active-1',
      email: 'user@tumamw.com',
      emailVerified: true,
      role: 'super_admin',
      profileRole: 'super_admin',
      accountStatus: 'active',
      profileExists: true,
    });
  });

  it('rejects revoked ID tokens with 401 unauthenticated via checkRevoked=true', async () => {
    const revokedErr = Object.assign(new Error('Token has been revoked'), {
      code: 'auth/id-token-revoked',
    });
    const deps = makeDeps({
      verifyImpl: async () => {
        throw revokedErr;
      },
    });

    await expect(verifyFirebaseToken(makeRequest('revoked-secret-token'), { deps })).rejects.toMatchObject({
      name: 'ServerAuthError',
      statusCode: 401,
      code: 'unauthenticated',
    });
    expect(deps.authAdmin.verifyIdToken).toHaveBeenCalledWith('revoked-secret-token', true);
  });

  it('rejects missing, malformed, expired, invalid, and demo tokens with 401 without echoing token text', async () => {
    const deps = makeDeps({
      verifyImpl: async (tok) => {
        if (tok === 'expired-jwt') {
          throw Object.assign(new Error('expired'), { code: 'auth/id-token-expired' });
        }
        if (tok === 'demo-jwt') {
          return { uid: 'demo-super_admin-1', email: 'demo@tumamw.com', email_verified: true };
        }
        throw Object.assign(new Error('invalid'), { code: 'auth/argument-error' });
      },
    });

    await expect(verifyFirebaseToken(makeRequest(undefined), { deps })).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthenticated',
    });
    await expect(verifyFirebaseToken(makeRequest('Basic abc'), { deps })).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthenticated',
    });
    await expect(verifyFirebaseToken(makeRequest('Bearer   '), { deps })).rejects.toMatchObject({
      statusCode: 401,
      code: 'unauthenticated',
    });

    for (const tok of ['expired-jwt', 'demo-jwt', 'bad-secret-jwt']) {
      try {
        await verifyFirebaseToken(makeRequest(tok), { deps });
        throw new Error('Expected verifyFirebaseToken to reject');
      } catch (err) {
        expect(err).toBeInstanceOf(ServerAuthError);
        expect((err as any).statusCode).toBe(401);
        expect((err as any).message).not.toContain(tok);
      }
    }
  });

  it('fails closed (403 permission-denied) when Firestore user profile does not exist and never defaults to customer', async () => {
    const deps = makeDeps({
      profileDoc: { exists: false, data: () => undefined },
    });

    await expect(verifyFirebaseToken(makeRequest('valid-token'), { deps })).rejects.toMatchObject({
      statusCode: 403,
      code: 'permission-denied',
    });
  });

  it('fails closed (503 service-unavailable) when Firestore profile lookup throws instead of swallowing errors or defaulting role', async () => {
    const deps = makeDeps({
      dbError: new Error('14 UNAVAILABLE: Firestore connection refused'),
    });

    await expect(verifyFirebaseToken(makeRequest('valid-token'), { deps })).rejects.toMatchObject({
      statusCode: 503,
      code: 'service-unavailable',
    });
  });

  it('rejects inactive users when requireActive=true and allows pending runners only when explicitly permitted', async () => {
    for (const accountStatus of ['pending', 'disabled', 'suspended'] as const) {
      const deps = makeDeps({
        profileDoc: {
          exists: true,
          data: () => ({ role: 'super_admin', accountStatus }),
        },
      });
      await expect(
        verifyFirebaseToken(makeRequest('valid-token'), {
          requireActive: true,
          allowedRoles: ['super_admin'],
          deps,
        })
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'permission-denied',
      });
    }

    // Legitimate pending runner KYC onboarding still succeeds with explicit allowedStatuses
    const pendingRunnerDeps = makeDeps({
      profileDoc: {
        exists: true,
        data: () => ({ role: 'runner', accountStatus: 'pending' }),
      },
    });
    const runnerAuth = await verifyFirebaseToken(makeRequest('runner-token'), {
      requireProfile: true,
      allowedRoles: ['runner'],
      allowedStatuses: ['pending', 'active'],
      deps: pendingRunnerDeps,
    });
    expect(runnerAuth.role).toBe('runner');
    expect(runnerAuth.accountStatus).toBe('pending');

    // Suspended runner is still rejected
    const suspendedRunnerDeps = makeDeps({
      profileDoc: {
        exists: true,
        data: () => ({ role: 'runner', accountStatus: 'suspended' }),
      },
    });
    await expect(
      verifyFirebaseToken(makeRequest('runner-token'), {
        requireProfile: true,
        allowedRoles: ['runner'],
        allowedStatuses: ['pending', 'active'],
        deps: suspendedRunnerDeps,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'permission-denied',
    });
  });

  it('rejects missing, unrecognized, or unauthorized roles with 403 permission-denied', async () => {
    for (const roleValue of [undefined, null, '', 'guest', 'finance_admin']) {
      const deps = makeDeps({
        profileDoc: {
          exists: true,
          data: () => ({ role: roleValue, accountStatus: 'active' }),
        },
      });
      await expect(verifyFirebaseToken(makeRequest('valid-token'), { deps })).rejects.toMatchObject({
        statusCode: 403,
        code: 'permission-denied',
      });
    }

    const customerDeps = makeDeps({
      profileDoc: {
        exists: true,
        data: () => ({ role: 'customer', accountStatus: 'active' }),
      },
    });
    await expect(
      verifyFirebaseToken(makeRequest('valid-token'), {
        allowedRoles: ['super_admin'],
        deps: customerDeps,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'permission-denied',
    });
  });

  it('enforces decoded email_verified === true when requireVerifiedEmail is enabled regardless of Firestore emailVerified flag', async () => {
    // Unverified token with Firestore emailVerified: true MUST fail closed with 403 email-not-verified
    const unverifiedDeps = makeDeps({
      verifyImpl: async () => ({
        uid: 'cust-unverified-1',
        email: 'unverified@tumamw.com',
        email_verified: false,
      }),
      profileDoc: {
        exists: true,
        data: () => ({ role: 'customer', accountStatus: 'active', emailVerified: true }),
      },
    });
    await expect(
      verifyFirebaseToken(makeRequest('unverified-jwt'), {
        requireProfile: true,
        requireActive: true,
        requireVerifiedEmail: true,
        allowedRoles: ['customer'],
        deps: unverifiedDeps,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'email-not-verified',
    });

    // Omitted email_verified claim also fails closed
    const omittedClaimDeps = makeDeps({
      verifyImpl: async () => ({
        uid: 'cust-unverified-2',
        email: 'omitted@tumamw.com',
      }),
      profileDoc: {
        exists: true,
        data: () => ({ role: 'customer', accountStatus: 'active', emailVerified: true }),
      },
    });
    await expect(
      verifyFirebaseToken(makeRequest('omitted-claim-jwt'), {
        requireVerifiedEmail: true,
        deps: omittedClaimDeps,
      })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'email-not-verified',
    });

    // Verified email_verified === true claim succeeds
    const verifiedDeps = makeDeps({
      verifyImpl: async () => ({
        uid: 'cust-verified-1',
        email: 'verified@tumamw.com',
        email_verified: true,
      }),
      profileDoc: {
        exists: true,
        data: () => ({ role: 'customer', accountStatus: 'active' }),
      },
    });
    const verifiedUser = await verifyFirebaseToken(makeRequest('verified-jwt'), {
      requireProfile: true,
      requireActive: true,
      requireVerifiedEmail: true,
      allowedRoles: ['customer'],
      deps: verifiedDeps,
    });
    expect(verifiedUser.emailVerified).toBe(true);
    expect(verifiedUser.uid).toBe('cust-verified-1');
  });

  it('propagates 401, 403, and 503 status codes cleanly in netlify/functions/admin-management.mjs', async () => {
    const handler401 = createAdminManagementHandler({
      verifyToken: (req: Request, opts?: Record<string, unknown>) =>
        verifyFirebaseToken(req, {
          ...opts,
          deps: makeDeps({
            verifyImpl: async () => {
              throw Object.assign(new Error('revoked'), { code: 'auth/id-token-revoked' });
            },
          }),
        }) as unknown as Promise<Record<string, unknown>>,
    });
    const res401 = await handler401(makeRequest('revoked-jwt'));
    expect(res401.status).toBe(401);

    const handler403 = createAdminManagementHandler({
      verifyToken: (req: Request, opts?: Record<string, unknown>) =>
        verifyFirebaseToken(req, {
          ...opts,
          deps: makeDeps({
            profileDoc: {
              exists: true,
              data: () => ({ role: 'operations_admin', accountStatus: 'active' }),
            },
          }),
        }) as unknown as Promise<Record<string, unknown>>,
    });
    const res403 = await handler403(makeRequest('ops-jwt'));
    expect(res403.status).toBe(403);

    const handler503 = createAdminManagementHandler({
      verifyToken: (req: Request, opts?: Record<string, unknown>) =>
        verifyFirebaseToken(req, {
          ...opts,
          deps: makeDeps({
            dbError: new Error('Firestore outage'),
          }),
        }) as unknown as Promise<Record<string, unknown>>,
    });
    const res503 = await handler503(makeRequest('super-jwt'));
    expect(res503.status).toBe(503);
  });

  describe('TUMA Emulator Integration Test Safety Guard (validateEmulatorIntegrationTestGuard)', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
      process.env = { ...originalEnv };
      vi.unstubAllEnvs();
    });

    it('passes when all required emulator integration test environment variables are valid', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

      expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();
    });

    it('rejects when explicit project ID is incorrect in integration test mode', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

      // No explicit project ID - should pass (falls back to demo-tumaapp with valid emulators)
      delete process.env.GCLOUD_PROJECT;
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();

      // Explicit production project should fail
      process.env.GCLOUD_PROJECT = 'production-project-123';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/project ID 'demo-tumaapp'/);

      // Explicit demo-tumaapp should pass
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();
    });

    it('rejects when conflicting GOOGLE_CLOUD_PROJECT or GCP_PROJECT is present', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

      process.env.GOOGLE_CLOUD_PROJECT = 'other-project';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/GOOGLE_CLOUD_PROJECT/);

      delete process.env.GOOGLE_CLOUD_PROJECT;
      process.env.GCP_PROJECT = 'other-project';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/GCP_PROJECT/);
    });

    it('rejects when Auth or Firestore emulator hosts are missing or incorrect', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';

      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);

      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = 'live-db.firebaseio.com';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/FIRESTORE_EMULATOR_HOST/);
    });

    it('rejects when service account JSON or application credentials are present', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

      process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{"project_id":"demo"}';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/FIREBASE_SERVICE_ACCOUNT_JSON/);

      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      process.env.GOOGLE_APPLICATION_CREDENTIALS = '/path/to/key.json';
      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/GOOGLE_APPLICATION_CREDENTIALS/);
    });

    it('rejects when conflicting FIREBASE_CONFIG is present', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'live-prod-project' });

      expect(() => validateEmulatorIntegrationTestGuard()).toThrow(/FIREBASE_CONFIG/);
    });

    it('allows normal production/non-protected mode when TUMA_EMULATOR_INTEGRATION_TEST_MODE is not true', () => {
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
      delete process.env.FIRESTORE_EMULATOR_HOST;

      expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();
    });
  });
});

/**
 * Admin SDK Credential Tests
 */
describe('Firebase Admin SDK Credential Authentication', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    // Emulator-injected project vars (GCLOUD_PROJECT/FIREBASE_CONFIG) would
    // otherwise conflict with each test's FIREBASE_PROJECT_ID fixture.
    delete process.env.GCLOUD_PROJECT;
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GCP_PROJECT;
    delete process.env.FIREBASE_CONFIG;
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
    delete process.env.FIRESTORE_EMULATOR_HOST;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  async function expectAdminSdk(initializer: () => Promise<any>): Promise<{ didThrow: boolean; error: any }> {
    try {
      await initializer();
      return { didThrow: false, error: null };
    } catch (e: any) {
      return { didThrow: true, error: e };
    }
  }

  it('requires FIREBASE_SERVICE_ACCOUNT_JSON in deployed mode', async () => {
    // Deployed mode: no emulator variables, no integration test mode
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
    delete process.env.GCLOUD_PROJECT;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    delete process.env.FIRESTORE_EMULATOR_HOST;

    // Missing service account should throw in deployed mode
    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(true);
    expect(result.error).toBeInstanceOf(ServerAuthError);
  });

  it('validates service-account JSON parsing through the public Admin SDK initializer', async () => {
    // Set up a valid project ID
    process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';

    // Malformed JSON should be handled gracefully
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = 'not-valid-json';
    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(true);
    expect(result.error).toBeInstanceOf(ServerAuthError);
    expect(result.error.message).toContain('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  });

  it('validates required service-account fields through the public Admin SDK initializer', async () => {
    process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';

    // Missing project_id
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ private_key: 'key', client_email: 'admin@test.com' });
    const projectIdResult = await expectAdminSdk(getAdminDbAdminSDK);
    expect(projectIdResult.didThrow).toBe(true);
    expect(projectIdResult.error.message).toContain('project_id');

    // Missing private_key
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'tumaapp-staging', client_email: 'admin@test.com' });
    const privateKeyResult = await expectAdminSdk(getAdminDbAdminSDK);
    expect(privateKeyResult.didThrow).toBe(true);
    expect(privateKeyResult.error.message).toContain('private_key');

    // Missing client_email
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'tumaapp-staging', private_key: 'key' });
    const clientEmailResult = await expectAdminSdk(getAdminDbAdminSDK);
    expect(clientEmailResult.didThrow).toBe(true);
    expect(clientEmailResult.error.message).toContain('client_email');
  });

  it('validates project_id match between credential and resolved project through the public initializer', async () => {
    process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';

    // Correct project match
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'tumaapp-staging', private_key: SYNTHETIC_PRIVATE_KEY, client_email: 'admin@example.test' });
    const validResult = await expectAdminSdk(getAdminDbAdminSDK);
    expect(validResult.error?.message || '').not.toContain('does not match the resolved project ID');

    // Mismatched project
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'tumaapp-prod', private_key: 'key', client_email: 'admin@test.com' });
    const mismatchResult = await expectAdminSdk(getAdminDbAdminSDK);
    expect(mismatchResult.didThrow).toBe(true);
    expect(mismatchResult.error.message).toContain('does not match');
  });

  it('emulator integration test mode allows init without service account', async () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

    // Should not throw - emulator mode allows init without service account
    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(false);
  });

  it('emulator mode rejects incorrect emulator hosts', async () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = 'live.firestore.com';
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{"project_id":"demo", "private_key": "key", "client_email": "admin@test.com"}';

    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(true);
    expect(result.error).toBeInstanceOf(ServerAuthError);
  });

  it('emulator mode rejects when integration test mode disabled', async () => {
    // Ensure emulator mode is off
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    // Missing service account in non-emulator mode should throw
    process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';
    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(true);
    expect(result.error).toBeInstanceOf(ServerAuthError);
  });

  it('conflicting project configuration throws configuration error', async () => {
    process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({ project_id: 'other-project', private_key: 'key', client_email: 'admin@test.com' });

    const result = await expectAdminSdk(getAdminDbAdminSDK);
    expect(result.didThrow).toBe(true);
    expect(result.error).toBeInstanceOf(ServerAuthError);
  });
});
