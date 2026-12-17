import { describe, it, expect, afterEach } from 'vitest';
import {
  AI_MODEL_DEFAULT,
  createAskTumaHandler,
  resolveGeminiModel,
} from '@netlify-functions/ask-tuma.mjs';

/**
 * Ask Tuma runs as a server-side Gemini proxy. The API key stays on the server
 * (`process.env.GEMINI_API_KEY`) and the model defaults to `gemini-3.6-flash`
 * unless `GEMINI_MODEL` overrides it.
 */
describe('Ask Tuma handler (server-side Gemini proxy)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  function post(body: unknown, method = 'POST'): Request {
    return new Request('http://localhost/api/ask-tuma', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? JSON.stringify(body) : undefined,
    });
  }

  it('answers through Gemini using GEMINI_API_KEY and GEMINI_MODEL', async () => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'custom-gemini-model';

    let received: { apiKey: string; model: string; contents: unknown } | null = null;
    const handler = createAskTumaHandler({
      generateReply: async (params) => {
        received = params;
        return 'TUMA errands start from a MWK 5,000 base service fee.';
      },
    });

    const res = await handler(post({ message: 'How much is an errand?', userRole: 'customer' }));
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.reply).toContain('MWK 5,000');
    expect(data.degraded).toBe(false);
    expect(data.model).toBe('custom-gemini-model');

    expect(received).not.toBeNull();
    expect(received!.apiKey).toBe('test-key');
    expect(received!.model).toBe('custom-gemini-model');
    expect(received!.contents).toEqual([
      { role: 'user', parts: [{ text: 'How much is an errand?' }] },
    ]);
  });

  it('reports missing configuration as a 503 JSON error without calling Gemini', async () => {
    delete process.env.GEMINI_API_KEY;

    let called = false;
    const handler = createAskTumaHandler({
      generateReply: async () => {
        called = true;
        return 'should not be used';
      },
    });

    const res = await handler(post({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(503);
    expect(called).toBe(false);

    const data = await res.json();
    expect(data.success).toBe(false);
    expect(data.error).toBe('ai-not-configured');
    expect(JSON.stringify(data)).not.toContain('GEMINI_API_KEY');
  });

  it('handles Gemini failures as a 502 JSON error without leaking details', async () => {
    process.env.GEMINI_API_KEY = 'super-secret-key';

    const handler = createAskTumaHandler({
      generateReply: async () => {
        throw new Error('upstream failure for super-secret-key');
      },
    });

    const res = await handler(post({ message: 'How do I become a runner?' }));
    expect(res.status).toBe(502);

    const body = await res.text();
    expect(body).not.toContain('super-secret-key');
    expect(body).not.toContain('upstream failure');
    const data = JSON.parse(body);
    expect(data.success).toBe(false);
    expect(data.error).toBe('ai-unavailable');
  });

  it('still validates method and body', async () => {
    const handler = createAskTumaHandler({
      apiKey: 'test-key',
      generateReply: async () => 'ok',
    });
    expect((await handler(post({}, 'GET'))).status).toBe(405);
    expect((await handler(post({ message: '   ' }))).status).toBe(400);
    expect((await handler(post({ message: 'x'.repeat(1501) }))).status).toBe(400);
  });

  it('defaults to the documented Gemini model when GEMINI_MODEL is absent', () => {
    expect(AI_MODEL_DEFAULT).toBe('gemini-3.6-flash');
    expect(resolveGeminiModel({})).toBe('gemini-3.6-flash');
    expect(resolveGeminiModel({ GEMINI_MODEL: 'gemini-custom' })).toBe('gemini-custom');
  });
});
