import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeployedAdminIdentityFingerprint } from '../../netlify/functions/utils/adminIdentityFingerprint.mjs';
import { getMatchingCachedAdminDb } from '../../netlify/functions/utils/cachedAdminDbIdentity.mjs';

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(),
  getApps: vi.fn(),
  getApp: vi.fn(),
  cert: vi.fn((value) => ({ credential: value })),
  getFirestore: vi.fn(),
}));

vi.mock('firebase-admin/app', () => mocks);
vi.mock('firebase-admin/firestore', () => ({ getFirestore: mocks.getFirestore }));

const PROJECT = 'tuma-test-project';
const EMAIL = 'admin@tuma.test';
const KEY_A = '-----PRIVATE KEY A-----';
const KEY_B = '-----PRIVATE KEY B-----';
const EMULATOR = {
  TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'true',
  GCLOUD_PROJECT: 'demo-tumaapp',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088',
};

function deployedEnv(overrides = {}) {
  process.env.FIREBASE_PROJECT_ID = PROJECT;
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
    project_id: PROJECT,
    client_email: EMAIL,
    private_key: KEY_A,
    ...overrides,
  });
}

async function loadAuth() {
  vi.resetModules();
  return import('../../netlify/functions/utils/serverAuth.mjs');
}

async function initializedDeployedClient() {
  deployedEnv();
  const auth = await loadAuth();
  const client = await auth.getAdminDbAdminSDK();
  return { auth, client };
}

beforeEach(() => {
  for (const key of [
    'TUMA_EMULATOR_INTEGRATION_TEST_MODE', 'FIREBASE_PROJECT_ID', 'GCLOUD_PROJECT',
    'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT', 'FIREBASE_CONFIG',
    'FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST',
    'FIREBASE_SERVICE_ACCOUNT_JSON', 'GOOGLE_APPLICATION_CREDENTIALS',
  ]) delete process.env[key];
  mocks.initializeApp.mockReset().mockImplementation((options) => ({ options }));
  mocks.getApps.mockReset().mockReturnValue([]);
  mocks.getApp.mockReset();
  mocks.cert.mockReset().mockImplementation((value) => ({ credential: value }));
  mocks.getFirestore.mockReset().mockImplementation(() => ({ settings: vi.fn() }));
});

describe('cached Admin SDK Firestore identity', () => {
  it('initializes a valid deployed client and reuses it for matching credentials', async () => {
    const { auth, client } = await initializedDeployedClient();
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
    expect(await auth.getAdminDbAdminSDK()).toBe(client);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['same project id', { options: { projectId: PROJECT } }],
    ['different project id', { options: { projectId: 'other-project' } }],
    ['missing project id', { options: {} }],
  ])('does not adopt a pre-existing default Admin app with %s and unknown ownership', async (_label, existingApp) => {
    deployedEnv();
    mocks.getApps.mockReturnValue([{ name: '[DEFAULT]', ...existingApp }]);
    const auth = await loadAuth();

    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/unknown ownership/);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();
  });

  it('fails safely when a fresh module instance encounters an app created by another initializer', async () => {
    deployedEnv();
    const appRegistry = [];
    mocks.getApps.mockImplementation(() => appRegistry);
    mocks.initializeApp.mockImplementation((options) => {
      const app = { name: '[DEFAULT]', options };
      appRegistry.push(app);
      return app;
    });

    const firstModule = await loadAuth();
    await firstModule.getAdminDbAdminSDK();
    expect(appRegistry).toHaveLength(1);

    const freshModule = await loadAuth();
    await expect(freshModule.getAdminDbAdminSDK()).rejects.toThrow(/unknown ownership/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });

  it('retains private app ownership after Firestore setup fails and rejects changed credentials', async () => {
    deployedEnv();
    mocks.getFirestore.mockImplementationOnce(() => { throw new Error('synthetic Firestore setup failure'); });
    const auth = await loadAuth();
    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/synthetic Firestore setup failure/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);

    deployedEnv({ private_key: KEY_B });
    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/module-owned Admin app identity/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
  });

  it.each(['deployed-to-emulator', 'emulator-to-deployed'])(
    'does not reuse a module-owned app after a %s switch when no client was cached',
    async (direction) => {
      const startsDeployed = direction === 'deployed-to-emulator';
      if (startsDeployed) deployedEnv();
      else Object.assign(process.env, EMULATOR);
      mocks.getFirestore.mockImplementationOnce(() => { throw new Error('synthetic Firestore setup failure'); });
      const auth = await loadAuth();
      await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/synthetic Firestore setup failure/);

      if (startsDeployed) {
        delete process.env.FIREBASE_PROJECT_ID;
        delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
        Object.assign(process.env, EMULATOR);
      } else {
        for (const key of Object.keys(EMULATOR)) delete process.env[key];
        delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
        delete process.env.FIRESTORE_EMULATOR_HOST;
        deployedEnv();
      }

      await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/module-owned Admin app identity/);
      expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
      expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
    }
  );

  it.each([
    ['a different private key', { private_key: KEY_B }, PROJECT],
    ['a different service account email', { client_email: 'other@tuma.test' }, PROJECT],
    ['a different project id', { project_id: 'other-project' }, 'other-project'],
  ])('rejects %s without replacing or reinitializing the cached client', async (_label, change, projectId) => {
    const { auth, client } = await initializedDeployedClient();
    process.env.FIREBASE_PROJECT_ID = projectId;
    deployedEnv(change);
    process.env.FIREBASE_PROJECT_ID = projectId;
    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/identity does not match/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);
    process.env.FIREBASE_PROJECT_ID = PROJECT;
    deployedEnv();
    expect(await auth.getAdminDbAdminSDK()).toBe(client);
  });

  it('rejects deployed-to-emulator and emulator-to-deployed switches', async () => {
    const { auth: deployedAuth } = await initializedDeployedClient();
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.FIREBASE_PROJECT_ID;
    Object.assign(process.env, EMULATOR);
    await expect(deployedAuth.getAdminDbAdminSDK()).rejects.toThrow();
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);

    vi.resetModules();
    mocks.initializeApp.mockClear();
    mocks.getFirestore.mockClear();
    mocks.getApps.mockReturnValue([]);
    Object.assign(process.env, EMULATOR);
    const emulatorAuth = await loadAuth();
    await emulatorAuth.getAdminDbAdminSDK();
    for (const key of ['TUMA_EMULATOR_INTEGRATION_TEST_MODE', 'GCLOUD_PROJECT', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST']) delete process.env[key];
    deployedEnv();
    await expect(emulatorAuth.getAdminDbAdminSDK()).rejects.toThrow(/identity does not match/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it('reuses an emulator client only for the exact approved identity', async () => {
    Object.assign(process.env, EMULATOR);
    const auth = await loadAuth();
    const client = await auth.getAdminDbAdminSDK();
    expect(await auth.getAdminDbAdminSDK()).toBe(client);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.initializeApp).toHaveBeenCalledWith({ projectId: 'demo-tumaapp' });
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow();
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it.each(['FIREBASE_AUTH_EMULATOR_HOST', 'FIRESTORE_EMULATOR_HOST'])(
    'rejects %s when emulator integration mode is not explicitly enabled',
    async (envKey) => {
      deployedEnv();
      process.env[envKey] = '127.0.0.1:9099';
      const auth = await loadAuth();

      await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/only permitted in the approved emulator integration-test mode/);
      expect(mocks.initializeApp).not.toHaveBeenCalled();
      expect(mocks.getFirestore).not.toHaveBeenCalled();
    }
  );

  it.each([
    ['missing fingerprint', (identity) => { delete identity.fingerprint; }],
    ['empty fingerprint', (identity) => { identity.fingerprint = ''; }],
    ['missing execution mode', (identity) => { delete identity.mode; }],
    ['unsupported execution mode', (identity) => { identity.mode = 'unknown'; }],
    ['missing project id', (identity) => { delete identity.projectId; }],
    ['empty project id', (identity) => { identity.projectId = ''; }],
    ['partially populated identity', (identity) => { delete identity.mode; delete identity.projectId; }],
  ])('rejects cached clients with %s metadata without replacing them', async (_label, corruptIdentity) => {
    const cached = { sentinel: true };
    deployedEnv();
    const validAccount = { project_id: PROJECT, client_email: EMAIL, private_key: KEY_A };
    const expectedIdentity = {
      fingerprint: createDeployedAdminIdentityFingerprint(validAccount, PROJECT),
      mode: 'deployed',
      projectId: PROJECT,
    };
    const incompleteIdentity = { ...expectedIdentity };
    corruptIdentity(incompleteIdentity);
    expect(getMatchingCachedAdminDb(cached, incompleteIdentity, expectedIdentity)).toBeNull();
    expect(cached).toEqual({ sentinel: true });
    expect(mocks.initializeApp).not.toHaveBeenCalled();
    expect(mocks.getFirestore).not.toHaveBeenCalled();

    expect(getMatchingCachedAdminDb(cached, expectedIdentity, expectedIdentity)).toBe(cached);
    expect(cached).toEqual({ sentinel: true });
  });

  it('exports no cached-client injection function even when NODE_ENV is test', async () => {
    const previousMode = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      const auth = await loadAuth();
      expect(auth).not.toHaveProperty('__setAdminDbAdminSDKForTests');
      expect(Object.keys(auth).filter((name) => name.startsWith('__setAdminDb'))).toEqual([]);
    } finally {
      if (previousMode === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousMode;
    }
  });

  it.each([
    ['FIREBASE_SERVICE_ACCOUNT_JSON', JSON.stringify({ project_id: 'demo-tumaapp', client_email: 'SENTINEL_EMULATOR_EMAIL', private_key: 'SENTINEL_EMULATOR_KEY' })],
    ['GOOGLE_APPLICATION_CREDENTIALS', 'SENTINEL_CREDENTIALS_PATH'],
  ])('rejects %s through getAdminDbAdminSDK before reusing an emulator cache', async (envKey, value) => {
    Object.assign(process.env, EMULATOR);
    const auth = await loadAuth();
    const client = await auth.getAdminDbAdminSDK();
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);

    process.env[envKey] = value;
    let message = '';
    try {
      await auth.getAdminDbAdminSDK();
    } catch (error) {
      message = error.message;
    }
    expect(message).toMatch(/prohibited in emulator integration test mode/);
    expect(message).not.toContain('SENTINEL_EMULATOR_EMAIL');
    expect(message).not.toContain('SENTINEL_EMULATOR_KEY');
    expect(message).not.toContain('SENTINEL_CREDENTIALS_PATH');
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
    expect(mocks.getFirestore).toHaveBeenCalledTimes(1);

    delete process.env[envKey];
    expect(await auth.getAdminDbAdminSDK()).toBe(client);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid current credentials before returning a cached client', async () => {
    const { auth } = await initializedDeployedClient();
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{bad json';
    await expect(auth.getAdminDbAdminSDK()).rejects.toThrow(/credential error/);
    expect(mocks.initializeApp).toHaveBeenCalledTimes(1);
  });

  it('does not expose credentials in errors or logs', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { auth } = await initializedDeployedClient();
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      project_id: PROJECT, client_email: 'sentinel-email@test', private_key: 'SENTINEL_SECRET_KEY',
    });
    let message = '';
    try { await auth.getAdminDbAdminSDK(); } catch (error) { message = error.message; }
    expect(message).not.toContain('SENTINEL_SECRET_KEY');
    expect(message).not.toContain('sentinel-email@test');
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('leaves the independent Firestore REST client behavior unchanged', async () => {
    const auth = await loadAuth();
    const rest = auth.getAdminDb();
    expect(auth.getAdminDb()).toBe(rest);
    expect(mocks.initializeApp).not.toHaveBeenCalled();
  });
});
