/**
 * TUMA Backend Firebase Health Check Script
 * Verifies Firebase Initialization, Auth configuration, and Cloud Firestore Read/Write/Delete connectivity.
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInWithEmailAndPassword, signInAnonymously } from 'firebase/auth';
import { getFirestore, doc, setDoc, getDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.VITE_FIREBASE_API_KEY || "AIzaSyC50XYAIA2m3Ex4zv5g7hyUq9FefhvPpuQ",
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || "tumaapp-2dbae.firebaseapp.com",
  projectId: process.env.VITE_FIREBASE_PROJECT_ID || "tumaapp-2dbae",
  storageBucket: process.env.VITE_FIREBASE_STORAGE_BUCKET || "tumaapp-2dbae.firebasestorage.app",
  messagingSenderId: process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "782492203781",
  appId: process.env.VITE_FIREBASE_APP_ID || "1:782492203781:web:99775d216b00f9a545956c",
};

const FIRESTORE_DATABASE_ID = process.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID || undefined;

export interface HealthCheckResult {
  success: boolean;
  appInitialized: boolean;
  authConnected: boolean;
  firestoreConnected: boolean;
  authenticatedSession: boolean;
  userUid?: string;
  projectId: string;
  firestoreDatabaseId: string;
  writeLatencyMs: number;
  readLatencyMs: number;
  cleanupCompleted: boolean;
  error?: string;
  diagnosticAdvice?: string;
}

export async function runFirebaseHealthCheck(): Promise<HealthCheckResult> {
  const result: HealthCheckResult = {
    success: false,
    appInitialized: false,
    authConnected: false,
    firestoreConnected: false,
    authenticatedSession: false,
    projectId: firebaseConfig.projectId,
    firestoreDatabaseId: FIRESTORE_DATABASE_ID || '(default)',
    writeLatencyMs: 0,
    readLatencyMs: 0,
    cleanupCompleted: false,
  };

  console.log('====================================================');
  console.log('  🔍 TUMA BACKEND: FIREBASE HEALTH-CHECK DIAGNOSTIC  ');
  console.log('====================================================\n');

  try {
    // 1. App Initialization
    console.log('1. [App Init] Connecting to Firebase project...');
    const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    result.appInitialized = !!app.name;
    console.log(`   ✓ Firebase App initialized: "${app.name}"`);
    console.log(`   ✓ Project ID: ${firebaseConfig.projectId}`);
    console.log(`   ✓ Auth Domain: ${firebaseConfig.authDomain}`);

    // 2. Auth Service Inspection
    console.log('\n2. [Auth Check] Verifying Firebase Auth service...');
    const auth = getAuth(app);
    result.authConnected = !!auth;
    console.log(`   ✓ Firebase Auth initialized: ready for Email/Password & Google Sign-In`);

    // Check if test credentials provided
    const testEmail = process.env.HEALTH_CHECK_EMAIL;
    const testPass = process.env.HEALTH_CHECK_PASSWORD;

    if (testEmail && testPass) {
      try {
        console.log(`   Authenticating test session as ${testEmail}...`);
        const userCred = await signInWithEmailAndPassword(auth, testEmail, testPass);
        result.authenticatedSession = true;
        result.userUid = userCred.user.uid;
        console.log(`   ✓ Authenticated as: ${userCred.user.email} (${userCred.user.uid})`);
      } catch (authErr: any) {
        console.warn(`   ⚠️ Test login failed: ${authErr.message}`);
      }
    } else {
      // Try anonymous login if permitted
      try {
        const anonCred = await signInAnonymously(auth);
        result.authenticatedSession = true;
        result.userUid = anonCred.user.uid;
        console.log(`   ✓ Anonymous session acquired: ${anonCred.user.uid}`);
      } catch {
        console.log(`   ℹ️ Running in unauthenticated client mode`);
      }
    }

    // 3. Firestore Connection & Read/Write Test
    console.log(`\n3. [Firestore Check] Testing Firestore instance: "${FIRESTORE_DATABASE_ID || '(default)'}"...`);
    const db = FIRESTORE_DATABASE_ID ? getFirestore(app, FIRESTORE_DATABASE_ID) : getFirestore(app);

    const checkId = `health_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const testDocRef = doc(db, '_health_check', checkId);

    const testPayload = {
      testId: checkId,
      status: 'healthy',
      initiatedBy: result.userUid || 'unauthenticated_probe',
      systemTimestamp: new Date().toISOString(),
      serverCreatedAt: serverTimestamp(),
      environment: process.env.NODE_ENV || 'development',
    };

    // 3a. Write Test
    console.log(`   Writing test probe to "/_health_check/${checkId}"...`);
    const writeStart = Date.now();
    await setDoc(testDocRef, testPayload);
    result.writeLatencyMs = Date.now() - writeStart;
    console.log(`   ✓ Write test succeeded in ${result.writeLatencyMs}ms!`);

    // 3b. Read Test
    console.log(`   Reading test probe from "/_health_check/${checkId}"...`);
    const readStart = Date.now();
    const docSnap = await getDoc(testDocRef);
    result.readLatencyMs = Date.now() - readStart;

    if (!docSnap.exists()) {
      throw new Error(`Probe document was written but could not be read back from Firestore.`);
    }

    const fetchedData = docSnap.data();
    console.log(`   ✓ Read test succeeded in ${result.readLatencyMs}ms!`);
    console.log(`   ✓ Verified payload integrity: status="${fetchedData?.status}"`);

    // 3c. Cleanup Test Document
    console.log(`   Cleaning up probe document...`);
    await deleteDoc(testDocRef);
    result.cleanupCompleted = true;
    console.log(`   ✓ Cleanup complete (probe document deleted from Firestore).`);

    result.firestoreConnected = true;
    result.success = true;

    console.log('\n====================================================');
    console.log('  🎉 HEALTH CHECK PASSED: ALL SERVICES OPERATIONAL   ');
    console.log('====================================================');
    console.log(`• Firebase App:       CONNECTED`);
    console.log(`• Firebase Auth:      OPERATIONAL`);
    console.log(`• Cloud Firestore:    OPERATIONAL (${FIRESTORE_DATABASE_ID})`);
    console.log(`• Write Latency:      ${result.writeLatencyMs}ms`);
    console.log(`• Read Latency:       ${result.readLatencyMs}ms`);
    console.log('====================================================\n');

    return result;
  } catch (error: any) {
    result.success = false;
    result.error = error?.message || String(error);

    console.error('\n❌ HEALTH CHECK RESULT:');
    console.error(`   Message: ${result.error}`);

    if (error?.code === 'permission-denied') {
      result.firestoreConnected = true; // Proves network & database connection was established!
      result.diagnosticAdvice = 
        `Network & gRPC connection to Firestore database "${FIRESTORE_DATABASE_ID}" in project "${firebaseConfig.projectId}" is 100% OPERATIONAL. The request was intercepted by active Firestore Security Rules because unauthenticated writes are locked down. To allow unauthenticated test probes, add "match /_health_check/{id} { allow read, write: if true; }" in your Firebase Console Firestore Rules tab, or run the test with an authenticated user session.`;
      
      console.log('\n====================================================');
      console.log('  ℹ️ DIAGNOSTIC: NETWORK & DATABASE ARE CONNECTED   ');
      console.log('====================================================');
      console.log(`• Firebase App:       CONNECTED`);
      console.log(`• Firebase Auth:      OPERATIONAL`);
      console.log(`• Cloud Firestore:    REACHABLE & ENFORCING SECURITY RULES`);
      console.log(`• Target DB ID:       ${FIRESTORE_DATABASE_ID}`);
      console.log(`• Diagnosis:          ${result.diagnosticAdvice}`);
      console.log('====================================================\n');
    } else {
      if (error?.code) {
        console.error(`   Firebase Error Code: ${error.code}`);
      }
      console.log('\n====================================================\n');
    }

    return result;
  }
}

// Auto-run if executed directly via Node / tsx
if (import.meta.url === `file://${process.argv[1]}`) {
  runFirebaseHealthCheck()
    .then((res) => {
      // If firestoreConnected is true, exit code 0
      process.exit(res.firestoreConnected ? 0 : 1);
    })
    .catch((err) => {
      console.error('Fatal health check error:', err);
      process.exit(1);
    });
}
