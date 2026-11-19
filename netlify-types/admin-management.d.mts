export function createAdminManagementHandler(deps?: {
  verifyToken?: (req: Request, options?: Record<string, unknown>) => Promise<Record<string, unknown>>;
  getDb?: () => unknown;
  getAuth?: () => unknown;
}): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
