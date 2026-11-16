import { CustomerRequestDraft, RunnerTaskNoteDraft } from '../types';

const CUSTOMER_DRAFT_KEY = 'tuma_customer_request_draft_v1';
const RUNNER_DRAFT_PREFIX = 'tuma_runner_task_draft_';
const RUNNER_CLARIF_DRAFT_PREFIX = 'tuma_runner_clarif_draft_';
const CUSTOMER_CLARIF_DRAFT_PREFIX = 'tuma_customer_clarif_draft_';
const OFFLINE_SIMULATION_KEY = 'tuma_demo_offline_simulated';

export const TumaDraftStorage = {
  // Customer Request Draft
  saveCustomerDraft(draftData: Omit<CustomerRequestDraft, 'savedAt' | 'isDraft'>): CustomerRequestDraft {
    const draft: CustomerRequestDraft = {
      ...draftData,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isDraft: true,
    };
    try {
      localStorage.setItem(CUSTOMER_DRAFT_KEY, JSON.stringify(draft));
      window.dispatchEvent(new CustomEvent('tuma_draft_updated'));
    } catch {
      // Storage error safeguard
    }
    return draft;
  },

  getCustomerDraft(): CustomerRequestDraft | null {
    try {
      const raw = localStorage.getItem(CUSTOMER_DRAFT_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as CustomerRequestDraft;
    } catch {
      return null;
    }
  },

  clearCustomerDraft(): void {
    try {
      localStorage.removeItem(CUSTOMER_DRAFT_KEY);
      window.dispatchEvent(new CustomEvent('tuma_draft_updated'));
    } catch {
      // ignore
    }
  },

  // Runner Task Draft
  saveRunnerDraft(draftData: Omit<RunnerTaskNoteDraft, 'savedAt' | 'isDraft'>): RunnerTaskNoteDraft {
    const draft: RunnerTaskNoteDraft = {
      ...draftData,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isDraft: true,
    };
    try {
      localStorage.setItem(`${RUNNER_DRAFT_PREFIX}${draftData.taskId}`, JSON.stringify(draft));
      window.dispatchEvent(new CustomEvent('tuma_runner_draft_updated', { detail: { taskId: draftData.taskId } }));
    } catch {
      // ignore
    }
    return draft;
  },

  getRunnerDraft(taskId: string): RunnerTaskNoteDraft | null {
    try {
      const raw = localStorage.getItem(`${RUNNER_DRAFT_PREFIX}${taskId}`);
      if (!raw) return null;
      return JSON.parse(raw) as RunnerTaskNoteDraft;
    } catch {
      return null;
    }
  },

  clearRunnerDraft(taskId: string): void {
    try {
      localStorage.removeItem(`${RUNNER_DRAFT_PREFIX}${taskId}`);
      window.dispatchEvent(new CustomEvent('tuma_runner_draft_updated', { detail: { taskId } }));
    } catch {
      // ignore
    }
  },

  // Runner Clarification Draft (Step 12C)
  saveRunnerClarificationDraft(taskId: string, draftData: { category: string; runnerNote: string }): { category: string; runnerNote: string; savedAt: string } {
    const draft = {
      ...draftData,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    try {
      localStorage.setItem(`${RUNNER_CLARIF_DRAFT_PREFIX}${taskId}`, JSON.stringify(draft));
      window.dispatchEvent(new CustomEvent('tuma_clarif_draft_updated', { detail: { taskId, type: 'runner' } }));
    } catch {
      // ignore
    }
    return draft;
  },

  getRunnerClarificationDraft(taskId: string): { category: string; runnerNote: string; savedAt: string } | null {
    try {
      const raw = localStorage.getItem(`${RUNNER_CLARIF_DRAFT_PREFIX}${taskId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  clearRunnerClarificationDraft(taskId: string): void {
    try {
      localStorage.removeItem(`${RUNNER_CLARIF_DRAFT_PREFIX}${taskId}`);
      window.dispatchEvent(new CustomEvent('tuma_clarif_draft_updated', { detail: { taskId, type: 'runner' } }));
    } catch {
      // ignore
    }
  },

  // Customer Clarification Response Draft (Step 12C)
  saveCustomerClarificationDraft(taskId: string, draftData: { responseText: string; responseChoice?: string }): { responseText: string; responseChoice?: string; savedAt: string } {
    const draft = {
      ...draftData,
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    try {
      localStorage.setItem(`${CUSTOMER_CLARIF_DRAFT_PREFIX}${taskId}`, JSON.stringify(draft));
      window.dispatchEvent(new CustomEvent('tuma_clarif_draft_updated', { detail: { taskId, type: 'customer' } }));
    } catch {
      // ignore
    }
    return draft;
  },

  getCustomerClarificationDraft(taskId: string): { responseText: string; responseChoice?: string; savedAt: string } | null {
    try {
      const raw = localStorage.getItem(`${CUSTOMER_CLARIF_DRAFT_PREFIX}${taskId}`);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  clearCustomerClarificationDraft(taskId: string): void {
    try {
      localStorage.removeItem(`${CUSTOMER_CLARIF_DRAFT_PREFIX}${taskId}`);
      window.dispatchEvent(new CustomEvent('tuma_clarif_draft_updated', { detail: { taskId, type: 'customer' } }));
    } catch {
      // ignore
    }
  },

  // Offline Simulation for Demo/Testing
  isSimulatedOffline(): boolean {
    try {
      return localStorage.getItem(OFFLINE_SIMULATION_KEY) === 'true';
    } catch {
      return false;
    }
  },

  setSimulatedOffline(simulated: boolean): void {
    try {
      localStorage.setItem(OFFLINE_SIMULATION_KEY, simulated ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('tuma_connection_state_changed', { detail: { simulated } }));
    } catch {
      // ignore
    }
  },
};
