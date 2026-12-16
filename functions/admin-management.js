const crypto = require('node:crypto');

const VALID_ADMIN_ROLES = ['admin', 'operations_admin', 'super_admin', 'financial_admin'];
const VALID_ADMIN_STATUSES = ['active', 'disabled', 'suspended'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AdminManagementError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AdminManagementError';
    this.code = code;
  }
}

function toIsoString(value) {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  return null;
}

function normalizeEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

async function requireActiveSuperAdmin({ actorUid, db }) {
  if (!actorUid || typeof actorUid !== 'string' || actorUid.startsWith('demo-')) {
    throw new AdminManagementError(
      'unauthenticated',
      'Sign in with a verified Firebase Super Administrator account.'
    );
  }

  const actorSnap = await db.collection('users').doc(actorUid).get();
  if (
    !actorSnap.exists ||
    actorSnap.get('role') !== 'super_admin' ||
    actorSnap.get('accountStatus') !== 'active'
  ) {
    throw new AdminManagementError(
      'permission-denied',
      'An active Super Administrator account is required for administrator management.'
    );
  }

  return {
    uid: actorUid,
    email: actorSnap.get('email') || '',
    fullName: actorSnap.get('fullName') || 'Super Administrator',
  };
}

async function listAdminAccounts({ actorUid, db }) {
  await requireActiveSuperAdmin({ actorUid, db });

  const [adminsSnap, logsSnap] = await Promise.all([
    db.collection('users').where('role', 'in', VALID_ADMIN_ROLES).limit(100).get(),
    db.collection('admin_audit_logs').orderBy('createdAt', 'desc').limit(30).get(),
  ]);

  const admins = adminsSnap.docs
    .map((doc) => {
      const data = doc.data() || {};
      return {
        uid: doc.id,
        fullName: data.fullName || data.email || 'TUMA Administrator',
        email: data.email || '',
        role: data.role,
        accountStatus: data.accountStatus || 'pending',
        emailVerified: Boolean(data.emailVerified),
        cityHub: data.cityHub || 'Lilongwe',
        updatedAt: toIsoString(data.updatedAt),
        createdAt: toIsoString(data.createdAt),
      };
    })
    .sort((a, b) => {
      if (a.role === 'super_admin' && b.role !== 'super_admin') return -1;
      if (b.role === 'super_admin' && a.role !== 'super_admin') return 1;
      return (a.email || a.fullName).localeCompare(b.email || b.fullName);
    });

  const auditLogs = logsSnap.docs.map((doc) => {
    const data = doc.data() || {};
    return {
      id: doc.id,
      action: data.action || 'admin_event',
      actorUid: data.actorUid || '',
      actorEmail: data.actorEmail || '',
      targetUid: data.targetUid || '',
      targetEmail: data.targetEmail || '',
      previousRole: data.previousRole || null,
      newRole: data.newRole || null,
      previousStatus: data.previousStatus || null,
      newStatus: data.newStatus || null,
      createdAt: toIsoString(data.createdAt),
    };
  });

  return { admins, auditLogs };
}

function getSnapshotField(snap, field) {
  if (!snap || !snap.exists) return undefined;
  if (typeof snap.get === 'function') {
    return snap.get(field);
  }
  const data = typeof snap.data === 'function' ? snap.data() : undefined;
  return data ? data[field] : undefined;
}

function assertActiveSuperAdminSnap(actorSnap) {
  if (
    !actorSnap ||
    !actorSnap.exists ||
    getSnapshotField(actorSnap, 'role') !== 'super_admin' ||
    getSnapshotField(actorSnap, 'accountStatus') !== 'active'
  ) {
    throw new AdminManagementError(
      'permission-denied',
      'An active Super Administrator account is required for administrator management.'
    );
  }
}

async function assignAdminRole({
  actorUid,
  targetEmail,
  role,
  db,
  authAdmin,
  serverTimestamp,
}) {
  const actor = await requireActiveSuperAdmin({ actorUid, db });

  const normalizedEmail = normalizeEmail(targetEmail);
  if (!normalizedEmail || normalizedEmail.length > 254 || !EMAIL_PATTERN.test(normalizedEmail)) {
    throw new AdminManagementError('invalid-argument', 'A valid user email address is required.');
  }

  if (!VALID_ADMIN_ROLES.includes(role)) {
    throw new AdminManagementError(
      'invalid-argument',
      `Invalid admin role. Allowed roles: ${VALID_ADMIN_ROLES.join(', ')}.`
    );
  }

  let targetAuthUser;
  try {
    targetAuthUser = await authAdmin.getUserByEmail(normalizedEmail);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') {
      throw new AdminManagementError(
        'not-found',
        `No registered Firebase Authentication account exists for ${normalizedEmail}. Ask the user to register first before assigning an administrator role.`
      );
    }
    throw new AdminManagementError(
      'internal',
      err?.message || 'Unable to verify target user in Firebase Authentication.'
    );
  }

  const targetUid = targetAuthUser?.uid;
  if (!targetUid) {
    throw new AdminManagementError('not-found', 'Target Firebase Authentication user record is invalid.');
  }

  if (targetAuthUser.disabled === true) {
    throw new AdminManagementError(
      'failed-precondition',
      'Target Firebase Authentication account is disabled and cannot be assigned an administrator role.'
    );
  }

  if (targetAuthUser.emailVerified !== true) {
    throw new AdminManagementError(
      'failed-precondition',
      'Target user must verify their email address before being assigned an administrator role.'
    );
  }

  if (!targetAuthUser.email || normalizeEmail(targetAuthUser.email) !== normalizedEmail) {
    throw new AdminManagementError(
      'failed-precondition',
      'Target Firebase Authentication account email does not match the requested email address.'
    );
  }

  if (targetUid === actorUid) {
    throw new AdminManagementError(
      'failed-precondition',
      'Administrators cannot assign or modify their own role.'
    );
  }

  const actorRef = db.collection('users').doc(actorUid);
  const targetRef = db.collection('users').doc(targetUid);
  const auditId = crypto.randomUUID();
  const auditRef = db.collection('admin_audit_logs').doc(auditId);

  const result = await db.runTransaction(async (transaction) => {
    const [actorSnap, targetSnap] = await Promise.all([
      transaction.get(actorRef),
      transaction.get(targetRef),
    ]);
    assertActiveSuperAdminSnap(actorSnap);

    const existing = targetSnap.exists ? targetSnap.data() : null;
    const previousRole = existing?.role || null;
    const previousStatus = existing?.accountStatus || null;

    if (previousRole === 'super_admin' && previousStatus === 'active' && role !== 'super_admin') {
      const superAdminsSnap = await transaction.get(
        db.collection('users').where('role', '==', 'super_admin').where('accountStatus', '==', 'active')
      );
      const otherActiveSuperAdmins = superAdminsSnap.docs.filter((doc) => doc.id !== targetUid);
      if (otherActiveSuperAdmins.length === 0) {
        throw new AdminManagementError(
          'failed-precondition',
          'Cannot demote the last active super_admin account.'
        );
      }
    }

    const resolvedActorEmail = getSnapshotField(actorSnap, 'email') || actor.email || '';
    const resolvedName =
      existing?.fullName ||
      targetAuthUser.displayName ||
      normalizedEmail.split('@')[0];
    const resolvedEmail = targetAuthUser.email || existing?.email || normalizedEmail;

    if (targetSnap.exists) {
      transaction.update(targetRef, {
        role,
        accountStatus: 'active',
        email: resolvedEmail,
        emailVerified: true,
        updatedAt: serverTimestamp(),
        updatedByUid: actorUid,
      });
    } else {
      transaction.set(targetRef, {
        uid: targetUid,
        fullName: resolvedName,
        email: resolvedEmail,
        phoneNumber: targetAuthUser.phoneNumber || '',
        role,
        accountStatus: 'active',
        emailVerified: true,
        cityHub: 'Lilongwe',
        preferredArea: '',
        language: 'English',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        updatedByUid: actorUid,
      });
    }

    const auditAction =
      previousRole && VALID_ADMIN_ROLES.includes(previousRole)
        ? 'admin_role_updated'
        : 'admin_assigned';

    transaction.create(auditRef, {
      id: auditId,
      action: auditAction,
      actorUid,
      actorEmail: resolvedActorEmail,
      targetUid,
      targetEmail: resolvedEmail,
      previousRole,
      newRole: role,
      previousStatus,
      newStatus: 'active',
      createdAt: serverTimestamp(),
    });

    return {
      targetUid,
      email: resolvedEmail,
      fullName: resolvedName,
      role,
      accountStatus: 'active',
      previousRole,
      auditId,
    };
  });

  return {
    success: true,
    ...result,
  };
}

async function updateAdminAccountStatus({
  actorUid,
  targetUid,
  accountStatus,
  db,
  authAdmin,
  serverTimestamp,
}) {
  const actor = await requireActiveSuperAdmin({ actorUid, db });

  const cleanTargetUid = typeof targetUid === 'string' ? targetUid.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(cleanTargetUid)) {
    throw new AdminManagementError('invalid-argument', 'A valid target administrator UID is required.');
  }

  if (!VALID_ADMIN_STATUSES.includes(accountStatus)) {
    throw new AdminManagementError(
      'invalid-argument',
      `Invalid account status. Allowed values: ${VALID_ADMIN_STATUSES.join(', ')}.`
    );
  }

  if (cleanTargetUid === actorUid && accountStatus !== 'active') {
    throw new AdminManagementError(
      'failed-precondition',
      'Super Administrators cannot deactivate or suspend their own account.'
    );
  }

  const actorRef = db.collection('users').doc(actorUid);
  const targetRef = db.collection('users').doc(cleanTargetUid);
  const auditId = crypto.randomUUID();
  const auditRef = db.collection('admin_audit_logs').doc(auditId);

  const outcome = await db.runTransaction(async (transaction) => {
    const [actorSnap, targetSnap] = await Promise.all([
      transaction.get(actorRef),
      transaction.get(targetRef),
    ]);
    assertActiveSuperAdminSnap(actorSnap);

    if (!targetSnap.exists) {
      throw new AdminManagementError('not-found', 'Administrator profile not found.');
    }

    const existing = targetSnap.data() || {};
    if (!VALID_ADMIN_ROLES.includes(existing.role)) {
      throw new AdminManagementError(
        'failed-precondition',
        'Target user does not hold an administrator role.'
      );
    }

    const previousStatus = existing.accountStatus || 'pending';
    if (
      existing.role === 'super_admin' &&
      previousStatus === 'active' &&
      accountStatus !== 'active'
    ) {
      const superAdminsSnap = await transaction.get(
        db.collection('users').where('role', '==', 'super_admin').where('accountStatus', '==', 'active')
      );
      const otherActiveSuperAdmins = superAdminsSnap.docs.filter((doc) => doc.id !== cleanTargetUid);
      if (otherActiveSuperAdmins.length === 0) {
        throw new AdminManagementError(
          'failed-precondition',
          'Cannot deactivate or suspend the last active super_admin account.'
        );
      }
    }

    const resolvedActorEmail = getSnapshotField(actorSnap, 'email') || actor.email || '';

    transaction.update(targetRef, {
      accountStatus,
      updatedAt: serverTimestamp(),
      updatedByUid: actorUid,
    });

    transaction.create(auditRef, {
      id: auditId,
      action: accountStatus === 'active' ? 'admin_reactivated' : 'admin_deactivated',
      actorUid,
      actorEmail: resolvedActorEmail,
      targetUid: cleanTargetUid,
      targetEmail: existing.email || '',
      previousRole: existing.role,
      newRole: existing.role,
      previousStatus,
      newStatus: accountStatus,
      createdAt: serverTimestamp(),
    });

    return {
      targetUid: cleanTargetUid,
      email: existing.email || '',
      role: existing.role,
      accountStatus,
      previousStatus,
      auditId,
    };
  });

  if (accountStatus !== 'active' && authAdmin && typeof authAdmin.revokeRefreshTokens === 'function') {
    try {
      await authAdmin.revokeRefreshTokens(cleanTargetUid);
    } catch (err) {
      // Non-fatal if user is already removed or tokens unavailable in test mock
      console.warn('[AdminManagement] Refresh token revocation warning:', err?.code || err?.message);
    }
  }

  return {
    success: true,
    ...outcome,
  };
}

module.exports = {
  VALID_ADMIN_ROLES,
  VALID_ADMIN_STATUSES,
  AdminManagementError,
  requireActiveSuperAdmin,
  listAdminAccounts,
  assignAdminRole,
  updateAdminAccountStatus,
};
