
import { ServerAuthError, getAdminDbAdminSDK, jsonResponse, verifyFirebaseToken, withNetlifyRequest } from './utils/serverAuth.mjs';
import { FieldValue } from 'firebase-admin/firestore';
import {
  isEligibleServerRunner,
  isAuthorizedOpsAdmin,
} from './utils/taskLifecycleAuth.mjs';

export function createTaskAssignHandler({
  verifyToken = verifyFirebaseToken,
  getAdminTransactionDb = getAdminDbAdminSDK,
} = {}) {
  return async function handleTaskAssign(req) {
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
    const runnerUid = typeof body?.runnerUid === 'string' ? body.runnerUid.trim() : '';
    const assignmentNote = typeof body?.assignmentNote === 'string' ? body.assignmentNote.trim() : '';

    if (!taskId || !runnerUid) {
      return jsonResponse(400, {
        success: false,
        error: 'INVALID_ARGUMENT',
        message: 'taskId and runnerUid are required for assignment.',
      });
    }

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
        message: 'Failed to initialize task assignment transaction.',
      });
    }
    const taskRef = db.collection('tasks').doc(taskId);
    const runnerRef = db.collection('users').doc(runnerUid);
    const actorRef = db.collection('users').doc(actorUid);

    try {
      const updatedTaskResult = await db.runTransaction(async (transaction) => {
        const [actorSnap, taskSnap, runnerSnap] = await Promise.all([
          transaction.get(actorRef),
          transaction.get(taskRef),
          transaction.get(runnerRef),
        ]);

        if (!actorSnap.exists) {
          throw new ServerAuthError(403, 'PERMISSION_DENIED', 'Operations user profile does not exist.');
        }

        const actorData = actorSnap.data();
        if (!isAuthorizedOpsAdmin(actorData)) {
          throw new ServerAuthError(403, 'PERMISSION_DENIED', 'Active Operations administrator authorization is required.');
        }

        if (!taskSnap.exists) {
          throw new ServerAuthError(404, 'TASK_NOT_FOUND', `Task ${taskId} does not exist.`);
        }

        if (!runnerSnap.exists) {
          throw new ServerAuthError(404, 'RUNNER_NOT_FOUND', `Runner profile ${runnerUid} does not exist.`);
        }

        const taskData = taskSnap.data();
        const runnerData = runnerSnap.data();

        if (taskData.status !== 'request_received') {
          if (
            taskData.status === 'runner_assigned' &&
            taskData.assignedRunnerId === runnerUid &&
            runnerData.activeTaskId === taskId &&
            runnerData.availability === 'busy'
          ) {
            return {
              id: taskId,
              ...taskData,
              replayed: true,
            };
          }
          throw new ServerAuthError(
            409,
            'INVALID_TASK_STATUS',
            `Errand cannot be assigned because status is "${taskData.status}".`
          );
        }

        if (taskData.assignedRunnerId) {
          throw new ServerAuthError(
            409,
            'ALREADY_CLAIMED',
            'Errand is already assigned to another runner.'
          );
        }

        const paymentPreference = taskData.paymentPreference || 'mobile_money';
        const paymentStatus = taskData.paymentStatus || 'pending';
        if (paymentPreference === 'mobile_money' && paymentStatus !== 'verified') {
          throw new ServerAuthError(
            400,
            'PAYMENT_NOT_VERIFIED',
            'Mobile Money payment must be verified before assignment.'
          );
        }
        if (['refunded', 'reversed', 'chargeback', 'disputed'].includes(paymentStatus)) {
          throw new ServerAuthError(
            400,
            'PAYMENT_NOT_VERIFIED',
            'Errand cannot be assigned due to payment dispute or reversal.'
          );
        }

        if (!isEligibleServerRunner(runnerData)) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Runner account is not approved or active for task assignment.');
        }

        if (runnerData.availability !== 'available') {
          throw new ServerAuthError(409, 'INELIGIBLE_RUNNER', 'Runner is currently not marked available.');
        }

        if (runnerData.activeTaskId) {
          throw new ServerAuthError(409, 'ACTIVE_TASK_EXISTS', 'Runner already has an active task in progress.');
        }

        const runnerHub = runnerData.cityHub;
        if (!runnerHub) {
          throw new ServerAuthError(403, 'INELIGIBLE_RUNNER', 'Runner has no registered cityHub.');
        }

        if (taskData.cityHub && runnerHub !== taskData.cityHub) {
          throw new ServerAuthError(
            403,
            'CITY_HUB_MISMATCH',
            `City hub mismatch: Errand is in ${taskData.cityHub}, runner operates in ${runnerHub}.`
          );
        }

        const nowIso = new Date().toISOString();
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
              description: `Assigned to ${runnerData.fullName || 'TUMA Runner'} by ${actorData.fullName || 'Operations'}`,
            };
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
            description: `Assigned to ${runnerData.fullName || 'TUMA Runner'} by ${actorData.fullName || 'Operations'}`,
          });
        }

        const assignmentAudit = {
          assignedByUid: actorUid,
          assignedByName: actorData.fullName || 'Operations Admin',
          assignedByRole: actorData.role,
          assignedAt: nowIso,
          assignmentMethod: 'manual_operations_dispatch',
          note: assignmentNote || 'Manual runner assignment via Operations Command Center',
          previousRunnerId: null,
        };

        const taskUpdatePayload = {
          assignedRunnerId: runnerUid,
          assignedRunnerName: runnerData.fullName || 'TUMA Runner',
          assignedRunnerPhone: runnerData.phoneNumber || null,
          assignedRunnerTransport: runnerData.transportMethod || 'Motorbike (Kabaza)',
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
        message: 'Task assigned successfully.',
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
        message: 'Failed to process task assignment transaction.',
      });
    }
  };
}

const rawHandler = createTaskAssignHandler();
export const config = { path: '/api/tasks-assign' };
export default withNetlifyRequest(rawHandler);