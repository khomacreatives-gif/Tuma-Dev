/**
 * TUMA Netlify Functions Shared Server Auth & Admin Utility
 * Reusable Firebase Admin initialization, ID token verification, and standardized responses.
 */

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let adminApp = null;

/**
 * Validates strict local emulator and project constraints when TUMA_EMULATOR_INTEGRATION_TEST_MODE is enabled.
 * Prevents accidental connection to live Firebase services during local integration testing.
 */
export function validateEmulatorIntegrationTestGuard() {
  if (process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE !== 'true') {
    return;
  }

  const gcloudProject = process.env.GCLOUD_PROJECT?.trim();
  const googleCloudProject = process.env.GOOGLE_CLOUD_PROJECT?.trim();
  const gcpProject = process.env.GCP_PROJECT?.trim();
  const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const appCredentials = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const firebaseConfig = process.env.FIREBASE_CONFIG?.trim();

  if (gcloudProject !== 'demo-tumaapp') {
    throw new Error(
      `[TUMA Security Guard] Invalid or missing GCLOUD_PROJECT for integration test mode. Expected 'demo-tumaapp', got '${gcloudProject || 'undefined'}'.`
    );
  }

  if (googleCloudProject && googleCloudProject !== 'demo-tumaapp') {
    throw new Error(
      `[TUMA Security Guard] Conflicting GOOGLE_CLOUD_PROJECT detected: '${googleCloudProject}'. Expected 'demo-tumaapp'.`
    );
  }

  if (gcpProject && gcpProject !== 'demo-tumaapp') {
    throw new Error(
      `[TUMA Security Guard] Conflicting GCP_PROJECT detected: '${gcpProject}'. Expected 'demo-tumaapp'.`
    );
  }

  if (authEmulator !== '127.0.0.1:9099' && authEmulator !== 'localhost:9099') {
    throw new Error(
      `[TUMA Security Guard] Invalid or missing FIREBASE_AUTH_EMULATOR_HOST. Expected '127.0.0.1:9099', got '${authEmulator || 'undefined'}'.`
    );
  }

  if (firestoreEmulator !== '127.0.0.1:8088' && firestoreEmulator !== 'localhost:8088') {
    throw new Error(
      `[TUMA Security Guard] Invalid or missing FIRESTORE_EMULATOR_HOST. Expected '127.0.0.1:8088', got '${firestoreEmulator || 'undefined'}'.`
    );
  }

  if (serviceAccountJson) {
    throw new Error(
      '[TUMA Security Guard] FIREBASE_SERVICE_ACCOUNT_JSON is prohibited in emulator integration test mode.'
    );
  }

  if (appCredentials) {
    throw new Error(
      '[TUMA Security Guard] GOOGLE_APPLICATION_CREDENTIALS is prohibited in emulator integration test mode.'
    );
  }

  if (firebaseConfig) {
    try {
      const parsed = JSON.parse(firebaseConfig);
      if (parsed.projectId && parsed.projectId !== 'demo-tumaapp') {
        throw new Error(
          `[TUMA Security Guard] Conflicting project ID in FIREBASE_CONFIG: '${parsed.projectId}'. Expected 'demo-tumaapp'.`
        );
      }
    } catch (e) {
      if (e instanceof Error && e.message.includes('[TUMA Security Guard]')) {
        throw e;
      }
      // If not valid JSON, ignore or let admin sdk handle, but here we require clean config or none
    }
  }
}

export function getAdminApp() {
  if (!adminApp) {
    validateEmulatorIntegrationTestGuard();
    const apps = getApps();
    if (apps.length > 0) {
      adminApp = apps[0];
    } else {
      const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
      if (rawServiceAccount) {
        let parsed;
        try {
          parsed = JSON.parse(rawServiceAccount);
        } catch (err) {
          throw new ServerAuthError(
            503,
            'config-error',
            `FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON: ${err instanceof Error ? err.message : 'parse error'}. ` +
              'Verify the service account secret contains the raw JSON of the Firebase service account key.'
          );
        }
        adminApp = initializeApp({ credential: cert(parsed) });
      } else {
        adminApp = initializeApp();
      }
    }
  }
  return adminApp;
}

export function getAdminAuth() {
  getAdminApp();
  return getAuth();
}

export function getAdminDb() {
  getAdminApp();
  return getFirestore();
}

export const VALID_USER_ROLES = new Set([
  'customer',
  'runner',
  'admin',
  'operations_admin',
  'super_admin',
]);

export const VALID_ACCOUNT_STATUSES = new Set([
  'pending',
  'active',
  'suspended',
  'disabled',
]);

export class ServerAuthError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'ServerAuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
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
