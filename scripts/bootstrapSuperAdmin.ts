/**
 * TUMA One-Time Idempotent Super Administrator Bootstrap Script
 *
 * Usage (requires Firebase Admin credentials via GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON):
 *   npm run bootstrap:super-admin -- --project tuma-staging --confirm --dry-run
 *   npm run bootstrap:super-admin -- --project tuma-staging --confirm --create-if-missing
 *
 * Security invariants:
 * - Never sets or hardcodes a default password.
 * - Never generates or logs password reset links/tokens to stdout or files.
 * - Idempotent: safe to re-run without overwriting non-role profile fields or creating duplicates.
 * - Production lockout: Programmatically blocks execution against tumaapp-2dbae.
 * - Explicit staging targeting & confirmation required.
 */

import crypto from 'node:crypto';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';

export const DEFAULT_SUPER_ADMIN_EMAIL = 'info@tumamw.com';
export const PRODUCTION_PROJECT_ID = 'tumaapp-2dbae';

const PROJECT_ENV_KEYS = ['FIREBASE_PROJECT_ID', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT'] as const;
const EXECUTION_MODE = 'deployed';
let ownedAdminApp: ReturnType<typeof initializeApp> | null = null;
let ownedAdminIdentity: { projectId: string; fingerprint: string; mode: string } | null = null;

function normalizeProjectId(value: string, source: string): string {
  const projectId = value.trim();
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) {
    throw new Error(`${source} contains a malformed project ID; refusing to continue.`);
  }
  return projectId;
}

function configuredProjectIds(): string[] {
  const configured: string[] = [];
  for (const key of PROJECT_ENV_KEYS) {
    const value = process.env[key];
    if (value === undefined) continue;
    if (!value.trim()) throw new Error(`${key} is present but empty; refusing to continue.`);
    configured.push(normalizeProjectId(value, key));
  }
  const rawConfig = process.env.FIREBASE_CONFIG;
  if (rawConfig !== undefined) {
    let config: unknown;
    try { config = JSON.parse(rawConfig); } catch { throw new Error('FIREBASE_CONFIG is invalid; refusing to continue.'); }
    if (!config || typeof config !== 'object' || Array.isArray(config) || typeof (config as any).projectId !== 'string' || !(config as any).projectId.trim()) {
      throw new Error('FIREBASE_CONFIG must contain a nonempty projectId; refusing to continue.');
    }
    configured.push(normalizeProjectId((config as any).projectId, 'FIREBASE_CONFIG.projectId'));
  }
  return configured;
}

function assertDeployedMode(): void {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST !== undefined || process.env.FIRESTORE_EMULATOR_HOST !== undefined || process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true') {
    throw new Error('Firebase emulator configuration is not supported by this CLI; refusing to continue.');
  }
}

function credentialFingerprint(projectId: string, email: string, privateKey: string): string {
  return crypto.createHash('sha256').update(JSON.stringify([projectId, email, crypto.createHash('sha256').update(privateKey).digest('hex')])).digest('hex');
}

function resolveVerifiedProjectId(
  db: { app?: { options?: { projectId?: string } } },
  targetProjectId: string
): string {
  const appProjectId = db?.app?.options?.projectId?.trim() || '';
  const envProjectIds = configuredProjectIds();

  if (db?.app && !appProjectId) {
    throw new Error('Firebase Admin app project identity is missing; refusing to continue.');
  }

  const projectIds = [...(appProjectId ? [appProjectId] : []), ...envProjectIds];
  if (projectIds.length === 0) {
    throw new Error('Firebase project identity could not be verified; refusing to continue.');
  }

  const uniqueProjectIds = [...new Set(projectIds)];
  if (uniqueProjectIds.length !== 1) {
    throw new Error('Firebase project identity sources conflict; refusing to continue.');
  }

  const actualProjectId = uniqueProjectIds[0];
  if (actualProjectId === 'demo-tumaapp' || targetProjectId === 'demo-tumaapp') {
    throw new Error('Emulator project is not permitted by this CLI.');
  }
  if (actualProjectId === PRODUCTION_PROJECT_ID || targetProjectId === PRODUCTION_PROJECT_ID) {
    throw new Error(
      `CRITICAL SAFETY LOCKOUT: Attempted to run Super Admin bootstrap against production Firebase project (${PRODUCTION_PROJECT_ID}). Operations against production are strictly prohibited.`
    );
  }
  if (actualProjectId !== targetProjectId) {
    throw new Error('Project ID mismatch: Firebase project identity does not match the explicitly requested target.');
  }
  return actualProjectId;
}

export interface BootstrapOptions {
  email?: string;
  createIfMissing?: boolean;
  dryRun?: boolean;
  targetProjectId?: string;
  confirm?: boolean;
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
      app?: { options?: { projectId?: string } };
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

  const targetProjectId = (options.targetProjectId || '').trim();

  if (!targetProjectId) {
    throw new Error('Explicit target project ID is required (e.g. --project tuma-staging).');
  }

  resolveVerifiedProjectId(deps.db, targetProjectId);

  if (!options.confirm && !options.dryRun) {
    throw new Error(
      'Explicit confirmation flag (--confirm) is required to execute Super Admin bootstrap.'
    );
  }

  console.log(`[TUMA Bootstrap] Target Firebase Project ID: ${targetProjectId}`);
  console.log(`[TUMA Bootstrap] Bootstrap Email: ${DEFAULT_SUPER_ADMIN_EMAIL}`);
  console.log(`[TUMA Bootstrap] Operation Mode: ${options.dryRun ? 'DRY RUN' : 'EXECUTE'}`);
  console.log(`[TUMA Bootstrap] Production Protection: Active (${PRODUCTION_PROJECT_ID} blocked)`);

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

export function initAdmin(targetProjectId: string) {
  assertDeployedMode();
  const normalizedTarget = targetProjectId.trim();
  if (!normalizedTarget) {
    throw new Error('Explicit target project ID is required (e.g. --project tuma-staging).');
  }

  const apps = getApps();
  if (apps.length && !(apps.length === 1 && apps[0] === ownedAdminApp && ownedAdminIdentity)) {
    throw new Error('Existing Firebase Admin app identity is unknown; refusing to continue.');
  }
  const rawValue = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const rawSa = rawValue === undefined ? undefined : rawValue.trim();
  let verifiedProjectId = '';
  let serviceAccount: Record<string, unknown> | undefined;
  let serviceAccountCredential: ReturnType<typeof cert> | undefined;

  if (rawValue !== undefined) {
    if (!rawSa) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is empty; refusing to continue.');
    try {
      serviceAccount = JSON.parse(rawSa) as Record<string, unknown>;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON; refusing to continue.');
    }
    if (
      typeof serviceAccount.project_id !== 'string' || !serviceAccount.project_id.trim() ||
      typeof serviceAccount.client_email !== 'string' || !serviceAccount.client_email.trim() ||
      typeof serviceAccount.private_key !== 'string' || !serviceAccount.private_key.trim()
    ) {
      throw new Error('Service-account JSON is missing required identity fields; refusing to continue.');
    }
    serviceAccount.project_id = normalizeProjectId(serviceAccount.project_id as string, 'Service-account project_id');
    try {
      serviceAccountCredential = cert(serviceAccount as Parameters<typeof cert>[0]);
    } catch {
      throw new Error('Service-account credentials are invalid; refusing to continue.');
    }
  }

  if (rawValue !== undefined) {
    const credentialProjectId = serviceAccount!.project_id as string;
    verifiedProjectId = credentialProjectId;
    if (configuredProjectIds().some((projectId) => projectId !== verifiedProjectId)) {
      throw new Error('Service-account project identity conflicts with configured project identity; refusing to continue.');
    }
    if (verifiedProjectId === PRODUCTION_PROJECT_ID || normalizedTarget === PRODUCTION_PROJECT_ID) {
      throw new Error(`CRITICAL SAFETY LOCKOUT: Attempted to run Super Admin bootstrap against production Firebase project (${PRODUCTION_PROJECT_ID}). Operations against production are strictly prohibited.`);
    }
    if (verifiedProjectId !== normalizedTarget) {
      throw new Error('Service-account project identity does not match the explicitly requested target.');
    }
  } else {
    const uniqueIds = [...new Set(configuredProjectIds())];
    if (uniqueIds.length !== 1) throw new Error('Application Default Credentials project identity is missing or conflicting; refusing to continue.');
    verifiedProjectId = uniqueIds[0];
  }
  if (verifiedProjectId === 'demo-tumaapp') throw new Error('Emulator project is not permitted by this CLI.');
  if (verifiedProjectId === PRODUCTION_PROJECT_ID || normalizedTarget === PRODUCTION_PROJECT_ID) {
    throw new Error(`CRITICAL SAFETY LOCKOUT: Attempted to run Super Admin bootstrap against production Firebase project (${PRODUCTION_PROJECT_ID}). Operations against production are strictly prohibited.`);
  }
  if (verifiedProjectId !== normalizedTarget) throw new Error('Firebase project identity does not match the explicitly requested target.');
  const fingerprint = rawValue === undefined ? '' : credentialFingerprint(verifiedProjectId, serviceAccount!.client_email as string, serviceAccount!.private_key as string);
  if (apps.length) {
    if (apps.length === 1 && apps[0] === ownedAdminApp && ownedAdminIdentity && fingerprint && ownedAdminIdentity.projectId === verifiedProjectId && ownedAdminIdentity.fingerprint === fingerprint && ownedAdminIdentity.mode === EXECUTION_MODE) {
      // This module privately initialized and verified the app earlier in this process.
    } else {
      throw new Error('Existing Firebase Admin app identity is unknown or does not match; refusing to continue.');
    }
  } else {
    let createdApp: ReturnType<typeof initializeApp>;
    try { createdApp = rawValue === undefined ? initializeApp({ projectId: verifiedProjectId }) : initializeApp({ credential: serviceAccountCredential!, projectId: verifiedProjectId }); }
    catch { ownedAdminApp = null; ownedAdminIdentity = null; throw new Error('Firebase Admin app initialization failed; refusing to continue.'); }
    ownedAdminApp = createdApp;
    ownedAdminIdentity = { projectId: verifiedProjectId, fingerprint, mode: EXECUTION_MODE };
  }
  return {
    authAdmin: getAuth(ownedAdminApp!),
    db: getFirestore(ownedAdminApp!),
    serverTimestamp: () => FieldValue.serverTimestamp(),
  };
}

const isDirectExecution =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('bootstrapSuperAdmin.ts');

if (isDirectExecution) {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const dryRun = args.has('--dry-run');
  const createIfMissing = args.has('--create-if-missing');
  const confirm = args.has('--confirm');

  let targetProjectId = '';
  const projIdx = argv.indexOf('--project');
  if (projIdx !== -1 && argv[projIdx + 1]) {
    targetProjectId = argv[projIdx + 1].trim();
  }

  if (targetProjectId === PRODUCTION_PROJECT_ID) {
    console.error(`[TUMA Bootstrap] Failed: CRITICAL SAFETY LOCKOUT: Attempted to run Super Admin bootstrap against production Firebase project (${PRODUCTION_PROJECT_ID}). Operations against production are strictly prohibited.`);
    process.exit(1);
  }

  const deps = initAdmin(targetProjectId);
  runSuperAdminBootstrap(deps, {
    email: DEFAULT_SUPER_ADMIN_EMAIL,
    dryRun,
    createIfMissing,
    targetProjectId,
    confirm,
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
