export function normalizeNetlifyRequest(input: unknown, context?: unknown): Request;
export function withNetlifyRequest(handler: (req: Request, context?: unknown) => Promise<Response | unknown>): (req: unknown, context?: unknown) => Promise<unknown>;
export function toLambdaResponse(response: Response): Promise<any>;
