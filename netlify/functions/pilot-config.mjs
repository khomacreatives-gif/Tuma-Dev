/**
 * TUMA Netlify Serverless Function: Central Pilot Availability Config (/api/pilot-config)
 *
 * GET: Returns central `/pilotConfigurations/current` configuration (or default open config).
 * PUT/PATCH: Strictly requires active TUMA admin role (`admin`, `operations_admin`, `super_admin`)
 * and validates all cities, areas, hours, and categories before writing to Firestore.
 */
import pilotAvailability from '../../functions/pilot-availability.js';
import { ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';

const {
  FAIL_CLOSED_PILOT_CONFIGURATION,
  parseStrictPilotConfiguration,
  validatePilotConfigurationUpdate,
} = pilotAvailability;

const PILOT_COLLECTION = 'pilotConfigurations';
const PILOT_DOC_ID = 'current';
const ADMIN_ROLES = ['admin', 'operations_admin', 'super_admin'];

export function createPilotConfigHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handlePilotConfig(req) {
    if (!req || typeof req.method !== 'string') {
      return jsonResponse(400, { success: false, message: 'Invalid request.' });
    }

    const db = getDb();
    const configRef = db.collection(PILOT_COLLECTION).doc(PILOT_DOC_ID);

    if (req.method === 'GET') {
      try {
        const snap = await configRef.get();
        if (!snap.exists) {
          return jsonResponse(200, {
            success: true,
            initialized: false,
            source: 'missing',
            errorCode: 'PILOT_CONFIG_MISSING',
            message: 'Central TUMA pilot configuration is not initialized. Customer ordering is currently paused.',
            config: FAIL_CLOSED_PILOT_CONFIGURATION,
          });
        }
        const parsed = parseStrictPilotConfiguration(snap.data());
        if (!parsed.valid) {
          return jsonResponse(200, {
            success: true,
            initialized: false,
            source: 'malformed',
            errorCode: parsed.errorCode,
            message: parsed.errorMessage,
            config: parsed.config,
          });
        }
        return jsonResponse(200, {
          success: true,
          initialized: true,
          source: 'firestore',
          config: parsed.config,
        });
      } catch (err) {
        console.error('[PilotConfig] Failed to read central configuration:', err);
        return jsonResponse(500, {
          success: false,
          error: 'internal',
          message: 'Unable to load central pilot availability settings.',
        });
      }
    }

    if (req.method === 'PUT' || req.method === 'PATCH' || req.method === 'POST') {
      let authUser;
      try {
        authUser = await verifyToken(req, {
          requireProfile: true,
          requireActive: true,
          allowedRoles: ADMIN_ROLES,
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
          message: err?.message || 'Administrator authentication is required.',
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

      const validation = validatePilotConfigurationUpdate(body);
      if (!validation.valid) {
        return jsonResponse(400, {
          success: false,
          error: 'invalid-argument',
          message: validation.message,
        });
      }

      const nowIso = new Date().toISOString();
      const savedPayload = {
        ...validation.normalized,
        lastSaved: `Updated by Operations (${nowIso.slice(0, 16).replace('T', ' ')} UTC)`,
        updatedByUid: authUser.uid,
        updatedAt: nowIso,
      };

      try {
        const cleanDoc = {
          status: savedPayload.status,
          cityHub: savedPayload.cityHub,
          activeCities: savedPayload.activeCities,
          activeAreasByCity: savedPayload.activeAreasByCity,
          activeServiceAreas: savedPayload.activeServiceAreas,
          availableCategoryIds: savedPayload.availableCategoryIds,
          availableCategories: savedPayload.availableCategories,
          serviceHours: savedPayload.serviceHours,
          capacity: savedPayload.capacity,
          lastSaved: savedPayload.lastSaved,
          updatedByUid: savedPayload.updatedByUid,
          updatedAt: savedPayload.updatedAt,
        };
        await configRef.set(cleanDoc);

        return jsonResponse(200, {
          success: true,
          config: cleanDoc,
        });
      } catch (err) {
        console.error('[PilotConfig] Failed to save central configuration:', err);
        return jsonResponse(500, {
          success: false,
          error: 'internal',
          message: 'Unable to persist central pilot configuration.',
        });
      }
    }

    return jsonResponse(405, {
      success: false,
      message: `Method ${req.method} not allowed.`,
    });
  };
}

const rawHandler = createPilotConfigHandler();
// No named `handler` export on purpose — see the note in tasks-create.mjs and
// the response-shape explanation in utils/normalizeRequest.mjs. Keeping this a
// v2 function means Netlify consumes the web `Response` directly and skips the
// CommonJS shim that v1 requires.
export const config = { path: '/api/pilot-config' };
export default withNetlifyRequest(rawHandler);
