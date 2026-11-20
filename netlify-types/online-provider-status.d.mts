export function createOnlineProviderStatusHandler(deps?: {
  verifyToken?: (req: Request, options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  getDb?: () => unknown;
  documentIdFieldPath?: unknown;
}): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
