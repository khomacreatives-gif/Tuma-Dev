/**
 * TUMA Netlify Serverless Function: Runner Verification Status (/api/get-runner-verification-status)
 * Server-side replacement of Firebase callable getRunnerVerificationStatus.
 * Verifies Firebase ID token and strictly requires an eligible Runner account.
 * Returns only status fields required by the runner-facing verification UI.
 */

import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';

export function createGetRunnerVerificationStatusHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleGetRunnerVerificationStatus(req) {
    let authUser;
    try {
      // Match requireRunner: verified email, runner role, not suspended/disabled.
      // (allowedStatuses previously rejected runners whose accountStatus is
      // unset; the Firebase original only blocks suspended/disabled.)
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireVerifiedEmail: true,
        allowedRoles: ['runner'],
      });
      if (['suspended', 'disabled'].includes(authUser.accountStatus)) {
        throw new ServerAuthError(403, 'permission-denied', 'An eligible Runner account is required.');
      }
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
        message: err?.message || 'Verified runner authentication is required.',
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'POST is required.',
      });
    }

    const uid = authUser.uid;
    const db = getDb();
    const emailVerified = Boolean(authUser.emailVerified);
    const contactVerificationStatus = emailVerified ? 'verified' : 'pending';

    try {
      const [userSnap, verificationSnap, applicationSnap] = await Promise.all([
        db.collection('users').doc(uid).get(),
        db.collection('runner_verifications').doc(uid).get(),
        db.collection('runner_applications').doc(uid).get(),
      ]);

      const userData = userSnap.exists ? userSnap.data() : {};
      const applicationStatus = applicationSnap.exists
        ? applicationSnap.get('status') || null
        : null;

      // Sync Firestore user doc with verified Auth state (same as original callable)
      const userEmailVerified = userData.emailVerified;
      const userContactStatus = userData.contactVerificationStatus;
      if (userEmailVerified !== emailVerified || userContactStatus !== contactVerificationStatus) {
        try {
          await db.collection('users').doc(uid).update({
            emailVerified: emailVerified,
            contactVerificationStatus,
            updatedAt: FieldValue.serverTimestamp(),
          });
        } catch (syncErr) {
          // Non-fatal: status response still returned from original read values
          console.error('[GetRunnerVerificationStatus] Failed to sync user verification fields:', syncErr);
        }
      }

      if (!verificationSnap.exists) {
        return jsonResponse(200, {
          identityStatus: 'not_started',
          providerStatus: null,
          updatedAt: null,
          applicationStatus,
          accountStatus: userData.accountStatus,
          contactVerificationStatus,
          operationalApprovalStatus: userData.operationalApprovalStatus || 'pending',
        });
      }

      const verificationData = verificationSnap.data() || {};
      const updatedAtRaw = verificationData.updatedAt;
      const updatedAtIso =
        updatedAtRaw && typeof updatedAtRaw.toDate === 'function'
          ? updatedAtRaw.toDate().toISOString()
          : updatedAtRaw;

      return jsonResponse(200, {
        identityStatus: verificationData.identityStatus || 'not_started',
        providerStatus: verificationData.providerStatus || null,
        updatedAt: updatedAtIso,
        applicationStatus,
        accountStatus: userData.accountStatus,
        contactVerificationStatus,
        operationalApprovalStatus: userData.operationalApprovalStatus || 'pending',
      });
    } catch (err) {
      console.error('[GetRunnerVerificationStatus] Query error:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not load runner verification status right now. Please try again.',
      });
    }
  };
}

export function createGetRunnerVerificationStatusNetlifyHandler(deps) {
  const handleRequest = createGetRunnerVerificationStatusHandler(deps);

  return async function handleGetRunnerVerificationStatusEvent(event) {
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
      console.error('[GetRunnerVerificationStatus] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Could not load runner verification status right now. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/get-runner-verification-status' };
export default withNetlifyRequest(createGetRunnerVerificationStatusNetlifyHandler());