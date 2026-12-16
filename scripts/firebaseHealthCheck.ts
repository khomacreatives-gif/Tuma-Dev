/**
 * TUMA Backend Firebase Admin Health Check Script
 * Verifies server-side Firebase Admin initialization, Firebase Auth connectivity,
 * and Cloud Firestore Read/Write/Delete connectivity without requiring public client rules.
 *
 * Usage (requires Firebase Admin credentials via GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON):
 *   npm run firebase:check
 */

import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import crypto from 'node:crypto';

const FIRESTORE_DATABASE_ID = process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || undefined;

const PROJECT_ID_ENV_KEYS = [
  'FIREBASE_PROJECT_ID',
  'GCLOUD_PROJECT',
  'GOOGLE_CLOUD_PROJECT',
  'GCP_PROJECT',
] as const;
const EXECUTION_MODE = 'deployed';
let ownedAdminApp: ReturnType<typeof initializeApp> | null = null;
let ownedAdminIdentity: { projectId: string; fingerprint: string; mode: string } | null = null;

function assertDeployedMode(): void {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== undefined || process.env.FIRESTORE_EMULATOR_HOST !== undefined || process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true') {
    throw new HealthCheckConfigurationError('Firebase emulator configuration is not supported by this CLI.');
  }
}

class HealthCheckConfigurationError extends Error {}

function normalizeProjectId(value: unknown, source: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HealthCheckConfigurationError(`${source} must contain a nonempty project ID.`);
  }
  const projectId = value.trim();
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    throw new HealthCheckConfigurationError(`${source} contains a malformed project ID.`);
  }
  return projectId;
}

function resolveConfiguredProjectId(): string {
  const configured: Array<{ source: string; projectId: string }> = [];

  for (const key of PROJECT_ID_ENV_KEYS) {
    const value = process.env[key];
    if (value === undefined) continue;
    configured.push({ source: key, projectId: normalizeProjectId(value, key) });
  }

  const rawFirebaseConfig = process.env.FIREBASE_CONFIG;
  if (rawFirebaseConfig !== undefined) {
    let firebaseConfig: unknown;
    try {
      firebaseConfig = JSON.parse(rawFirebaseConfig);
    } catch {
      throw new HealthCheckConfigurationError('FIREBASE_CONFIG must contain valid JSON with a projectId.');
    }
    if (!firebaseConfig || typeof firebaseConfig !== 'object' || Array.isArray(firebaseConfig)) {
      throw new HealthCheckConfigurationError('FIREBASE_CONFIG must contain a JSON object with a projectId.');
    }
    configured.push({
      source: 'FIREBASE_CONFIG.projectId',
      projectId: normalizeProjectId((firebaseConfig as { projectId?: unknown }).projectId, 'FIREBASE_CONFIG.projectId'),
    });
  }

  if (configured.length === 0) {
    throw new HealthCheckConfigurationError('A Firebase project ID must be explicitly configured.');
  }

  const projectIds = [...new Set(configured.map(({ projectId }) => projectId))];
  if (projectIds.length !== 1) {
    throw new HealthCheckConfigurationError(
      `Firebase project ID configuration conflicts across: ${configured.map(({ source }) => source).join(', ')}.`
    );
  }

  return projectIds[0];
}

function getServiceAccount(projectId: string) {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawServiceAccount === undefined) return null;
  if (!rawServiceAccount.trim()) {
    throw new HealthCheckConfigurationError('FIREBASE_SERVICE_ACCOUNT_JSON is empty.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawServiceAccount);
  } catch {
    throw new HealthCheckConfigurationError('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HealthCheckConfigurationError('FIREBASE_SERVICE_ACCOUNT_JSON must contain a JSON object.');
  }

  const candidate = parsed as Record<string, unknown>;
  const credentialProjectId = normalizeProjectId(candidate.project_id, 'Service-account project_id');
  if (typeof candidate.client_email !== 'string' || !candidate.client_email.trim()) {
    throw new HealthCheckConfigurationError('FIREBASE_SERVICE_ACCOUNT_JSON is missing client_email.');
  }
  if (typeof candidate.private_key !== 'string' || !candidate.private_key.trim()) {
    throw new HealthCheckConfigurationError('FIREBASE_SERVICE_ACCOUNT_JSON is missing private_key.');
  }
  if (credentialProjectId !== projectId) {
    throw new HealthCheckConfigurationError('Service-account project_id does not match the configured Firebase project.');
  }

  // Strip unrelated JSON properties and normalize only public identity fields.
  return {
    project_id: credentialProjectId,
    client_email: candidate.client_email.trim(),
    private_key: candidate.private_key,
  };
}

function credentialFingerprint(serviceAccount: NonNullable<ReturnType<typeof getServiceAccount>>): string {
  const keyDigest = crypto.createHash('sha256').update(serviceAccount.private_key).digest('hex');
  return crypto.createHash('sha256').update(JSON.stringify([serviceAccount.project_id, serviceAccount.client_email, keyDigest])).digest('hex');
}

export interface HealthCheckResult {
  success: boolean;
  appInitialized: boolean;
  authConnected: boolean;
  firestoreConnected: boolean;
  authenticatedSession: boolean;
  mode: 'firebase_admin';
  projectId: string;
  firestoreDatabaseId: string;
  writeLatencyMs: number;
  readLatencyMs: number;
  cleanupCompleted: boolean;
  error?: string;
  diagnosticAdvice?: string;
}

function getAdminApp(projectId: string, serviceAccount: ReturnType<typeof getServiceAccount>) {
  const fingerprint = serviceAccount ? credentialFingerprint(serviceAccount) : '';
  let serviceAccountCredential: ReturnType<typeof cert> | undefined;
  if (serviceAccount) {
    try {
      serviceAccountCredential = cert({
        projectId: serviceAccount.project_id,
        clientEmail: serviceAccount.client_email,
        privateKey: serviceAccount.private_key,
      });
    } catch {
      throw new HealthCheckConfigurationError('Firebase Admin app initialization failed. Check the configured project and credentials.');
    }
  }

  const apps = getApps();
  if (apps.length) {
    if (apps.length === 1 && apps[0] === ownedAdminApp && ownedAdminIdentity && fingerprint && ownedAdminIdentity.projectId === projectId && ownedAdminIdentity.fingerprint === fingerprint && ownedAdminIdentity.mode === EXECUTION_MODE) return apps[0];
    throw new HealthCheckConfigurationError('Existing Firebase Admin app identity is unknown or does not match the configured health-check identity.');
  }

  try {
    if (serviceAccount) {
      const app = initializeApp({ credential: serviceAccountCredential, projectId });
      ownedAdminApp = app;
      ownedAdminIdentity = { projectId, fingerprint, mode: EXECUTION_MODE };
      return app;
    }
    // ADC principal identity is not exposed through a supported API, so it cannot be safely reused.
    const app = initializeApp({ projectId });
    ownedAdminApp = app;
    ownedAdminIdentity = { projectId, fingerprint: '', mode: EXECUTION_MODE };
    return app;
  } catch {
    throw new HealthCheckConfigurationError('Firebase Admin app initialization failed. Check the configured project and credentials.');
  }
}

export async function runFirebaseHealthCheck(): Promise<HealthCheckResult> {
  const result: HealthCheckResult = {
    success: false,
    appInitialized: false,
    authConnected: false,
    firestoreConnected: false,
    authenticatedSession: false,
    mode: 'firebase_admin',
    projectId: '',
    firestoreDatabaseId: FIRESTORE_DATABASE_ID || '(default)',
    writeLatencyMs: 0,
    readLatencyMs: 0,
    cleanupCompleted: false,
  };
  let cleanupProbe: (() => Promise<unknown>) | null = null;
  let probeWriteAttempted = false;

  console.log('====================================================');
  console.log('  🔍 TUMA BACKEND: FIREBASE ADMIN HEALTH CHECK      ');
  console.log('====================================================\n');

  try {
    assertDeployedMode();
    const projectId = resolveConfiguredProjectId();
    if (projectId === 'demo-tumaapp') throw new HealthCheckConfigurationError('Emulator project is not permitted by this CLI.');
    result.projectId = projectId;
    const serviceAccount = getServiceAccount(projectId);

    // 1. Admin App Initialization
    console.log('1. [Admin App Init] Connecting to Firebase Admin SDK...');
    const app = getAdminApp(projectId, serviceAccount);
    result.appInitialized = !!app.name;
    result.authenticatedSession = true;
    console.log(`   ✓ Firebase Admin initialized: "${app.name}"`);
    console.log(`   ✓ Project ID: ${projectId}`);

    // 2. Auth Service Check
    console.log('\n2. [Admin Auth Check] Verifying Firebase Auth connectivity...');
    const authAdmin = getAuth(app);
    await authAdmin.listUsers(1);
    result.authConnected = true;
    console.log('   ✓ Firebase Auth Admin API reachable');

    // 3. Firestore Admin Read/Write/Delete Probe on /_health_check/{checkId}
    console.log(`\n3. [Firestore Admin Check] Testing Firestore instance: "${result.firestoreDatabaseId}"...`);
    const db = FIRESTORE_DATABASE_ID ? getFirestore(app, FIRESTORE_DATABASE_ID) : getFirestore(app);

    const checkId = `health_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const testDocRef = db.collection('_health_check').doc(checkId);
    cleanupProbe = () => testDocRef.delete();

    const testPayload = {
      testId: checkId,
      status: 'healthy',
      initiatedBy: 'server_admin_health_check',
      systemTimestamp: new Date().toISOString(),
      serverCreatedAt: FieldValue.serverTimestamp(),
      environment: process.env.NODE_ENV || 'development',
    };

    const writeStart = Date.now();
    probeWriteAttempted = true;
    await testDocRef.set(testPayload);
    result.writeLatencyMs = Date.now() - writeStart;
    console.log(`   ✓ Write probe succeeded in ${result.writeLatencyMs}ms`);

    const readStart = Date.now();
    const docSnap = await testDocRef.get();
    result.readLatencyMs = Date.now() - readStart;

    if (!docSnap.exists) {
      throw new Error('Probe document was written but could not be read back from Firestore.');
    }

    const fetchedData = docSnap.data();
    console.log(`   ✓ Read probe succeeded in ${result.readLatencyMs}ms (status="${fetchedData?.status}")`);

    await testDocRef.delete();
    probeWriteAttempted = false;
    result.cleanupCompleted = true;
    console.log('   ✓ Cleanup complete (probe document deleted from Firestore).');

    result.firestoreConnected = true;
    result.success = true;

    console.log('\n====================================================');
    console.log('  🎉 ADMIN HEALTH CHECK PASSED                      ');
    console.log('====================================================');
    console.log(`• Mode:               Firebase Admin SDK (rules-isolated)`);
    console.log(`• Cloud Firestore:    OPERATIONAL (${result.firestoreDatabaseId})`);
    console.log(`• Write Latency:      ${result.writeLatencyMs}ms`);
    console.log(`• Read Latency:       ${result.readLatencyMs}ms`);
    console.log('====================================================\n');

    return result;
  } catch (error: any) {
    result.success = false;
    result.error = error instanceof HealthCheckConfigurationError
      ? error.message
      : 'Firebase health-check operation failed. Review the configured project and credentials.';
    result.diagnosticAdvice =
      'Run with valid Firebase Admin credentials (GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON). Client-side /_health_check writes are intentionally locked down in firestore.rules.';

    console.error('\n❌ ADMIN HEALTH CHECK FAILED:');
    console.error(`   Message: ${result.error}`);
    console.error(`   Note:    ${result.diagnosticAdvice}\n`);

    return result;
  } finally {
    if (cleanupProbe && probeWriteAttempted) {
      try {
        await cleanupProbe();
        result.cleanupCompleted = true;
      } catch {
        result.cleanupCompleted = false;
        console.error('   ✗ Health-check probe cleanup failed.');
      }
    }
  }
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('firebaseHealthCheck.ts');

if (isDirectExecution) {
  runFirebaseHealthCheck()
    .then((res) => {
      process.exit(res.success ? 0 : 1);
    })
    .catch((err) => {
      console.error('Fatal health check error:', err);
      process.exit(1);
    });
}
