import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_MODEL_DEFAULT,
  MAX_MESSAGE_LENGTH,
  buildTumaSystemInstruction,
  createAskTumaHandler,
  sanitizeConversationHistory,
} from '@netlify-functions/ask-tuma.mjs';

// Ask Tuma is fully independent: the handler answers from its built-in
// deterministic responder. No model stub is needed (or accepted) anymore.

const mockAddDoc = vi.fn(async () => ({ id: 'ticket-123' }));
const mockCollection = vi.fn((_db: unknown, name: string) => ({ name }));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: (...args: unknown[]) => (mockCollection as (...a: unknown[]) => unknown)(...args),
    addDoc: (...args: unknown[]) => (mockAddDoc as (...a: unknown[]) => Promise<{ id: string }>)(...args),
    serverTimestamp: () => 'SERVER_TS',
  };
});

vi.mock('../lib/firebase', () => ({
  auth: { currentUser: null },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
  googleProvider: {},
}));

import {
  AskTumaServiceError,
  escalateAskTumaConversation,
  sanitizeAskTumaHistory,
  sendAskTumaMessage,
} from '../services/askTuma.service';

function makePostRequest(body: unknown, method = 'POST'): Request {
  return new Request('https://tumamw.com/api/ask-tuma', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'POST' && typeof body !== 'string' ? JSON.stringify(body) : (body as string | undefined),
  });
}

describe('Ask Tuma AI Assistant — Server Endpoint & Client Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('answers via the built-in responder (no external model)', async () => {
    const handler = createAskTumaHandler();

    const res = await handler(
      makePostRequest({
        message: 'How much does an errand cost in Lilongwe?',
        userRole: 'customer',
        history: [],
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.reply).toContain('MWK 5,000');
    expect(data.sources).toEqual([]);
    expect(data.model).toBe(AI_MODEL_DEFAULT);
    expect(data.degraded).toBe(false);
  });

  it('answers express questions from built-in facts regardless of history', async () => {
    const handler = createAskTumaHandler();
    const res = await handler(
      makePostRequest({
        message: 'What if I choose express delivery?',
        userRole: 'customer',
        history: [
          { sender: 'ai', text: 'Moni! Welcome to Ask Tuma.' },
          { sender: 'user', text: 'What is the base service fee?' },
          { sender: 'ai', text: 'The minimum base service fee is MWK 5,000.' },
        ],
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.reply).toContain('MWK 2,500');
    expect(data.degraded).toBe(false);
  });

  it('always answers offline — there is no unreachable-model path', async () => {
    const handler = createAskTumaHandler();

    const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.degraded).toBe(false);
    expect(data.reply).toContain('runner');
    expect(data.model).toBe(AI_MODEL_DEFAULT);
  });

  it('rejects empty, oversized, malformed JSON, and non-POST requests with 400/405', async () => {
    const handler = createAskTumaHandler();

    const getRes = await handler(new Request('https://tumamw.com/api/ask-tuma', { method: 'GET' }));
    expect(getRes.status).toBe(405);

    const badJsonRes = await handler(makePostRequest('{bad json', 'POST'));
    expect(badJsonRes.status).toBe(400);

    const emptyRes = await handler(makePostRequest({ message: '   ' }));
    expect(emptyRes.status).toBe(400);

    const hugeRes = await handler(makePostRequest({ message: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }));
    expect(hugeRes.status).toBe(400);

    await expect(
      sendAskTumaMessage({ message: '   ', history: [], userRole: 'visitor' })
    ).rejects.toMatchObject({ status: 400, code: 'invalid-argument' });
  });

  it('returns a built-in reply', async () => {
    const handler = createAskTumaHandler();
    const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.reply).toContain('runner');
    expect(data.model).toBe(AI_MODEL_DEFAULT);
  });

  it('never exposes provider secrets or vendor names', async () => {
    const handler = createAskTumaHandler();
    const res = await handler(makePostRequest({ message: 'Explain handover PINs' }));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('GEMINI');
    expect(body).not.toContain('api_key');
    expect(JSON.parse(body).reply).toContain('4-digit');
  });

  it('protects against exposing private user or system data to the AI provider', async () => {
    const handler = createAskTumaHandler();

    // Even if extra PII fields are passed in the HTTP payload, the built-in responder never echoes them.
    const response = await handler(
      makePostRequest({
        message: 'Where is my errand?',
        userRole: 'runner',
        uid: 'private-uid-999',
        email: 'private@example.com',
        phoneNumber: '+265999000111',
        taskId: 'task-secret-pin-1234',
        history: [{ role: 'user', text: 'Hello', id: 'internal-1', userEmail: 'private@example.com' }],
      })
    );
    const serializedResponse = await response.text();
    expect(serializedResponse).not.toContain('private-uid-999');
    expect(serializedResponse).not.toContain('private@example.com');
    expect(serializedResponse).not.toContain('+265999000111');
    expect(serializedResponse).not.toContain('task-secret-pin-1234');

    // Client helper only forwards role + message + sanitized user/ai history
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const sentBody = JSON.parse(String(init?.body || '{}'));
      expect(Object.keys(sentBody).sort()).toEqual(['history', 'message', 'userRole']);
      return new Response(JSON.stringify({ success: true, reply: 'Test reply', model: AI_MODEL_DEFAULT }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await sendAskTumaMessage({
      message: 'How does runner verification work?',
      userRole: 'runner',
      history: [
        { id: '1', sender: 'ai', text: 'Moni!', time: '10:00' },
        { id: '2', sender: 'user', text: 'Hi', time: '10:01', actionLink: { label: 'x', url: '/admin' } },
      ],
      fetchFn: mockFetch as unknown as typeof fetch,
    });

    expect(sanitizeAskTumaHistory([
      { id: '1', sender: 'ai', text: 'Greeting', time: 'now' },
      { id: '2', sender: 'user', text: 'Question', time: 'now' },
    ])).toEqual([{ role: 'user', text: 'Question' }]);
  });

  it('handles non-JSON HTML error pages cleanly in frontend service (e.g., proxy 404)', async () => {
    const htmlFetch = vi.fn(async () =>
      new Response('<html><body>404 Not Found</body></html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      })
    );

    await expect(
      sendAskTumaMessage({
        message: 'Hello',
        history: [],
        userRole: 'visitor',
        fetchFn: htmlFetch as unknown as typeof fetch,
      })
    ).rejects.toBeInstanceOf(AskTumaServiceError);
  });

  it('logs support_tickets to Firestore for verified users, blocks guests/unverified accounts, and surfaces Firestore errors', async () => {
    await expect(
      escalateAskTumaConversation({
        isAuthenticated: false,
        isPrototypeSession: false,
        user: null,
        userRole: 'visitor',
        messages: [],
      })
    ).rejects.toMatchObject({ status: 401, code: 'unauthenticated' });

    await expect(
      escalateAskTumaConversation({
        isAuthenticated: true,
        isPrototypeSession: false,
        emailVerified: false,
        user: { uid: 'cust-unverified', email: 'unverified@tumamw.com' },
        userRole: 'customer',
        messages: [{ id: '1', sender: 'user', text: 'Help', time: '10:00' }],
      })
    ).rejects.toMatchObject({ status: 403, code: 'email-not-verified' });

    expect(mockAddDoc).not.toHaveBeenCalled();

    const ticketId = await escalateAskTumaConversation({
      isAuthenticated: true,
      isPrototypeSession: false,
      emailVerified: true,
      user: { uid: 'cust-1', email: 'customer@tumamw.com' },
      userRole: 'customer',
      messages: [
        { id: '1', sender: 'user', text: 'My payment is pending', time: '10:00' },
        { id: '2', sender: 'ai', text: 'Please escalate to Operations.', time: '10:01' },
      ],
    });

    expect(ticketId).toBe('ticket-123');
    expect(mockCollection).toHaveBeenCalledWith({ __mockDb: true }, 'support_tickets');
    expect(mockAddDoc).toHaveBeenCalledWith(
      { name: 'support_tickets' },
      expect.objectContaining({
        createdBy: 'cust-1',
        userId: 'cust-1',
        userRole: 'customer',
        userEmail: 'customer@tumamw.com',
        status: 'pending_admin_review',
        createdAt: 'SERVER_TS',
      })
    );

    mockAddDoc.mockRejectedValueOnce(new Error('permission-denied'));
    await expect(
      escalateAskTumaConversation({
        isAuthenticated: true,
        isPrototypeSession: false,
        emailVerified: true,
        user: { uid: 'cust-1', email: 'customer@tumamw.com' },
        userRole: 'customer',
        messages: [{ id: '1', sender: 'user', text: 'Help', time: '10:00' }],
      })
    ).rejects.toMatchObject({ status: 500, code: 'escalation-failed' });
  });

  it('normalizes history edge cases and builds role-specific instructions cleanly', () => {
    expect(sanitizeConversationHistory([{ sender: 'ai', text: 'Greeting only' }])).toEqual([]);
    expect(buildTumaSystemInstruction('runner')).toContain('current user role is "runner"');
    expect(buildTumaSystemInstruction('unknown_role')).toContain('current user role is "visitor"');
  });
});
