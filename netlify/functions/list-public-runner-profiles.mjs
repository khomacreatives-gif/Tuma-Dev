/**
 * TUMA Netlify Serverless Function: Public Runner Directory (/api/list-public-runner-profiles)
 * Server-side replacement of Firebase callable listPublicRunnerProfiles.
 * Verifies Firebase ID token and strictly requires an active customer.
 * Returns filtered public runner profiles using the same toPublicRunnerProfile transformation.
 */

import { ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { toPublicRunnerProfile } from '../../functions/public-runner-profile.js';

const RUNNER_CITY_HUBS = ['Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'];

export function createListPublicRunnerProfilesHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleListPublicRunnerProfiles(req) {
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        // Matches the Firebase requireActiveCustomer gate this replaces;
        // the 401 message below already promised verified-email enforcement.
        requireVerifiedEmail: true,
        allowedRoles: ['customer'],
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
        message: err?.message || 'Verified customer authentication is required.',
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'POST is required.',
      });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Invalid JSON request body.',
      });
    }

    const cityHub = typeof body?.cityHub === 'string' ? body.cityHub.trim() : '';
    if (cityHub && !RUNNER_CITY_HUBS.includes(cityHub)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Choose a supported TUMA city hub.',
      });
    }

    const db = getDb();
    try {
      const snapshot = await db.collection('users')
        .where('role', '==', 'runner')
        .where('accountStatus', '==', 'active')
        .limit(100)
        .get();

      const profiles = snapshot.docs
        .map((runnerDoc) => toPublicRunnerProfile(runnerDoc.id, runnerDoc.data()))
        .filter((profile) => profile.isVerified && (!cityHub || profile.cityHub === cityHub))
        .sort((left, right) => left.displayName.localeCompare(right.displayName));

      return jsonResponse(200, { profiles });
    } catch (err) {
      console.error('[ListPublicRunnerProfiles] Query error:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not load runner profiles right now. Please try again.',
      });
    }
  };
}

export function createListPublicRunnerProfilesNetlifyHandler(deps) {
  const handleRequest = createListPublicRunnerProfilesHandler(deps);

  return async function handleListPublicRunnerProfilesEvent(event) {
    try {
      if (event instanceof Request) {
        return handleRequest(event);
      }

      if (!event || typeof event.httpMethod !== 'string') {
        return {
          statusCode: 400,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          body: JSON.stringify({ success: false, message: 'Invalid request.' }),
        };
      }

      const headers = new Headers();
      for (const [name, value] of Object.entries(event.headers || {})) {
        if (value !== undefined && value !== null) headers.set(name, String(value));
      }
      const body = event.body == null
        ? undefined
        : event.isBase64Encoded
          ? Buffer.from(event.body, 'base64')
          : event.body;
      const request = new Request(event.rawUrl || `http://localhost${event.path || '/'}`, {
        method: event.httpMethod,
        headers,
        body: ['GET', 'HEAD'].includes(event.httpMethod.toUpperCase()) ? undefined : body,
      });
      const response = await handleRequest(request);
      return {
        statusCode: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      };
    } catch (err) {
      console.error('[ListPublicRunnerProfiles] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Could not load runner profiles right now. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/list-public-runner-profiles' };
export default withNetlifyRequest(createListPublicRunnerProfilesNetlifyHandler());