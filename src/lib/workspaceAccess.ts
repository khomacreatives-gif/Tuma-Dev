import type { UserProfile } from '../types';
import { isActiveOpsAdminProfile } from './opsAuthorization';

export interface WorkspaceAccessInput {
  user?: { uid?: string; emailVerified?: boolean } | null;
  emailVerified?: boolean;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
  profile: UserProfile | null | undefined;
}

export type PostAuthDestination =
  | 'admin'
  | 'runner_dispatch'
  | 'runner_onboarding'
  | 'customer'
  | 'email_verification_required'
  | 'unauthorized';

export function isDemoModeAllowed(env?: { DEV?: boolean; MODE?: string }): boolean {
  const source = env ?? import.meta.env;
  return Boolean(source?.DEV || source?.MODE === 'test');
}

export function isVerifiedFirebaseSession(input: {
  user?: { uid?: string; emailVerified?: boolean } | null;
  emailVerified?: boolean;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
}): boolean {
  if (!input.isAuthenticated || input.isPrototypeSession || input.user?.uid?.startsWith('demo-')) {
    return false;
  }
  return (input.emailVerified ?? input.user?.emailVerified) === true;
}

export function isApprovedActiveRunner(profile: UserProfile | null | undefined): boolean {
  if (!profile || profile.role !== 'runner') return false;
  return (
    profile.accountStatus === 'active' &&
    profile.contactVerificationStatus === 'verified' &&
    profile.identityVerificationStatus === 'approved' &&
    profile.operationalApprovalStatus === 'approved'
  );
}

export function canAccessCustomerWorkspace({
  user,
  emailVerified,
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isVerifiedFirebaseSession({ user, emailVerified, isAuthenticated, isPrototypeSession })) {
    return false;
  }
  if (!profile || profile.role !== 'customer') return false;
  return profile.accountStatus === 'active';
}

export function canAccessRunnerWorkspace({
  user,
  emailVerified,
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isVerifiedFirebaseSession({ user, emailVerified, isAuthenticated, isPrototypeSession })) {
    return false;
  }
  if (!profile || profile.role !== 'runner') return false;
  return profile.accountStatus !== 'disabled' && profile.accountStatus !== 'suspended';
}

export function canAccessRunnerDispatchPortal({
  user,
  emailVerified,
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isVerifiedFirebaseSession({ user, emailVerified, isAuthenticated, isPrototypeSession })) {
    return false;
  }
  return isApprovedActiveRunner(profile);
}

export function resolvePostAuthDestination(
  profile: UserProfile | null | undefined,
  options?: { emailVerified?: boolean }
): PostAuthDestination {
  if (!profile) return 'unauthorized';
  if (isActiveOpsAdminProfile(profile)) return 'admin';
  const emailVerified = options?.emailVerified === true;
  if (profile.role === 'customer' && profile.accountStatus === 'active') {
    return emailVerified ? 'customer' : 'email_verification_required';
  }
  if (profile.role === 'runner') {
    if (profile.accountStatus === 'disabled' || profile.accountStatus === 'suspended') {
      return 'unauthorized';
    }
    if (!emailVerified) return 'email_verification_required';
    return isApprovedActiveRunner(profile) ? 'runner_dispatch' : 'runner_onboarding';
  }
  return 'unauthorized';
}
