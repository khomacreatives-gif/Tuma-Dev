import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';

const sdkMocks = vi.hoisted(() => ({
  getApps: vi.fn(),
  initializeApp: vi.fn(),
  cert: vi.fn((serviceAccount: { project_id: string }) => ({ projectId: serviceAccount.project_id })),
  getAuth: vi.fn(() => ({ getUserByEmail: vi.fn(), createUser: vi.fn() })),
  getFirestore: vi.fn(() => ({ app: { options: { projectId: 'tuma-staging' } } })),
}));

vi.mock('firebase-admin/app', () => ({
  getApps: sdkMocks.getApps,
  initializeApp: sdkMocks.initializeApp,
  cert: sdkMocks.cert,
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: sdkMocks.getAuth }));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: sdkMocks.getFirestore,
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TS') },
}));

let initAdmin: typeof import('../../scripts/bootstrapSuperAdmin').initAdmin;
let runSuperAdminBootstrap: typeof import('../../scripts/bootstrapSuperAdmin').runSuperAdminBootstrap;
let PRODUCTION_PROJECT_ID: string;
let DEFAULT_SUPER_ADMIN_EMAIL: string;

describe('TUMA Super Admin Bootstrap Production Safety Patch', () => {
  const mockAuthAdmin = {
    getUserByEmail: vi.fn(async () => ({ uid: 'user-123', email: DEFAULT_SUPER_ADMIN_EMAIL, emailVerified: true })),
    createUser: vi.fn(async () => ({ uid: 'user-123', email: DEFAULT_SUPER_ADMIN_EMAIL })),
  };

  const mockDb = {
    collection: vi.fn((name: string) => ({
      doc: vi.fn((id: string) => ({
        get: vi.fn(async () => ({ exists: false, data: () => null })),
      })),
    })),
    runTransaction: vi.fn(async (fn) => {
      const mockTx = {
        get: vi.fn(async () => ({ exists: false, data: () => null })),
        set: vi.fn(),
        update: vi.fn(),
        create: vi.fn(),
      };
      return await fn(mockTx);
    }),
    app: { options: { projectId: 'tuma-staging' } },
  };

  const serverTimestamp = () => 'SERVER_TS';

  beforeEach(async () => {
    vi.resetModules();
    ({ initAdmin, runSuperAdminBootstrap, PRODUCTION_PROJECT_ID, DEFAULT_SUPER_ADMIN_EMAIL } = await import('../../scripts/bootstrapSuperAdmin'));
    for (const key of ['GCLOUD_PROJECT', 'FIREBASE_PROJECT_ID', 'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT', 'FIREBASE_CONFIG', 'FIREBASE_SERVICE_ACCOUNT_JSON']) delete process.env[key];
    // initAdmin refuses to run with emulator configuration present; under
    // `npm test` (emulators:exec) those vars are injected, so clear them.
    for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'TUMA_EMULATOR_INTEGRATION_TEST_MODE']) delete process.env[key];
    sdkMocks.getApps.mockReturnValue([]);
    sdkMocks.initializeApp.mockReset().mockReturnValue({ name: '[DEFAULT]', options: { projectId: 'tuma-staging' } });
    sdkMocks.cert.mockClear();
    sdkMocks.getAuth.mockClear();
    sdkMocks.getFirestore.mockClear();
  });

  afterEach(() => vi.unstubAllEnvs());

  it('1. Rejects execution against production project ID (tumaapp-2dbae)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: PRODUCTION_PROJECT_ID, confirm: true }
      )
    ).rejects.toThrow(/CRITICAL SAFETY LOCKOUT/);
  });

  it('2. Rejects execution when missing explicit target project ID', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: '', confirm: true }
      )
    ).rejects.toThrow(/Explicit target project ID is required/);
  });

  it('3. Rejects execution when credentials resolve to a different project than target', async () => {
    const mismatchDb = {
      ...mockDb,
      app: { options: { projectId: 'other-project' } },
    };
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mismatchDb, serverTimestamp },
        { targetProjectId: 'tuma-staging', confirm: true }
      )
    ).rejects.toThrow(/Project ID mismatch/);
  });

  it('4. Rejects execution when missing confirmation flag (--confirm)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { targetProjectId: 'tuma-staging', confirm: false }
      )
    ).rejects.toThrow(/Explicit confirmation flag \(--confirm\) is required/);
  });

  it('5. Passes safety checks with correct staging project ID and confirmation', async () => {
    const res = await runSuperAdminBootstrap(
      { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true }
    );
    expect(res.status).toBe('bootstrapped');
    expect(res.email).toBe(DEFAULT_SUPER_ADMIN_EMAIL);
  });

  it('6. Enforces email restriction (only info@tumamw.com allowed)', async () => {
    await expect(
      runSuperAdminBootstrap(
        { authAdmin: mockAuthAdmin, db: mockDb, serverTimestamp },
        { email: 'hacker@tumamw.com', targetProjectId: 'tuma-staging', confirm: true }
      )
    ).rejects.toThrow(/Initial bootstrap is restricted to/);
  });

  it('7. Preserves idempotency when already bootstrapped as active super_admin', async () => {
    const activeDb = {
      ...mockDb,
      db: {
        ...mockDb,
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ role: 'super_admin', accountStatus: 'active' }),
            })),
          })),
        })),
        runTransaction: vi.fn(async (fn) => {
          const mockTx = {
            get: vi.fn(async () => ({
              exists: true,
              data: () => ({ role: 'super_admin', accountStatus: 'active' }),
            })),
            set: vi.fn(),
            update: vi.fn(),
            create: vi.fn(),
          };
          return await fn(mockTx);
        }),
        app: { options: { projectId: 'tuma-staging' } },
      },
    };

    const res = await runSuperAdminBootstrap(
      { authAdmin: mockAuthAdmin, db: activeDb.db, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true }
    );
    expect(res.status).toBe('already_bootstrapped');
  });

  it('requires service-account project identity to match and passes it explicitly to initializeApp', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({
      project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key',
    }));

    initAdmin('tuma-staging');

    expect(sdkMocks.initializeApp).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'tuma-staging' }));
    expect(sdkMocks.cert).toHaveBeenCalledTimes(1);
  });

  it('rejects service-account project mismatch before initializing or accessing services', () => {
    const authSecret = 'SYNTHETIC_PRIVATE_KEY_SENTINEL';
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({
      project_id: 'other-project', client_email: 'synthetic@example.invalid', private_key: authSecret,
    }));

    let rejection: Error | undefined;
    try { initAdmin('tuma-staging'); } catch (error) { rejection = error as Error; }
    expect(rejection?.message).toMatch(/does not match/);
    expect(rejection?.message).not.toContain(authSecret);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();
  });

  it('blocks production service-account identity despite a non-production requested target', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({
      project_id: PRODUCTION_PROJECT_ID, client_email: 'synthetic@example.invalid', private_key: 'synthetic-key',
    }));

    expect(() => initAdmin('tuma-staging')).toThrow(/CRITICAL SAFETY LOCKOUT/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();
  });

  it.each([
    ['missing project_id', { client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }],
    ['empty project_id', { project_id: ' ', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }],
  ])('rejects service-account credentials with %s', (_label, serviceAccount) => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify(serviceAccount));
    expect(() => initAdmin('tuma-staging')).toThrow(/missing required identity fields/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();
  });

  it('rejects credential and environment project conflicts before initialization', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({
      project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key',
    }));
    vi.stubEnv('GCLOUD_PROJECT', 'other-project');
    expect(() => initAdmin('tuma-staging')).toThrow(/conflicts/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
  });

  it('does not expose service-account contents when Firebase Admin credential validation fails', () => {
    const secretSentinel = 'SYNTHETIC_CREDENTIAL_CONTENT_SENTINEL';
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({
      project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: secretSentinel,
    }));
    sdkMocks.cert.mockImplementationOnce(() => { throw new Error(secretSentinel); });

    let rejection: Error | undefined;
    try { initAdmin('tuma-staging'); } catch (error) { rejection = error as Error; }
    expect(rejection?.message).toMatch(/credentials are invalid/);
    expect(rejection?.message).not.toContain(secretSentinel);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
  });

  it('rejects an unknown pre-existing app even when its project ID matches', () => {
    sdkMocks.getApps.mockReturnValue([{ name: '[DEFAULT]', options: { projectId: 'tuma-staging' } }]);
    expect(() => initAdmin('tuma-staging')).toThrow(/identity is unknown/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();
  });

  it('rejects existing Admin apps with mismatched or missing project identity', () => {
    sdkMocks.getApps.mockReturnValue([{ name: '[DEFAULT]', options: { projectId: 'other-project' } }]);
    expect(() => initAdmin('tuma-staging')).toThrow(/identity is unknown/);
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();

    sdkMocks.getApps.mockReturnValue([{ name: '[DEFAULT]', options: {} }]);
    expect(() => initAdmin('tuma-staging')).toThrow(/identity is unknown/);
    expect(sdkMocks.getAuth).not.toHaveBeenCalled();
    expect(sdkMocks.getFirestore).not.toHaveBeenCalled();
  });

  it('requires a configured ADC project and initializes ADC with that verified project', () => {
    expect(() => initAdmin('tuma-staging')).toThrow(/Application Default Credentials project identity is missing or conflicting/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();

    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'tuma-staging');
    initAdmin('tuma-staging');
    expect(sdkMocks.initializeApp).toHaveBeenCalledWith({ projectId: 'tuma-staging' });
  });

  it.each(['', '   '])('rejects explicitly empty service-account JSON (%j) without ADC fallback', (value) => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', value);
    vi.stubEnv('GOOGLE_CLOUD_PROJECT', 'tuma-staging');
    expect(() => initAdmin('tuma-staging')).toThrow(/is empty/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
  });

  it.each(['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'TUMA_EMULATOR_INTEGRATION_TEST_MODE'])('rejects emulator mode (%s) before app initialization', (key) => {
    vi.stubEnv(key, key === 'TUMA_EMULATOR_INTEGRATION_TEST_MODE' ? 'true' : '127.0.0.1:9099');
    expect(() => initAdmin('tuma-staging')).toThrow(/emulator configuration/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
  });

  it('rejects the emulator demo project for ordinary CLI use', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({ project_id: 'demo-tumaapp', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }));
    expect(() => initAdmin('demo-tumaapp')).toThrow(/Emulator project is not permitted/);
    expect(sdkMocks.initializeApp).not.toHaveBeenCalled();
  });

  it('accepts FIREBASE_CONFIG as a server project source and rejects malformed configuration', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({ project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }));
    vi.stubEnv('FIREBASE_CONFIG', JSON.stringify({ projectId: 'tuma-staging' }));
    initAdmin('tuma-staging');
    expect(sdkMocks.initializeApp).toHaveBeenCalledTimes(1);

    vi.resetModules();
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({ project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }));
    vi.stubEnv('FIREBASE_CONFIG', '{invalid-json');
    expect(() => initAdmin('tuma-staging')).toThrow(/FIREBASE_CONFIG is invalid/);
  });

  it('reuses only a privately owned service-account app with matching identity', () => {
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({ project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }));
    initAdmin('tuma-staging');
    const app = sdkMocks.initializeApp.mock.results[0].value;
    // The app is registered by the SDK after initialization.
    sdkMocks.getApps.mockReturnValue([app]);
    initAdmin('tuma-staging');
    expect(sdkMocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['private key', { project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'different-key' }],
    ['client email', { project_id: 'tuma-staging', client_email: 'other@example.invalid', private_key: 'synthetic-key' }],
    ['project', { project_id: 'other-project', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' }],
  ])('rejects an owned app when the supplied %s changes before service access', (_label, identity) => {
    const original = { project_id: 'tuma-staging', client_email: 'synthetic@example.invalid', private_key: 'synthetic-key' };
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify(original));
    initAdmin('tuma-staging');
    sdkMocks.getApps.mockReturnValue([sdkMocks.initializeApp.mock.results[0].value]);
    vi.stubEnv('FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify(identity));
    expect(() => initAdmin('tuma-staging')).toThrow();
    expect(sdkMocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(sdkMocks.getAuth).toHaveBeenCalledTimes(1);
  });

  it('rejects misleading non-production targets when the actual project is production before privileged calls', async () => {
    const privilegedDb = { ...mockDb, app: { options: { projectId: PRODUCTION_PROJECT_ID } } };
    await expect(runSuperAdminBootstrap(
      { authAdmin: mockAuthAdmin, db: privilegedDb, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true },
    )).rejects.toThrow(/CRITICAL SAFETY LOCKOUT/);
    expect(mockAuthAdmin.getUserByEmail).not.toHaveBeenCalled();
    expect(privilegedDb.collection).not.toHaveBeenCalled();
    expect(privilegedDb.runTransaction).not.toHaveBeenCalled();
  });

  it('rejects conflicting environment project identity before Auth or Firestore operations', async () => {
    vi.stubEnv('GCLOUD_PROJECT', 'other-project');
    const isolatedAuth = { getUserByEmail: vi.fn(), createUser: vi.fn() };
    const isolatedDb = { ...mockDb, collection: vi.fn(), runTransaction: vi.fn(), app: { options: { projectId: 'tuma-staging' } } };
    await expect(runSuperAdminBootstrap(
      { authAdmin: isolatedAuth, db: isolatedDb, serverTimestamp },
      { targetProjectId: 'tuma-staging', confirm: true },
    )).rejects.toThrow(/sources conflict/);
    expect(isolatedAuth.getUserByEmail).not.toHaveBeenCalled();
    expect(isolatedDb.collection).not.toHaveBeenCalled();
    expect(isolatedDb.runTransaction).not.toHaveBeenCalled();
  });
});
