/**
 * TUMA Frontend Task API Service (Phase 2B Stage 5B)
 * Provides type-safe, server-authoritative API calls to Netlify Functions for task lifecycle operations.
 */
import { auth } from '../lib/firebase';
import { TumaTask } from '../types';

export class TaskApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'TaskApiError';
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new TaskApiError(401, 'UNAUTHENTICATED', 'Please sign in to perform this task operation.');
  }

  let token = '';
  try {
    token = await currentUser.getIdToken();
  } catch {
    throw new TaskApiError(401, 'UNAUTHENTICATED', 'Could not obtain valid authentication token.');
  }

  if (!token) {
    throw new TaskApiError(401, 'UNAUTHENTICATED', 'Authentication token is empty.');
  }

  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

async function handleApiResponse<T>(response: Response): Promise<T> {
  let data: any = {};
  const text = await response.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    if (!response.ok) {
      throw new TaskApiError(
        response.status,
        'INVALID_RESPONSE',
        `Server returned error status ${response.status}.`
      );
    }
    data = { success: true };
  }

  if (!response.ok || data.success === false) {
    const status = response.ok ? 400 : response.status;
    const code = data.error || 'API_ERROR';
    const message = data.message || `Request failed with status ${response.status}.`;
    throw new TaskApiError(status, code, message);
  }

  return data as T;
}

export interface ClaimTaskInput {
  taskId: string;
  transportMethod?: string;
}

export interface AssignTaskInput {
  taskId: string;
  runnerUid: string;
  assignmentNote?: string;
}

export interface ReassignTaskInput {
  taskId: string;
  runnerUid: string;
  category: string;
  reason: string;
  note?: string;
}

export interface CancelTaskInput {
  taskId: string;
  category: string;
  reason: string;
  note?: string;
}

export interface AdvanceTaskInput {
  taskId: string;
  nextStatus: 'heading_to_pickup' | 'in_progress' | 'ready_for_handover';
}

export interface VerifyHandoverPinInput {
  taskId: string;
  pin: string;
}

export interface ResolveHandoverLockoutInput {
  taskId: string;
  action: 'override_complete' | 'reset_attempts';
  verificationMethod?: 'verbal_recipient_confirmation' | 'physical_dropoff_verified' | 'emergency_customer_bypass';
  customerConfirmed?: boolean;
  reason: string;
}

export interface TaskApiResponse {
  success: boolean;
  message?: string;
  task?: TumaTask;
  error?: string;
}

export class TaskApiService {
  public static async claimTask(input: ClaimTaskInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-claim', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }

  public static async assignTask(input: AssignTaskInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-assign', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }

  public static async reassignTask(input: ReassignTaskInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-reassign', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }

  public static async cancelTask(input: CancelTaskInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-cancel', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }

  public static async advanceTask(input: AdvanceTaskInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-advance', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }

  public static async verifyHandoverPin(input: VerifyHandoverPinInput): Promise<void> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-handover-verify', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    await handleApiResponse<TaskApiResponse>(res);
  }

  public static async resolveHandoverLockout(input: ResolveHandoverLockoutInput): Promise<TumaTask> {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/tasks-lockout-resolve', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const result = await handleApiResponse<TaskApiResponse>(res);
    return result.task as TumaTask;
  }
}
