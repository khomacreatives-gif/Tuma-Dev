import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_MODEL_DEFAULT,
  MAX_MESSAGE_LENGTH,
  buildTumaSystemInstruction,
  createAskTumaHandler,
  resolveGeminiModel,
  sanitizeConversationHistory,
} from '@netlify-functions/ask-tuma.mjs';

// Server-side tests inject a deterministic Gemini stub. Production uses the
// real @google/genai client with the key held in GEMINI_API_KEY.
const TEST_API_KEY = 'test-api-key';
const TEST_MODEL = AI_MODEL_DEFAULT;

function createStubHandler(reply = 'Moni! I can help with your TUMA question.') {
  return createAskTumaHandler({
    apiKey: TEST_API_KEY,
    model: TEST_MODEL,
    generateReply: async () => reply,
  });
}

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

  it('answers via Gemini with a TUMA-grounded reply', async () => {
    const handler = createStubHandler('TUMA errands start from MWK 5,000 in Lilongwe and other hubs.');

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

  it('sends sanitized alternating history ending in the current user turn to Gemini', async () => {
    const calls: Array<{ apiKey: string; model: string; systemInstruction: string; contents: unknown }> = [];
    const handler = createAskTumaHandler({
      apiKey: TEST_API_KEY,
      model: 'gemini-test-model',
      generateReply: async (params) => {
        calls.push(params);
        return 'Express errands add a MWK 2,500 urgency fee.';
      },
    });

    const res = await handler(
      makePostRequest({
        message: 'What if I choose express delivery?',
        userRole: 'customer',
        history: [
          { sender: 'ai', text: 'Moni! Welcome to Ask Tuma.' },
          { sender: 'user', text: 'What is the base service fee?' },
          { sender: 'ai', text: 'The minimum base service fee is MWK 5,000.' },
          { role: 'user', text: '   ' },
        ],
      })
    );

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.reply).toContain('MWK 2,500');
    expect(data.model).toBe('gemini-test-model');
    expect(data.degraded).toBe(false);

    expect(calls).toHaveLength(1);
    expect(calls[0].apiKey).toBe(TEST_API_KEY);
    expect(calls[0].systemInstruction).toContain('current user role is "customer"');
    expect(calls[0].contents).toEqual([
      { role: 'user', parts: [{ text: 'What is the base service fee?' }] },
      { role: 'model', parts: [{ text: 'The minimum base service fee is MWK 5,000.' }] },
      { role: 'user', parts: [{ text: 'What if I choose express delivery?' }] },
    ]);
  });

  it('returns a Gemini reply and the configured model name', async () => {
    const handler = createStubHandler(
      'To become a runner, complete Didit verification and wait for separate TUMA Operations approval.'
    );

    const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.degraded).toBe(false);
    expect(data.reply).toContain('runner');
    expect(data.model).toBe(AI_MODEL_DEFAULT);
  });

  it('returns a clean 503 JSON error when GEMINI_API_KEY is missing', async () => {
    const originalKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const handler = createAskTumaHandler({
        generateReply: async () => 'should not be called',
      });
      const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));

      expect(res.status).toBe(503);
      expect(res.headers.get('content-type')).toContain('application/json');
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toBe('ai-not-configured');
      expect(JSON.stringify(data)).not.toContain('GEMINI_API_KEY');
    } finally {
      if (originalKey === undefined) {
        delete process.env.GEMINI_API_KEY;
      } else {
        process.env.GEMINI_API_KEY = originalKey;
      }
    }
  });

  it('returns a clean 502 JSON error when Gemini fails without leaking upstream details', async () => {
    const handler = createAskTumaHandler({
      apiKey: 'super-secret-api-key',
      generateReply: async () => {
        throw new Error('upstream failed with api_key super-secret-api-key');
      },
    });

    const res = await handler(makePostRequest({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(502);
    expect(res.headers.get('content-type')).toContain('application/json');
    const body = await res.text();
    expect(body).not.toContain('super-secret-api-key');
    expect(body).not.toContain('upstream failed');
    const data = JSON.parse(body);
    expect(data.success).toBe(false);
    expect(data.error).toBe('ai-unavailable');
  });

  it('rejects empty, oversized, malformed JSON, and non-POST requests with 400/405', async () => {
    const handler = createStubHandler();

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

  it('never exposes provider secrets or vendor names', async () => {
    const handler = createStubHandler('Physical deliveries use a 4-digit handover PIN.');
    const res = await handler(makePostRequest({ message: 'Explain handover PINs' }));
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).not.toContain('GEMINI');
    expect(body).not.toContain('api_key');
    expect(body).not.toContain(TEST_API_KEY);
    expect(JSON.parse(body).reply).toContain('4-digit');
  });

  it('protects against exposing private user or system data to the AI provider', async () => {
    let sentPayload = '';
    const handler = createAskTumaHandler({
      apiKey: TEST_API_KEY,
      model: TEST_MODEL,
      generateReply: async (params) => {
        sentPayload = JSON.stringify(params);
        return 'I cannot see live errands. Please use Escalate to Operations Admin.';
      },
    });

    // Even if extra PII fields are passed in the HTTP payload, only the sanitized
    // role, message and conversation turns are sent to the model.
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
    expect(sentPayload).not.toContain('private-uid-999');
    expect(sentPayload).not.toContain('private@example.com');
    expect(sentPayload).not.toContain('+265999000111');
    expect(sentPayload).not.toContain('task-secret-pin-1234');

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
    expect(
      sanitizeConversationHistory([
        { role: 'model', text: 'Greeting' },
        { role: 'user', text: 'Hi' },
        { role: 'model', text: 'Hello' },
        { role: 'user', text: 'How much?' },
      ])
    ).toEqual([
      { role: 'user', parts: [{ text: 'Hi' }] },
      { role: 'model', parts: [{ text: 'Hello' }] },
      { role: 'user', parts: [{ text: 'How much?' }] },
    ]);
    expect(
      sanitizeConversationHistory([
        { role: 'user', text: 'First' },
        { role: 'model', text: 'Reply' },
      ])
    ).toEqual([{ role: 'user', parts: [{ text: 'First' }] }]);
    expect(buildTumaSystemInstruction('runner')).toContain('current user role is "runner"');
    expect(buildTumaSystemInstruction('unknown_role')).toContain('current user role is "visitor"');
  });

  it('resolves the Gemini model from GEMINI_MODEL with the documented default', () => {
    expect(resolveGeminiModel({})).toBe(AI_MODEL_DEFAULT);
    expect(AI_MODEL_DEFAULT).toBe('gemini-3.6-flash');
    expect(resolveGeminiModel({ GEMINI_MODEL: '  custom-gemini  ' })).toBe('custom-gemini');
    expect(resolveGeminiModel({ GEMINI_MODEL: '   ' })).toBe(AI_MODEL_DEFAULT);
  });
});
