/**
 * TUMA "Ask Tuma" Frontend Service
 * Calls the server-side /api/ask-tuma Gemini proxy and handles
 * authenticated support-ticket escalation to Firestore `/support_tickets`.
 */

import { addDoc, collection, doc, getDocs, query, serverTimestamp, updateDoc, where, arrayUnion } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type AskTumaRole = 'visitor' | 'customer' | 'runner' | 'admin';

export interface AskTumaSource {
  title: string;
  url: string;
}

export interface AskTumaChatMessage {
  id: string;
  sender: 'ai' | 'user' | 'admin';
  text: string;
  time: string;
  actionLink?: { label: string; url: string };
  sources?: AskTumaSource[];
}

export interface SupportTicketMessage {
  id: string;
  sender: 'customer' | 'admin';
  text: string;
  createdAt: string;
}

export interface SupportTicketAssignmentRecord {
  actorUid: string;
  actorName: string;
  action: string;
  timestamp: string;
  reason?: string;
}

export interface SupportTicketRecord {
  id: string;
  createdBy: string;
  userRole: string;
  userEmail: string;
  chatHistory: string;
  adminReply?: string;
  repliedByName?: string;
  status: string;
  category?: string;
  claimedByUid?: string | null;
  claimedByName?: string | null;
  claimedAt?: string | null;
  messages?: SupportTicketMessage[];
  assignedHistory?: SupportTicketAssignmentRecord[];
  createdAt?: unknown;
  lastMessageAt?: string;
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
}): Promise<{ reply: string; sources?: AskTumaSource[]; model?: string; degraded?: boolean }> {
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

  let data: { success?: boolean; reply?: string; sources?: AskTumaSource[]; model?: string; error?: string; message?: string; degraded?: boolean; reason?: string };
  try {
    data = await response.json();
  } catch {
    throw new AskTumaServiceError(
      'Ask Tuma returned an unreadable response. Please try again or escalate to TUMA Operations.',
      502,
      'invalid-response'
    );
  }

  const hasReply = typeof data?.reply === 'string' && Boolean(data.reply.trim());

  // A degraded response is a real, usable answer (labelled FAQ fallback) that the
  // server flags so the UI can show it is running without the model.
  if (data?.degraded === true && data?.success === true && hasReply) {
    return {
      reply: (data.reply as string).trim(),
      sources: [],
      model: typeof data.model === 'string' ? data.model : undefined,
      degraded: true,
    };
  }

  if (!response.ok || !data?.success || !hasReply) {
    throw new AskTumaServiceError(
      data?.message || 'Ask Tuma could not answer right now. Please try again or escalate to TUMA Operations.',
      response.status || 502,
      data?.error || 'ai-error'
    );
  }

  return {
    reply: (data.reply as string).trim(),
    sources: Array.isArray(data.sources) ? data.sources : undefined,
    model: typeof data.model === 'string' ? data.model : undefined,
    degraded: false,
  };
}

export function classifySupportCategory(messages: AskTumaChatMessage[]): string {
  const text = (Array.isArray(messages) ? messages : [])
    .map((m) => m.text || '')
    .join(' ')
    .toLowerCase();

  if (
    text.includes('payment') ||
    text.includes('paychangu') ||
    text.includes('refund') ||
    text.includes('fee') ||
    text.includes('mwk') ||
    text.includes('kwacha') ||
    text.includes('charge') ||
    text.includes('wallet')
  ) {
    return 'financial';
  }
  if (
    text.includes('runner') ||
    text.includes('driver') ||
    text.includes('courier') ||
    text.includes('application') ||
    text.includes('verification') ||
    text.includes('didit')
  ) {
    return 'runner';
  }
  if (
    text.includes('task') ||
    text.includes('errand') ||
    text.includes('delivery') ||
    text.includes('pin') ||
    text.includes('handover') ||
    text.includes('cancel') ||
    text.includes('dispute')
  ) {
    return 'operational';
  }
  return 'general';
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

  const category = classifySupportCategory(params.messages);

  try {
    const ticketRef = await addDoc(collection(db, 'support_tickets'), {
      createdBy: params.user.uid,
      userId: params.user.uid,
      userRole: params.userRole || 'customer',
      userEmail: params.user.email || '',
      chatHistory: transcript || 'User requested Operations support.',
      status: 'pending_admin_review',
      category,
      claimedByUid: null,
      claimedByName: null,
      claimedAt: null,
      messages: [],
      assignedHistory: [],
      createdAt: serverTimestamp(),
      lastMessageAt: new Date().toISOString(),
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

export async function fetchUserSupportTickets(userId: string): Promise<SupportTicketRecord[]> {
  if (!userId) return [];
  try {
    const q = query(collection(db, 'support_tickets'), where('createdBy', '==', userId));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() } as SupportTicketRecord));
  } catch {
    return [];
  }
}

export async function sendCustomerSupportMessage(ticketId: string, text: string, userId: string): Promise<void> {
  const clean = (text || '').trim();
  if (!clean) {
    throw new AskTumaServiceError('Please enter a message.', 400, 'invalid-argument');
  }
  if (clean.length > ASK_TUMA_MAX_MESSAGE_LENGTH) {
    throw new AskTumaServiceError(`Message must be ${ASK_TUMA_MAX_MESSAGE_LENGTH} characters or fewer.`, 400, 'invalid-argument');
  }

  const msg: SupportTicketMessage = {
    id: `msg-${Date.now()}`,
    sender: 'customer',
    text: clean,
    createdAt: new Date().toISOString(),
  };

  try {
    const ticketRef = doc(db, 'support_tickets', ticketId);
    await updateDoc(ticketRef, {
      messages: arrayUnion(msg),
      status: 'pending_admin_review',
      lastMessageAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    throw new AskTumaServiceError('Failed to send support message. Please try again.', 500, 'message-send-failed');
  }
}
