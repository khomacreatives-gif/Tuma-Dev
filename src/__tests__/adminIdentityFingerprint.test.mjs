import { describe, expect, it, vi } from 'vitest';
import {
  createDeployedAdminIdentityFingerprint,
  createEmulatorAdminIdentityFingerprint,
} from '../../netlify/functions/utils/adminIdentityFingerprint.mjs';

const PROJECT = 'tuma-prod';
const EMAIL = 'admin@tuma.test';
const PRIVATE_KEY_A = '-----BEGIN PRIVATE KEY-----\nTEST_KEY_MATERIAL_A\n-----END PRIVATE KEY-----\n';
const PRIVATE_KEY_B = '-----BEGIN PRIVATE KEY-----\nTEST_KEY_MATERIAL_B\n-----END PRIVATE KEY-----\n';
const SENTINEL_KEY = '-----BEGIN PRIVATE KEY-----\nSENTINEL_PRIVATE_KEY_DO_NOT_LEAK_9f3a\n-----END PRIVATE KEY-----\n';
const SENTINEL_EMAIL = 'sentinel-admin@example.test';

const APPROVED_EMULATOR = Object.freeze({
  TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'true',
  GCLOUD_PROJECT: 'demo-tumaapp',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088',
});

function deployedAccount(overrides = {}) {
  return {
    project_id: PROJECT,
    client_email: EMAIL,
    private_key: PRIVATE_KEY_A,
    ...overrides,
  };
}

describe('createDeployedAdminIdentityFingerprint', () => {
  it('returns the same fingerprint for identical credentials', () => {
    const first = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);
    const second = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
  });

  it('returns different fingerprints for different private keys in the same project', () => {
    const first = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);
    const second = createDeployedAdminIdentityFingerprint(deployedAccount({ private_key: PRIVATE_KEY_B }), PROJECT);

    expect(second).toMatch(/^[a-f0-9]{64}$/);
    expect(second).not.toBe(first);
  });

  it('returns different fingerprints for different client emails in the same project', () => {
    const first = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);
    const second = createDeployedAdminIdentityFingerprint(
      deployedAccount({ client_email: 'other-admin@tuma.test' }),
      PROJECT
    );

    expect(second).not.toBe(first);
  });

  it('returns different fingerprints for different project ids', () => {
    const first = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);
    const second = createDeployedAdminIdentityFingerprint(
      deployedAccount({ project_id: 'tuma-other' }),
      'tuma-other'
    );

    expect(second).not.toBe(first);
  });

  it('rejects a service account whose project id does not match the resolved project id', () => {
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount({ project_id: 'other-project' }), PROJECT)).toThrow(
      /project id mismatch/
    );
  });

  it('rejects a missing private key', () => {
    const { private_key: _omitted, ...withoutKey } = deployedAccount();
    expect(() => createDeployedAdminIdentityFingerprint(withoutKey, PROJECT)).toThrow(/missing private key/);
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount({ private_key: '' }), PROJECT)).toThrow(
      /missing private key/
    );
  });

  it('rejects a missing client email', () => {
    const { client_email: _omitted, ...withoutEmail } = deployedAccount();
    expect(() => createDeployedAdminIdentityFingerprint(withoutEmail, PROJECT)).toThrow(/missing client email/);
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount({ client_email: '' }), PROJECT)).toThrow(
      /missing client email/
    );
  });

  it('rejects a missing project id', () => {
    const { project_id: _omitted, ...withoutProject } = deployedAccount();
    expect(() => createDeployedAdminIdentityFingerprint(withoutProject, PROJECT)).toThrow(/missing project id/);
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount(), '')).toThrow(/missing project id/);
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount({ project_id: '' }), '')).toThrow(
      /missing project id/
    );
  });

  it('rejects malformed input', () => {
    expect(() => createDeployedAdminIdentityFingerprint(null, PROJECT)).toThrow(/malformed input/);
    expect(() => createDeployedAdminIdentityFingerprint([], PROJECT)).toThrow(/malformed input/);
    expect(() => createDeployedAdminIdentityFingerprint('service-account', PROJECT)).toThrow(/malformed input/);
    expect(() => createDeployedAdminIdentityFingerprint(deployedAccount(), 42)).toThrow(/malformed input/);
    expect(() =>
      createDeployedAdminIdentityFingerprint(deployedAccount({ private_key: { pem: PRIVATE_KEY_A } }), PROJECT)
    ).toThrow(/malformed input/);
  });

  it('ignores property order when the credential values are identical', () => {
    const ordered = {
      project_id: PROJECT,
      client_email: EMAIL,
      private_key: PRIVATE_KEY_A,
    };
    const reordered = {
      private_key: PRIVATE_KEY_A,
      client_email: EMAIL,
      project_id: PROJECT,
    };

    expect(createDeployedAdminIdentityFingerprint(reordered, PROJECT)).toBe(
      createDeployedAdminIdentityFingerprint(ordered, PROJECT)
    );
  });
});

describe('createEmulatorAdminIdentityFingerprint', () => {
  it('returns a valid fingerprint for the approved emulator configuration', () => {
    expect(createEmulatorAdminIdentityFingerprint({ ...APPROVED_EMULATOR })).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns the same fingerprint for identical emulator configurations', () => {
    const first = createEmulatorAdminIdentityFingerprint({ ...APPROVED_EMULATOR });
    const second = createEmulatorAdminIdentityFingerprint({ ...APPROVED_EMULATOR });

    expect(second).toBe(first);
  });

  it('rejects an incorrect Auth emulator host', () => {
    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9098',
      })
    ).toThrow(/invalid emulator configuration/);
  });

  it('rejects an incorrect Firestore emulator host', () => {
    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      })
    ).toThrow(/invalid emulator configuration/);
  });

  it('rejects an incorrect project id', () => {
    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        GCLOUD_PROJECT: 'tuma-prod',
      })
    ).toThrow(/invalid emulator configuration/);
  });

  it('rejects a missing integration-test flag', () => {
    const { TUMA_EMULATOR_INTEGRATION_TEST_MODE: _omitted, ...withoutFlag } = APPROVED_EMULATOR;
    expect(() => createEmulatorAdminIdentityFingerprint(withoutFlag)).toThrow(/invalid emulator configuration/);
    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'false',
      })
    ).toThrow(/invalid emulator configuration/);
  });

  it('rejects service-account credentials in emulator mode', () => {
    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        private_key: PRIVATE_KEY_A,
        client_email: EMAIL,
        project_id: PROJECT,
      })
    ).toThrow(/emulator mode rejects service account credentials/);

    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        serviceAccount: deployedAccount(),
      })
    ).toThrow(/emulator mode rejects service account credentials/);

    expect(() =>
      createEmulatorAdminIdentityFingerprint({
        ...APPROVED_EMULATOR,
        FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify(deployedAccount()),
      })
    ).toThrow(/emulator mode rejects service account credentials/);
  });

  it('keeps emulator and deployed fingerprints distinct', () => {
    const deployed = createDeployedAdminIdentityFingerprint(deployedAccount(), PROJECT);
    const emulator = createEmulatorAdminIdentityFingerprint({ ...APPROVED_EMULATOR });

    expect(emulator).not.toBe(deployed);
  });
});

describe('credential exposure', () => {
  it('does not include the private key in the returned fingerprint', () => {
    const fingerprint = createDeployedAdminIdentityFingerprint(
      deployedAccount({ private_key: SENTINEL_KEY, client_email: SENTINEL_EMAIL }),
      PROJECT
    );

    expect(fingerprint).not.toContain(SENTINEL_KEY);
    expect(fingerprint).not.toContain('SENTINEL_PRIVATE_KEY_DO_NOT_LEAK_9f3a');
    expect(fingerprint).not.toContain(SENTINEL_EMAIL);
    expect(fingerprint).toMatch(/^[a-f0-9]{64}$/);
  });

  it('does not expose credential values in error messages', () => {
    const attempts = [
      () =>
        createDeployedAdminIdentityFingerprint(
          deployedAccount({ private_key: SENTINEL_KEY, client_email: '', project_id: 'secret-project-id' }),
          'secret-project-id'
        ),
      () =>
        createDeployedAdminIdentityFingerprint(
          deployedAccount({ private_key: SENTINEL_KEY, client_email: SENTINEL_EMAIL, project_id: 'other-project' }),
          'secret-project-id'
        ),
      () =>
        createEmulatorAdminIdentityFingerprint({
          ...APPROVED_EMULATOR,
          private_key: SENTINEL_KEY,
          client_email: SENTINEL_EMAIL,
        }),
    ];

    for (const attempt of attempts) {
      let message = '';
      try {
        attempt();
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(message.length).toBeGreaterThan(0);
      expect(message).not.toContain(SENTINEL_KEY);
      expect(message).not.toContain('SENTINEL_PRIVATE_KEY_DO_NOT_LEAK_9f3a');
      expect(message).not.toContain(SENTINEL_EMAIL);
      expect(message).not.toContain('secret-project-id');
    }
  });

  it('does not log credential contents', () => {
    const methods = ['log', 'info', 'warn', 'error', 'debug'];
    const spies = methods.map((method) => vi.spyOn(console, method).mockImplementation(() => {}));
    const stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    try {
      createDeployedAdminIdentityFingerprint(
        deployedAccount({ private_key: SENTINEL_KEY, client_email: SENTINEL_EMAIL }),
        PROJECT
      );
      expect(() =>
        createDeployedAdminIdentityFingerprint(
          deployedAccount({ private_key: SENTINEL_KEY, client_email: '' }),
          PROJECT
        )
      ).toThrow();
      createEmulatorAdminIdentityFingerprint({ ...APPROVED_EMULATOR });

      const logged = [...spies, stdout, stderr]
        .flatMap((spy) => spy.mock.calls.flat().map((value) => String(value)))
        .join('\n');

      expect(logged).not.toContain(SENTINEL_KEY);
      expect(logged).not.toContain('SENTINEL_PRIVATE_KEY_DO_NOT_LEAK_9f3a');
      expect(logged).not.toContain(SENTINEL_EMAIL);
      expect(logged).toBe('');
    } finally {
      for (const spy of spies) spy.mockRestore();
      stdout.mockRestore();
      stderr.mockRestore();
    }
  });
});
