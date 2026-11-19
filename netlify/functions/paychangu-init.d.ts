export interface NetlifyEventLike {
  httpMethod: string;
  headers?: Record<string, string>;
  body?: string | null;
}

export function handler(event: NetlifyEventLike): Promise<Response>;
export const config: { path: string };
export default handler;
