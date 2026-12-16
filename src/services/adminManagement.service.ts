import { auth } from '../lib/firebase';
import { AuthService } from './auth.service';
import type { OpsAdminRole } from '../lib/opsAuthorization';
import type { AccountStatus } from '../types';

export interface AdminAccountRecord {
  uid: string;
  fullName: string;
  email: string;
  role: OpsAdminRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  cityHub?: string;
  updatedAt?: string | null;
  createdAt?: string | null;
}

export interface AdminAuditLogRecord {
  id: string;
  action: string;
  actorUid: string;
  actorEmail: string;
  targetUid: string;
  targetEmail: string;
  previousRole: string | null;
  newRole: string | null;
  previousStatus: string | null;
  newStatus: string | null;
  createdAt?: string | null;
}

export interface ListAdminAccountsResponse {
  admins: AdminAccountRecord[];
  auditLogs: AdminAuditLogRecord[];
}

export interface AssignAdminRoleResult {
  success: boolean;
  targetUid: string;
  email: string;
  fullName: string;
  role: OpsAdminRole;
  accountStatus: AccountStatus;
  previousRole: string | null;
  auditId: string;
  passwordResetInitiated: boolean;
  passwordResetError?: string;
}

export interface UpdateAdminStatusResult {
  success: boolean;
  targetUid: string;
  email: string;
  role: OpsAdminRole;
  accountStatus: AccountStatus;
  previousStatus: string;
  auditId: string;
  passwordResetInitiated?: boolean;
  passwordResetError?: string;
}

// Netlify-only: admin management goes straight to /api/admin-management.
// (Previously a Firebase callable was primary with Netlify fallback on
// not-found/unavailable/internal — that could double-execute non-idempotent
// POSTs if the callable committed and then errored.)
async function getVerifiedIdToken(): Promise<string> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid.startsWith('demo-')) {
    throw new Error('A verified Firebase administrator session is required.');
  }
  return currentUser.getIdToken();
}

async function callNetlifyAdminApi<T>(
  method: 'GET' | 'POST' | 'PATCH',
  body?: Record<string, unknown>
): Promise<T> {
  const token = await getVerifiedIdToken();
  const res = await fetch('/api/admin-management', {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const rawText = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    throw new Error(`Administrator management endpoint returned an invalid response (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    throw new Error(
      typeof data.message === 'string' && data.message
        ? data.message
        : `Administrator management request failed (HTTP ${res.status}).`
    );
  }

  return data as unknown as T;
}

async function tryInitiateFirebasePasswordReset(
  email: string
): Promise<{ initiated: boolean; error?: string }> {
  if (!email) {
    return { initiated: false, error: 'Target account has no email address.' };
  }
  try {
    await AuthService.requestPasswordReset(email);
    return { initiated: true };
  } catch (err: unknown) {
    const code = typeof err === 'object' && err !== null ? String((err as { code?: unknown }).code || '') : '';
    const message =
      code === 'auth/operation-not-allowed'
        ? 'Firebase Email/Password sign-in or password reset dispatch is not enabled in Firebase Console.'
        : err instanceof Error
          ? err.message
          : 'Could not initiate Firebase password reset email.';
    return { initiated: false, error: message };
  }
}

export class AdminManagementService {
  public static async listAdmins(): Promise<ListAdminAccountsResponse> {
    await getVerifiedIdToken();
    return callNetlifyAdminApi<ListAdminAccountsResponse>('GET');
  }

  public static async assignAdminRole(
    email: string,
    role: OpsAdminRole,
    options: { sendPasswordReset?: boolean } = { sendPasswordReset: true }
  ): Promise<AssignAdminRoleResult> {
    await getVerifiedIdToken();
    const normalizedEmail = email.trim().toLowerCase();

    const serverResult = await callNetlifyAdminApi<
      Omit<AssignAdminRoleResult, 'passwordResetInitiated' | 'passwordResetError'>
    >('POST', { email: normalizedEmail, role });

    if (!options.sendPasswordReset) {
      return {
        ...serverResult,
        passwordResetInitiated: false,
      };
    }

    const resetOutcome = await tryInitiateFirebasePasswordReset(serverResult.email || normalizedEmail);
    return {
      ...serverResult,
      passwordResetInitiated: resetOutcome.initiated,
      ...(resetOutcome.error ? { passwordResetError: resetOutcome.error } : {}),
    };
  }

  public static async updateAdminStatus(
    targetUid: string,
    accountStatus: 'active' | 'disabled',
    options: { sendPasswordResetOnReactivate?: boolean } = {}
  ): Promise<UpdateAdminStatusResult> {
    await getVerifiedIdToken();

    const serverResult = await callNetlifyAdminApi<
      Omit<UpdateAdminStatusResult, 'passwordResetInitiated' | 'passwordResetError'>
    >('PATCH', { targetUid, accountStatus });

    if (accountStatus === 'active' && options.sendPasswordResetOnReactivate && serverResult.email) {
      const resetOutcome = await tryInitiateFirebasePasswordReset(serverResult.email);
      return {
        ...serverResult,
        passwordResetInitiated: resetOutcome.initiated,
        ...(resetOutcome.error ? { passwordResetError: resetOutcome.error } : {}),
      };
    }

    return serverResult;
  }

  public static async sendAdminPasswordReset(
    email: string
  ): Promise<{ initiated: boolean; error?: string }> {
    await getVerifiedIdToken();
    return tryInitiateFirebasePasswordReset(email.trim().toLowerCase());
  }
}
