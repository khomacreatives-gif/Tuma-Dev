/**
 * TUMA Netlify Functions Shared Server Auth & Admin Utility
 * Reusable Firebase Admin initialization, ID token verification, and standardized responses.
 */

import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

let adminApp = null;

export function getAdminApp() {
  if (!adminApp) {
    const apps = getApps();
    if (apps.length > 0) {
      adminApp = apps[0];
    } else {
      adminApp = initializeApp();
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
 * Returns { uid, email, role } if valid, or throws/returns error details if invalid.
 */
export async function verifyFirebaseToken(req) {
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Missing or malformed Authorization header.');
  }

  const token = authHeader.split('Bearer ')[1]?.trim();
  if (!token) {
    throw new Error('Authentication token is empty.');
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(token);
    if (!decoded || !decoded.uid) {
      throw new Error('Invalid authentication token.');
    }

    // Fetch optional user profile role from Firestore users collection
    let role = decoded.role || 'customer';
    try {
      const db = getAdminDb();
      const userDoc = await db.collection('users').doc(decoded.uid).get();
      if (userDoc.exists) {
        const data = userDoc.data();
        if (data?.role) {
          role = data.role;
        }
      }
    } catch {
      // Non-fatal if role read fails
    }

    return {
      uid: decoded.uid,
      email: decoded.email || '',
      role,
    };
  } catch (err) {
    throw new Error(`Authentication verification failed: ${err.message}`);
  }
}
