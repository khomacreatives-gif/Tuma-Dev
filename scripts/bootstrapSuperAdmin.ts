/**
 * TUMA One-Time Idempotent Super Administrator Bootstrap Script
 *
 * Usage (requires Firebase Admin credentials via GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON):
 *   npm run bootstrap:super-admin -- --dry-run
 *   npm run bootstrap:super-admin -- --create-if-missing
 *
 * Security invariants:
 * - Never sets or hardcodes a default password.
 * - Never generates or logs password reset links/tokens to stdout or files.
 * - Idempotent: safe to re-run without overwriting non-role profile fields or creating duplicates.
 * - After running, the Super Admin uses Firebase Console password-reset email or the login screen's
 *   "Forgot password?" flow (sendPasswordResetEmail) to set their own private password.
 */

import crypto from 'node:crypto';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const DEFAULT_SUPER_ADMIN_EMAIL = 'info@tumamw.com';

export interface BootstrapOptions {
  email?: string;
  createIfMissing?: boolean;
  dryRun?: boolean;
}

export interface BootstrapResult {
  status: 'already_bootstrapped' | 'bootstrapped' | 'dry_run_ready' | 'dry_run_missing_auth';
  email: string;
  uid?: string;
  createdAuthUser: boolean;
  createdProfileDoc: boolean;
  updatedProfileDoc: boolean;
}

export async function runSuperAdminBootstrap(
  deps: {
    authAdmin: {
      getUserByEmail: (email: string) => Promise<{
        uid: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
      createUser: (props: {
        email: string;
        displayName?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }) => Promise<{
        uid: string;
        email?: string;
        displayName?: string;
        emailVerified?: boolean;
      }>;
    };
    db: {
      collection: (name: string) => any;
      runTransaction: <T>(fn: (tx: any) => Promise<T>) => Promise<T>;
    };
    serverTimestamp: () => unknown;
  },
  options: BootstrapOptions = {}
): Promise<BootstrapResult> {
  const targetEmail = (options.email || DEFAULT_SUPER_ADMIN_EMAIL).trim().toLowerCase();
  if (targetEmail !== DEFAULT_SUPER_ADMIN_EMAIL) {
    throw new Error(
      `Initial bootstrap is restricted to ${DEFAULT_SUPER_ADMIN_EMAIL}. Additional administrators must be assigned through super_admin tools.`
    );
  }

  let authUser: {
    uid: string;
    email?: string;
    displayName?: string;
    emailVerified?: boolean;
    disabled?: boolean;
  } | null = null;
  let createdAuthUser = false;

  try {
    authUser = await deps.authAdmin.getUserByEmail(targetEmail);
  } catch (err: any) {
    if (err?.code !== 'auth/user-not-found') {
      throw err;
    }
  }

  if (!authUser) {
    if (options.dryRun) {
      return {
        status: 'dry_run_missing_auth',
        email: targetEmail,
        createdAuthUser: false,
        createdProfileDoc: false,
        updatedProfileDoc: false,
      };
    }

    if (!options.createIfMissing) {
      throw new Error(
        `Firebase Authentication user ${targetEmail} does not exist yet. Create the account in Firebase Authentication first or re-run with --create-if-missing.`
      );
    }

    authUser = await deps.authAdmin.createUser({
      email: targetEmail,
      displayName: 'TUMA Super Administrator',
      emailVerified: false,
      disabled: false,
    });
    createdAuthUser = true;
  }

  if (authUser.disabled) {
    throw new Error(
      `Firebase Authentication account for ${targetEmail} (${authUser.uid}) is disabled. Enable it in Firebase Console before bootstrapping.`
    );
  }

  const uid = authUser.uid;
  const userRef = deps.db.collection('users').doc(uid);
  const auditId = crypto.randomUUID();
  const auditRef = deps.db.collection('admin_audit_logs').doc(auditId);

  if (options.dryRun) {
    const snap = await userRef.get();
    const data = snap.exists ? snap.data() : null;
    const alreadyActive = data?.role === 'super_admin' && data?.accountStatus === 'active';
    return {
      status: alreadyActive ? 'already_bootstrapped' : 'dry_run_ready',
      email: targetEmail,
      uid,
      createdAuthUser: false,
      createdProfileDoc: !snap.exists,
      updatedProfileDoc: snap.exists && !alreadyActive,
    };
  }

  const txOutcome = await deps.db.runTransaction(async (transaction: any) => {
    const snap = await transaction.get(userRef);
    const existing = snap.exists ? snap.data() : null;

    if (existing?.role === 'super_admin' && existing?.accountStatus === 'active') {
      return {
        status: 'already_bootstrapped' as const,
        createdProfileDoc: false,
        updatedProfileDoc: false,
      };
    }

    if (snap.exists) {
      transaction.update(userRef, {
        uid,
        email: authUser!.email || existing?.email || targetEmail,
        role: 'super_admin',
        accountStatus: 'active',
        emailVerified: Boolean(authUser!.emailVerified),
        updatedAt: deps.serverTimestamp(),
      });
    } else {
      transaction.set(userRef, {
        uid,
        role: 'super_admin',
        fullName: authUser!.displayName || 'TUMA Super Administrator',
        email: authUser!.email || targetEmail,
        phoneNumber: '',
        accountStatus: 'active',
        emailVerified: Boolean(authUser!.emailVerified),
        cityHub: 'Lilongwe',
        preferredArea: '',
        language: 'English',
        createdAt: deps.serverTimestamp(),
        updatedAt: deps.serverTimestamp(),
      });
    }

    transaction.create(auditRef, {
      id: auditId,
      action: 'initial_super_admin_bootstrap',
      actorUid: 'bootstrap-cli',
      actorEmail: 'bootstrap-cli',
      targetUid: uid,
      targetEmail,
      previousRole: existing?.role || null,
      newRole: 'super_admin',
      previousStatus: existing?.accountStatus || null,
      newStatus: 'active',
      createdAt: deps.serverTimestamp(),
    });

    return {
      status: 'bootstrapped' as const,
      createdProfileDoc: !snap.exists,
      updatedProfileDoc: snap.exists,
    };
  });

  return {
    status: txOutcome.status,
    email: targetEmail,
    uid,
    createdAuthUser,
    createdProfileDoc: txOutcome.createdProfileDoc,
    updatedProfileDoc: txOutcome.updatedProfileDoc,
  };
}

function initAdmin() {
  if (getApps().length === 0) {
    const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    if (rawSa) {
      initializeApp({ credential: cert(JSON.parse(rawSa)) });
    } else {
      initializeApp();
    }
  }
  return {
    authAdmin: getAuth(),
    db: getFirestore(),
    serverTimestamp: () => FieldValue.serverTimestamp(),
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('bootstrapSuperAdmin.ts');

if (isDirectExecution) {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const createIfMissing = args.has('--create-if-missing');

  const deps = initAdmin();
  runSuperAdminBootstrap(deps, {
    email: DEFAULT_SUPER_ADMIN_EMAIL,
    dryRun,
    createIfMissing,
  })
    .then((result) => {
      console.log('[TUMA Bootstrap] Completed:', JSON.stringify(result));
      console.log(
        '[TUMA Bootstrap] Next step: The owner of info@tumamw.com should use Firebase Console or the "Forgot password?" option on /login_admin to set their private password.'
      );
    })
    .catch((err) => {
      console.error('[TUMA Bootstrap] Failed:', err?.message || err);
      process.exit(1);
    });
}
