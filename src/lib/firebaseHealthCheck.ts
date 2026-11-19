/// <reference types="vite/client" />
/**
 * TUMA In-App Firebase Health Check Utility
 * Can be run from the browser console via `window.runFirebaseHealthCheck()`
 * or imported into admin/diagnostics components.
 */

import { auth, db, firebaseConfig, FIRESTORE_DATABASE_ID } from './firebase';
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';

export interface FirebaseHealthStatus {
  success: boolean;
  appInitialized: boolean;
  authOperational: boolean;
  currentUser: {
    uid: string;
    email: string | null;
    isAnonymous: boolean;
  } | null;
  firestoreOperational: boolean;
  databaseId: string;
  projectId: string;
  writeLatencyMs: number;
  readLatencyMs: number;
  cleanupCompleted: boolean;
  error?: string;
  diagnosticAdvice?: string;
}

export async function runFirebaseHealthCheck(): Promise<FirebaseHealthStatus> {
  const result: FirebaseHealthStatus = {
    success: false,
    appInitialized: false,
    authOperational: false,
    currentUser: null,
    firestoreOperational: false,
    databaseId: FIRESTORE_DATABASE_ID || '(default)',
    projectId: firebaseConfig.projectId || '',
    writeLatencyMs: 0,
    readLatencyMs: 0,
    cleanupCompleted: false,
  };

  console.group('%c🔍 TUMA Firebase Backend Health-Check', 'color: #10b981; font-weight: bold; font-size: 14px;');

  // 1. App initialization verification
  try {
    if (auth.app) {
      result.appInitialized = true;
      console.log('%c[1/3] Firebase App:%c Initialized successfully (Project: %s)', 'font-weight: bold;', 'color: #10b981;', firebaseConfig.projectId);
    }
  } catch (err: any) {
    console.error('[1/3] Firebase App Init Error:', err);
    result.error = `Firebase App Initialization failed: ${err.message}`;
    console.groupEnd();
    return result;
  }

  // 2. Auth service verification
  try {
    result.authOperational = true;
    const user = auth.currentUser;
    if (user) {
      result.currentUser = {
        uid: user.uid,
        email: user.email,
        isAnonymous: user.isAnonymous,
      };
      console.log('%c[2/3] Firebase Auth:%c Active session authenticated (%s)', 'font-weight: bold;', 'color: #10b981;', user.email || user.uid);
    } else {
      console.log('%c[2/3] Firebase Auth:%c Ready (No active user session - unauthenticated context)', 'font-weight: bold;', 'color: #f59e0b;');
    }
  } catch (err: any) {
    console.error('[2/3] Firebase Auth Error:', err);
  }

  // 3. Cloud Firestore read/write test
  const probeId = `probe_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const testRef = doc(db, '_health_check', probeId);

  try {
    console.log('[3/3] Cloud Firestore: Testing live read/write against database "%s"...', FIRESTORE_DATABASE_ID);

    // 3a. Write probe
    const writeStart = performance.now();
    await setDoc(testRef, {
      testId: probeId,
      status: 'healthy',
      createdAt: serverTimestamp(),
      clientTime: new Date().toISOString(),
      initiatedBy: result.currentUser?.email || 'unauthenticated_health_probe',
    });
    result.writeLatencyMs = Math.round(performance.now() - writeStart);
    console.log('%c      ✓ Write probe successful (%dms)', 'color: #10b981;', result.writeLatencyMs);

    // 3b. Read probe
    const readStart = performance.now();
    const snap = await getDoc(testRef);
    result.readLatencyMs = Math.round(performance.now() - readStart);

    if (!snap.exists()) {
      throw new Error(`Write completed, but probe document could not be retrieved back.`);
    }
    console.log('%c      ✓ Read probe successful (%dms)', 'color: #10b981;', result.readLatencyMs);

    // 3c. Cleanup probe
    await deleteDoc(testRef);
    result.cleanupCompleted = true;
    console.log('%c      ✓ Cleanup probe removed successfully', 'color: #10b981;');

    result.firestoreOperational = true;
    result.success = true;

    console.log('%c🎉 ALL FIREBASE SERVICES HEALTHY AND OPERATIONAL', 'background: #10b981; color: white; padding: 2px 8px; border-radius: 4px; font-weight: bold;');
  } catch (err: any) {
    result.success = false;
    result.error = err.message || String(err);

    console.warn('%c❌ Firestore Test Failed:', 'color: #ef4444; font-weight: bold;', result.error);

    if (err.code === 'permission-denied') {
      result.firestoreOperational = true;
      result.diagnosticAdvice =
        'Firestore connectivity to project "' +
        firebaseConfig.projectId +
        '" is active and security rules are enforced (client access to /_health_check is intentionally locked down; run server-side `npm run firebase:check` with Firebase Admin credentials).';
      console.info('%cℹ️ Diagnostic Tip:%c %s', 'font-weight: bold;', 'color: #3b82f6;', result.diagnosticAdvice);
    } else {
      result.diagnosticAdvice = `Check Firebase API key, database ID "${FIRESTORE_DATABASE_ID}", and network connectivity.`;
      console.info('%cℹ️ Diagnostic Tip:%c %s', 'font-weight: bold;', 'color: #3b82f6;', result.diagnosticAdvice);
    }
  }

  console.groupEnd();
  return result;
}

// Expose on window object in browser environments for interactive debugging
if (typeof window !== 'undefined') {
  (window as any).runFirebaseHealthCheck = runFirebaseHealthCheck;
}

export default runFirebaseHealthCheck;
