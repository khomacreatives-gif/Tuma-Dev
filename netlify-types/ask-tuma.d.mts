export const GEMINI_MODEL: string;
export const MAX_MESSAGE_LENGTH: number;
export const MAX_HISTORY_TURNS: number;
export const DEFAULT_TIMEOUT_MS: number;

export function normalizeAssistantRole(role?: unknown): 'visitor' | 'customer' | 'runner' | 'admin';
export function buildTumaSystemInstruction(userRole?: string): string;
export function sanitizeConversationHistory(
  rawHistory?: unknown
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;

export function createAskTumaHandler(deps?: {
  getApiKey?: () => string | undefined;
  createClient?: (apiKey: string) => {
    models: {
      generateContent: (params: Record<string, unknown>) => Promise<{ text?: string }>;
    };
  };
  timeoutMs?: number;
}): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
export default defaultHandler;
