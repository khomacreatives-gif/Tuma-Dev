
import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import {
  isAuthorizedOpsAdmin,
  getRunnerReleasePayload,
} from './utils/taskLifecycleAuth.mjs';

export function createTaskLockoutResolveHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleTaskLockoutResolve(req) {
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
        // Ops-only endpoint: admins are exempt from the verified-email gate
        // (firestore.rules isVerifiedOrAdmin), matching tasks-assign/reassign.
        allowedRoles: ['super_admin', 'admin', 'operations_admin'],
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
        message: 'Authenticated operations administrator session is required.',
      });
    }

    const actorUid = authUser.uid;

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
    const action = typeof body?.action === 'string' ? body.action.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const verificationMethod = typeof body?.verificationMethod === 'string' ? body.verificationMethod.trim() : '';
    const customerConfirmed = body?.customerConfirmed === true;

    if (!taskId || !action || !reason) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId, action, and reason are required.',
      });
    }

    const validActions = ['override_complete', 'reset_attempts'];
    if (!validActions.includes(action)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: `Invalid action. Must be one of: ${validActions.join(', ')}.`,
      });
    }

    if (reason.length < 10 || reason.length > 300) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'A mandatory reason of at least 10 characters (up to 300) is required to resolve a handover lockout.',
      });
    }

    const validVerificationMethods = [
      'verbal_recipient_confirmation',
      'physical_dropoff_verified',
      'emergency_customer_bypass',
    ];

    if (action === 'override_complete') {
      if (!verificationMethod || !validVerificationMethods.includes(verificationMethod)) {
        return jsonResponse(400, {
          success: false,
          error: 'INVALID_ARGUMENT',
          message: `Invalid or missing verification method. Must be one of: ${validVerificationMethods.join(', ')}.`,
        });
      }
      if (!customerConfirmed) {
        return jsonResponse(400, {
          success: false,
          error: 'INVALID_ARGUMENT',
          message: 'Customer confirmation is mandatory for manual handover completion override.',
        });
      }
    }

    const db = getDb();
    const taskRef = db.collection('tasks').doc(taskId);
    const actorRef = db.collection('users').doc(actorUid);

    try {
      const updatedTaskResult = await db.runTransaction(async (transaction) => {
        const actorSnap = await transaction.get(actorRef);
        if (!actorSnap.exists) {
          throw new ServerAuthError(403, 'PERMISSION_DENIED', 'Operations user profile does not exist.');
        }

        const actorData = actorSnap.data();
        if (!isAuthorizedOpsAdmin(actorData)) {
          throw new ServerAuthError(403, 'PERMISSION_DENIED', 'Active Operations administrator authorization is required.');
        }

        const taskSnap = await transaction.get(taskRef);
        if (!taskSnap.exists) {
          throw new ServerAuthError(404, 'TASK_NOT_FOUND', `Task ${taskId} does not exist.`);
        }

        const taskData = taskSnap.data();

        if (taskData.status !== 'ready_for_handover') {
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `Cannot resolve handover lockout for task in status "${taskData.status}". Must be ready_for_handover.`
          );
        }

        const failedAttempts = Number(taskData.failedPinAttempts || 0);
        if (taskData.handoverStatus !== 'needs_ops_review' || failedAttempts < 3) {
          throw new ServerAuthError(
            409,
            'NOT_LOCKED',
            'Errand is not in a locked handover state requiring Operations review.'
          );
        }

        const assignedRunnerId = taskData.assignedRunnerId || null;
        let runnerSnap = null;
        let runnerRef = null;
        if (action === 'override_complete' && assignedRunnerId) {
          runnerRef = db.collection('users').doc(assignedRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        const nowIso = new Date().toISOString();
        const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        const auditEntry = {
          action,
          actorUid,
          actorName: actorData.fullName || 'Operations Admin',
          actorRole: actorData.role,
          reason,
          timestamp: nowIso,
          ...(action === 'override_complete'
            ? { verificationMethod, customerConfirmed: true }
            : { verificationMethod: null, customerConfirmed: false }),
        };

        const existingAudit = Array.isArray(taskData.handoverOverrideAudit) ? taskData.handoverOverrideAudit : [];
        const updatedOverrideAudit = [...existingAudit, auditEntry];

        const existingEvents = Array.isArray(taskData.handoverEvents) ? taskData.handoverEvents : [];
        const newHandoverEvent =
          action === 'override_complete'
            ? {
                time: timeString,
                label: 'Handover completed via Operations override',
                actor: 'Operations',
                detail: `Manual verification completed (${verificationMethod}) by ${actorData.fullName || 'Operations'} (${actorData.role}): ${reason}`,
              }
            : {
                time: timeString,
                label: 'Handover lockout reset by Operations',
                actor: 'Operations',
                detail: `PIN attempts reset to 0 by ${actorData.fullName || 'Operations'} (${actorData.role}): ${reason}. Runner may re-enter recipient PIN.`,
              };
        const updatedHandoverEvents = [...existingEvents, newHandoverEvent];

        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        let updatedTimeline;

        if (action === 'override_complete') {
          updatedTimeline = existingTimeline.map((item) => {
            if (item?.stage === 'ready_for_handover') {
              return { ...item, completed: true, current: false };
            }
            if (item?.stage === 'completed') {
              return {
                ...item,
                completed: true,
                current: true,
                time: 'Just now',
                description: `Handover verified & completed via Operations override (${verificationMethod}) by ${actorData.fullName || 'Operations'}: ${reason}`,
              };
            }
            return item;
          });

          if (!updatedTimeline.some((item) => item?.stage === 'completed')) {
            updatedTimeline.push({
              stage: 'completed',
              label: 'Task Completed',
              time: 'Just now',
              completed: true,
              current: true,
              description: `Handover verified & completed via Operations override (${verificationMethod}) by ${actorData.fullName || 'Operations'}: ${reason}`,
            });
          }
        } else {
          updatedTimeline = existingTimeline.map((item) => {
            if (item?.stage === 'ready_for_handover') {
              return {
                ...item,
                completed: false,
                current: true,
                time: 'Just now',
                description: `PIN attempts reset to 0 by Operations (${actorData.role}). Awaiting recipient PIN re-entry.`,
              };
            }
            return item;
          });
        }

        let updatePayload;
        if (action === 'override_complete') {
          updatePayload = {
            status: 'completed',
            statusLabel: 'Completed (Ops Override)',
            handoverStatus: 'handover_confirmed',
            completedAt: nowIso,
            failedPinAttempts: taskData.failedPinAttempts || 3,
            handoverEvents: updatedHandoverEvents,
            handoverOverrideAudit: updatedOverrideAudit,
            timeline: updatedTimeline,
            updatedAt: FieldValue.serverTimestamp(),
          };
        } else {
          updatePayload = {
            handoverStatus: 'awaiting_runner_pin',
            statusLabel: 'Ready for handover',
            failedPinAttempts: 0,
            handoverEvents: updatedHandoverEvents,
            handoverOverrideAudit: updatedOverrideAudit,
            timeline: updatedTimeline,
            updatedAt: FieldValue.serverTimestamp(),
          };
        }

        transaction.update(taskRef, updatePayload);

        if (action === 'override_complete' && runnerRef && runnerSnap && runnerSnap.exists) {
          const releasePayload = getRunnerReleasePayload(runnerSnap.data(), taskId);
          if (releasePayload) {
            transaction.update(runnerRef, {
              ...releasePayload,
              updatedAt: FieldValue.serverTimestamp(),
            });
          }
        }

        return {
          id: taskId,
          ...taskData,
          ...updatePayload,
          updatedAt: nowIso,
        };
      });

      return jsonResponse(200, {
        success: true,
        message: `Handover lockout resolved via ${action}.`,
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
        message: 'Failed to process handover lockout resolution.',
      });
    }
  };
}

const rawHandler = createTaskLockoutResolveHandler();
export const config = { path: '/api/tasks-lockout-resolve' };
export default withNetlifyRequest(rawHandler);