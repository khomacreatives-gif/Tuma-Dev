/**
 * TUMA Backend Firebase Admin Health Check Script
 * Verifies server-side Firebase Admin initialization, Firebase Auth connectivity,
 * and Cloud Firestore Read/Write/Delete connectivity without requiring public client rules.
 *
 * Usage (requires Firebase Admin credentials via GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON):
 *   npm run firebase:check
 */

import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

const FIRESTORE_DATABASE_ID = process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() || undefined;
const PROJECT_ID =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  'tumaapp-2dbae';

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

function getAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawSa) {
    return initializeApp({
      credential: cert(JSON.parse(rawSa)),
      projectId: PROJECT_ID,
    });
  }
  return initializeApp({ projectId: PROJECT_ID });
}

export async function runFirebaseHealthCheck(): Promise<HealthCheckResult> {
  const result: HealthCheckResult = {
    success: false,
    appInitialized: false,
    authConnected: false,
    firestoreConnected: false,
    authenticatedSession: false,
    mode: 'firebase_admin',
    projectId: PROJECT_ID,
    firestoreDatabaseId: FIRESTORE_DATABASE_ID || '(default)',
    writeLatencyMs: 0,
    readLatencyMs: 0,
    cleanupCompleted: false,
  };

  console.log('====================================================');
  console.log('  🔍 TUMA BACKEND: FIREBASE ADMIN HEALTH CHECK      ');
  console.log('====================================================\n');

  try {
    // 1. Admin App Initialization
    console.log('1. [Admin App Init] Connecting to Firebase Admin SDK...');
    const app = getAdminApp();
    result.appInitialized = !!app.name;
    result.authenticatedSession = true;
    console.log(`   ✓ Firebase Admin initialized: "${app.name}"`);
    console.log(`   ✓ Project ID: ${result.projectId}`);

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

    const testPayload = {
      testId: checkId,
      status: 'healthy',
      initiatedBy: 'server_admin_health_check',
      systemTimestamp: new Date().toISOString(),
      serverCreatedAt: FieldValue.serverTimestamp(),
      environment: process.env.NODE_ENV || 'development',
    };

    const writeStart = Date.now();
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
    result.error = error?.message || String(error);
    result.diagnosticAdvice =
      'Run with valid Firebase Admin credentials (GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON). Client-side /_health_check writes are intentionally locked down in firestore.rules.';

    console.error('\n❌ ADMIN HEALTH CHECK FAILED:');
    console.error(`   Message: ${result.error}`);
    console.error(`   Note:    ${result.diagnosticAdvice}\n`);

    return result;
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
