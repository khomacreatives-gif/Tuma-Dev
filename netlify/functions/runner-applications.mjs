/**
 * TUMA Netlify Serverless Function: Runner Applications Listing (/api/runner-applications)
 * Server-side implementation of runner applications listing for administrators.
 * Verifies Firebase ID token, requires verified email, active account, and administrative role
 * ('operations_admin', 'admin', 'super_admin').
 */

import crypto from 'node:crypto';
import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import runnerApplicationModule from '../../functions/runner-application.js';

const { sanitizeRunnerApplication } = runnerApplicationModule;

const ADMIN_ROLES = ['operations_admin', 'admin', 'super_admin'];
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
// A pagination cursor is a runner_applications document id (a runner UID).
// Anything else (paths, separators, oversized values) is malformed and must
// never reach Firestore as a document path.
const CURSOR_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

/** Coerce a stored submittedAt (Date, Admin Timestamp, or ISO string) to a valid Date, else null. */
function submittedAtDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (value && typeof value.toDate === 'function') {
    try {
      const date = value.toDate();
      return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}

function httpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function authErrorResponse(err, fallbackMessage) {
  if (err instanceof ServerAuthError) {
    return jsonResponse(err.statusCode, { success: false, error: err.code, message: err.message });
  }
  return jsonResponse(401, { success: false, error: 'unauthenticated', message: err?.message || fallbackMessage });
}

// Port of Firebase callable submitRunnerApplication (functions/index.js).
async function handleSubmitRunnerApplication(req, body, { verifyToken, getDb }) {
  let authUser;
  try {
    authUser = await verifyToken(req, {
      requireProfile: true,
      requireVerifiedEmail: true,
      allowedRoles: ['runner'],
    });
  } catch (err) {
    return authErrorResponse(err, 'Sign in with a verified TUMA Runner account to apply.');
  }

  let application;
  try {
    application = sanitizeRunnerApplication(body?.application);
  } catch (error) {
    return jsonResponse(400, { success: false, error: 'invalid-argument', message: error.message });
  }

  const uid = authUser.uid;
  const db = getDb();
  const userRef = db.collection('users').doc(uid);
  const applicationRef = db.collection('runner_applications').doc(uid);
  try {
    const result = await db.runTransaction(async (transaction) => {
      const [userSnap, applicationSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(applicationRef),
      ]);

      if (
        !userSnap.exists ||
        userSnap.get('role') !== 'runner' ||
        ['suspended', 'disabled'].includes(userSnap.get('accountStatus'))
      ) {
        throw httpError(403, 'permission-denied', 'An eligible Runner account is required.');
      }

      if (
        applicationSnap.exists &&
        !['pending_review', 'needs_follow_up'].includes(applicationSnap.get('status'))
      ) {
        throw httpError(409, 'failed-precondition', 'This runner application has already been reviewed.');
      }

      const applicationId = applicationSnap.exists
        ? applicationSnap.get('applicationId')
        : crypto.randomUUID();
      const applicationData = {
        ...application,
        applicationId,
        runnerUid: uid,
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

      return { applicationId, status: 'pending_review' };
    });
    return jsonResponse(200, { success: true, ...result });
  } catch (err) {
    if (err && typeof err.statusCode === 'number') {
      return jsonResponse(err.statusCode, { success: false, error: err.code, message: err.message });
    }
    console.error('[SubmitRunnerApplication] Transaction error:', err);
    return jsonResponse(500, { success: false, error: 'internal', message: 'Could not submit runner application right now. Please try again.' });
  }
}


export function createRunnerApplicationsHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleRunnerApplications(req) {
    // POST operations ported from the Firebase callables
    // submitRunnerApplication / reviewRunnerApplication (functions/index.js),
    // which the client used before the Netlify-only migration. GET remains
    // the ops listing below. Unknown/missing operation -> 405 (historical
    // contract asserted by runner-applications.test.mjs).
    if (req.method === 'POST') {
      let postBody = null;
      try { postBody = await req.json(); } catch { postBody = null; }
      const operation = postBody?.operation;
      if (operation === 'submit') {
        return handleSubmitRunnerApplication(req, postBody, { verifyToken, getDb });
      }
      if (operation === 'review') {
        return jsonResponse(410, {
          success: false,
          error: 'gone',
          message: 'The review operation has been moved to POST /api/runner-application-review. Please use that endpoint instead.',
        });
      }
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'POST requires operation "submit"; GET lists applications.',
      });
    }

    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        // No requireVerifiedEmail: ops admins are exempt from the verified-
        // email gate in firestore.rules (isVerifiedOrAdmin) and in the
        // Firebase requireOperationsAdmin this replaces. tasks-assign /
        // tasks-reassign / pilot-config / claim-support-ticket follow the
        // same policy; customer/runner endpoints still require verified.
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

    if (req.method !== 'GET') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'GET request method is required.',
      });
    }

    const url = new URL(req.url, 'http://localhost');
    const limitParam = url.searchParams.get('limit');
    let limit = DEFAULT_PAGE_SIZE;
    if (limitParam !== null) {
      const parsedLimit = Number(limitParam);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > MAX_PAGE_SIZE) {
        return jsonResponse(400, {
          success: false,
          error: 'invalid-argument',
          message: `Limit must be an integer between 1 and ${MAX_PAGE_SIZE}.`,
        });
      }
      limit = parsedLimit;
    }

    const startAfterId = url.searchParams.get('startAfterId')?.trim() || '';
    if (startAfterId && !CURSOR_ID_PATTERN.test(startAfterId)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Invalid pagination cursor.',
      });
    }

    const db = getDb();
    try {
      // Fetch limit + 1 rows: the extra row proves another page exists, so
      // nextCursor is returned only when there really is a next page. A page
      // of exactly `limit` rows with nothing behind it is the final page.
      let query = db.collection('runner_applications')
        .orderBy('submittedAt', 'desc')
        .orderBy('__name__', 'desc')
        .limit(limit + 1);

      if (startAfterId) {
        // Restricted to runner_applications by construction: the id is
        // validated above and only ever resolved inside this collection.
        const cursorDoc = await db.collection('runner_applications').doc(startAfterId).get();
        if (!cursorDoc.exists) {
          return jsonResponse(400, {
            success: false,
            error: 'invalid-argument',
            message: 'Invalid pagination cursor: document does not exist.',
          });
        }
        // The ordering is (submittedAt DESC, __name__ DESC), so the cursor
        // must carry a valid submittedAt; without one the resume position
        // is undefined and continuing could skip or duplicate records.
        const cursorData = typeof cursorDoc.data === 'function' ? cursorDoc.data() : null;
        if (!submittedAtDate(cursorData?.submittedAt)) {
          return jsonResponse(400, {
            success: false,
            error: 'invalid-argument',
            message: 'Invalid pagination cursor: document is missing a valid submittedAt timestamp.',
          });
        }
        // Pass the whole snapshot, not just its id: the Firestore REST
        // helper derives one startAt value per orderBy field from it
        // ([submittedAt timestampValue, __name__ referenceValue]).
        query = query.startAfter(cursorDoc);
      }

      const snapshot = await query.get();
      const fetchedDocs = snapshot.docs;
      const hasMore = fetchedDocs.length > limit;
      const pageDocs = hasMore ? fetchedDocs.slice(0, limit) : fetchedDocs;

      const statusLabels = {
        pending_review: 'Pending review',
        approved: 'Approved',
        needs_follow_up: 'Needs follow-up',
        declined: 'Declined',
      };

      const applications = await Promise.all(pageDocs.map(async (applicationDoc) => {
        const data = applicationDoc.data();
        let runnerSnap = null;
        try {
          runnerSnap = await db.collection('users').doc(applicationDoc.id).get();
        } catch {
          // ignore user fetch failure and fall back to defaults
        }

        // Firestore REST decodes timestamps to Date; Admin SDK returns a
        // Timestamp with toDate(). Handle both (REST previously yielded '').
        const submittedDate = submittedAtDate(data.submittedAt)?.toISOString() || '';

        return {
          id: data.applicationId || applicationDoc.id,
          runnerUid: applicationDoc.id,
          applicantName: data.fullName || '',
          email: data.email || '',
          phone: data.phone || '',
          cityHub: data.cityHub || '',
          contactArea: data.homeArea || '',
          transportMethod: data.transportMethod || '',
          preferredTaskTypes: Array.isArray(data.selectedTaskTypes) ? data.selectedTaskTypes : [],
          submittedDate,
          // Match the old callable (functions/index.js): unknown or missing
          // statuses fall back to 'Pending review', never leak the raw value.
          status: statusLabels[data.status] || 'Pending review',
          experienceSummary: data.experienceMotivation || '',
          availability: data.availability || '',
          idType: 'Didit identity verification',
          languages: data.preferredLanguage || '',
          identityStatus: runnerSnap?.exists ? (runnerSnap.get('identityVerificationStatus') || 'not_started') : 'not_started',
          contactVerificationStatus: runnerSnap?.exists ? (runnerSnap.get('contactVerificationStatus') || 'pending') : 'pending',
          operationalApprovalStatus: runnerSnap?.exists ? (runnerSnap.get('operationalApprovalStatus') || 'pending') : 'pending',
        };
      }));

      const lastVisibleDoc = pageDocs[pageDocs.length - 1];
      const nextCursor = hasMore && lastVisibleDoc ? lastVisibleDoc.id : null;

      return jsonResponse(200, {
        success: true,
        applications,
        nextCursor,
      });
    } catch (err) {
      console.error('[RunnerApplications] Query error:', err);
      return jsonResponse(500, {
        success: false,
        error: 'internal',
        message: 'Could not load runner applications right now. Please try again.',
      });
    }
  };
}

export function createRunnerApplicationsNetlifyHandler(deps) {
  const handleRequest = createRunnerApplicationsHandler(deps);

  return async function handleRunnerApplicationsEvent(event) {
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

      const queryString = event.rawQuery || (event.queryStringParameters ? new URLSearchParams(event.queryStringParameters).toString() : '');
      const path = event.path || '/api/runner-applications';
      const fullUrl = `http://localhost${path}${queryString ? `?${queryString}` : ''}`;

      const request = new Request(fullUrl, {
        method: event.httpMethod,
        headers,
      });

      const response = await handleRequest(request);
      return {
        statusCode: response.status,
        headers: Object.fromEntries(response.headers.entries()),
        body: await response.text(),
      };
    } catch (err) {
      console.error('[RunnerApplications] Failed to construct or serialize function response:', err);
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        body: JSON.stringify({ success: false, error: 'internal', message: 'Could not load runner applications right now. Please try again.' }),
      };
    }
  };
}

export const config = { path: '/api/runner-applications' };
export default withNetlifyRequest(createRunnerApplicationsNetlifyHandler());
