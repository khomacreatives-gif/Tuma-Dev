/**
 * TUMA Netlify Serverless Function: Super Admin Account Management (/api/admin-management)
 * Server-side mirror of Cloud Functions admin management for Netlify-hosted deployments.
 * Verifies Firebase ID token and strictly requires an active super_admin Firestore profile.
 */
import { FieldValue } from 'firebase-admin/firestore';
import adminManagement from '../../functions/admin-management.js';
import {
  ServerAuthError,
  verifyFirebaseToken,
  getAdminAuth,
  getAdminDb,
  jsonResponse,
} from './utils/serverAuth.mjs';

const {
  AdminManagementError,
  listAdminAccounts,
  assignAdminRole,
  updateAdminAccountStatus,
} = adminManagement;

function mapErrorStatus(code) {
  switch (code) {
    case 'unauthenticated':
      return 401;
    case 'permission-denied':
      return 403;
    case 'not-found':
      return 404;
    case 'invalid-argument':
    case 'failed-precondition':
      return 400;
    default:
      return 500;
  }
}

export function createAdminManagementHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
  getAuth = getAdminAuth,
} = {}) {
  return async function handleAdminManagement(req) {
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        allowedRoles: ['super_admin'],
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(401, {
        success: false,
        error: 'unauthenticated',
        message: err?.message || 'Authentication required.',
      });
    }

    const db = getDb();
    const authAdmin = getAuth();

  try {
    if (req.method === 'GET') {
      const data = await listAdminAccounts({
        actorUid: authUser.uid,
        db,
      });
      return jsonResponse(200, { success: true, ...data });
    }

    if (req.method === 'POST') {
      let body = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse(400, {
          success: false,
          error: 'invalid-argument',
          message: 'Invalid JSON request body.',
        });
      }

      const result = await assignAdminRole({
        actorUid: authUser.uid,
        targetEmail: body?.email,
        role: body?.role,
        db,
        authAdmin,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      });
      return jsonResponse(200, result);
    }

    if (req.method === 'PATCH') {
      let body = {};
      try {
        body = await req.json();
      } catch {
        return jsonResponse(400, {
          success: false,
          error: 'invalid-argument',
          message: 'Invalid JSON request body.',
        });
      }

      const result = await updateAdminAccountStatus({
        actorUid: authUser.uid,
        targetUid: body?.targetUid,
        accountStatus: body?.accountStatus,
        db,
        authAdmin,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      });
      return jsonResponse(200, result);
    }

    return jsonResponse(405, {
      success: false,
      error: 'method-not-allowed',
      message: 'GET, POST, or PATCH is required.',
    });
  } catch (err) {
    if (err instanceof AdminManagementError) {
      return jsonResponse(mapErrorStatus(err.code), {
        success: false,
        error: err.code,
        message: err.message,
      });
    }
    console.error('[AdminManagementNetlify] Unexpected error:', err?.message || err);
    return jsonResponse(500, {
      success: false,
      error: 'internal',
      message: err?.message || 'Administrator management operation failed.',
    });
  }
  };
}

export const defaultHandler = createAdminManagementHandler();
export const config = { path: '/api/admin-management' };
export default defaultHandler;
