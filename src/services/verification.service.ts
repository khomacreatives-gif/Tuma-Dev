import { httpsCallable } from 'firebase/functions';
import { functions, auth } from '../lib/firebase';
import {
  DiditSession,
  AccountStatus,
  OpsRunnerApplication,
  RunnerApplication,
  RunnerIdentityStatus,
} from '../types';

export type RunnerApplicationSubmission = Omit<RunnerApplication, 'id' | 'status' | 'submittedAt'> & {
  identityVerificationConsent: boolean;
};

interface RunnerApplicationResponse {
  applicationId: string;
  status: 'pending_review';
}

export interface RunnerVerificationStatus {
  identityStatus: RunnerIdentityStatus;
  providerStatus: string | null;
  updatedAt: string | null;
  applicationStatus: 'pending_review' | 'needs_follow_up' | 'approved' | 'declined' | null;
  accountStatus: AccountStatus;
  contactVerificationStatus: 'pending' | 'verified';
  operationalApprovalStatus: 'pending' | 'approved' | 'rejected';
}

export type RunnerApplicationReviewAction = 'approved' | 'needs_follow_up' | 'declined';

export class VerificationService {
  public static async submitRunnerApplication(
    data: RunnerApplicationSubmission
  ): Promise<RunnerApplicationResponse> {
    const currentUser = auth.currentUser;
    const token = currentUser ? await currentUser.getIdToken() : '';

    try {
      const res = await fetch('/api/submit-runner-application', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
      });

      const resData = await res.json();
      if (!res.ok) {
        throw new Error(resData.message || resData.error || 'Could not submit runner application.');
      }
      return {
        applicationId: resData.applicationId,
        status: resData.status || 'pending_review',
      };
    } catch (netErr: any) {
      try {
        const submit = httpsCallable<RunnerApplicationSubmission, RunnerApplicationResponse>(
          functions,
          'submitRunnerApplication'
        );
        const response = await submit(data);
        return response.data;
      } catch (fnErr: any) {
        const msg = fnErr?.message || netErr?.message || '';
        if (msg.includes('internal') || msg.includes('INTERNAL') || msg.includes('[0]')) {
          throw new Error('An eligible Runner account is required. Please ensure you are signed in with an approved Runner account.');
        }
        throw new Error(msg || 'Your application could not be saved. Please try again.');
      }
    }
  }

  public static async createDiditSession(): Promise<DiditSession> {
    const currentUser = auth.currentUser;
    const token = currentUser ? await currentUser.getIdToken() : '';

    const res = await fetch('/api/didit-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({}),
    });

    const data = await res.json();
    if (!res.ok || !data.url) {
      throw new Error(data.error || data.message || 'Could not start verification session.');
    }

    return {
      sessionId: data.sessionId || data.session_id,
      url: data.url,
      providerStatus: data.providerStatus || 'Not Started',
      expiresAt: data.expiresAt || new Date(Date.now() + 86400000).toISOString(),
    };
  }

  public static async getRunnerVerificationStatus(): Promise<RunnerVerificationStatus> {
    const getStatus = httpsCallable<void, RunnerVerificationStatus>(
      functions,
      'getRunnerVerificationStatus'
    );
    const response = await getStatus();
    return response.data;
  }

  public static async listRunnerApplications(): Promise<OpsRunnerApplication[]> {
    const list = httpsCallable<void, { applications: OpsRunnerApplication[] }>(
      functions,
      'listRunnerApplications'
    );
    const response = await list();
    return response.data.applications;
  }

  public static async reviewRunnerApplication(
    runnerUid: string,
    action: RunnerApplicationReviewAction
  ): Promise<void> {
    const review = httpsCallable<
      { runnerUid: string; action: RunnerApplicationReviewAction },
      { runnerUid: string; status: RunnerApplicationReviewAction }
    >(functions, 'reviewRunnerApplication');
    await review({ runnerUid, action });
  }
}
