// TUMA Netlify Functions Shared Server Auth & Admin Utility
// Reusable token verification, Firestore access, and standardized responses.

import {
  createAuth,
  createFirestore,
  FieldPath,
  FieldValue,
  ServerAuthError,
  VALID_ACCOUNT_STATUSES,
  VALID_USER_ROLES,
  validateEmulatorIntegrationTestGuard,
} from './firestoreRest.mjs';
import { normalizeNetlifyRequest, withNetlifyRequest } from './normalizeRequest.mjs';
import {
  createDeployedAdminIdentityFingerprint,
  createEmulatorAdminIdentityFingerprint,
} from './adminIdentityFingerprint.mjs';
import { getMatchingCachedAdminDb } from './cachedAdminDbIdentity.mjs';

// Re-exported so existing importers keep working unchanged.
export {
  FieldPath,
  FieldValue,
  normalizeNetlifyRequest,
  ServerAuthError,
  VALID_ACCOUNT_STATUSES,
  VALID_USER_ROLES,
  validateEmulatorIntegrationTestGuard,
  withNetlifyRequest,
};

let dbSingleton = null;
let adminDbSingleton = null;
let adminDbIdentity = null;
let adminAppSingleton = null;
let adminAppIdentity = null;

function sameAdminIdentity(left, right) {
  return Boolean(
    left && right &&
    typeof left.fingerprint === 'string' && left.fingerprint &&
    ['deployed', 'emulator'].includes(left.mode) &&
    typeof left.projectId === 'string' && left.projectId &&
    left.fingerprint === right.fingerprint &&
    left.mode === right.mode &&
    left.projectId === right.projectId
  );
}

/**
 * Retained for source compatibility. The REST client is stateless, so this is
 * a plain object rather than an initialized Admin app.
 */
export function getAdminApp() {
  validateEmulatorIntegrationTestGuard();
  return { kind: 'firestore-rest' };
}

export function getAdminAuth() {
  getAdminApp();
  return createAuth();
}

export function getAdminDb() {
  getAdminApp();
  if (!dbSingleton) dbSingleton = createFirestore();
  return dbSingleton;
}

/**
 * Parses and validates the FIREBASE_SERVICE_ACCOUNT_JSON environment variable.
 * Returns the parsed service account object, or null if absent.
 * Throws a configuration error if the JSON is malformed or the credential
 * project_id does not match the resolved Firebase project ID.
 *
 * The caller must ensure TUMA_EMULATOR_INTEGRATION_TEST_MODE is handled
 * outside this function; this function does not emit console errors or logs.
 */
function validateServiceAccount(resolvedProjectId) {
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!rawSa) return { throwErr: null };

  let sa;
  try {
    sa = JSON.parse(rawSa);
  } catch {
    return { throwErr: 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.' };
  }

  // Validate required fields exist (do not log private_key or other secrets).
  const hasProjectId = typeof sa.project_id === 'string' && sa.project_id.length > 0;
  const hasPrivateKey = typeof sa.private_key === 'string' && sa.private_key.length > 0;
  const hasClientEmail = typeof sa.client_email === 'string' && sa.client_email.length > 0;

  if (!hasProjectId || !hasPrivateKey || !hasClientEmail) {
    return { throwErr: 'FIREBASE_SERVICE_ACCOUNT_JSON is missing required fields (project_id, private_key, client_email).' };
  }

  // Validate that the credential's project_id matches the resolved Firebase project ID.
  // This prevents a staging function from initialising with a production service-account credential,
  // and vice versa.
  if (sa.project_id !== resolvedProjectId) {
    return { throwErr: `FIREBASE_SERVICE_ACCOUNT_JSON project_id "${sa.project_id}" does not match the resolved project ID "${resolvedProjectId}".` };
  }

  return { sa, throwErr: null };
}

/**
 * Lazily initializes and returns a Firebase Admin SDK Firestore instance.
 * Uses the same project ID resolution and emulator detection as the REST client.
 * CRITICAL: Credential validation is enforced BEFORE any Admin app reuse or cached client check.
 * The emulator integration test path may initialise without a service-account key when all
 * emulator host conditions are exactly satisfied.
 */
export async function getAdminDbAdminSDK() {
  validateEmulatorIntegrationTestGuard();

  // Resolve the intended Firebase project ID before any app reuse or credential checks.
  const resolvedProjectId = resolveProjectIdForAdmin();

  // Validate service-account credentials for the resolved project BEFORE any app reuse.
  // This prevents a staging function from initialising with a production service-account credential,
  // and vice versa. Throws if credentials are missing, malformed, or project IDs mismatch.
  const credValidation = validateServiceAccount(resolvedProjectId);
  if (credValidation.throwErr) {
    throw new ServerAuthError(
      503,
      'config-error',
      `Admin SDK credential error: ${credValidation.throwErr}`
    );
  }

  const mode = process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true' ? 'emulator' : 'deployed';
  if (
    mode === 'deployed' &&
    (process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || process.env.FIRESTORE_EMULATOR_HOST?.trim())
  ) {
    throw new ServerAuthError(
      503,
      'config-error',
      'Firebase emulator hosts are only permitted in the approved emulator integration-test mode.'
    );
  }

  let fingerprint;
  try {
    if (mode === 'emulator') {
      fingerprint = createEmulatorAdminIdentityFingerprint({
        TUMA_EMULATOR_INTEGRATION_TEST_MODE: process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE,
        GCLOUD_PROJECT: process.env.GCLOUD_PROJECT,
        FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim(),
        FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST?.trim(),
        ...(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? { FIREBASE_SERVICE_ACCOUNT_JSON: process.env.FIREBASE_SERVICE_ACCOUNT_JSON } : {}),
        ...(process.env.GOOGLE_APPLICATION_CREDENTIALS ? { GOOGLE_APPLICATION_CREDENTIALS: process.env.GOOGLE_APPLICATION_CREDENTIALS } : {}),
      });
    } else {
      if (!credValidation.sa) {
        throw new Error('Missing deployed credentials');
      }
      fingerprint = createDeployedAdminIdentityFingerprint(credValidation.sa, resolvedProjectId);
    }
  } catch {
    throw new ServerAuthError(503, 'config-error', 'Admin SDK identity configuration is invalid.');
  }
  const currentIdentity = { fingerprint, mode, projectId: resolvedProjectId };

  // A cached SDK client is reusable only for the exact validated credential identity.
  if (adminDbSingleton) {
    const matchingClient = getMatchingCachedAdminDb(adminDbSingleton, adminDbIdentity, currentIdentity);
    if (!matchingClient) {
      throw new ServerAuthError(503, 'config-error', 'Cached Admin SDK Firestore identity does not match the current configuration.');
    }
    return matchingClient;
  }

  // Dynamic import to avoid bundling firebase-admin into functions that dont need it
  const admin = await import('firebase-admin/app');
  const firestore = await import('firebase-admin/firestore');

  const { initializeApp, getApps, cert } = admin;
  const { getFirestore } = firestore;

  let app;
  if (adminAppSingleton) {
    if (!sameAdminIdentity(adminAppIdentity, currentIdentity)) {
      throw new ServerAuthError(
        503,
        'config-error',
        'Existing module-owned Admin app identity does not match the current configuration.'
      );
    }
    app = adminAppSingleton;
  } else if (getApps().length > 0) {
    // The Admin SDK exposes app options but no supported way to establish the
    // credentials or execution mode used by another initializer. Do not adopt
    // an app merely because its projectId matches.
    throw new ServerAuthError(
      503,
      'config-error',
      'A Firebase Admin app already exists with unknown ownership; refusing to reuse it.'
    );
  }

  if (!app) {
    // No existing app: initialise a new Admin SDK app with validated credentials.
    // Emulator integration test mode: may initialise without a service-account key
    // only when all emulator host conditions are exactly satisfied.
    const isEmulatorTest =
      process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true' &&
      process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() === '127.0.0.1:9099' &&
      process.env.FIRESTORE_EMULATOR_HOST?.trim() === '127.0.0.1:8088' &&
      process.env.GCLOUD_PROJECT === 'demo-tumaapp';

    if (isEmulatorTest) {
      // Allow initialisation without a service-account key (existing behaviour).
      // The credential has already been validated absent by validateEmulatorIntegrationTestGuard().
      app = initializeApp({ projectId: resolvedProjectId });
    }
    if (!app) {
      // Deployed environment: require an explicitly supplied, validated service account.
      if (!credValidation.sa) {
        throw new ServerAuthError(
          503,
          'config-error',
          'FIREBASE_SERVICE_ACCOUNT_JSON is not configured. Deployed Netlify Functions require an explicit service-account credential with a matching project ID.'
        );
      }
      try {
        app = initializeApp({
          credential: cert(JSON.stringify({
            project_id: credValidation.sa.project_id,
            private_key: credValidation.sa.private_key,
            client_email: credValidation.sa.client_email,
          })),
          projectId: resolvedProjectId,
        });
      } catch {
        throw new ServerAuthError(503, 'config-error', 'Firebase Admin app credentials could not be initialized.');
      }
    }
    adminAppSingleton = app;
    adminAppIdentity = currentIdentity;
  }

  // Explicitly configure Firestore emulator connection
  // Admin SDK auto-detection via FIRESTORE_EMULATOR_HOST can be unreliable
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const firestoreClient = getFirestore(app);
  if (emulatorHost) {
    try {
      firestoreClient.settings({
        host: emulatorHost,
        ssl: false,
      });
    } catch {
      throw new ServerAuthError(503, 'config-error', 'Firestore emulator client configuration could not be applied.');
    }
  }
  adminDbSingleton = firestoreClient;
  adminDbIdentity = currentIdentity;
  return adminDbSingleton;
}

/**
 * Resolve project ID for Admin SDK initialization.
 * Mirrors the logic in firestoreRest.mjs with fail-closed project selection.
 * Requires explicit project configuration; no fallback to 'demo-tumaapp' outside
 * the validated emulator integration-test context.
 */
function resolveProjectIdForAdmin() {
  const fromFirebaseConfig = (() => {
    const raw = process.env.FIREBASE_CONFIG?.trim();
    if (!raw) return '';
    try {
      return JSON.parse(raw)?.projectId || '';
    } catch {
      return '';
    }
  })();

  const projectIdSources = [
    { name: 'FIREBASE_PROJECT_ID', value: process.env.FIREBASE_PROJECT_ID?.trim() || '' },
    { name: 'GCLOUD_PROJECT', value: process.env.GCLOUD_PROJECT?.trim() || '' },
    { name: 'GOOGLE_CLOUD_PROJECT', value: process.env.GOOGLE_CLOUD_PROJECT?.trim() || '' },
    { name: 'GCP_PROJECT', value: process.env.GCP_PROJECT?.trim() || '' },
    { name: 'FIREBASE_CONFIG', value: fromFirebaseConfig },
  ].filter((s) => s.value);

  const isIntegrationTest = process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true';
  const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();

  if (projectIdSources.length === 0) {
    if (isIntegrationTest && authEmulator && firestoreEmulator) {
      return 'demo-tumaapp';
    }

    throw new ServerAuthError(
      503,
      'config-error',
      'FIREBASE_PROJECT_ID (or GCLOUD_PROJECT/GOOGLE_CLOUD_PROJECT/GCP_PROJECT/FIREBASE_CONFIG) must be explicitly configured for Admin SDK. No project ID source found.'
    );
  }

  const uniqueProjectIds = [...new Set(projectIdSources.map((s) => s.value))];
  if (uniqueProjectIds.length > 1) {
    const details = projectIdSources.map((s) => `${s.name}=${s.value}`).join(', ');
    throw new ServerAuthError(
      503,
      'config-error',
      `Conflicting Firebase project IDs detected: ${details}. Exactly one project ID must be configured.`
    );
  }

  const resolvedProjectId = uniqueProjectIds[0];

  if (isIntegrationTest) {
    if (resolvedProjectId !== 'demo-tumaapp') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires project ID 'demo-tumaapp', but resolved to '${resolvedProjectId}'.`
      );
    }
    if (authEmulator !== '127.0.0.1:9099') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099', got '${authEmulator || 'undefined'}'.`
      );
    }
    if (firestoreEmulator !== '127.0.0.1:8088') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires FIRESTORE_EMULATOR_HOST='127.0.0.1:8088', got '${firestoreEmulator || 'undefined'}'.`
      );
    }
  }

  if (!isIntegrationTest && resolvedProjectId === 'demo-tumaapp') {
    throw new ServerAuthError(
      503,
      'config-error',
      'Project ID "demo-tumaapp" is only permitted in TUMA_EMULATOR_INTEGRATION_TEST_MODE with valid emulator configuration.'
    );
  }

  return resolvedProjectId;
}

/**
 * Standardized JSON response helper for Netlify Functions.
 */
export function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Reusable authentication middleware verifying Firebase ID tokens from Authorization header.
 * Always verifies token revocation (`verifyIdToken(token, true)`) and reads the live Firestore
 * user authorization profile, failing closed if the profile is missing, invalid, or Firestore
 * is unavailable.
 */
export async function verifyFirebaseToken(req, options = {}) {
  const {
    requireProfile = true,
    requireActive = false,
    requireVerifiedEmail = false,
    allowedRoles = null,
    allowedStatuses = null,
    deps = null,
  } = options || {};

  const authHeader = req?.headers?.get?.('authorization') || req?.headers?.get?.('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new ServerAuthError(401, 'unauthenticated', 'Missing or malformed Authorization header.');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new ServerAuthError(401, 'unauthenticated', 'Authentication token is empty.');
  }

  const authAdmin = deps?.authAdmin || getAdminAuth();
  const db = deps?.db || getAdminDb();

  let decoded;
  try {
    decoded = await authAdmin.verifyIdToken(token, true);
  } catch (err) {
    const errCode = err?.code || '';
    if (errCode === 'auth/id-token-revoked') {
      throw new ServerAuthError(
        401,
        'unauthenticated',
        'Authentication session has been revoked. Please sign in again.'
      );
    }
    if (errCode === 'auth/id-token-expired') {
      throw new ServerAuthError(
        401,
        'unauthenticated',
        'Authentication session has expired. Please sign in again.'
      );
    }
    throw new ServerAuthError(401, 'unauthenticated', 'Authentication verification failed.');
  }

  // `verifyFirebaseIdToken` returns raw JWT claims. Firebase puts the user id in
  // `sub`; the Admin SDK's `verifyIdToken` additionally exposes it as `uid`.
  // Normalize here so both implementations satisfy the same contract, and so
  // downstream code can rely on `decoded.uid` existing.
  if (decoded && decoded.uid === undefined && decoded.sub !== undefined) {
    decoded = { ...decoded, uid: decoded.sub };
  }

  if (!decoded || !decoded.uid || String(decoded.uid).startsWith('demo-')) {
    throw new ServerAuthError(401, 'unauthenticated', 'Invalid authentication token.');
  }

  if (requireVerifiedEmail && decoded.email_verified !== true) {
    throw new ServerAuthError(
      403,
      'email-not-verified',
      'Please verify your email address before accessing this service.'
    );
  }

  let userDoc;
  try {
    userDoc = await db.collection('users').doc(decoded.uid).get();
  } catch {
    throw new ServerAuthError(
      503,
      'service-unavailable',
      'Unable to verify user authorization profile.'
    );
  }

  if (!userDoc || !userDoc.exists) {
    if (requireProfile) {
      throw new ServerAuthError(403, 'permission-denied', 'User authorization profile not found.');
    }
    return {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
      role: null,
      profileRole: null,
      accountStatus: null,
      profileExists: false,
    };
  }

  const data = (typeof userDoc.data === 'function' ? userDoc.data() : null) || {};
  const rawRole = typeof data.role === 'string' ? data.role : null;
  const role = rawRole && VALID_USER_ROLES.has(rawRole) ? rawRole : null;
  const rawStatus = typeof data.accountStatus === 'string' ? data.accountStatus : null;
  const accountStatus = rawStatus && VALID_ACCOUNT_STATUSES.has(rawStatus) ? rawStatus : null;

  if (!role) {
    throw new ServerAuthError(
      403,
      'permission-denied',
      'User authorization profile is missing a valid role.'
    );
  }

  if (requireActive && accountStatus !== 'active') {
    throw new ServerAuthError(
      403,
      'permission-denied',
      'An active user account is required for this operation.'
    );
  }

  if (Array.isArray(allowedStatuses) && (!accountStatus || !allowedStatuses.includes(accountStatus))) {
    throw new ServerAuthError(
      403,
      'permission-denied',
      'User account status is not eligible for this operation.'
    );
  }

  if (Array.isArray(allowedRoles) && !allowedRoles.includes(role)) {
    throw new ServerAuthError(
      403,
      'permission-denied',
      'You do not have permission to perform this operation.'
    );
  }

  return {
    uid: decoded.uid,
    email: decoded.email || '',
    emailVerified: Boolean(decoded.email_verified),
    role,
    profileRole: role,
    accountStatus,
    profileExists: true,
  };
}
