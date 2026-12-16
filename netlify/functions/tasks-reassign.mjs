
import { FieldValue, ServerAuthError, getAdminDb, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import {
  isEligibleServerRunner,
  isAuthorizedOpsAdmin,
  getRunnerReleasePayload,
} from './utils/taskLifecycleAuth.mjs';

export function createTaskReassignHandler({
  verifyToken = verifyFirebaseToken,
  getDb = getAdminDb,
} = {}) {
  return async function handleTaskReassign(req) {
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
    const newRunnerUid = typeof body?.runnerUid === 'string' ? body.runnerUid.trim() : '';
    const category = typeof body?.category === 'string' ? body.category.trim() : '';
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    const note = typeof body?.note === 'string' ? body.note.trim() : '';

    if (!taskId || !newRunnerUid || !category || !reason) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId, runnerUid, category, and reason are required for reassignment.',
      });
    }

    const db = getDb();
    const taskRef = db.collection('tasks').doc(taskId);
    const newRunnerRef = db.collection('users').doc(newRunnerUid);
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

        if (!taskData.assignedRunnerId) {
          throw new ServerAuthError(
            400,
            'INVALID_ARGUMENT',
            'Errand does not have an assigned runner. Use task assignment for first assignment.'
          );
        }

        if (taskData.assignedRunnerId === newRunnerUid) {
          throw new ServerAuthError(
            400,
            'INVALID_ARGUMENT',
            'Selected runner is already assigned to this task.'
          );
        }

        if (taskData.status === 'completed' || taskData.status === 'cancelled') {
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `Cannot reassign errand in terminal status "${taskData.status}".`
          );
        }

        const reassignableStatuses = ['runner_assigned', 'heading_to_pickup'];
        if (!reassignableStatuses.includes(taskData.status)) {
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `Errand in status "${taskData.status}" cannot be reassigned.`
          );
        }

        const oldRunnerId = taskData.assignedRunnerId;
        const oldRunnerRef = db.collection('users').doc(oldRunnerId);

        const [newRunnerSnap, oldRunnerSnap] = await Promise.all([
          transaction.get(newRunnerRef),
          transaction.get(oldRunnerRef),
        ]);

        if (!newRunnerSnap.exists) {
          throw new ServerAuthError(404, 'RUNNER_NOT_FOUND', `New runner profile ${newRunnerUid} does not exist.`);
        }

        const newRunnerData = newRunnerSnap.data();

        if (!isEligibleServerRunner(newRunnerData)) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'New runner profile is not eligible or active.');
        }

        if (newRunnerData.availability !== 'available') {
          throw new ServerAuthError(409, 'INELIGIBLE_RUNNER', 'New runner is currently not available.');
        }

        if (newRunnerData.activeTaskId) {
          throw new ServerAuthError(409, 'ACTIVE_TASK_EXISTS', 'New runner already has an active task.');
        }

        const runnerHub = newRunnerData.cityHub;
        if (!runnerHub || (taskData.cityHub && runnerHub !== taskData.cityHub)) {
          throw new ServerAuthError(
            403,
            'CITY_HUB_MISMATCH',
            `City hub mismatch for reassignment.`
          );
        }

        const previousRunnerName = taskData.assignedRunnerName || 'Previous Runner';
        const previousRunnerPhone = taskData.assignedRunnerPhone || null;
        const previousRunnerTransport = taskData.assignedRunnerTransport || null;

        const nowIso = new Date().toISOString();

        const newHistoryEntry = {
          action: 'operations_reassignment',
          previousRunnerId: oldRunnerId,
          previousRunnerName,
          previousRunnerPhone,
          previousRunnerTransport,
          newRunnerId: newRunnerUid,
          newRunnerName: newRunnerData.fullName || 'Verified Runner',
          newRunnerPhone: newRunnerData.phoneNumber || null,
          newRunnerTransport: newRunnerData.transportMethod || 'Motorbike (Kabaza)',
          actorUid,
          actorName: actorData.fullName || 'Operations Admin',
          actorRole: actorData.role,
          category,
          reason,
          note: note || null,
          timestamp: nowIso,
        };

        const existingHistory = Array.isArray(taskData.assignmentHistory) ? taskData.assignmentHistory : [];
        const assignmentHistory = [...existingHistory, newHistoryEntry];

        const existingTimeline = Array.isArray(taskData.timeline) ? taskData.timeline : [];
        const updatedTimeline = existingTimeline.map((item) => {
          if (item?.stage === 'request_received') {
            return { ...item, completed: true, current: false };
          }
          if (item?.stage === 'runner_assigned') {
            return {
              ...item,
              completed: true,
              current: true,
              time: 'Just now',
              description: `Reassigned to ${newRunnerData.fullName || 'Verified Runner'} (replacing ${previousRunnerName}) by ${actorData.fullName || 'Operations'}: ${reason}`,
            };
          }
          if (item?.stage === 'heading_to_pickup') {
            return { ...item, completed: false, current: false, time: 'Pending' };
          }
          return item;
        });

        if (!updatedTimeline.some((item) => item?.stage === 'runner_assigned')) {
          updatedTimeline.push({
            stage: 'runner_assigned',
            label: 'Runner Reassigned',
            time: 'Just now',
            completed: true,
            current: true,
            description: `Reassigned to ${newRunnerData.fullName || 'Verified Runner'} (replacing ${previousRunnerName}) by ${actorData.fullName || 'Operations'}: ${reason}`,
          });
        }

        const taskUpdatePayload = {
          assignedRunnerId: newRunnerUid,
          assignedRunnerName: newRunnerData.fullName || 'Verified Runner',
          assignedRunnerPhone: newRunnerData.phoneNumber || null,
          assignedRunnerTransport: newRunnerData.transportMethod || 'Motorbike (Kabaza)',
          status: 'runner_assigned',
          statusLabel: 'Runner assigned',
          acceptedAt: nowIso,
          timeline: updatedTimeline,
          assignmentHistory,
          updatedAt: FieldValue.serverTimestamp(),
        };

        const newRunnerUpdate = {
          activeTaskId: taskId,
          availability: 'busy',
          updatedAt: FieldValue.serverTimestamp(),
        };

        transaction.update(taskRef, taskUpdatePayload);
        transaction.update(newRunnerRef, newRunnerUpdate);

        if (oldRunnerSnap.exists) {
          const oldRunnerRelease = getRunnerReleasePayload(oldRunnerSnap.data(), taskId);
          if (oldRunnerRelease) {
            transaction.update(oldRunnerRef, {
              ...oldRunnerRelease,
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
        message: 'Task reassigned successfully.',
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
        message: 'Failed to process task reassignment transaction.',
      });
    }
  };
}

const rawHandler = createTaskReassignHandler();
export const config = { path: '/api/tasks-reassign' };
export default withNetlifyRequest(rawHandler);