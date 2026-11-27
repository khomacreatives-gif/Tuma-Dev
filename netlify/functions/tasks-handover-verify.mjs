import { FieldValue } from 'firebase-admin/firestore';
import {
  ServerAuthError,
  verifyFirebaseToken,
  getAdminDb,
  jsonResponse,
} from './utils/serverAuth.mjs';
import {
  isEligibleServerRunner,
  getRunnerReleasePayload,
} from './utils/taskLifecycleAuth.mjs';

async function computeServerPinHash(pin) {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(pin.trim());
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let hash = 5381;
  for (let i = 0; i < pin.length; i++) {
    hash = (hash * 33) ^ pin.charCodeAt(i);
  }
  return `h_${(hash >>> 0).toString(16)}`;
}

export function createTaskHandoverVerifyHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
  hashPin = computeServerPinHash,
} = {}) {
  return async function handleTaskHandoverVerify(req) {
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
    const pinInput = typeof body?.pin === 'string' ? body.pin.trim() : '';

    if (!taskId || !pinInput) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId and pin are required for handover verification.',
      });
    }

    const db = getDb();
    const taskRef = db.collection('tasks').doc(taskId);
    const secretRef = db.collection('tasks').doc(taskId).collection('secrets').doc('handover');
    const runnerRef = db.collection('users').doc(runnerUid);

    try {
      const result = await db.runTransaction(async (transaction) => {
        const [taskSnap, secretSnap, runnerSnap] = await Promise.all([
          transaction.get(taskRef),
          transaction.get(secretRef),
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

        if (!isEligibleServerRunner(runnerData)) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Your runner account is not eligible for handover verification.');
        }

        if (taskData.assignedRunnerId !== runnerUid) {
          throw new ServerAuthError(403, 'FORBIDDEN', 'This task is not assigned to you.');
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new ServerAuthError(409, 'ACTIVE_TASK_MISMATCH', 'Active task reference mismatch on runner profile.');
        }

        if (taskData.status === 'completed') {
          throw new ServerAuthError(409, 'ALREADY_COMPLETED', 'This errand has already been completed.');
        }

        const currentAttempts = Number(taskData.failedPinAttempts || 0);
        if (currentAttempts >= 3 || taskData.handoverStatus === 'needs_ops_review') {
          throw new ServerAuthError(
            409,
            'HANDOVER_LOCKED',
            'Too many incorrect PIN attempts. Errand is locked for Operations review.'
          );
        }

        let expectedHash = taskData.securityPinHash;
        if (!expectedHash && secretSnap.exists) {
          const secretData = secretSnap.data();
          const plaintextPin = secretData?.securityPin ? String(secretData.securityPin) : '';
          if (plaintextPin) {
            expectedHash = await hashPin(plaintextPin);
          }
        }

        if (!expectedHash) {
          throw new ServerAuthError(500, 'PIN_NOT_CONFIGURED', 'Handover PIN has not been configured for this task.');
        }

        const inputHash = await hashPin(pinInput);
        const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const existingEvents = Array.isArray(taskData.handoverEvents) ? taskData.handoverEvents : [];

        if (inputHash === expectedHash) {
          // Success
          const updatedEvents = [
            ...existingEvents,
            {
              time: timeString,
              label: 'Handover PIN verified',
              actor: 'Runner',
              detail: 'Recipient provided valid 4-digit handover PIN.',
            },
          ];

          const updatedTimeline = (taskData.timeline || []).map((t) => {
            if (t?.stage === 'ready_for_handover') {
              return { ...t, completed: true, current: false };
            }
            if (t?.stage === 'completed') {
              return { ...t, completed: true, current: true, time: 'Just now' };
            }
            return t;
          });

          if (!updatedTimeline.some((t) => t?.stage === 'completed')) {
            updatedTimeline.push({
              stage: 'completed',
              label: 'Completed',
              time: 'Just now',
              completed: true,
              current: true,
            });
          }

          const taskUpdate = {
            status: 'completed',
            statusLabel: 'Completed',
            handoverStatus: 'handover_confirmed',
            handoverEvents: updatedEvents,
            completedAt: new Date().toISOString(),
            timeline: updatedTimeline,
            updatedAt: FieldValue.serverTimestamp(),
          };

          transaction.update(taskRef, taskUpdate);

          const releasePayload = getRunnerReleasePayload(runnerData, taskId);
          if (releasePayload) {
            transaction.update(runnerRef, {
              ...releasePayload,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          return { success: true };
        } else {
          // Mismatch
          const newAttempts = currentAttempts + 1;
          const isLocked = newAttempts >= 3;

          const updatedEvents = [
            ...existingEvents,
            {
              time: timeString,
              label: isLocked ? 'Handover locked - Max PIN attempts exceeded' : 'Incorrect PIN entered',
              actor: 'Runner',
              detail: `Incorrect PIN entered (Attempt ${newAttempts} of 3).`,
            },
          ];

          const taskUpdate = {
            failedPinAttempts: newAttempts,
            handoverEvents: updatedEvents,
            updatedAt: FieldValue.serverTimestamp(),
          };

          if (isLocked) {
            taskUpdate.handoverStatus = 'needs_ops_review';
            taskUpdate.statusLabel = 'Handover locked - Ops review';
          }

          transaction.update(taskRef, taskUpdate);

          throw new ServerAuthError(
            400,
            'INCORRECT_PIN',
            isLocked
              ? 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.'
              : `Incorrect PIN. Attempt ${newAttempts} of 3.`
          );
        }
      });

      return jsonResponse(200, {
        success: true,
        message: 'Handover PIN verified successfully. Errand completed.',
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
        message: 'Failed to process handover PIN verification.',
      });
    }
  };
}

export default createTaskHandoverVerifyHandler();
