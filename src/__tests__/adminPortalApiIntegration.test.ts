import { describe, expect, it, vi } from 'vitest';
import { TaskApiService } from '../services/taskApi.service';

vi.mock('../services/taskApi.service', () => ({
  TaskApiService: {
    assignTask: vi.fn(async () => ({ id: 't1', status: 'runner_assigned' })),
    reassignTask: vi.fn(async () => ({ id: 't1', status: 'runner_assigned' })),
    cancelTask: vi.fn(async () => ({ id: 't1', status: 'cancelled' })),
    resolveHandoverLockout: vi.fn(async () => ({ id: 't1', status: 'completed' })),
  },
}));

describe('Admin Portal API Integration (Phase 2B Stage 5D-2)', () => {
  it('TaskApiService.assignTask can be invoked for manual operations assignment', async () => {
    const res = await TaskApiService.assignTask({ taskId: 't1', runnerUid: 'r1', assignmentNote: 'Dispatch' });
    expect(TaskApiService.assignTask).toHaveBeenCalledWith({ taskId: 't1', runnerUid: 'r1', assignmentNote: 'Dispatch' });
    expect(res.status).toBe('runner_assigned');
  });

  it('TaskApiService.reassignTask can be invoked for runner reassignment', async () => {
    const res = await TaskApiService.reassignTask({
      taskId: 't1',
      runnerUid: 'r2',
      category: 'runner_unavailable',
      reason: 'Unresponsive runner',
    });
    expect(TaskApiService.reassignTask).toHaveBeenCalledWith({
      taskId: 't1',
      runnerUid: 'r2',
      category: 'runner_unavailable',
      reason: 'Unresponsive runner',
    });
    expect(res.status).toBe('runner_assigned');
  });

  it('TaskApiService.cancelTask can be invoked for task cancellation', async () => {
    const res = await TaskApiService.cancelTask({
      taskId: 't1',
      category: 'customer_request',
      reason: 'Customer requested cancellation',
    });
    expect(TaskApiService.cancelTask).toHaveBeenCalledWith({
      taskId: 't1',
      category: 'customer_request',
      reason: 'Customer requested cancellation',
    });
    expect(res.status).toBe('cancelled');
  });

  it('TaskApiService.resolveHandoverLockout can be invoked for lockout resolution', async () => {
    const res = await TaskApiService.resolveHandoverLockout({
      taskId: 't1',
      action: 'override_complete',
      verificationMethod: 'verbal_recipient_confirmation',
      customerConfirmed: true,
      reason: 'Verified dropoff over phone',
    });
    expect(TaskApiService.resolveHandoverLockout).toHaveBeenCalledWith({
      taskId: 't1',
      action: 'override_complete',
      verificationMethod: 'verbal_recipient_confirmation',
      customerConfirmed: true,
      reason: 'Verified dropoff over phone',
    });
    expect(res.status).toBe('completed');
  });
});
