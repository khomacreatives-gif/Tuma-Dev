/**
 * TUMA Netlify Serverless Function: Didit KYC Session Creator (/api/didit-session)
 * Authenticates runner, verifies application status and consent, calls Didit API,
 * and initializes runner verification state in Firestore.
 */
import { verifyFirebaseToken, getAdminDb, jsonResponse } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

const WORKFLOW_ID = process.id?.DIDIT_WORKFLOW_ID || process.env.DIDIT_WORKFLOW_ID || 'bc635fa3-eb81-4844-ae8c-41fc5b42701a';
const DIDIT_SESSION_URL = 'https://verification.didit.me/v3/session/';

export async function defaultHandler(req, context) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  const apiKey = process.env.DIDIT_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(500, { error: 'DIDIT_API_KEY is not configured.' });
  }

  let authUser;
  try {
    authUser = await verifyFirebaseToken(req);
  } catch (err) {
    return jsonResponse(401, { error: 'Unauthorized', message: err.message });
  }

  const db = getAdminDb();
  const userRef = db.collection('users').doc(authUser.uid);
  const applicationRef = db.collection('runner_applications').doc(authUser.uid);
  const verificationRef = db.collection('runner_verifications').doc(authUser.uid);

  try {
    const [userSnap, applicationSnap] = await Promise.all([
      userRef.get(),
      applicationRef.get(),
    ]);

    if (!userSnap.exists || userSnap.get('role') !== 'runner' || ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))) {
      return jsonResponse(403, { error: 'permission_denied', message: 'An eligible Runner account is required.' });
    }

    if (!applicationSnap.exists || !['pending_review', 'approved'].includes(applicationSnap.get('status'))) {
      return jsonResponse(400, { error: 'application_required', message: 'Submit a runner application before starting identity verification.' });
    }

    if (applicationSnap.get('identityVerificationConsent') !== true) {
      return jsonResponse(400, { error: 'consent_required', message: 'Identity-verification consent is required.' });
    }

    const res = await fetch(DIDIT_SESSION_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        workflow_id: WORKFLOW_ID,
        vendor_data: authUser.uid,
        callback: process.env.DIDIT_CALLBACK_URL || 'https://tumamw.com/verify/done',
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error('[DiditSession] API error:', data);
      return jsonResponse(res.status, { error: 'session_create_failed', detail: data });
    }

    const sessionId = data.session_id || data.sessionId;
    const hostedUrl = data.url;
    const providerStatus = data.status || 'Not Started';
    const expiresAt = data.expires_at || data.expiresAt || new Date(Date.now() + 86400000).toISOString();

    if (!sessionId || !hostedUrl) {
      return jsonResponse(502, { error: 'invalid_didit_response', message: 'Didit returned an incomplete session response.' });
    }

    await db.runTransaction(async (transaction) => {
      const currentVerification = await transaction.get(verificationRef);
      const sameSession = currentVerification.exists && currentVerification.get('sessionId') === sessionId;
      const update = {
        runnerUid: authUser.uid,
        provider: 'didit',
        workflowId: WORKFLOW_ID,
        sessionId,
        providerStatus,
        identityStatus: sameSession && typeof currentVerification.get('identityStatus') === 'string'
          ? currentVerification.get('identityStatus')
          : 'in_progress',
        expiresAt,
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!sameSession) update.sessionCreatedAt = FieldValue.serverTimestamp();
      transaction.set(verificationRef, update, { merge: true });
      transaction.set(userRef, {
        identityVerificationStatus: update.identityStatus,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    });

    return jsonResponse(200, {
      url: hostedUrl,
      session_id: sessionId,
      sessionId,
      providerStatus,
      expiresAt,
    });
  } catch (err) {
    console.error('[DiditSession] Fetch or transaction failed:', err);
    return jsonResponse(502, { error: 'session_create_error', message: err.message });
  }
}

export const config = { path: '/api/didit-session' };
export default defaultHandler;
