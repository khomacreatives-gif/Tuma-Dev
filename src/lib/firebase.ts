/// <reference types="vite/client" />
import { initializeApp, getApps, getApp } from 'firebase/app';
import { 
  getAuth, 
  connectAuthEmulator,
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut 
} from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator } from 'firebase/firestore';
import { getAnalytics, isSupported } from 'firebase/analytics';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';

import firebaseAppletConfig from '../../firebase-applet-config.json';

const getEnvVar = (key: string): string | undefined => {
  if (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.[key]) {
    return (import.meta as any).env[key];
  }
  if (typeof process !== 'undefined' && process?.env?.[key]) {
    return process.env[key];
  }
  return undefined;
};

// Your web app's Firebase configuration (env overrides or firebase-applet-config.json)
export const firebaseConfig = {
  apiKey: getEnvVar('VITE_FIREBASE_API_KEY') || firebaseAppletConfig.apiKey,
  authDomain: getEnvVar('VITE_FIREBASE_AUTH_DOMAIN') || firebaseAppletConfig.authDomain,
  projectId: getEnvVar('VITE_FIREBASE_PROJECT_ID') || firebaseAppletConfig.projectId,
  storageBucket: getEnvVar('VITE_FIREBASE_STORAGE_BUCKET') || firebaseAppletConfig.storageBucket,
  messagingSenderId: getEnvVar('VITE_FIREBASE_MESSAGING_SENDER_ID') || firebaseAppletConfig.messagingSenderId,
  appId: getEnvVar('VITE_FIREBASE_APP_ID') || firebaseAppletConfig.appId,
  measurementId: getEnvVar('VITE_FIREBASE_MEASUREMENT_ID') || firebaseAppletConfig.measurementId
};

export const FIRESTORE_DATABASE_ID =
  getEnvVar('VITE_FIREBASE_FIRESTORE_DATABASE_ID') || firebaseAppletConfig.firestoreDatabaseId || undefined;
const useFirebaseEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';

// Initialize Firebase
export const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
export const db = FIRESTORE_DATABASE_ID ? getFirestore(app, FIRESTORE_DATABASE_ID) : getFirestore(app);
export const functions = getFunctions(app);
export const googleProvider = new GoogleAuthProvider();

if (typeof window !== 'undefined' && useFirebaseEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8088);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

// Initialize Analytics safely (non-blocking if Analytics is unconfigured or unavailable)
export let analytics: ReturnType<typeof getAnalytics> | null = null;
if (
  typeof window !== 'undefined' &&
  !useFirebaseEmulators &&
  Boolean(firebaseConfig.appId) &&
  Boolean(firebaseConfig.measurementId)
) {
  isSupported()
    .then((supported) => {
      if (!supported) return;
      try {
        analytics = getAnalytics(app);
      } catch (err) {
        analytics = null;
        console.warn('[Firebase] Analytics unavailable; continuing without Analytics.', err);
      }
    })
    .catch((err) => {
      analytics = null;
      console.warn('[Firebase] Analytics support check failed; continuing without Analytics.', err);
    });
}

// Google Sign-In helper
export const logIn = async () => {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error("Authentication failed:", error);
    throw error;
  }
};

// Sign-Out helper
export const logOut = () => signOut(auth);

export { signInWithPopup, onAuthStateChanged, signOut, getAnalytics };

export default { 
  app, 
  auth, 
  db, 
  functions,
  analytics,
  googleProvider, 
  logIn, 
  logOut, 
  firebaseConfig, 
  FIRESTORE_DATABASE_ID 
};
