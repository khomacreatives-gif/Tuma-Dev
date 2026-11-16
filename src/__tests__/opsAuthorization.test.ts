import { describe, expect, it } from 'vitest';
import type { TumaUser } from '../context/AuthContext';
import type { UserProfile } from '../types';
import {
  isActiveOpsAdminProfile,
  isAllowedOpsAdminRole,
  resolveAuthorizedOpsActor,
} from '../lib/opsAuthorization';

function makeFirebaseUser(overrides: Partial<TumaUser> = {}): TumaUser {
  return {
    uid: 'ops-uid-123',
    email: 'ops@tuma.mw',
    displayName: 'Firebase Display Name',
    emailVerified: true,
    ...overrides,
  } as TumaUser;
}

function makeProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'ops-uid-123',
    role: 'operations_admin',
    fullName: 'Chimwemwe Mwase',
    email: 'ops@tuma.mw',
    accountStatus: 'active',
    emailVerified: true,
    ...overrides,
  };
}

describe('Fail-closed Operations Admin authorization', () => {
  it('authorizes active operations_admin, super_admin, and admin profiles using profile.role and profile.fullName', () => {
    for (const role of ['operations_admin', 'super_admin', 'admin'] as const) {
      const result = resolveAuthorizedOpsActor({
        user: makeFirebaseUser(),
        profile: makeProfile({ role, fullName: `Lead ${role}` }),
        isAuthenticated: true,
        isPrototypeSession: false,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.actor).toEqual({
          uid: 'ops-uid-123',
          fullName: `Lead ${role}`,
          role,
          email: 'ops@tuma.mw',
        });
      }
      expect(isActiveOpsAdminProfile(makeProfile({ role }))).toBe(true);
    }
  });

  it('rejects customer and runner roles even when active and authenticated', () => {
    for (const role of ['customer', 'runner'] as const) {
      const profile = makeProfile({ role });
      const result = resolveAuthorizedOpsActor({
        user: makeFirebaseUser(),
        profile,
        isAuthenticated: true,
        isPrototypeSession: false,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toMatch(/Unauthorized/i);
      }
      expect(isActiveOpsAdminProfile(profile)).toBe(false);
    }
  });

  it('rejects missing profiles without falling back to operations_admin', () => {
    const result = resolveAuthorizedOpsActor({
      user: makeFirebaseUser(),
      profile: null,
      isAuthenticated: true,
      isPrototypeSession: false,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/No TUMA user profile exists/i);
    }
    expect(isActiveOpsAdminProfile(null)).toBe(false);
  });

  it('rejects missing or invalid roles and non-active account statuses', () => {
    expect(isAllowedOpsAdminRole('')).toBe(false);
    expect(isAllowedOpsAdminRole('moderator')).toBe(false);
    expect(isAllowedOpsAdminRole(undefined)).toBe(false);

    const invalidRoleProfile = makeProfile({
      role: 'guest' as unknown as UserProfile['role'],
    });
    const invalidRoleResult = resolveAuthorizedOpsActor({
      user: makeFirebaseUser(),
      profile: invalidRoleProfile,
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(invalidRoleResult.ok).toBe(false);

    for (const accountStatus of ['pending', 'suspended', 'disabled'] as const) {
      const inactiveProfile = makeProfile({ accountStatus });
      const inactiveResult = resolveAuthorizedOpsActor({
        user: makeFirebaseUser(),
        profile: inactiveProfile,
        isAuthenticated: true,
        isPrototypeSession: false,
      });

      expect(inactiveResult.ok).toBe(false);
      if (!inactiveResult.ok) {
        expect(inactiveResult.error).toMatch(/Active status is required/i);
      }
      expect(isActiveOpsAdminProfile(inactiveProfile)).toBe(false);
    }
  });

  it('rejects unauthenticated users, profile UID mismatches, and prototype/demo sessions', () => {
    const unauth = resolveAuthorizedOpsActor({
      user: null,
      profile: makeProfile(),
      isAuthenticated: false,
      isPrototypeSession: false,
    });
    expect(unauth.ok).toBe(false);

    const demoFlag = resolveAuthorizedOpsActor({
      user: makeFirebaseUser({ uid: 'demo-operations_admin-abc' }),
      profile: makeProfile({ uid: 'demo-operations_admin-abc' }),
      isAuthenticated: true,
      isPrototypeSession: true,
    });
    expect(demoFlag.ok).toBe(false);

    const demoPrefix = resolveAuthorizedOpsActor({
      user: makeFirebaseUser({ uid: 'demo-operations_admin-abc' }),
      profile: makeProfile({ uid: 'demo-operations_admin-abc' }),
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(demoPrefix.ok).toBe(false);

    const uidMismatch = resolveAuthorizedOpsActor({
      user: makeFirebaseUser({ uid: 'uid-a' }),
      profile: makeProfile({ uid: 'uid-b' }),
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(uidMismatch.ok).toBe(false);
  });

  it('ignores spoofed role/fullName properties on user object and relies strictly on profile', () => {
    const spoofedUser: TumaUser = Object.assign(makeFirebaseUser(), {
      role: 'super_admin',
      fullName: 'Spoofed Name',
    });

    const customerResult = resolveAuthorizedOpsActor({
      user: spoofedUser,
      profile: makeProfile({ role: 'customer', fullName: 'Actual Customer' }),
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(customerResult.ok).toBe(false);

    const adminResult = resolveAuthorizedOpsActor({
      user: spoofedUser,
      profile: makeProfile({ role: 'operations_admin', fullName: 'Profile Admin Name' }),
      isAuthenticated: true,
      isPrototypeSession: false,
    });
    expect(adminResult.ok).toBe(true);
    if (adminResult.ok) {
      expect(adminResult.actor.role).toBe('operations_admin');
      expect(adminResult.actor.fullName).toBe('Profile Admin Name');
    }
  });
});
