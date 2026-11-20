/**
 * TUMA "Ask Tuma" Frontend Service
 * Calls the server-side /api/ask-tuma Gemini proxy and handles
 * authenticated support-ticket escalation to Firestore `/support_tickets`.
 */

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type AskTumaRole = 'visitor' | 'customer' | 'runner' | 'admin';

export interface AskTumaChatMessage {
  id: string;
  sender: 'ai' | 'user' | 'admin';
  text: string;
  time: string;
  actionLink?: { label: string; url: string };
}

export class AskTumaServiceError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(message: string, status = 500, code = 'ask-tuma-error') {
    super(message);
    this.name = 'AskTumaServiceError';
    this.status = status;
    this.code = code;
  }
}

export const ASK_TUMA_MAX_MESSAGE_LENGTH = 1500;
const MAX_CLIENT_HISTORY_TURNS = 10;
const MAX_TICKET_TRANSCRIPT_LENGTH = 12000;

export function sanitizeAskTumaHistory(
  messages: AskTumaChatMessage[]
): Array<{ role: 'user' | 'model'; text: string }> {
  if (!Array.isArray(messages)) return [];

  const chatOnly = messages
    .filter((m) => m && (m.sender === 'user' || m.sender === 'ai') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({
      role: (m.sender === 'user' ? 'user' : 'model') as 'user' | 'model',
      text: m.text.trim().slice(0, ASK_TUMA_MAX_MESSAGE_LENGTH),
    }));

  const firstUserIdx = chatOnly.findIndex((turn) => turn.role === 'user');
  if (firstUserIdx === -1) return [];

  return chatOnly.slice(firstUserIdx).slice(-MAX_CLIENT_HISTORY_TURNS);
}

export async function sendAskTumaMessage(params: {
  message: string;
  history: AskTumaChatMessage[];
  userRole: AskTumaRole;
  fetchFn?: typeof fetch;
}): Promise<{ reply: string; model?: string }> {
  const cleanMessage = typeof params.message === 'string' ? params.message.trim() : '';
  if (!cleanMessage) {
    throw new AskTumaServiceError('Please enter a question before sending.', 400, 'invalid-argument');
  }
  if (cleanMessage.length > ASK_TUMA_MAX_MESSAGE_LENGTH) {
    throw new AskTumaServiceError(
      `Your question must be ${ASK_TUMA_MAX_MESSAGE_LENGTH} characters or fewer.`,
      400,
      'invalid-argument'
    );
  }

  const sanitizedHistory = sanitizeAskTumaHistory(params.history);
  const fetcher = params.fetchFn || fetch;

  let response: Response;
  try {
    response = await fetcher('/api/ask-tuma', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: cleanMessage,
        history: sanitizedHistory,
        userRole: params.userRole,
      }),
    });
  } catch {
    throw new AskTumaServiceError(
      'Unable to reach Ask Tuma right now. Please check your connection or escalate to TUMA Operations.',
      503,
      'network-error'
    );
  }

  const contentType = response.headers?.get?.('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    throw new AskTumaServiceError(
      'Ask Tuma AI service is currently unavailable. Please escalate to TUMA Operations or email support@tumamw.com.',
      response.status || 503,
      'ai-unavailable'
    );
  }

  let data: { success?: boolean; reply?: string; model?: string; error?: string; message?: string };
  try {
    data = await response.json();
  } catch {
    throw new AskTumaServiceError(
      'Ask Tuma returned an unreadable response. Please try again or escalate to TUMA Operations.',
      502,
      'invalid-response'
    );
  }

  if (!response.ok || !data?.success || typeof data.reply !== 'string' || !data.reply.trim()) {
    throw new AskTumaServiceError(
      data?.message || 'Ask Tuma could not answer right now. Please try again or escalate to TUMA Operations.',
      response.status || 502,
      data?.error || 'ai-error'
    );
  }

  return {
    reply: data.reply.trim(),
    model: typeof data.model === 'string' ? data.model : undefined,
  };
}

export async function escalateAskTumaConversation(params: {
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
  emailVerified?: boolean;
  user: { uid?: string; email?: string | null; emailVerified?: boolean } | null | undefined;
  userRole: string;
  messages: AskTumaChatMessage[];
}): Promise<string> {
  if (!params.isAuthenticated || params.isPrototypeSession || !params.user?.uid) {
    throw new AskTumaServiceError(
      'Please sign in to your TUMA account to log a support ticket, or email support@tumamw.com directly.',
      401,
      'unauthenticated'
    );
  }

  const isEmailVerified =
    params.emailVerified === true ||
    (params.emailVerified === undefined && params.user.emailVerified === true);

  if (params.userRole !== 'admin' && !isEmailVerified) {
    throw new AskTumaServiceError(
      'Please verify your email address before submitting a support ticket, or email support@tumamw.com directly.',
      403,
      'email-not-verified'
    );
  }

  const transcript = (Array.isArray(params.messages) ? params.messages : [])
    .filter((m) => m && typeof m.text === 'string' && m.text.trim())
    .map((m) => `${String(m.sender || 'user').toUpperCase()}: ${m.text.trim()}`)
    .join('\n')
    .slice(0, MAX_TICKET_TRANSCRIPT_LENGTH);

  try {
    const ticketRef = await addDoc(collection(db, 'support_tickets'), {
      createdBy: params.user.uid,
      userId: params.user.uid,
      userRole: params.userRole || 'customer',
      userEmail: params.user.email || '',
      chatHistory: transcript || 'User requested Operations support.',
      status: 'pending_admin_review',
      createdAt: serverTimestamp(),
    });
    return ticketRef.id;
  } catch {
    throw new AskTumaServiceError(
      'We could not submit your support ticket right now. Please try again or email support@tumamw.com directly.',
      500,
      'escalation-failed'
    );
  }
}
