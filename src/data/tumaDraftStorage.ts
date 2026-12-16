import {
  CustomerRequestDraft,
  MalawiCity,
  RunnerAvailabilityOption,
  RunnerLanguageOption,
  RunnerTaskNoteDraft,
  RunnerTransportOption,
} from '../types';
import type { TaskCreationInput } from '../types/task';
import { isDemoModeAllowed } from '../lib/workspaceAccess';

export interface CustomerSubmissionIntent {
  customerUid: string;
  idempotencyKey: string;
  snapshot: string;
  creationInput?: TaskCreationInput;
  status: 'pending' | 'uncertain';
  createdAt: string;
  updatedAt: string;
  taskId?: string;
  referenceCode?: string;
}

export interface RunnerApplicationDraft {
  step: 0 | 1 | 2 | 3 | 4;
  fullName: string;
  phone: string;
  email: string;
  city: MalawiCity;
  homeArea: string;
  preferredLanguage: RunnerLanguageOption;
  selectedTaskTypes: string[];
  transportMethod: RunnerTransportOption;
  availability: RunnerAvailabilityOption;
  experienceMotivation: string;
  confirmedAccurate: boolean;
  understandsNoGuarantee: boolean;
  identityVerificationConsent: boolean;
  savedAt: string;
}

export interface OnlineProviderApplicationDraft {
  fullName: string;
  professionalDisplayName: string;
  bio: string;
  city: MalawiCity;
  country: string;
  expertiseAreas: string;
  servicesOffered: string;
  experienceSummary: string;
  portfolioTitle: string;
  portfolioUrl: string;
  preferredLanguage: 'English' | 'Chichewa' | 'Both';
  availability: string;
  contactEmail: string;
  contactPhone: string;
  savedAt: string;
}

const CUSTOMER_DRAFT_KEY = 'tuma_customer_request_draft_v1';
const CUSTOMER_SUBMISSION_INTENT_KEY = 'tuma_customer_submission_intent_v1';
const RUNNER_APP_DRAFT_KEY = 'tuma_runner_application_draft_v1';
const ONLINE_PROVIDER_DRAFT_KEY = 'tuma_online_provider_draft_v1';
const RUNNER_DRAFT_PREFIX = 'tuma_runner_task_draft_';
const RUNNER_CLARIF_DRAFT_PREFIX = 'tuma_runner_clarif_draft_';
const CUSTOMER_CLARIF_DRAFT_PREFIX = 'tuma_customer_clarif_draft_';
const OFFLINE_SIMULATION_KEY = 'tuma_demo_offline_simulated';

export const TumaDraftStorage = {
  // Runner Application Draft
  saveRunnerApplicationDraft(draftData: Omit<RunnerApplicationDraft, 'savedAt'>): RunnerApplicationDraft {
    const draft: RunnerApplicationDraft = {
      ...draftData,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(RUNNER_APP_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Storage error safeguard
    }
    return draft;
  },

  getRunnerApplicationDraft(): RunnerApplicationDraft | null {
    try {
      const raw = localStorage.getItem(RUNNER_APP_DRAFT_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as RunnerApplicationDraft;
    } catch {
      return null;
    }
  },

  clearRunnerApplicationDraft(): void {
    try {
      localStorage.removeItem(RUNNER_APP_DRAFT_KEY);
    } catch {
      // ignore
    }
  },

  // Online Provider Application Draft
  saveOnlineProviderDraft(draftData: Omit<OnlineProviderApplicationDraft, 'savedAt'>): OnlineProviderApplicationDraft {
    const draft: OnlineProviderApplicationDraft = {
      ...draftData,
      savedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(ONLINE_PROVIDER_DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Storage error safeguard
    }
    return draft;
  },

  getOnlineProviderDraft(): OnlineProviderApplicationDraft | null {
    try {
      const raw = localStorage.getItem(ONLINE_PROVIDER_DRAFT_KEY);
      if (!raw) return null;
      return JSON.parse(raw) as OnlineProviderApplicationDraft;
    } catch {
      return null;
    }
  },

  clearOnlineProviderDraft(): void {
    try {
      localStorage.removeItem(ONLINE_PROVIDER_DRAFT_KEY);
    } catch {
      // ignore
    }
  },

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

  saveCustomerSubmissionIntent(intent: {
    customerUid: string;
    idempotencyKey: string;
    snapshot: string;
    creationInput?: TaskCreationInput;
    status: 'pending' | 'uncertain';
    taskId?: string;
    referenceCode?: string;
  }): CustomerSubmissionIntent {
    const nowIso = new Date().toISOString();
    let map: Record<string, CustomerSubmissionIntent> = {};
    try {
      const raw = localStorage.getItem(CUSTOMER_SUBMISSION_INTENT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          map = parsed as Record<string, CustomerSubmissionIntent>;
        }
      }
    } catch {
      map = {};
    }

    const existing = map[intent.customerUid];
    const saved: CustomerSubmissionIntent = {
      customerUid: intent.customerUid,
      idempotencyKey: intent.idempotencyKey,
      snapshot: intent.snapshot,
      ...(intent.creationInput ? { creationInput: intent.creationInput } : existing?.creationInput ? { creationInput: existing.creationInput } : {}),
      status: intent.status,
      createdAt: existing?.idempotencyKey === intent.idempotencyKey && existing?.createdAt ? existing.createdAt : nowIso,
      updatedAt: nowIso,
      ...(intent.taskId ? { taskId: intent.taskId } : {}),
      ...(intent.referenceCode ? { referenceCode: intent.referenceCode } : {}),
    };
    map[intent.customerUid] = saved;
    try {
      localStorage.setItem(CUSTOMER_SUBMISSION_INTENT_KEY, JSON.stringify(map));
      window.dispatchEvent(new CustomEvent('tuma_submission_intent_updated', { detail: { customerUid: intent.customerUid } }));
      window.dispatchEvent(new CustomEvent('tuma_draft_updated'));
    } catch {
      // Storage error safeguard
    }
    return saved;
  },

  getCustomerSubmissionIntent(customerUid?: string): CustomerSubmissionIntent | null {
    if (!customerUid) return null;
    try {
      const raw = localStorage.getItem(CUSTOMER_SUBMISSION_INTENT_KEY);
      if (!raw) return null;
      const map = JSON.parse(raw) as Record<string, CustomerSubmissionIntent>;
      const intent = map?.[customerUid];
      if (!intent || intent.customerUid !== customerUid) return null;
      return intent;
    } catch {
      return null;
    }
  },

  clearCustomerSubmissionIntent(customerUid: string): void {
    if (!customerUid) return;
    try {
      const raw = localStorage.getItem(CUSTOMER_SUBMISSION_INTENT_KEY);
      if (!raw) return;
      const map = JSON.parse(raw) as Record<string, CustomerSubmissionIntent>;
      if (map && typeof map === 'object' && customerUid in map) {
        delete map[customerUid];
        if (Object.keys(map).length === 0) {
          localStorage.removeItem(CUSTOMER_SUBMISSION_INTENT_KEY);
        } else {
          localStorage.setItem(CUSTOMER_SUBMISSION_INTENT_KEY, JSON.stringify(map));
        }
        window.dispatchEvent(new CustomEvent('tuma_submission_intent_updated', { detail: { customerUid } }));
        window.dispatchEvent(new CustomEvent('tuma_draft_updated'));
      }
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

  // Offline Simulation (Dev / Test only)
  isSimulatedOffline(): boolean {
    if (!isDemoModeAllowed()) return false;
    try {
      return localStorage.getItem(OFFLINE_SIMULATION_KEY) === 'true';
    } catch {
      return false;
    }
  },

  setSimulatedOffline(simulated: boolean): void {
    if (!isDemoModeAllowed()) return;
    try {
      localStorage.setItem(OFFLINE_SIMULATION_KEY, simulated ? 'true' : 'false');
      window.dispatchEvent(new CustomEvent('tuma_connection_state_changed', { detail: { simulated } }));
    } catch {
      // ignore
    }
  },
};
