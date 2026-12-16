
import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import {
  isAuthorizedOpsAdmin,
  getRunnerReleasePayload,
  isValidTaskTransition,
} from './utils/taskLifecycleAuth.mjs';

export function createTaskCancelHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleTaskCancel(req) {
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
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';

    if (!taskId) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId is required for cancellation.',
      });
    }

    const validCategories = [
      'customer_request',
      'runner_unavailable',
      'duplicate_request',
      'safety_operational_issue',
      'unable_to_fulfill',
      'other',
    ];

    if (!validCategories.includes(category)) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: `Invalid cancellation category. Must be one of: ${validCategories.join(', ')}.`,
      });
    }

    if (!reason || reason.length < 5 || reason.length > 300) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'Cancellation reason is required and must be between 5 and 300 characters.',
      });
    }

    if (category === 'other') {
      if (!note || note.length < 10 || note.length > 300) {
        return jsonResponse(400, {
          success: false,
          error: 'INVALID_ARGUMENT',
          message: 'An explanatory note of at least 10 characters (up to 300) is required when category is "Other".',
        });
      }
    } else if (note && note.length > 300) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'Explanatory note cannot exceed 300 characters.',
      });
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
          throw new ServerAuthError(404, 'TASK_NOT_FOUND', `Task ${taskId} does not exist in Firestore.`);
        }

        const taskData = taskSnap.data();

        if (taskData.status === 'cancelled') {
          throw new ServerAuthError(409, 'ALREADY_EXISTS', `Errand ${taskData.referenceCode || taskId} is already cancelled.`);
        }

        if (taskData.status === 'completed') {
          throw new ServerAuthError(409, 'ABORTED', `Cannot cancel errand ${taskData.referenceCode || taskId} because it has already reached terminal status "completed".`);
        }

        const cancellableStatuses = [
          'request_received',
          'runner_assigned',
          'heading_to_pickup',
          'in_progress',
          'ready_for_handover',
          'cancellation_requested',
        ];

        if (!cancellableStatuses.includes(taskData.status)) {
          throw new ServerAuthError(409, 'ABORTED', `Task in status "${taskData.status}" cannot be cancelled by Operations.`);
        }

        if (!isValidTaskTransition(taskData.status, 'cancelled')) {
          throw new ServerAuthError(400, 'INVALID_STATUS_TRANSITION', `Invalid status transition from "${taskData.status}" to "cancelled".`);
        }

        const assignedRunnerId = taskData.assignedRunnerId || null;
        const assignedRunnerName = taskData.assignedRunnerName || null;

        let runnerSnap = null;
        let runnerRef = null;
        if (assignedRunnerId) {
          runnerRef = db.collection('users').doc(assignedRunnerId);
          runnerSnap = await transaction.get(runnerRef);
        }

        const nowIso = new Date().toISOString();
        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item) => {
          return { ...item, current: false };
        });

        const cancelTimelineItem = {
          stage: 'cancelled',
          label: 'Errand Cancelled',
          time: 'Just now',
          completed: true,
          current: true,
          description: `Cancelled by Operations (${actorData.fullName || 'Operations Admin'}): ${reason}`,
        };

        const existingCancelIndex = updatedTimeline.findIndex((item) => item?.stage === 'cancelled');
        if (existingCancelIndex >= 0) {
          updatedTimeline[existingCancelIndex] = cancelTimelineItem;
        } else {
          updatedTimeline.push(cancelTimelineItem);
        }

        const cancellationAudit = {
          cancelledByUid: actorUid,
          cancelledByName: actorData.fullName || 'Operations Dispatcher',
          cancelledByRole: actorData.role,
          cancelledAt: nowIso,
          cancellationSource: 'operations_command_center',
          cancellationCategory: category,
          reason,
          note: note || null,
          previousStatus: taskData.status,
          assignedRunnerId,
          assignedRunnerName,
        };

        const taskUpdatePayload = {
          status: 'cancelled',
          statusLabel: 'Cancelled',
          cancellationReason: reason,
          cancellationRequestedAt: taskData.cancellationRequestedAt || nowIso,
          cancelledAt: nowIso,
          timeline: updatedTimeline,
          cancellationAudit,
          updatedAt: FieldValue.serverTimestamp(),
        };

        transaction.update(taskRef, taskUpdatePayload);

        if (runnerRef && runnerSnap && runnerSnap.exists) {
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
          ...taskUpdatePayload,
          updatedAt: nowIso,
        };
      });

      return jsonResponse(200, {
        success: true,
        message: 'Task cancelled successfully.',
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
        message: 'Failed to process task cancellation transaction.',
      });
    }
  };
}

const rawHandler = createTaskCancelHandler();
export const config = { path: '/api/tasks-cancel' };
export default withNetlifyRequest(rawHandler);