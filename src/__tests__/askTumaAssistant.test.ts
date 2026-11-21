import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GEMINI_MODEL,
  MAX_MESSAGE_LENGTH,
  buildTumaSystemInstruction,
  createAskTumaHandler,
  sanitizeConversationHistory,
} from '@netlify-functions/ask-tuma.mjs';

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

  it('sends a TUMA question to Gemini (gemini-4-hydrogen) with grounded system instruction and returns the reply (mocked)', async () => {
    const generateContent = vi.fn(async () => ({
      text: 'TUMA service fees start at MWK 5,000 plus a distance allowance, and payments are completed through PayChangu.',
    }));
    const createClient = vi.fn(() => ({ models: { generateContent } }));

    const handler = createAskTumaHandler({
      getApiKey: () => 'test-gemini-key',
      createClient,
    });

    const res = await handler(
      makePostRequest({
        message: 'How much does an errand cost in Lilongwe?',
        userRole: 'customer',
        history: [],
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      success: true,
      reply: 'TUMA service fees start at MWK 5,000 plus a distance allowance, and payments are completed through PayChangu.',
      sources: [],
      model: GEMINI_MODEL,
    });
    expect(createClient).toHaveBeenCalledWith('test-gemini-key');
    expect(generateContent).toHaveBeenCalledTimes(1);

    const callArg = (generateContent.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(callArg.model).toBe('gemini-4-hydrogen');
    const sysInstruction = (callArg.config as { systemInstruction: string }).systemInstruction;
    expect(sysInstruction).toContain('MWK 5,000');
    expect(sysInstruction).toContain('PayChangu');
    expect(sysInstruction).toContain('Didit');
    expect(sysInstruction).toContain('Digital wallet top-ups are NOT active');
    expect(sysInstruction).toContain('NO access to live databases');
  });

  it('maintains follow-up conversation context while dropping leading greeting and invalid roles', async () => {
    const generateContent = vi.fn(async () => ({
      text: 'Yes, express errands add a MWK 2,500 surcharge on top of the base and distance fees.',
    }));
    const handler = createAskTumaHandler({
      getApiKey: () => 'test-gemini-key',
      createClient: () => ({ models: { generateContent } }),
    });

    const history = [
      { sender: 'ai', text: 'Moni! Welcome to Ask Tuma.' },
      { sender: 'user', text: 'What is the base service fee?' },
      { sender: 'ai', text: 'The minimum base service fee is MWK 5,000.' },
      { sender: 'admin', text: 'Internal note that must be stripped' },
    ];

    const res = await handler(
      makePostRequest({
        message: 'What if I choose express delivery?',
        userRole: 'customer',
        history,
      })
    );

    expect(res.status).toBe(200);
    const callArg = (generateContent.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(callArg.contents).toEqual([
      { role: 'user', parts: [{ text: 'What is the base service fee?' }] },
      { role: 'model', parts: [{ text: 'The minimum base service fee is MWK 5,000.' }] },
      { role: 'user', parts: [{ text: 'What if I choose express delivery?' }] },
    ]);
  });

  it('rejects empty, oversized, malformed JSON, and non-POST requests with 400/405', async () => {
    const createClient = vi.fn();
    const handler = createAskTumaHandler({
      getApiKey: () => 'test-gemini-key',
      createClient,
    });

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

    expect(createClient).not.toHaveBeenCalled();
  });

  it('returns HTTP 503 cleanly when GEMINI_API_KEY is missing without faking an AI reply', async () => {
    const createClient = vi.fn();
    const handler = createAskTumaHandler({
      getApiKey: () => '',
      createClient,
    });

    const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(503);
    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('ai-unavailable');
    expect(data.message.toLowerCase()).toContain('escalate');
    expect(data.message).toContain('support@tumamw.com');
    expect(createClient).not.toHaveBeenCalled();
  });

  it('handles AI provider failures and timeouts with 502/504 without leaking secrets or stack traces', async () => {
    const failingHandler = createAskTumaHandler({
      getApiKey: () => 'super-secret-gemini-key-xyz',
      createClient: () => ({
        models: {
          generateContent: async () => {
            throw new Error('Upstream network failure using super-secret-gemini-key-xyz');
          },
        },
      }),
    });

    const failRes = await failingHandler(makePostRequest({ message: 'Explain handover PINs' }));
    expect(failRes.status).toBe(502);
    const failBody = await failRes.text();
    expect(failBody).not.toContain('super-secret-gemini-key-xyz');
    expect(JSON.parse(failBody).error).toBe('ai-upstream-error');

    const slowHandler = createAskTumaHandler({
      getApiKey: () => 'test-key',
      timeoutMs: 15,
      createClient: () => ({
        models: {
          generateContent: () => new Promise(() => {}),
        },
      }),
    });

    const timeoutRes = await slowHandler(makePostRequest({ message: 'Explain handover PINs' }));
    expect(timeoutRes.status).toBe(504);
    expect((await timeoutRes.json()).error).toBe('ai-timeout');
  });

  it('protects against exposing private user or system data to the AI provider', async () => {
    const generateContent = vi.fn(async () => ({
      text: 'You can track your task in the Customer Portal.',
    }));
    const handler = createAskTumaHandler({
      getApiKey: () => 'secret-server-key',
      createClient: () => ({ models: { generateContent } }),
    });

    // Even if extra PII fields are passed in the HTTP payload, server strips them before calling Gemini.
    await handler(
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

    const callArg = (generateContent.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    const serializedCall = JSON.stringify(callArg);
    expect(serializedCall).not.toContain('private-uid-999');
    expect(serializedCall).not.toContain('private@example.com');
    expect(serializedCall).not.toContain('+265999000111');
    expect(serializedCall).not.toContain('task-secret-pin-1234');
    expect(serializedCall).not.toContain('secret-server-key');

    // Client helper only forwards role + message + sanitized user/ai history
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const sentBody = JSON.parse(String(init?.body || '{}'));
      expect(Object.keys(sentBody).sort()).toEqual(['history', 'message', 'userRole']);
      return new Response(JSON.stringify({ success: true, reply: 'Test reply', model: GEMINI_MODEL }), {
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
