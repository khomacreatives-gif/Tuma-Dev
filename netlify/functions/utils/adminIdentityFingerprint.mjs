/**
 * Deterministic SHA-256 fingerprints for deployed and emulator admin identity.
 *
 * The raw private key is hashed once and only that digest is placed in the
 * canonical identity string. The returned fingerprint is a second SHA-256 over
 * that canonical string. Callers receive neither the private key nor the
 * intermediate digest. Error text is static and never interpolates credentials.
 */

import { createHash } from 'node:crypto';

const APPROVED_EMULATOR_CONFIG = Object.freeze({
  TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'true',
  GCLOUD_PROJECT: 'demo-tumaapp',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088',
});

const EMULATOR_CREDENTIAL_KEYS = [
  'private_key',
  'private_key_id',
  'client_email',
  'client_id',
  'client_x509_cert_url',
  'serviceAccount',
  'service_account',
  'credentials',
  'GOOGLE_APPLICATION_CREDENTIALS',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
  'FIREBASE_SERVICE_ACCOUNT',
  'SERVICE_ACCOUNT_JSON',
];

const CONFLICTING_PROJECT_KEYS = ['projectId', 'PROJECT_ID', 'GOOGLE_CLOUD_PROJECT', 'FIREBASE_PROJECT_ID', 'project_id'];

function identityError(reason) {
  return new Error(`Invalid admin identity: ${reason}`);
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sha256Hex(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function requireIdentityString(value, missingReason) {
  if (value === undefined || value === null || value === '') {
    throw identityError(missingReason);
  }
  if (typeof value !== 'string') {
    throw identityError('malformed input');
  }
  return value;
}

/**
 * Fingerprint a validated deployed service account.
 * @param {object} serviceAccount
 * @param {string} resolvedProjectId
 * @returns {string} SHA-256 hex fingerprint
 */
export function createDeployedAdminIdentityFingerprint(serviceAccount, resolvedProjectId) {
  if (!isPlainObject(serviceAccount)) {
    throw identityError('malformed input');
  }

  const projectId = requireIdentityString(resolvedProjectId, 'missing project id');
  const accountProjectId = requireIdentityString(serviceAccount.project_id, 'missing project id');
  const clientEmail = requireIdentityString(serviceAccount.client_email, 'missing client email');
  const privateKey = requireIdentityString(serviceAccount.private_key, 'missing private key');

  if (accountProjectId !== projectId) {
    throw identityError('project id mismatch');
  }

  const privateKeyDigest = sha256Hex(privateKey);
  const canonical = JSON.stringify({
    executionMode: 'deployed',
    resolvedProjectId: projectId,
    clientEmail,
    privateKeySha256: privateKeyDigest,
  });

  return sha256Hex(canonical);
}

function emulatorConfigHasCredentials(config) {
  if (config.type === 'service_account') return true;
  return EMULATOR_CREDENTIAL_KEYS.some((key) => Object.prototype.hasOwnProperty.call(config, key));
}

/**
 * Fingerprint the single approved local emulator identity.
 * Does not read process.env and does not accept service-account material.
 * @param {object} config
 * @returns {string} SHA-256 hex fingerprint
 */
export function createEmulatorAdminIdentityFingerprint(config) {
  if (!isPlainObject(config)) {
    throw identityError('malformed input');
  }

  if (emulatorConfigHasCredentials(config)) {
    throw identityError('emulator mode rejects service account credentials');
  }

  for (const [key, expected] of Object.entries(APPROVED_EMULATOR_CONFIG)) {
    if (config[key] !== expected) {
      throw identityError('invalid emulator configuration');
    }
  }

  for (const key of CONFLICTING_PROJECT_KEYS) {
    if (Object.prototype.hasOwnProperty.call(config, key) && config[key] !== APPROVED_EMULATOR_CONFIG.GCLOUD_PROJECT) {
      throw identityError('invalid emulator configuration');
    }
  }

  const canonical = JSON.stringify({
    executionMode: 'emulator',
    resolvedProjectId: config.GCLOUD_PROJECT,
    authEmulatorHost: config.FIREBASE_AUTH_EMULATOR_HOST,
    firestoreEmulatorHost: config.FIRESTORE_EMULATOR_HOST,
    integrationTestConfirmed: config.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true',
  });

  return sha256Hex(canonical);
}
