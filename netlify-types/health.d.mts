export const HEALTH_TIMEOUT_MS: number;
export function healthHandler(req: Request): Promise<Response>;
export const config: { path: string };
export function defaultHandler(req: Request, context?: unknown): Promise<Response>;
export default defaultHandler;
