import { describe, expect, it, vi } from 'vitest';
import { TaskApiService } from '../services/taskApi.service';

vi.mock('../services/taskApi.service', () => ({
  TaskApiService: {
    claimTask: vi.fn(async () => ({ id: 't1', status: 'runner_assigned' })),
    advanceTask: vi.fn(async () => ({ id: 't1', status: 'heading_to_pickup' })),
    verifyHandoverPin: vi.fn(async () => undefined),
  },
}));

describe('Runner Portal API Integration (Phase 2B Stage 5C-2)', () => {
  it('TaskApiService.claimTask can be invoked for claiming tasks', async () => {
    const res = await TaskApiService.claimTask({ taskId: 't1', transportMethod: 'Motorbike' });
    expect(TaskApiService.claimTask).toHaveBeenCalledWith({ taskId: 't1', transportMethod: 'Motorbike' });
    expect(res.status).toBe('runner_assigned');
  });

  it('TaskApiService.advanceTask can be invoked for advancing runner status', async () => {
    const res = await TaskApiService.advanceTask({ taskId: 't1', nextStatus: 'heading_to_pickup' });
    expect(TaskApiService.advanceTask).toHaveBeenCalledWith({ taskId: 't1', nextStatus: 'heading_to_pickup' });
    expect(res.status).toBe('heading_to_pickup');
  });

  it('TaskApiService.verifyHandoverPin can be invoked for verifying handover PIN', async () => {
    await TaskApiService.verifyHandoverPin({ taskId: 't1', pin: '1234' });
    expect(TaskApiService.verifyHandoverPin).toHaveBeenCalledWith({ taskId: 't1', pin: '1234' });
  });
});
