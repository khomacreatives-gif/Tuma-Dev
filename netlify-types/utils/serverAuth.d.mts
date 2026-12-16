export const VALID_USER_ROLES: Set<string>;
export const VALID_ACCOUNT_STATUSES: Set<string>;

export class ServerAuthError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string);
}

export interface VerifiedTokenResult {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: string | null;
  profileRole: string | null;
  accountStatus: string | null;
  profileExists: boolean;
}

export interface VerifyFirebaseTokenOptions {
  requireProfile?: boolean;
  requireActive?: boolean;
  requireVerifiedEmail?: boolean;
  allowedRoles?: string[] | null;
  allowedStatuses?: string[] | null;
  deps?: {
    authAdmin?: {
      verifyIdToken: (token: string, checkRevoked?: boolean) => Promise<Record<string, unknown>>;
    };
    db?: {
      collection: (name: string) => {
        doc: (uid: string) => {
          get: () => Promise<{ exists: boolean; data?: () => Record<string, unknown> | undefined }>;
        };
      };
    };
  } | null;
}

export function verifyFirebaseToken(
  req: Request,
  options?: VerifyFirebaseTokenOptions
): Promise<VerifiedTokenResult>;

export function validateEmulatorIntegrationTestGuard(): void;

export function jsonResponse(status: number, payload: unknown): Response;

// ---------------------------------------------------------------------------
// Re-exported from ./firestoreRest.mjs
//
// These live on `serverAuth` because the migration from firebase-admin left
// dozens of importers pulling `getAdminDb` / `FieldValue` from here. The
// declarations were never carried over, so `tsc` reported them missing while
// the runtime worked — which is why only tests failed to typecheck, never the
// build. Keep this block in sync with the `export { ... }` list at the top of
// `netlify/functions/utils/serverAuth.mjs`.
// ---------------------------------------------------------------------------

/** The subset of the REST client's database surface used by handlers and tests. */
export interface AdminDb {
  collection(name: string): any;
  doc(path: string): any;
  runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T>;
  batch(): any;
  getAll(...refs: any[]): Promise<any[]>;
  listCollections(): Promise<any[]>;
  [key: string]: any;
}

export function getAdminApp(): { kind: string };
export function getAdminAuth(): any;
export function getAdminDb(): AdminDb;
export function getAdminDbAdminSDK(): Promise<AdminDb>;

export const FieldPath: any;
export const FieldValue: any;
export const withNetlifyRequest: (
  handler: (req: Request, context?: unknown) => Promise<Response | unknown>
) => (req: unknown, context?: unknown) => Promise<unknown>;
export function normalizeNetlifyRequest(input: unknown, context?: unknown): Request;
