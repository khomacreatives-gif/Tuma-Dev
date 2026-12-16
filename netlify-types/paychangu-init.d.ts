// The real module deliberately does NOT export a named `handler`: a named
// handler export downgrades the function to the v1 runtime and breaks its
// responses (see the warning in netlify/functions/paychangu-init.js). The
// public entry is the default withNetlifyRequest-wrapped handler.
export function handlePaychanguInit(req: Request): Promise<Response>;
export const config: { path: string };
export function defaultHandler(req: Request, context?: unknown): Promise<Response>;
export default defaultHandler;
