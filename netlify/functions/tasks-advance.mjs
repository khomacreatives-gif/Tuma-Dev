
import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import {
  isEligibleServerRunner,
  isValidTaskTransition,
} from './utils/taskLifecycleAuth.mjs';

export function createTaskAdvanceHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleTaskAdvance(req) {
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
    const nextStatus = typeof body?.nextStatus === 'string' ? body.nextStatus.trim() : '';

    if (!taskId || !nextStatus) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId and nextStatus are required.',
      });
    }

    if (nextStatus === 'completed') {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_STATUS_TRANSITION',
        message: 'Task completion requires secure handover PIN verification via handover endpoint.',
      });
    }

    const db = getDb();
    const taskRef = db.collection('tasks').doc(taskId);
    const runnerRef = db.collection('users').doc(runnerUid);

    try {
      const updatedTaskResult = await db.runTransaction(async (transaction) => {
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

        if (!isEligibleServerRunner(runnerData)) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Your runner account is not eligible to advance tasks.');
        }

        if (taskData.assignedRunnerId !== runnerUid) {
          throw new ServerAuthError(403, 'FORBIDDEN', 'This task is not assigned to you.');
        }

        if (runnerData.activeTaskId && runnerData.activeTaskId !== taskId) {
          throw new ServerAuthError(409, 'ACTIVE_TASK_MISMATCH', 'Active task reference mismatch on runner profile.');
        }

        if (!isValidTaskTransition(taskData.status, nextStatus)) {
          throw new ServerAuthError(
            400,
            'INVALID_STATUS_TRANSITION',
            `Invalid status transition from "${taskData.status}" to "${nextStatus}".`
          );
        }

        const defaultLabels = {
          runner_assigned: 'Runner assigned',
          heading_to_pickup: 'Runner heading to pickup',
          in_progress: 'In progress',
          ready_for_handover: 'Ready for handover',
        };

        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item) => {
          if (item?.stage === taskData.status) {
            return { ...item, completed: true, current: false };
          }
          if (item?.stage === nextStatus) {
            return { ...item, completed: true, current: true, time: 'Just now' };
          }
          return item;
        });

        if (!updatedTimeline.some((item) => item?.stage === nextStatus)) {
          updatedTimeline.push({
            stage: nextStatus,
            label: defaultLabels[nextStatus] || nextStatus,
            time: 'Just now',
            completed: true,
            current: true,
          });
        }

        const taskUpdatePayload = {
          status: nextStatus,
          statusLabel: defaultLabels[nextStatus] || nextStatus,
          timeline: updatedTimeline,
          updatedAt: FieldValue.serverTimestamp(),
        };

        if (nextStatus === 'ready_for_handover') {
          taskUpdatePayload.handoverStatus = 'awaiting_customer_review';
        }

        transaction.update(taskRef, taskUpdatePayload);

        return {
          id: taskId,
          ...taskData,
          ...taskUpdatePayload,
        };
      });

      return jsonResponse(200, {
        success: true,
        message: 'Task status advanced successfully.',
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
        message: 'Failed to process task status advancement transaction.',
      });
    }
  };
}

const rawHandler = createTaskAdvanceHandler();
export const config = { path: '/api/tasks-advance' };
export default withNetlifyRequest(rawHandler);