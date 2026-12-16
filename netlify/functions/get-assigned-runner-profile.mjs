/**
 * TUMA Netlify Serverless Function: Assigned Runner Profile (/api/get-assigned-runner-profile)
 * Server-side replacement of Firebase callable getAssignedRunnerProfile.
 * Verifies Firebase ID token and strictly requires an active customer.
 * Returns only public runner fields for tasks owned by the authenticated customer.
 */

import { ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { toPublicRunnerProfile } from '../../functions/public-runner-profile.js';

export function createGetAssignedRunnerProfileHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleGetAssignedRunnerProfile(req) {
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        // Matches the Firebase requireActiveCustomer gate this replaces.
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

    const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
    if (!taskId || taskId.length > 120) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'A valid task ID is required.',
      });
    }

    const db = getDb();
    try {
      const taskSnap = await db.collection('tasks').doc(taskId).get();
      if (!taskSnap.exists || taskSnap.get('customerId') !== authUser.uid) {
        return jsonResponse(404, {
          success: false,
          error: 'not-found',
          message: 'Customer task not found.',
        });
      }

      const runnerId = taskSnap.get('assignedRunnerId');
      if (typeof runnerId !== 'string' || !runnerId) {
        return jsonResponse(409, {
          success: false,
          error: 'failed-precondition',
          message: 'This task does not have an assigned runner.',
        });
      }

      const runnerSnap = await db.collection('users').doc(runnerId).get();
      if (!runnerSnap.exists || runnerSnap.get('role') !== 'runner') {
        return jsonResponse(404, {
          success: false,
          error: 'not-found',
          message: 'Assigned runner profile not found.',
        });
      }

      return jsonResponse(200, { profile: toPublicRunnerProfile(runnerSnap.id, runnerSnap.data()) });
    } catch (err) {
      console.error('[GetAssignedRunnerProfile] Query error:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not load assigned runner profile right now. Please try again.',
      });
    }
  };
}

export function createGetAssignedRunnerProfileNetlifyHandler(deps) {
  const handleRequest = createGetAssignedRunnerProfileHandler(deps);

  return async function handleGetAssignedRunnerProfileEvent(event) {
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
      console.error('[GetAssignedRunnerProfile] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Could not load assigned runner profile right now. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/get-assigned-runner-profile' };
export default withNetlifyRequest(createGetAssignedRunnerProfileNetlifyHandler());