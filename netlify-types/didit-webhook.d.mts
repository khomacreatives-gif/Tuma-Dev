export const DIDIT_STATUS_MAP: Readonly<Record<string, string>>;
export function canonicalizeDiditPayload(payload: Record<string, unknown>): string;
export function mapDiditStatus(providerStatus: unknown): string;
export function verifyDiditSignatureV2(input: {
  payload: unknown;
  signature?: string | null;
  previousSignature?: string | null;
  timestamp?: string | null;
  secret?: string | null;
  previousSecret?: string | null;
  nowSeconds?: number;
}): boolean;
export function createDiditWebhookHandler(deps?: {
  getDb?: () => unknown;
  getSecret?: () => string | undefined;
  getPreviousSecret?: () => string | undefined;
  getNowMs?: () => number;
}): (req: Request, context?: unknown) => Promise<Response>;
export function defaultHandler(req: Request, context?: unknown): Promise<Response>;
export const config: { path: string };
