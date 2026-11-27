import { describe, expect, it } from 'vitest';
import {
  isEligibleServerRunner,
  isAuthorizedOpsAdmin,
  getRunnerReleasePayload,
  isValidTaskTransition,
} from '../../netlify/functions/utils/taskLifecycleAuth.mjs';

describe('TUMA Server-Side Task Lifecycle Foundation (Phase 2B Stage 1)', () => {
  describe('isEligibleServerRunner', () => {
    it('returns true for fully approved and active runner', () => {
      const runner = {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
      };
      expect(isEligibleServerRunner(runner)).toBe(true);
    });

    it('returns false when any verification or approval is missing/pending', () => {
      const base = {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
      };

      expect(isEligibleServerRunner({ ...base, accountStatus: 'pending' })).toBe(false);
      expect(isEligibleServerRunner({ ...base, contactVerificationStatus: 'pending' })).toBe(false);
      expect(isEligibleServerRunner({ ...base, identityVerificationStatus: 'in_review' })).toBe(false);
      expect(isEligibleServerRunner({ ...base, operationalApprovalStatus: 'rejected' })).toBe(false);
      expect(isEligibleServerRunner({ ...base, role: 'customer' })).toBe(false);
      expect(isEligibleServerRunner(null)).toBe(false);
    });
  });

  describe('isAuthorizedOpsAdmin', () => {
    it('returns true for active super_admin, admin, and operations_admin', () => {
      for (const role of ['super_admin', 'admin', 'operations_admin']) {
        expect(isAuthorizedOpsAdmin({ role, accountStatus: 'active' })).toBe(true);
      }
    });

    it('returns false for financial_admin, customers, runners, or suspended admins', () => {
      expect(isAuthorizedOpsAdmin({ role: 'financial_admin', accountStatus: 'active' })).toBe(false);
      expect(isAuthorizedOpsAdmin({ role: 'customer', accountStatus: 'active' })).toBe(false);
      expect(isAuthorizedOpsAdmin({ role: 'runner', accountStatus: 'active' })).toBe(false);
      expect(isAuthorizedOpsAdmin({ role: 'operations_admin', accountStatus: 'suspended' })).toBe(false);
      expect(isAuthorizedOpsAdmin(null)).toBe(false);
    });
  });

  describe('getRunnerReleasePayload', () => {
    const taskId = 'task_abc_123';

    it('clears activeTaskId and restores availability to available when eligible and busy', () => {
      const runner = {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        availability: 'busy',
        activeTaskId: taskId,
      };

      const payload = getRunnerReleasePayload(runner, taskId);
      expect(payload).toEqual({
        activeTaskId: null,
        availability: 'available',
      });
    });

    it('clears activeTaskId but preserves offline or non-busy availability', () => {
      const offlineRunner = {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        availability: 'offline',
        activeTaskId: taskId,
      };

      const payload = getRunnerReleasePayload(offlineRunner, taskId);
      expect(payload).toEqual({
        activeTaskId: null,
      });
      expect(payload).not.toHaveProperty('availability');
    });

    it('returns null when activeTaskId does not match the task being released (prevents cross-task release)', () => {
      const runner = {
        role: 'runner',
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        identityVerificationStatus: 'approved',
        operationalApprovalStatus: 'approved',
        availability: 'busy',
        activeTaskId: 'different_task_999',
      };

      const payload = getRunnerReleasePayload(runner, taskId);
      expect(payload).toBeNull();
    });
  });

  describe('isValidTaskTransition', () => {
    it('allows valid TUMA task state transitions', () => {
      expect(isValidTaskTransition('request_received', 'runner_assigned')).toBe(true);
      expect(isValidTaskTransition('runner_assigned', 'heading_to_pickup')).toBe(true);
      expect(isValidTaskTransition('heading_to_pickup', 'in_progress')).toBe(true);
      expect(isValidTaskTransition('in_progress', 'ready_for_handover')).toBe(true);
      expect(isValidTaskTransition('ready_for_handover', 'completed')).toBe(true);
      expect(isValidTaskTransition('runner_assigned', 'cancelled')).toBe(true);
    });

    it('disallows invalid or regressive task state transitions', () => {
      expect(isValidTaskTransition('request_received', 'completed')).toBe(false);
      expect(isValidTaskTransition('completed', 'runner_assigned')).toBe(false);
      expect(isValidTaskTransition('cancelled', 'in_progress')).toBe(false);
      expect(isValidTaskTransition('ready_for_handover', 'heading_to_pickup')).toBe(false);
    });
  });
});
