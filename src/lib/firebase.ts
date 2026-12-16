/// <reference types="vite/client" />
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, onAuthStateChanged, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

const getEnvVar = (key: string): string | undefined => {
  if (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.[key]) {
    return (import.meta as any).env[key];
  }
  if (typeof process !== 'undefined' && process?.env?.[key]) {
    return process.env[key];
  }
  return undefined;
};

// Your web app's Firebase configuration
export const firebaseConfig = {
  apiKey: getEnvVar('VITE_FIREBASE_API_KEY') || 'offline-demo-api-key',
  authDomain: getEnvVar('VITE_FIREBASE_AUTH_DOMAIN') || '127.0.0.1',
  projectId: getProjectId(),
  storageBucket: getEnvVar('VITE_FIREBASE_STORAGE_BUCKET') || '',
  messagingSenderId: getEnvVar('VITE_FIREBASE_MESSAGING_SENDER_ID') || '',
  appId: getEnvVar('VITE_FIREBASE_APP_ID') || 'offline-demo-app',
};

function getProjectId(): string {
  const projectId = getEnvVar('VITE_FIREBASE_PROJECT_ID');
  if (!projectId) {
    if (import.meta.env.DEV) {
      // Development: fall back to demo-tumaapp for local emulator workflow.
      return 'demo-tumaapp';
    }
    throw new Error(
      'VITE_FIREBASE_PROJECT_ID must be set for non-development environments. ' +
        'Set it in the Netlify UI or your .env file.'
    );
  }
  return projectId;
}

export const FIRESTORE_DATABASE_ID = getEnvVar('VITE_FIREBASE_FIRESTORE_DATABASE_ID') || undefined;
const useFirebaseEmulators =
  import.meta.env.DEV &&
  import.meta.env.VITE_USE_FIREBASE_EMULATORS !== 'false';

// Initialize Firebase
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const db = FIRESTORE_DATABASE_ID ? getFirestore(app, FIRESTORE_DATABASE_ID) : getFirestore(app);
export const functions = getFunctions(app);

if (typeof window !== 'undefined' && useFirebaseEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8088);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

// Sign-Out helper
export const logOut = () => signOut(auth);

export { onAuthStateChanged, signOut };

export default {
  app,
  auth,
  db,
  functions,
  logOut,
  firebaseConfig,
  FIRESTORE_DATABASE_ID
};
