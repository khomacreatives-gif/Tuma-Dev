import type { UserProfile } from '../types';
import { isActiveOpsAdminProfile } from './opsAuthorization';

export interface WorkspaceAccessInput {
  user?: { uid?: string } | null;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
  profile: UserProfile | null | undefined;
}

export type PostAuthDestination =
  | 'admin'
  | 'runner_dispatch'
  | 'runner_onboarding'
  | 'customer'
  | 'unauthorized';

export function isDemoModeAllowed(env?: { DEV?: boolean; MODE?: string }): boolean {
  const source = env ?? import.meta.env;
  return Boolean(source?.DEV || source?.MODE === 'test');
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
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isAuthenticated || isPrototypeSession || user?.uid?.startsWith('demo-')) return false;
  if (!profile || profile.role !== 'customer') return false;
  return profile.accountStatus === 'active';
}

export function canAccessRunnerWorkspace({
  user,
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isAuthenticated || isPrototypeSession || user?.uid?.startsWith('demo-')) return false;
  if (!profile || profile.role !== 'runner') return false;
  return profile.accountStatus !== 'disabled' && profile.accountStatus !== 'suspended';
}

export function canAccessRunnerDispatchPortal({
  user,
  isAuthenticated,
  isPrototypeSession,
  profile,
}: WorkspaceAccessInput): boolean {
  if (!isAuthenticated || isPrototypeSession || user?.uid?.startsWith('demo-')) return false;
  return isApprovedActiveRunner(profile);
}

export function resolvePostAuthDestination(
  profile: UserProfile | null | undefined
): PostAuthDestination {
  if (!profile) return 'unauthorized';
  if (isActiveOpsAdminProfile(profile)) return 'admin';
  if (profile.role === 'customer' && profile.accountStatus === 'active') return 'customer';
  if (profile.role === 'runner') {
    if (profile.accountStatus === 'disabled' || profile.accountStatus === 'suspended') {
      return 'unauthorized';
    }
    return isApprovedActiveRunner(profile) ? 'runner_dispatch' : 'runner_onboarding';
  }
  return 'unauthorized';
}
