import { MalawiCity, CustomerPaymentPreference, CustomerTrackingTask } from '../types';
import { CustomerTrackingRegistry } from './demoTrackingTasks';

export interface CustomerDemoProfile {
  firstName: string;
  cityHub: MalawiCity;
  preferredArea: string;
  preferredPayment: CustomerPaymentPreference;
  language: 'English' | 'Chichewa';
  lastSaved?: string;
}

export interface RunnerDemoProfile {
  firstName: string;
  publicDisplayName?: string;
  publicBio?: string;
  avatarUrl?: string;
  language: 'English' | 'Chichewa';
  lastSaved?: string;
}

const DEFAULT_CUSTOMER_PROFILE: CustomerDemoProfile = {
  firstName: 'Thandiwe',
  cityHub: 'Lilongwe',
  preferredArea: 'Area 10 (Pacific / Woodlands)',
  preferredPayment: 'mobile_money',
  language: 'English',
};

const DEFAULT_RUNNER_PROFILE: RunnerDemoProfile = {
  firstName: 'Kondwani',
  publicDisplayName: 'Kondwani P.',
  publicBio: '',
  avatarUrl: '',
  language: 'English',
};

const CUSTOMER_STORAGE_KEY = 'tuma_demo_customer_profile_v1';
const RUNNER_STORAGE_KEY = 'tuma_demo_runner_profile_v1';
const FEEDBACK_COUNT_KEY = 'tuma_demo_feedback_count_v1';

type AccountListener = () => void;
const listeners: Set<AccountListener> = new Set();

function notifyListeners() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tuma_account_profile_updated'));
  }
}

export class AccountRegistry {
  public static getCustomerProfile(): CustomerDemoProfile {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const stored = sessionStorage.getItem(CUSTOMER_STORAGE_KEY);
        if (stored) {
          return { ...DEFAULT_CUSTOMER_PROFILE, ...JSON.parse(stored) };
        }
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_CUSTOMER_PROFILE };
  }

  public static saveCustomerProfile(updates: Partial<CustomerDemoProfile>): CustomerDemoProfile {
    const current = this.getCustomerProfile();
    const updated: CustomerDemoProfile = {
      ...current,
      ...updates,
      lastSaved: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        sessionStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(updated));
      }
    } catch {
      // ignore
    }

    notifyListeners();
    return updated;
  }

  public static getRunnerProfile(): RunnerDemoProfile {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const stored = sessionStorage.getItem(RUNNER_STORAGE_KEY);
        if (stored) {
          return { ...DEFAULT_RUNNER_PROFILE, ...JSON.parse(stored) };
        }
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_RUNNER_PROFILE };
  }

  public static saveRunnerProfile(updates: Partial<RunnerDemoProfile>): RunnerDemoProfile {
    const current = this.getRunnerProfile();
    const updated: RunnerDemoProfile = {
      ...current,
      ...updates,
      lastSaved: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        sessionStorage.setItem(RUNNER_STORAGE_KEY, JSON.stringify(updated));
      }
    } catch {
      // ignore
    }

    notifyListeners();
    return updated;
  }

  public static getFeedbackCount(): number {
    let sessionCount = 0;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const stored = sessionStorage.getItem(FEEDBACK_COUNT_KEY);
        if (stored) {
          sessionCount = parseInt(stored, 10) || 0;
        }
      }
    } catch {
      // ignore
    }

    // Also count feedback from tracking tasks
    const tasks: CustomerTrackingTask[] = CustomerTrackingRegistry.getAllTasks();
    const taskFeedbackCount = tasks.filter((t: CustomerTrackingTask) => t.feedbackSubmitted).length;

    return Math.max(sessionCount, taskFeedbackCount, 1); // at least 1 demo feedback recorded
  }

  public static recordFeedbackSubmission(): void {
    const current = this.getFeedbackCount();
    const next = current + 1;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        sessionStorage.setItem(FEEDBACK_COUNT_KEY, next.toString());
      }
    } catch {
      // ignore
    }
    notifyListeners();
  }

  public static subscribe(listener: AccountListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }
}
