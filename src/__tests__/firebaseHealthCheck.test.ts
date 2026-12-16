import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(),
  getApps: vi.fn(),
  cert: vi.fn(),
  getAuth: vi.fn(),
  getFirestore: vi.fn(),
  app: { name: '[DEFAULT]', options: { projectId: 'tuma-health-test' } },
  auth: { listUsers: vi.fn() },
  doc: { set: vi.fn(), get: vi.fn(), delete: vi.fn() },
  db: { collection: vi.fn() },
}));

vi.mock('firebase-admin/app', () => ({
  initializeApp: mocks.initializeApp,
  getApps: mocks.getApps,
  cert: mocks.cert,
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: mocks.getAuth }));
vi.mock('firebase-admin/firestore', () => ({
  getFirestore: mocks.getFirestore,
  FieldValue: { serverTimestamp: vi.fn(() => 'SYNTHETIC_SERVER_TIMESTAMP') },
}));

let runFirebaseHealthCheck: typeof import('../../scripts/firebaseHealthCheck').runFirebaseHealthCheck;

const ENV_KEYS = [
  'FIREBASE_PROJECT_ID', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT',
  'FIREBASE_CONFIG', 'VITE_FIREBASE_PROJECT_ID', 'FIREBASE_SERVICE_ACCOUNT_JSON',
  'GOOGLE_APPLICATION_CREDENTIALS', 'VITE_FIREBASE_FIRESTORE_DATABASE_ID',
  'FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'TUMA_EMULATOR_INTEGRATION_TEST_MODE',
];
const ORIGINAL_ENV = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
const SYNTHETIC_KEY = 'SYNTHETIC_PRIVATE_KEY_DO_NOT_LOG';
const SYNTHETIC_EMAIL = 'health-check@example.test';
const PROJECT = 'tuma-health-test';

function configureServiceAccount(overrides: Record<string, unknown> = {}) {
  process.env.FIREBASE_PROJECT_ID = PROJECT;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: PROJECT,
    client_email: SYNTHETIC_EMAIL,
    private_key: SYNTHETIC_KEY,
    ...overrides,
  });
}

function capturedLogs() {
  return ['log', 'info', 'warn', 'error', 'debug']
    .flatMap((method) => (console[method as keyof Console] as ReturnType<typeof vi.spyOn>).mock?.calls?.flat?.() || [])
    .map(String)
    .join('\n');
}

beforeEach(async () => {
  vi.resetModules();
  ({ runFirebaseHealthCheck } = await import('../../scripts/firebaseHealthCheck'));
  for (const key of ENV_KEYS) delete process.env[key];
  mocks.app.options.projectId = PROJECT;
  mocks.initializeApp.mockReset().mockReturnValue(mocks.app);
  mocks.getApps.mockReset().mockReturnValue([]);
  mocks.cert.mockReset().mockReturnValue({ syntheticCredential: true });
  mocks.getAuth.mockReset().mockReturnValue(mocks.auth);
  mocks.getFirestore.mockReset().mockReturnValue(mocks.db);
  mocks.auth.listUsers.mockReset().mockResolvedValue({ users: [] });
  mocks.doc.set.mockReset().mockResolvedValue(undefined);
  mocks.doc.get.mockReset().mockResolvedValue({ exists: true, data: () => ({ status: 'healthy' }) });
  mocks.doc.delete.mockReset().mockResolvedValue(undefined);
  mocks.db.collection.mockReset().mockReturnValue({ doc: vi.fn(() => mocks.doc) });
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
});

afterEach(() => {
  for (const [key, value] of ORIGINAL_ENV) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.restoreAllMocks();
});

describe('Firebase Admin health-check project validation', () => {
  it('uses a matching service-account project and explicitly targets it during initialization', async () => {
    configureServiceAccount();
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(true);
    expect(result.projectId).toBe(PROJECT);
    expect(result.cleanupCompleted).toBe(true);
    expect(mocks.initializeApp).toHaveBeenCalledWith({
      credential: { syntheticCredential: true },
      projectId: PROJECT,
    });
    expect(mocks.getAuth).toHaveBeenCalledWith(mocks.app);
    expect(mocks.getFirestore).toHaveBeenCalledWith(mocks.app);
    expect(mocks.doc.delete).toHaveBeenCalledTimes(1);
  });

  it('rejects a service-account project mismatch before app, Auth, or Firestore use', async () => {
    configureServiceAccount({ project_id: 'other-project' });
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/does not match/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it.each([
    ['missing project_id', { client_email: SYNTHETIC_EMAIL, private_key: SYNTHETIC_KEY }],
    ['empty project_id', { project_id: ' ', client_email: SYNTHETIC_EMAIL, private_key: SYNTHETIC_KEY }],
    ['missing client_email', { project_id: PROJECT, private_key: SYNTHETIC_KEY }],
    ['missing private_key', { project_id: PROJECT, client_email: SYNTHETIC_EMAIL }],
  ])('rejects service-account JSON with %s', async (_label, serviceAccount) => {
    process.env.FIREBASE_PROJECT_ID = PROJECT;
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify(serviceAccount);
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('rejects invalid explicitly supplied service-account JSON without falling back to ADC', async () => {
    process.env.FIREBASE_PROJECT_ID = PROJECT;
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{invalid-json';
    process.env.GOOGLE_APPLICATION_CREDENTIALS = 'synthetic/adc-file.json';
    const result = await runFirebaseHealthCheck();

    expect(result.error).toMatch(/not valid JSON/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it.each([
    ['GCLOUD_PROJECT', 'GCLOUD_PROJECT'],
    ['GOOGLE_CLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT'],
    ['GCP_PROJECT', 'GCP_PROJECT'],
    ['FIREBASE_CONFIG.projectId', 'FIREBASE_CONFIG'],
  ])('rejects conflicting project source %s before initializing Firebase Admin', async (_label, key) => {
    configureServiceAccount();
    if (key === 'FIREBASE_CONFIG') process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'other-project' });
    else process.env[key] = 'other-project';
    const result = await runFirebaseHealthCheck();

    expect(result.error).toMatch(/conflicts/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('rejects missing, empty, and malformed project configuration without using a target fallback', async () => {
    const missing = await runFirebaseHealthCheck();
    expect(missing.error).toMatch(/must be explicitly configured/);

    process.env.FIREBASE_PROJECT_ID = '   ';
    const empty = await runFirebaseHealthCheck();
    expect(empty.error).toMatch(/nonempty project ID/);

    process.env.FIREBASE_PROJECT_ID = 'Not_a_project';
    const malformed = await runFirebaseHealthCheck();
    expect(malformed.error).toMatch(/malformed project ID/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });

  it('rejects malformed FIREBASE_CONFIG instead of falling back to another target', async () => {
    process.env.FIREBASE_CONFIG = '{invalid-json';
    const result = await runFirebaseHealthCheck();
    expect(result.error).toMatch(/FIREBASE_CONFIG must contain valid JSON/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });

  it('accepts FIREBASE_CONFIG.projectId as an explicit target when it is the only project source', async () => {
    process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: PROJECT });
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      project_id: PROJECT,
      client_email: SYNTHETIC_EMAIL,
      private_key: SYNTHETIC_KEY,
    });
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(true);
    expect(result.projectId).toBe(PROJECT);
    expect(mocks.initializeApp).toHaveBeenCalledWith({
      credential: { syntheticCredential: true },
      projectId: PROJECT,
    });
  });

  it('initializes ADC with the explicit configured project and never infers it from a target', async () => {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = 'synthetic/adc-file.json';
    const missing = await runFirebaseHealthCheck();
    expect(missing.error).toMatch(/must be explicitly configured/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();

    process.env.GOOGLE_CLOUD_PROJECT = PROJECT;
    const valid = await runFirebaseHealthCheck();
    expect(valid.success).toBe(true);
    expect(mocks.initializeApp).toHaveBeenCalledWith({ projectId: PROJECT });
    expect(mocks.cert).not.toHaveBeenCalled();
  });

  it('rejects an unknown pre-existing app even after its project identity matches', async () => {
    configureServiceAccount();
    mocks.getApps.mockReturnValue([mocks.app]);
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/identity is unknown/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('reuses the same privately owned app when the service-account identity matches', async () => {
    configureServiceAccount();
    await runFirebaseHealthCheck();
    mocks.getApps.mockReturnValue([mocks.app]);
    mocks.doc.delete.mockClear();
    const result = await runFirebaseHealthCheck();
    expect(result.success).toBe(true);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['private key', { project_id: PROJECT, client_email: SYNTHETIC_EMAIL, private_key: 'DIFFERENT_SYNTHETIC_KEY' }],
    ['client email', { project_id: PROJECT, client_email: 'other@example.test', private_key: SYNTHETIC_KEY }],
  ])('rejects an owned app when %s identity changes before Auth or Firestore use', async (_label, identity) => {
    configureServiceAccount();
    await runFirebaseHealthCheck();
    mocks.getAuth.mockClear();
    mocks.getFirestore.mockClear();
    mocks.getApps.mockReturnValue([mocks.app]);
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify(identity);
    const result = await runFirebaseHealthCheck();
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/identity is unknown/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('does not retain ownership metadata after initialization failure', async () => {
    configureServiceAccount();
    mocks.initializeApp.mockImplementationOnce(() => { throw new Error(SYNTHETIC_KEY); });
    const failed = await runFirebaseHealthCheck();
    expect(failed.success).toBe(false);
    mocks.getApps.mockReturnValue([mocks.app]);
    const retried = await runFirebaseHealthCheck();
    expect(retried.success).toBe(false);
    expect(retried.error).toMatch(/identity is unknown/);
    expect(mocks.getAuth).not.toHaveBeenCalled();
  });

  it.each(['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST', 'TUMA_EMULATOR_INTEGRATION_TEST_MODE'])(
    'rejects emulator configuration %s before initialization or service access', async (key) => {
      configureServiceAccount();
      process.env[key] = key === 'TUMA_EMULATOR_INTEGRATION_TEST_MODE' ? 'true' : '127.0.0.1:9099';
      const result = await runFirebaseHealthCheck();
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/emulator configuration/);
      expect(mocks.initializeApp).not.toHaveBeenCalled();
      expect(mocks.getAuth).not.toHaveBeenCalled();
      expect(mocks.getFirestore).not.toHaveBeenCalled();
    },
  );

  it('does not treat frontend VITE project identity as a server project source', async () => {
    process.env.VITE_FIREBASE_PROJECT_ID = PROJECT;
    const result = await runFirebaseHealthCheck();
    expect(result.error).toMatch(/must be explicitly configured/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });

  it('rejects the emulator demo project as a deployed health-check target', async () => {
    process.env.FIREBASE_PROJECT_ID = 'demo-tumaapp';
    const result = await runFirebaseHealthCheck();
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Emulator project is not permitted/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });

  it.each(['', '   '])('rejects empty service-account JSON without ADC fallback (%j)', async (value) => {
    process.env.FIREBASE_PROJECT_ID = PROJECT;
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = value;
    process.env.GOOGLE_APPLICATION_CREDENTIALS = 'synthetic/adc.json';
    const result = await runFirebaseHealthCheck();
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/empty/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });

  it.each([
    ['different project', { name: '[DEFAULT]', options: { projectId: 'other-project' } }],
    ['missing project ID', { name: '[DEFAULT]', options: {} }],
  ])('rejects an existing Admin app with %s before privileged operations', async (_label, existingApp) => {
    configureServiceAccount();
    mocks.getApps.mockReturnValue([existingApp]);
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
    expect(mocks.doc.set).not.toHaveBeenCalled();
  });

  it('does not create a second app when existing apps make the target ambiguous', async () => {
    configureServiceAccount();
    mocks.getApps.mockReturnValue([
      mocks.app,
      { name: 'other', options: { projectId: PROJECT } },
    ]);
    const result = await runFirebaseHealthCheck();

    expect(result.error).toMatch(/Existing Firebase Admin app identity is unknown/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('sanitizes Firebase credential validation and initialization errors from logs and results', async () => {
    configureServiceAccount();
    mocks.cert.mockImplementationOnce(() => { throw new Error(SYNTHETIC_KEY); });
    const certFailure = await runFirebaseHealthCheck();
    expect(certFailure.error).toMatch(/initialization failed/);
    expect(certFailure.error).not.toContain(SYNTHETIC_KEY);
    expect(capturedLogs()).not.toContain(SYNTHETIC_KEY);

    mocks.initializeApp.mockImplementationOnce(() => { throw new Error(SYNTHETIC_EMAIL); });
    const initializationFailure = await runFirebaseHealthCheck();
    expect(initializationFailure.error).toMatch(/initialization failed/);
    expect(initializationFailure.error).not.toContain(SYNTHETIC_EMAIL);
    expect(capturedLogs()).not.toContain(SYNTHETIC_EMAIL);
  });

  it('attempts probe cleanup after read failure and does not expose SDK error contents', async () => {
    configureServiceAccount();
    mocks.doc.get.mockRejectedValueOnce(new Error(SYNTHETIC_KEY));
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(result.cleanupCompleted).toBe(true);
    expect(mocks.doc.delete).toHaveBeenCalledTimes(1);
    expect(result.error).not.toContain(SYNTHETIC_KEY);
    expect(capturedLogs()).not.toContain(SYNTHETIC_KEY);
  });

  it('retains cleanup behavior when a probe write fails after it may have reached Firestore', async () => {
    configureServiceAccount();
    mocks.doc.set.mockRejectedValueOnce(new Error(SYNTHETIC_KEY));
    const result = await runFirebaseHealthCheck();

    expect(result.success).toBe(false);
    expect(result.cleanupCompleted).toBe(true);
    expect(mocks.doc.delete).toHaveBeenCalledTimes(1);
    expect(result.error).not.toContain(SYNTHETIC_KEY);
  });

  it('reports cleanup failure without exposing credential material', async () => {
    configureServiceAccount();
    mocks.doc.get.mockRejectedValueOnce(new Error(SYNTHETIC_KEY));
    mocks.doc.delete.mockRejectedValueOnce(new Error(SYNTHETIC_KEY));
    const result = await runFirebaseHealthCheck();
    expect(result.success).toBe(false);
    expect(result.cleanupCompleted).toBe(false);
    expect(result.error).not.toContain(SYNTHETIC_KEY);
    expect(capturedLogs()).not.toContain(SYNTHETIC_KEY);
  });
});
