/**
 * TUMA Netlify Serverless Function: Authoritative Runner Task Claim (/api/tasks-claim)
 *
 * Single authoritative runner task claim boundary:
 * 1. Authenticates Firebase runner identity via Bearer ID token with revocation check.
 * 2. Derives Runner UID exclusively from the verified token (never trusts client-supplied UID).
 * 3. Enforces email verification, active runner account, and valid HTTP method (POST).
 * 4. Executes an atomic Firestore transaction (`adminDb.runTransaction`):
 *    - Reads tasks/{taskId} and users/{runnerUid}.
 *    - Revalidates runner eligibility: role == 'runner', accountStatus == 'active',
 *      contactVerificationStatus == 'verified', identityVerificationStatus == 'approved',
 *      operationalApprovalStatus == 'approved', availability == 'available', activeTaskId == null,
 *      and exact cityHub alignment.
 *    - Revalidates task eligibility: status == 'request_received', assignedRunnerId == null,
 *      and payment verified (or cash_on_completion).
 *    - Atomically writes assignment to tasks/{taskId} AND updates users/{runnerUid}
 *      (activeTaskId = taskId, availability = 'busy').
 */


import { ServerAuthError, getAdminDbAdminSDK, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';

export const ALLOWED_RUNNER_TRANSPORT_METHODS = [
  'Bicycle',
  'Motorbike',
  'Motorbike (Kabaza)',
  'Car',
  'Walking',
];

export function createTasksClaimHandler({
  verifyToken = verifyFirebaseToken,
  getAdminTransactionDb = getAdminDbAdminSDK,
} = {}) {
  return async function handleTasksClaim(req) {
    if (!req || typeof req.method !== 'string') {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_REQUEST',
        message: 'Invalid HTTP request.',
      });
    }

    if (req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'METHOD_NOT_ALLOWED',
        message: 'Method Not Allowed. Expected POST.',
      });
    }

    // 1. Verify Authenticated Runner Session
    let authUser;
    try {
      authUser = await verifyToken(req, {
        requireProfile: true,
        requireActive: true,
        requireVerifiedEmail: true,
        allowedRoles: ['runner'],
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code === 'unauthenticated' ? 'UNAUTHENTICATED' : 'FORBIDDEN',
          message: err.message,
        });
      }
      return jsonResponse(401, {
        success: false,
        error: 'UNAUTHENTICATED',
        message: 'Verified runner authentication is required.',
      });
    }

    const runnerUid = authUser.uid;

    // 2. Parse & Validate Request Body
    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_REQUEST',
        message: 'Malformed or missing JSON body.',
      });
    }

    const taskId = typeof body?.taskId === 'string' ? body.taskId.trim() : '';
    if (!taskId) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId is required to claim an errand.',
      });
    }

    const requestedTransport = typeof body?.transportMethod === 'string' ? body.transportMethod.trim() : '';

    let db;
    try {
      db = await getAdminTransactionDb();
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(500, {
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'Failed to initialize task claim transaction.',
      });
    }
    const taskRef = db.collection('tasks').doc(taskId);
    const runnerRef = db.collection('users').doc(runnerUid);

    // 3. Execute Atomic Firestore Transaction
    try {
      const updatedTaskResult = await db.runTransaction(async (transaction) => {
        // [READ PHASE]
        // All reads must precede any writes in a Firestore Admin transaction.
        const [taskSnap, runnerSnap] = await Promise.all([
          transaction.get(taskRef),
          transaction.get(runnerRef),
        ]);

        if (!taskSnap.exists) {
          throw new ServerAuthError(404, 'TASK_NOT_FOUND', `Task ${taskId} does not exist.`);
        }

        if (!runnerSnap.exists) {
          throw new ServerAuthError(404, 'RUNNER_NOT_FOUND', `Runner profile ${runnerUid} does not exist.`);
        }

        const taskData = taskSnap.data();
        const runnerData = runnerSnap.data();

        // [VALIDATION PHASE: Runner Invariants]
        if (runnerData.role !== 'runner') {
          throw new ServerAuthError(403, 'FORBIDDEN', 'Only verified runner accounts can accept tasks.');
        }

        if (runnerData.accountStatus !== 'active') {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Your runner account is not active.');
        }

        if (runnerData.contactVerificationStatus !== 'verified') {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Verified contact phone number is required before accepting tasks.');
        }

        if (runnerData.identityVerificationStatus !== 'approved') {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Didit identity verification must be approved before accepting tasks.');
        }

        if (runnerData.operationalApprovalStatus !== 'approved') {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'TUMA Operations approval must be granted before accepting tasks.');
        }

        // Read task conditions early enough to recognize an exact successful replay
        // before the runner's busy/active state from the first claim is revalidated.
        if (
          taskData.status === 'runner_assigned' &&
          taskData.assignedRunnerId === runnerUid &&
          runnerData.activeTaskId === taskId
        ) {
          return {
            id: taskId,
            ...taskData,
            replayed: true,
          };
        }

        // Runner availability must strictly and explicitly be 'available' (fail closed on null/missing/offline/busy)
        if (runnerData.availability !== 'available') {
          throw new ServerAuthError(409, 'INELIGIBLE_RUNNER', 'You are currently not marked available for errands.');
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new ServerAuthError(409, 'ACTIVE_TASK_EXISTS', 'You already have another active errand in progress.');
        }

        if (!runnerData.cityHub) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Runner has no registered cityHub in their profile.');
        }

        if (taskData.cityHub && runnerData.cityHub !== taskData.cityHub) {
          throw new ServerAuthError(
            403,
            'INELIGIBLE_RUNNER',
            `City hub mismatch: Errand is in ${taskData.cityHub}, but you are registered in ${runnerData.cityHub}.`
          );
        }

        // [VALIDATION PHASE: Task Invariants]
        if (taskData.status !== 'request_received') {
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `This errand is no longer available (current status: ${taskData.status}).`
          );
        }

        if (taskData.assignedRunnerId && taskData.assignedRunnerId !== runnerUid) {
          throw new ServerAuthError(
            409,
            'ALREADY_CLAIMED',
            'This errand has already been accepted by another runner.'
          );
        }

        // Payment preference & status validation (fail closed)
        const paymentPreference = taskData?.paymentPreference;
        const paymentStatus = taskData?.paymentStatus;

        if (typeof paymentPreference !== 'string' || !['mobile_money', 'cash_on_completion'].includes(paymentPreference)) {
          throw new ServerAuthError(
            400,
            'PAYMENT_NOT_VERIFIED',
            'Invalid, missing, or unsupported payment preference on errand.'
          );
        }

        if (['refunded', 'reversed', 'chargeback', 'disputed'].includes(paymentStatus)) {
          throw new ServerAuthError(
            400,
            'PAYMENT_NOT_VERIFIED',
            'This errand cannot be accepted due to a payment dispute, reversal, refund, or chargeback.'
          );
        }

        if (paymentPreference === 'mobile_money') {
          if (paymentStatus !== 'verified') {
            throw new ServerAuthError(
              400,
              'PAYMENT_NOT_VERIFIED',
              'This Mobile Money errand cannot be accepted until payment has been verified by TUMA.'
            );
          }
        }

        // [WRITE PHASE]
        const nowIso = new Date().toISOString();
        const transportMethod = requestedTransport && ALLOWED_RUNNER_TRANSPORT_METHODS.includes(requestedTransport)
          ? requestedTransport
          : (runnerData.transportMethod || 'Motorbike (Kabaza)');

        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item) => {
          if (item?.stage === 'request_received') {
            return { ...item, completed: true, current: false };
          }
          if (item?.stage === 'runner_assigned') {
            return { ...item, completed: true, current: true, time: 'Just now' };
          }
          return item;
        });

        if (!updatedTimeline.some((item) => item?.stage === 'runner_assigned')) {
          updatedTimeline.push({
            stage: 'runner_assigned',
            label: 'Runner Assigned',
            time: 'Just now',
            completed: true,
            current: true,
          });
        }

        const assignmentAudit = {
          assignedByUid: runnerUid,
          assignedByName: runnerData.fullName || 'TUMA Runner',
          assignedByRole: 'runner',
          assignedAt: nowIso,
          assignmentMethod: 'runner_claim',
          note: 'Self-claimed via TUMA Runner Portal',
          previousRunnerId: null,
        };

        const taskUpdatePayload = {
          assignedRunnerId: runnerUid,
          assignedRunnerName: runnerData.fullName || 'TUMA Runner',
          assignedRunnerPhone: runnerData.phoneNumber || null,
          assignedRunnerTransport: transportMethod,
          status: 'runner_assigned',
          statusLabel: 'Runner assigned',
          acceptedAt: nowIso,
          timeline: updatedTimeline,
          assignmentAudit,
          updatedAt: FieldValue.serverTimestamp(),
        };

        const runnerUpdatePayload = {
          activeTaskId: taskId,
          availability: 'busy',
          updatedAt: FieldValue.serverTimestamp(),
        };

        // Atomically commit both updates
        transaction.update(taskRef, taskUpdatePayload);
        transaction.update(runnerRef, runnerUpdatePayload);

        return {
          id: taskId,
          ...taskData,
          ...taskUpdatePayload,
          updatedAt: nowIso,
        };
      });

      return jsonResponse(200, {
        success: true,
        message: 'Errand claimed successfully.',
        task: updatedTaskResult,
      });
    } catch (err) {
      if (err instanceof ServerAuthError) {
        return jsonResponse(err.statusCode, {
          success: false,
          error: err.code,
          message: err.message,
        });
      }
      return jsonResponse(500, {
        success: false,
        error: 'INTERNAL_ERROR',
        message: 'Failed to process task claim transaction.',
      });
    }
  };
}

const rawHandler = createTasksClaimHandler();
export const config = { path: '/api/tasks-claim' };
export default withNetlifyRequest(rawHandler);