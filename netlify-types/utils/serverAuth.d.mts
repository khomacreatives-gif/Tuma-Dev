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
