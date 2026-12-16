import { describe, it, expect, afterEach } from 'vitest';
import { createAskTumaHandler, AI_MODEL_DEFAULT } from '@netlify-functions/ask-tuma.mjs';

/**
 * Ask Tuma is fully independent: the handler answers from its built-in
 * deterministic responder with no external model call (the previous
 * OpenAI-compatible/Ollama client was removed). These tests pin that
 * contract — answers are identical regardless of any TUMA_AI_* env config.
 */
describe('Ask Tuma handler (built-in, no external model)', () => {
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

  it('answers pricing from the built-in responder', async () => {
    const handler = createAskTumaHandler();
    const res = await handler(post({ message: 'How much is an errand?', userRole: 'customer' }));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.reply).toContain('MWK 5,000');
    expect(data.degraded).toBe(false);
    expect(data.model).toBe(AI_MODEL_DEFAULT);
  });

  it('ignores TUMA_AI_* environment entirely (no Ollama dependency)', async () => {
    process.env.TUMA_AI_BASE_URL = 'http://127.0.0.1:1/v1';
    process.env.TUMA_AI_MODEL = 'nonexistent-model';
    process.env.TUMA_AI_TIMEOUT_MS = '100';

    const handler = createAskTumaHandler();
    const res = await handler(post({ message: 'How do I become a runner?', userRole: 'customer' }));

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.degraded).toBe(false);
    expect(data.reply).toContain('runner');
    expect(data.model).toBe('tuma-built-in');
  });

  it('still validates method and body', async () => {
    const handler = createAskTumaHandler();
    expect((await handler(post({}, 'GET'))).status).toBe(405);
    expect((await handler(post({ message: '   ' }))).status).toBe(400);
    expect((await handler(post({ message: 'x'.repeat(1501) }))).status).toBe(400);
  });
});
