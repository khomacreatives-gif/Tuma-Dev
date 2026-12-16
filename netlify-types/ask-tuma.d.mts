export const AI_MODEL_DEFAULT: string;
export const MAX_MESSAGE_LENGTH: number;
export const MAX_HISTORY_TURNS: number;

export function normalizeAssistantRole(role?: unknown): 'visitor' | 'customer' | 'runner' | 'admin';
export function buildTumaSystemInstruction(userRole?: string): string;
export function sanitizeConversationHistory(
  rawHistory?: unknown
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }>;
export function toChatMessages(
  history?: unknown
): Array<{ role: 'user' | 'assistant'; content: string }>;
export function createFallbackReply(message: string, role: string): string;

export function createAskTumaHandler(): (req: Request) => Promise<Response>;

export function defaultHandler(req: Request): Promise<Response>;
export const config: { path: string };
export default defaultHandler;
