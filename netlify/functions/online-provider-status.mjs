/**
 * TUMA Netlify Serverless Function: Online Provider Application & Status Moderation (/api/online-provider-status)
 * Enforces active Operations/Admin/Super-Admin authorization server-side and atomically updates
 * online_provider_applications, online_provider_profiles, and online_service_listings via Admin SDK.
 */
import { FieldPath, FieldValue } from 'firebase-admin/firestore';
import onlineCatalogue from '../../functions/online-catalogue.js';
import {
  ServerAuthError,
  verifyFirebaseToken,
  getAdminDb,
  jsonResponse,
} from './utils/serverAuth.mjs';

const {
  ALLOWED_OPS_ROLES,
  OnlineCatalogueError,
  updateOnlineProviderStatusServer,
  recoverOnlineProviderListings,
} = onlineCatalogue;

export function createOnlineProviderStatusHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
  documentIdFieldPath = FieldPath.documentId(),
} = {}) {
  return async function handleOnlineProviderStatus(req) {
    if (req.method !== 'PATCH' && req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'PATCH or POST is required.',
      });
    }

    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        allowedRoles: Array.from(ALLOWED_OPS_ROLES),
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
        message: 'Authentication required.',
      });
    }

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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Request body must be a JSON object.',
      });
    }

    try {
      const db = getDb();
      if (body.action === 'recover') {
        const result = await recoverOnlineProviderListings({
          actorUid: authUser.uid,
          providerUid: body.providerUid,
          expectedModerationVersion: body.expectedModerationVersion,
          listingIds: body.listingIds,
          cursor: body.cursor,
          maxListingsPerRun: body.maxListingsPerRun,
          documentIdFieldPath,
          db,
        });
        return jsonResponse(200, result);
      }

      const result = await updateOnlineProviderStatusServer({
        actorUid: authUser.uid,
        providerUid: body.providerUid,
        status: body.status,
        adminNotes: body.adminNotes,
        documentIdFieldPath,
        db,
        serverTimestamp: () => FieldValue.serverTimestamp(),
      });

      return jsonResponse(200, result);
    } catch (err) {
      if (err instanceof OnlineCatalogueError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      console.error('[OnlineProviderStatus] Unexpected moderation error:', err?.message || err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Unable to update online provider status right now. Please try again.',
      });
    }
  };
}

export const defaultHandler = createOnlineProviderStatusHandler();
export const config = { path: '/api/online-provider-status' };
export default defaultHandler;
