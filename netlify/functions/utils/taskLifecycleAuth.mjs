/**
 * TUMA Netlify Functions Shared Task Lifecycle Authorization & Validation Helpers
 * Provides reusable server-side validation for runner eligibility, availability,
 * release payload generation, operations admin roles, and task status state machine transitions.
 */

export function isEligibleServerRunner(profile) {
  if (!profile || typeof profile !== 'object') return false;
  return (
    profile.role === 'runner' &&
    profile.accountStatus === 'active' &&
    profile.contactVerificationStatus === 'verified' &&
    profile.identityVerificationStatus === 'approved' &&
    profile.operationalApprovalStatus === 'approved'
  );
}

export function isAuthorizedOpsAdmin(profile) {
  if (!profile || typeof profile !== 'object') return false;
  const role = profile.role;
  const status = profile.accountStatus;
  // Financial admin is explicitly denied operations authority
  const allowedRoles = new Set(['super_admin', 'admin', 'operations_admin']);
  return allowedRoles.has(role) && status === 'active';
}

export function getRunnerReleasePayload(runnerData, taskId) {
  if (!runnerData || typeof runnerData !== 'object') return null;
  // Clear activeTaskId only if it matches the task being released
  if (runnerData.activeTaskId !== taskId) {
    return null;
  }
  const payload = {
    activeTaskId: null,
  };
  // Restore availability to 'available' only when the Runner is still eligible and currently busy
  if (isEligibleServerRunner(runnerData) && runnerData.availability === 'busy') {
    payload.availability = 'available';
  }
  return payload;
}

export function isValidTaskTransition(currentStatus, nextStatus) {
  const validTransitions = {
    request_received: new Set(['runner_assigned', 'cancelled']),
    runner_assigned: new Set(['heading_to_pickup', 'cancelled']),
    heading_to_pickup: new Set(['in_progress', 'cancelled']),
    in_progress: new Set(['ready_for_handover', 'cancelled']),
    ready_for_handover: new Set(['completed', 'cancelled']),
    cancellation_requested: new Set(['cancelled', 'runner_assigned']),
    completed: new Set(),
    cancelled: new Set(),
  };

  const allowed = validTransitions[currentStatus];
  if (!allowed) return false;
  return allowed.has(nextStatus);
}
