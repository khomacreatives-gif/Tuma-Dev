import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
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
    const submit = httpsCallable<RunnerApplicationSubmission, RunnerApplicationResponse>(
      functions,
      'submitRunnerApplication'
    );
    const response = await submit(data);
    return response.data;
  }

  public static async createDiditSession(): Promise<DiditSession> {
    const createSession = httpsCallable<void, DiditSession>(functions, 'createDiditSession');
    const response = await createSession();
    return response.data;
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
