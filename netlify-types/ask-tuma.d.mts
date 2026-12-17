export const AI_MODEL_DEFAULT: string;
export const MAX_MESSAGE_LENGTH: number;
export const MAX_HISTORY_TURNS: number;
export const GEMINI_TIMEOUT_MS: number;

export function normalizeAssistantRole(role?: unknown): 'visitor' | 'customer' | 'runner' | 'admin';
export function resolveGeminiModel(env?: Record<string, string | undefined>): string;
export function buildTumaSystemInstruction(userRole?: string): string;
export function sanitizeConversationHistory(
  rawHistory?: unknown
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
export function toChatMessages(
  history?: unknown
): Array<{ role: 'user' | 'assistant'; content: string }>;
export function createFallbackReply(message: string, role: string): string;

export interface AskTumaGenerateReplyParams {
  apiKey: string;
  model: string;
  systemInstruction: string;
  contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
  userRole: 'visitor' | 'customer' | 'runner' | 'admin';
}

export interface AskTumaHandlerDeps {
  apiKey?: string;
  model?: string;
  generateReply?: (params: AskTumaGenerateReplyParams) => Promise<string>;
}

export function createAskTumaHandler(
  deps?: AskTumaHandlerDeps
): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
export default defaultHandler;
