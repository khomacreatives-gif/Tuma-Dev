import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServerAuthError, resolveProjectId, validateEmulatorIntegrationTestGuard } from '@netlify-functions/utils/firestoreRest.mjs';

const originalEnv = { ...process.env };

// `firebase emulators:exec` injects its own GCLOUD_PROJECT / FIREBASE_CONFIG
// into the test process. Every assertion below is about *which* variable wins,
// so each case must start from a blank slate, otherwise the emulator's own
// project id legitimately conflicts with the value under test.
const PROJECT_ID_KEYS = [
  'FIREBASE_PROJECT_ID',
  'GCLOUD_PROJECT',
  'GOOGLE_CLOUD_PROJECT',
  'GCP_PROJECT',
  'FIREBASE_CONFIG',
  'TUMA_EMULATOR_INTEGRATION_TEST_MODE',
  'FIREBASE_AUTH_EMULATOR_HOST',
  'FIRESTORE_EMULATOR_HOST',
] as const;

function resetProjectEnv() {
  for (const key of PROJECT_ID_KEYS) {
    delete process.env[key];
  }
}

beforeEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllEnvs();
  resetProjectEnv();
});

afterEach(() => {
  process.env = { ...originalEnv };
  vi.unstubAllEnvs();
});

describe('Fail-Closed Firebase Project Resolution (resolveProjectId)', () => {
  describe('Correctly configured environments', () => {
    it('resolves FIREBASE_PROJECT_ID for staging', () => {
      process.env.FIREBASE_PROJECT_ID = 'tumaapp-staging';
      expect(resolveProjectId()).toBe('tumaapp-staging');
    });

    it('resolves GCLOUD_PROJECT for production', () => {
      process.env.GCLOUD_PROJECT = 'tumaapp-2dbae';
      expect(resolveProjectId()).toBe('tumaapp-2dbae');
    });

    it('resolves GOOGLE_CLOUD_PROJECT', () => {
      process.env.GOOGLE_CLOUD_PROJECT = 'my-project';
      expect(resolveProjectId()).toBe('my-project');
    });

    it('resolves GCP_PROJECT', () => {
      process.env.GCP_PROJECT = 'my-project';
      expect(resolveProjectId()).toBe('my-project');
    });

    it('resolves FIREBASE_CONFIG.projectId', () => {
      process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'from-config' });
      expect(resolveProjectId()).toBe('from-config');
    });

    it('prefers FIREBASE_PROJECT_ID when multiple sources agree', () => {
      process.env.FIREBASE_PROJECT_ID = 'priority-project';
      process.env.GCLOUD_PROJECT = 'priority-project';
      process.env.GOOGLE_CLOUD_PROJECT = 'priority-project';
      expect(resolveProjectId()).toBe('priority-project');
    });
  });

  describe('Missing project ID', () => {
    it('throws 503 config-error when no project ID source is configured', () => {
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain('must be explicitly configured');
      }
    });

    it('throws 503 config-error when FIREBASE_CONFIG is malformed JSON', () => {
      process.env.FIREBASE_CONFIG = 'not-valid-json';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
      }
    });
  });

  describe('Conflicting project IDs', () => {
    it('throws 503 config-error when FIREBASE_PROJECT_ID and GCLOUD_PROJECT differ', () => {
      process.env.FIREBASE_PROJECT_ID = 'project-a';
      process.env.GCLOUD_PROJECT = 'project-b';
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain('Conflicting Firebase project IDs');
      }
    });

    it('throws 503 config-error when FIREBASE_CONFIG conflicts with FIREBASE_PROJECT_ID', () => {
      process.env.FIREBASE_PROJECT_ID = 'project-a';
      process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'project-b' });
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain('Conflicting Firebase project IDs');
      }
    });
  });

  describe('Invalid or malformed Firebase configuration', () => {
    it('throws 503 config-error when FIREBASE_CONFIG is not an object', () => {
      process.env.FIREBASE_CONFIG = JSON.stringify(['not', 'an', 'object']);
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });

    it('throws 503 config-error when FIREBASE_CONFIG has no projectId', () => {
      process.env.FIREBASE_CONFIG = JSON.stringify({ otherField: 'value' });
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });
  });

  describe('Accidental demo-tumaapp selection outside permitted emulator context', () => {
    it('throws 503 config-error when demo-tumaapp is explicitly set via FIREBASE_PROJECT_ID without integration test mode', () => {
      process.env.FIREBASE_PROJECT_ID = 'demo-tumaapp';
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain('only permitted in TUMA_EMULATOR_INTEGRATION_TEST_MODE');
      }
    });

    it('throws 503 config-error when demo-tumaapp is set via GCLOUD_PROJECT without integration test mode', () => {
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });

    it('throws 503 config-error when demo-tumaapp is set via FIREBASE_CONFIG without integration test mode', () => {
      process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'demo-tumaapp' });
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });
  });

  describe('Valid emulator integration-test configuration', () => {
    it('allows demo-tumaapp when TUMA_EMULATOR_INTEGRATION_TEST_MODE=true with valid emulator hosts', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

      expect(resolveProjectId()).toBe('demo-tumaapp');
    });

    it('allows demo-tumaapp when no explicit project ID but integration test mode with emulators', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

      expect(resolveProjectId()).toBe('demo-tumaapp');
    });

    it('rejects non-demo-tumaapp project in integration test mode', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.FIREBASE_PROJECT_ID = 'production-project';
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;
      delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
      delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain("requires project ID 'demo-tumaapp'");
      }
    });
  });

  describe('Missing emulator host', () => {
    it('throws 503 config-error when FIREBASE_AUTH_EMULATOR_HOST is missing in integration test mode', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });

    it('throws 503 config-error when FIRESTORE_EMULATOR_HOST is missing in integration test mode', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIRESTORE_EMULATOR_HOST;
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });
  });

  describe('Incorrect emulator host', () => {
    it('throws 503 config-error when FIREBASE_AUTH_EMULATOR_HOST is incorrect', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });

    it('throws 503 config-error when FIRESTORE_EMULATOR_HOST is incorrect', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8088';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });
  });

  describe('Emulator variables present without explicit integration-test mode', () => {
    it('throws 503 config-error when emulator hosts are set but integration test mode is not enabled', () => {
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.GCLOUD_PROJECT = 'demo-tumaapp';
      delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
      delete process.env.FIREBASE_PROJECT_ID;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
      try {
        resolveProjectId();
      } catch (err) {
        const e = err as any;
        expect(e.statusCode).toBe(503);
        expect(e.code).toBe('config-error');
        expect(e.message).toContain('only permitted in TUMA_EMULATOR_INTEGRATION_TEST_MODE');
      }
    });
  });

  describe('Attempted emulator configuration in deployed context', () => {
    it('throws 503 config-error when integration test mode is true but running with production project', () => {
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
      process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
      process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
      process.env.FIREBASE_PROJECT_ID = 'tumaapp-2dbae';
      delete process.env.GCLOUD_PROJECT;
      delete process.env.GOOGLE_CLOUD_PROJECT;
      delete process.env.GCP_PROJECT;
      delete process.env.FIREBASE_CONFIG;

      expect(() => resolveProjectId()).toThrow(ServerAuthError);
    });
  });
});

describe('Emulator Integration Test Guard (validateEmulatorIntegrationTestGuard)', () => {
  it('passes when all required emulator integration test environment variables are valid', () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;

    expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();
  });

  it('rejects when Auth or Firestore emulator hosts are missing or incorrect', () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';

    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);

    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = 'live-db.firebaseio.com';
    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);
  });

  it('rejects when service account JSON or application credentials are present', () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{"project_id":"demo"}';
    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);

    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '/path/to/key.json';
    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);
  });

  it('rejects when conflicting FIREBASE_CONFIG is present', () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: 'live-prod-project' });

    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);
  });

  it('allows normal production/non-protected mode when TUMA_EMULATOR_INTEGRATION_TEST_MODE is not true', () => {
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
    delete process.env.GCLOUD_PROJECT;
    delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    delete process.env.FIRESTORE_EMULATOR_HOST;

    expect(() => validateEmulatorIntegrationTestGuard()).not.toThrow();
  });

  it('rejects when project resolution fails in integration test mode', () => {
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    process.env.FIREBASE_PROJECT_ID = 'production-project';

    expect(() => validateEmulatorIntegrationTestGuard()).toThrow(ServerAuthError);
  });
});