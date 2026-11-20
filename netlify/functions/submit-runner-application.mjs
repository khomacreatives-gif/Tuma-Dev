/**
 * TUMA Netlify Serverless Function: Submit Runner Application (/api/submit-runner-application)
 */
import { FieldValue } from 'firebase-admin/firestore';
import { ServerAuthError, verifyFirebaseToken, getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
import runnerApplicationModule from '../../functions/runner-application.js';

const { sanitizeRunnerApplication } = runnerApplicationModule;

export async function defaultHandler(req) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  let authUser;
  try {
    authUser = await verifyFirebaseToken(req, {
      requireProfile: true,
      allowedRoles: ['runner'],
      allowedStatuses: ['pending', 'active'],
    });
  } catch (err) {
    if (err instanceof ServerAuthError) {
      return jsonResponse(err.statusCode, { error: err.code, message: err.message });
    }
    return jsonResponse(401, { error: 'unauthenticated', message: err?.message || 'Authentication required.' });
  }

  let body = {};
  try {
    body = await req.json();
  } catch {
    return jsonResponse(400, { error: 'invalid-argument', message: 'Invalid JSON request body.' });
  }

  let application;
  try {
    application = sanitizeRunnerApplication(body);
  } catch (err) {
    return jsonResponse(400, { error: 'invalid-argument', message: err.message });
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(authUser.uid);
  const applicationRef = db.collection('runner_applications').doc(authUser.uid);

  try {
    return await db.runTransaction(async (transaction) => {
      const [userSnap, applicationSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(applicationRef),
      ]);

      if (
        !userSnap.exists ||
        userSnap.get('role') !== 'runner' ||
        ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))
      ) {
        return jsonResponse(403, { error: 'permission-denied', message: 'An eligible Runner account is required.' });
      }

      if (
        applicationSnap.exists &&
        !['pending_review', 'needs_follow_up'].includes(applicationSnap.get('status'))
      ) {
        return jsonResponse(400, { error: 'failed-precondition', message: 'This runner application has already been reviewed.' });
      }

      const applicationId = applicationSnap.exists
        ? applicationSnap.get('applicationId')
        : crypto.randomUUID();
      const applicationData = {
        ...application,
        applicationId,
        runnerUid: authUser.uid,
        status: 'pending_review',
        identityVerificationConsentVersion: 'didit-v3-onboarding-1',
        identityVerificationConsentAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      if (applicationSnap.exists) {
        transaction.update(applicationRef, applicationData);
      } else {
        transaction.create(applicationRef, {
          ...applicationData,
          submittedAt: FieldValue.serverTimestamp(),
        });
      }

      return jsonResponse(200, { applicationId, status: 'pending_review' });
    });
  } catch (err) {
    console.error('[SubmitRunnerApplication] Transaction failed:', err);
    return jsonResponse(500, { error: 'internal', message: err.message || 'Could not save runner application.' });
  }
}

export const config = { path: '/api/submit-runner-application' };
export default defaultHandler;
