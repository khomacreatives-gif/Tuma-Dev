
import { ServerAuthError, getAdminDb, getAdminDbAdminSDK, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';
import {
  isEligibleServerRunner,
  getRunnerReleasePayload,
} from './utils/taskLifecycleAuth.mjs';
import crypto from 'node:crypto';

const HANDOVER_ELIGIBLE_STATUS = 'ready_for_handover';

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

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (!/^[0-9a-f]{64}$/i.test(a) || !/^[0-9a-f]{64}$/i.test(b)) return false;
  if (a.length !== b.length) return false;
  const bufA = Buffer.from(a, 'hex');
  const bufB = Buffer.from(b, 'hex');
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createTaskHandoverVerifyHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
  getAdminTransactionDb = getAdminDbAdminSDK,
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
    const runnerRef = db.collection('users').doc(runnerUid);

    // Use Admin SDK for genuine serializable transaction
    const adminDb = await getAdminTransactionDb();
    const adminTaskRef = adminDb.collection('tasks').doc(taskId);
    const adminSecretRef = adminTaskRef.collection('secrets').doc('handover');
    const adminVerificationRef = adminTaskRef.collection('secrets').doc('handover_verification');
    const adminRunnerRef = adminDb.collection('users').doc(runnerUid);

    try {
      const result = await adminDb.runTransaction(async (transaction) => {
        const [taskSnap, verificationSnap, runnerSnap] = await Promise.all([
          transaction.get(adminTaskRef),
          transaction.get(adminVerificationRef),
          transaction.get(adminRunnerRef),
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

        // Strict handover lifecycle enforcement: only ready_for_handover is eligible
        if (taskData.status === 'completed') {
          // Idempotent replay: task already completed with valid handover
          if (taskData.handoverStatus === 'handover_confirmed') {
            return { success: true, replayed: true };
          }
          throw new ServerAuthError(409, 'ALREADY_COMPLETED', 'This errand has already been completed.');
        }

        if (taskData.status !== HANDOVER_ELIGIBLE_STATUS) {
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `Handover verification is only allowed when task status is '${HANDOVER_ELIGIBLE_STATUS}', current status: '${taskData.status}'.`
          );
        }

        const currentAttempts = Number(taskData.failedPinAttempts || 0);
        if (currentAttempts >= 3 || taskData.handoverStatus === 'needs_ops_review') {
          throw new ServerAuthError(
            409,
            'HANDOVER_LOCKED',
            'Too many incorrect PIN attempts. Errand is locked for Operations review.'
          );
        }

        let expectedHash;
        if (verificationSnap.exists) {
          const verificationData = verificationSnap.data();
          if (verificationData?.taskId !== taskId) {
            throw new ServerAuthError(500, 'INVALID_VERIFICATION_SECRET', 'Handover verification secret belongs to another task.');
          }
          if (verificationData?.schemaVersion !== undefined &&
              verificationData.schemaVersion !== 1) {
            throw new ServerAuthError(500, 'UNSUPPORTED_VERIFICATION_SCHEMA', 'Handover verification secret uses an unsupported schema.');
          }
          if (!/^[0-9a-f]{64}$/i.test(String(verificationData?.securityPinHash || ''))) {
            throw new ServerAuthError(500, 'INVALID_VERIFICATION_SECRET', 'Handover verification secret is malformed.');
          }
          expectedHash = verificationData.securityPinHash;
        } else {
          const secretSnap = await transaction.get(adminSecretRef);
          const secretData = secretSnap.exists ? secretSnap.data() : null;
          const validLegacyHashes = new Set();
          if (/^[0-9a-f]{64}$/i.test(String(secretData?.securityPinHash || ''))) {
            validLegacyHashes.add(String(secretData.securityPinHash).toLowerCase());
          }
          if (typeof secretData?.securityPin === 'string') {
            validLegacyHashes.add(await hashPin(String(secretData.securityPin)));
          }
          if (/^[0-9a-f]{64}$/i.test(String(taskData?.securityPinHash || ''))) {
            validLegacyHashes.add(String(taskData.securityPinHash).toLowerCase());
          }
          if (validLegacyHashes.size !== 1) {
            throw new ServerAuthError(500, 'PIN_NOT_CONFIGURED', 'Handover PIN has not been configured safely.');
          }
          expectedHash = [...validLegacyHashes][0];
        }

        if (!expectedHash) {
          throw new ServerAuthError(500, 'PIN_NOT_CONFIGURED', 'Handover PIN has not been configured for this task.');
        }

        const inputHash = await hashPin(pinInput);
        const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const existingEvents = Array.isArray(taskData.handoverEvents) ? taskData.handoverEvents : [];

        // Constant-time hash comparison
        if (timingSafeEqualHex(inputHash, expectedHash)) {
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

          transaction.update(adminTaskRef, taskUpdate);

          const releasePayload = getRunnerReleasePayload(runnerData, taskId);
          if (releasePayload) {
            transaction.update(adminRunnerRef, {
              ...releasePayload,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }

          return { success: true };
        } else {
          // Mismatch - increment failed attempts and commit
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

          transaction.update(adminTaskRef, taskUpdate);

          return {
            success: false,
            error: 'INCORRECT_PIN',
            isLocked,
            newAttempts,
            message: isLocked
              ? 'Incorrect PIN. Maximum 3 attempts reached. Errand locked for Ops review.'
              : `Incorrect PIN. Attempt ${newAttempts} of 3.`,
          };
        }
      });

      if (!result.success) {
        const statusCode = result.isLocked ? 423 : 409;
        return jsonResponse(statusCode, {
          success: false,
          error: result.error,
          message: result.message,
          isLocked: result.isLocked,
          newAttempts: result.newAttempts,
        });
      }

      const statusCode = result.replayed ? 200 : 200;
      return jsonResponse(statusCode, {
        success: true,
        replayed: result.replayed || false,
        message: result.replayed
          ? 'Handover was already verified. This is a replayed response.'
          : 'Handover PIN verified successfully. Errand completed.',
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

const rawHandler = createTaskHandoverVerifyHandler();
export const config = { path: '/api/tasks-handover-verify' };
export default withNetlifyRequest(rawHandler);