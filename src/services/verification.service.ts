import { auth } from '../lib/firebase';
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

export interface RunnerApplicationsPage {
  applications: OpsRunnerApplication[];
  /** Document id to resume after for the next page; null on the final page. */
  nextCursor: string | null;
}

/**
 * Error codes /api/didit-session can return. Each maps to a distinct action the
 * runner must take, so the UI must not collapse them into one message.
 */
export type DiditSessionErrorCode =
  | 'application_required'
  | 'consent_required'
  | 'email_not_verified'
  | 'permission_denied'
  | 'service_unavailable'
  | 'Unauthorized'
  | 'session_create_failed'
  | 'invalid_didit_response'
  | 'session_create_error'
  | 'UNKNOWN';

const DIDIT_ERROR_MESSAGES: Record<DiditSessionErrorCode, string> = {
  application_required:
    'Submit your runner application before starting identity verification.',
  consent_required:
    'Please accept the identity-verification consent before continuing.',
  email_not_verified:
    'Verify your email address before starting identity verification. Check your inbox for the verification link.',
  permission_denied:
    'Identity verification is only available to Runner accounts. Sign in with your runner account to continue.',
  service_unavailable:
    'Identity verification is temporarily unavailable. Please try again shortly.',
  Unauthorized: 'Your session has expired. Please sign in again.',
  session_create_failed:
    'The identity provider could not start a verification session. Please try again.',
  invalid_didit_response:
    'The identity provider returned an incomplete response. Please try again.',
  session_create_error:
    'Identity verification could not be started right now. Please try again.',
  UNKNOWN: 'Could not start verification session.',
};

export class VerificationServiceError extends Error {
  public readonly code: DiditSessionErrorCode;
  public readonly status: number;

  constructor(code: DiditSessionErrorCode, message: string, status: number) {
    super(message);
    this.name = 'VerificationServiceError';
    this.code = code;
    this.status = status;
  }

  /** True when the failure is the runner's to fix, not a transient outage. */
  public get isActionable(): boolean {
    return (
      this.code === 'application_required' ||
      this.code === 'consent_required' ||
      this.code === 'email_not_verified' ||
      this.code === 'permission_denied' ||
      this.code === 'Unauthorized'
    );
  }
}

/**
 * Authenticated JSON request against the Netlify API. These flows used
 * Firebase callables until the Netlify-only migration; the endpoints are
 * ports of the same logic (see netlify/functions/runner-applications.mjs).
 */
async function authedJsonRequest<T>(path: string, init: RequestInit): Promise<T> {
  const currentUser = auth.currentUser;
  const token = currentUser ? await currentUser.getIdToken() : '';
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.message === 'string' && data.message ? data.message : 'Request failed. Please try again.');
  }
  return data as T;
}

export class VerificationService {
  public static async submitRunnerApplication(
    data: RunnerApplicationSubmission
  ): Promise<RunnerApplicationResponse> {
    return authedJsonRequest<RunnerApplicationResponse>('/api/runner-applications', {
      method: 'POST',
      body: JSON.stringify({ operation: 'submit', application: data }),
    });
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

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) {
      const rawCode = typeof data.error === 'string' ? data.error : '';
      const code: DiditSessionErrorCode =
        rawCode in DIDIT_ERROR_MESSAGES ? (rawCode as DiditSessionErrorCode) : 'UNKNOWN';
      // Prefer the server's message (it is specific and already user-facing);
      // fall back to our own so a code we know about is never shown as generic.
      const message =
        typeof data.message === 'string' && data.message.trim()
          ? data.message
          : DIDIT_ERROR_MESSAGES[code];
      throw new VerificationServiceError(code, message, res.status);
    }

    return {
      sessionId: data.sessionId || data.session_id,
      url: data.url,
      providerStatus: data.providerStatus || 'Not Started',
      expiresAt: data.expiresAt || new Date(Date.now() + 86400000).toISOString(),
    };
  }

  public static async getRunnerVerificationStatus(): Promise<RunnerVerificationStatus> {
    return authedJsonRequest<RunnerVerificationStatus>('/api/get-runner-verification-status', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  /**
   * Fetch one page of runner applications. `nextCursor` is the document id
   * to pass back as `cursor` for the next page, or null on the final page.
   * The server default page size is 50 (max 200); omitting `limit` uses it.
   */
  public static async listRunnerApplicationsPage(
    options: { cursor?: string | null; limit?: number } = {}
  ): Promise<RunnerApplicationsPage> {
    const params = new URLSearchParams();
    if (options.limit !== undefined) {
      params.set('limit', String(options.limit));
    }
    const cursor = typeof options.cursor === 'string' ? options.cursor.trim() : '';
    if (cursor) {
      params.set('startAfterId', cursor);
    }
    const queryString = params.toString();
    const data = await authedJsonRequest<{ applications: OpsRunnerApplication[]; nextCursor?: string | null }>(
      `/api/runner-applications${queryString ? `?${queryString}` : ''}`,
      { method: 'GET' }
    );
    if (!Array.isArray(data.applications)) {
      throw new Error('TUMA returned an invalid runner application list.');
    }
    const nextCursor = typeof data.nextCursor === 'string' && data.nextCursor.trim()
      ? data.nextCursor
      : null;
    return { applications: data.applications, nextCursor };
  }

  /**
   * Fetch every page and return the complete list, de-duplicated by runner
   * UID. Throws rather than looping forever if the server ever repeats a
   * cursor. Callers that render incrementally should prefer
   * listRunnerApplicationsPage (that is what the admin UI does).
   */
  public static async listRunnerApplications(): Promise<OpsRunnerApplication[]> {
    const applications: OpsRunnerApplication[] = [];
    const seen = new Set<string>();
    let cursor: string | null = null;

    do {
      const page = await VerificationService.listRunnerApplicationsPage({ cursor });
      for (const application of page.applications) {
        const key = application.runnerUid || application.id;
        if (key) {
          if (seen.has(key)) continue;
          seen.add(key);
        }
        applications.push(application);
      }
      if (page.nextCursor !== null && page.nextCursor === cursor) {
        throw new Error('TUMA returned an invalid runner application pagination cursor.');
      }
      cursor = page.nextCursor;
    } while (cursor !== null);

    return applications;
  }

  public static async reviewRunnerApplication(
    runnerUid: string,
    action: RunnerApplicationReviewAction
  ): Promise<void> {
    await authedJsonRequest<{ runnerUid: string; status: RunnerApplicationReviewAction }>(
      '/api/runner-application-review',
      {
        method: 'POST',
        body: JSON.stringify({ runnerUid, action }),
      }
    );
  }
}
