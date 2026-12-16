import { TumaUser } from '../context/AuthContext';
import { UserProfile, UserRole } from '../types';

export const ALLOWED_OPS_ADMIN_ROLES = [
  'admin',
  'operations_admin',
  'super_admin',
  // Category-scoped (financial support tickets only) — see
  // AdminDashboardView filtering and the claim-support-ticket handler.
  'financial_admin',
] as const;

export const ADMIN_ASSIGNABLE_ROLES = [
  'admin',
  'operations_admin',
  'super_admin',
  'financial_admin',
] as const;

export type OpsAdminRole = (typeof ALLOWED_OPS_ADMIN_ROLES)[number];

export interface AuthorizedOpsActor {
  uid: string;
  fullName: string;
  role: OpsAdminRole;
  email?: string;
}

export type OpsAuthorizationResult =
  | { ok: true; actor: AuthorizedOpsActor }
  | { ok: false; error: string };

export function isAllowedOpsAdminRole(
  role: UserRole | string | undefined | null
): role is OpsAdminRole {
  return (
    typeof role === 'string' &&
    (ALLOWED_OPS_ADMIN_ROLES as readonly string[]).includes(role)
  );
}

export function isActiveOpsAdminProfile(
  profile: UserProfile | null | undefined
): profile is UserProfile & { role: OpsAdminRole } {
  if (!profile) return false;
  if (!isAllowedOpsAdminRole(profile.role)) return false;
  return profile.accountStatus === 'active';
}

export function isActiveSuperAdminProfile(
  profile: UserProfile | null | undefined
): profile is UserProfile & { role: 'super_admin' } {
  if (!profile) return false;
  return profile.role === 'super_admin' && profile.accountStatus === 'active';
}

export function resolveAuthorizedOpsActor(params: {
  user: TumaUser | null | undefined;
  profile: UserProfile | null | undefined;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
}): OpsAuthorizationResult {
  const { user, profile, isAuthenticated, isPrototypeSession } = params;

  if (!isAuthenticated || !user?.uid) {
    return {
      ok: false,
      error:
        'Authentication required: Please sign in with a verified TUMA Operations account.',
    };
  }

  if (isPrototypeSession || user.uid.startsWith('demo-')) {
    return {
      ok: false,
      error:
        'Production operations actions cannot be executed from a prototype or demo session.',
    };
  }

  if (!profile) {
    return {
      ok: false,
      error:
        'Authorization denied: No TUMA user profile exists for this authenticated account.',
    };
  }

  if (profile.uid && profile.uid !== user.uid) {
    return {
      ok: false,
      error:
        'Authorization denied: Authenticated user does not match the loaded TUMA profile.',
    };
  }

  if (!isAllowedOpsAdminRole(profile.role)) {
    return {
      ok: false,
      error: `Unauthorized: Role "${profile.role || 'missing'}" is not permitted to perform TUMA Operations actions.`,
    };
  }

  if (profile.accountStatus !== 'active') {
    return {
      ok: false,
      error: `Authorization denied: Operations account status is "${profile.accountStatus || 'missing'}". Active status is required.`,
    };
  }

  const resolvedName =
    profile.fullName?.trim() ||
    user.displayName?.trim() ||
    user.email?.trim() ||
    'Operations Admin';

  return {
    ok: true,
    actor: {
      uid: user.uid,
      fullName: resolvedName,
      role: profile.role,
      email: user.email || profile.email || undefined,
    },
  };
}

export function resolveAuthorizedSuperAdminActor(params: {
  user: TumaUser | null | undefined;
  profile: UserProfile | null | undefined;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
}): OpsAuthorizationResult {
  const base = resolveAuthorizedOpsActor(params);
  if (!base.ok) return base;

  if (base.actor.role !== 'super_admin') {
    return {
      ok: false,
      error: `Unauthorized: Super Administrator privileges are required (current role: "${base.actor.role}").`,
    };
  }

  return base;
}
