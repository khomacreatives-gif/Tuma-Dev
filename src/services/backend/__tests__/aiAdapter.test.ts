import { describe, expect, it, vi } from 'vitest';
import type { AiCompletionRequest } from '../ports';
import {
  AI_DEFAULT_BASE_URL,
  AiProviderError,
  createFetchAiProvider,
  createStubAiProvider,
  normalizeBaseUrl,
} from '../aiAdapter';

const ask: AiCompletionRequest = {
  messages: [{ role: 'user', content: 'How much is express delivery?' }],
  system: 'You are Tuma.',
};

function okResponse(content: string, model = 'llama3.2') {
  return {
    ok: true,
    status: 200,
    json: async () => ({ choices: [{ message: { content } }], model }),
  } as unknown as Response;
}

describe('normalizeBaseUrl', () => {
  it('defaults to the Ollama OpenAI-compatible root', () => {
    expect(normalizeBaseUrl(undefined)).toBe(AI_DEFAULT_BASE_URL);
    expect(normalizeBaseUrl('')).toBe(AI_DEFAULT_BASE_URL);
  });

  it('appends /v1 when missing and keeps it when present', () => {
    expect(normalizeBaseUrl('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/v1');
    expect(normalizeBaseUrl('http://127.0.0.1:11434/v1')).toBe('http://127.0.0.1:11434/v1');
    expect(normalizeBaseUrl('http://host:8080/v1/')).toBe('http://host:8080/v1');
  });
});

describe('createFetchAiProvider', () => {
  it('returns the completion text and model, flagging it as non-degraded', async () => {
    const fetchFn = vi.fn(async () => okResponse('Express adds MWK 2,500.'));
    const provider = createFetchAiProvider({ fetchFn: fetchFn as unknown as typeof fetch });

    const result = await provider.complete(ask);

    expect(result.text).toBe('Express adds MWK 2,500.');
    expect(result.model).toBe('llama3.2');
    expect(result.degraded).toBe(false);
    expect(provider.isConfigured).toBe(true);
  });

  it('posts an OpenAI-compatible body with the system turn first', async () => {
    const fetchFn = vi.fn(async () => okResponse('ok'));
    const provider = createFetchAiProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      model: 'tuma-local',
    });

    await provider.complete({ ...ask, temperature: 0.2, maxTokens: 128 });

    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${AI_DEFAULT_BASE_URL}/chat/completions`);
    const body = JSON.parse(String(init.body));
    expect(body.model).toBe('tuma-local');
    expect(body.model).not.toMatch(/gemini|gpt-4/i);
    expect(body.stream).toBe(false);
    expect(body.temperature).toBe(0.2);
    expect(body.max_tokens).toBe(128);
    expect(body.messages[0]).toEqual({ role: 'system', content: 'You are Tuma.' });
    expect(body.messages[1]).toEqual({ role: 'user', content: ask.messages[0].content });
  });

  it('never sends an Authorization header unless an API key is configured', async () => {
    const withoutKey = vi.fn(async () => okResponse('ok'));
    await createFetchAiProvider({ fetchFn: withoutKey as unknown as typeof fetch }).complete(ask);
    const bodylessHeaders = (withoutKey.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(bodylessHeaders.authorization).toBeUndefined();

    const withKey = vi.fn(async () => okResponse('ok'));
    await createFetchAiProvider({
      fetchFn: withKey as unknown as typeof fetch,
      apiKey: 'secret-key',
    }).complete(ask);
    const keyedHeaders = (withKey.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(keyedHeaders.authorization).toBe('Bearer secret-key');
  });

  it('raises AI_UNREACHABLE when the endpoint refuses the connection', async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const provider = createFetchAiProvider({ fetchFn: fetchFn as unknown as typeof fetch });

    await expect(provider.complete(ask)).rejects.toMatchObject({
      name: 'AiProviderError',
      code: 'AI_UNREACHABLE',
    });
  });

  it('raises AI_TIMEOUT when the model exceeds the deadline', async () => {
    const fetchFn = vi.fn(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    });
    const provider = createFetchAiProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      timeoutMs: 50,
    });

    await expect(provider.complete(ask)).rejects.toBeInstanceOf(AiProviderError);
    await expect(provider.complete(ask)).rejects.toMatchObject({ code: 'AI_TIMEOUT' });
  });

  it('raises AI_HTTP_ERROR carrying the upstream status', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 429 }) as unknown as Response);
    const provider = createFetchAiProvider({ fetchFn: fetchFn as unknown as typeof fetch });

    await expect(provider.complete(ask)).rejects.toMatchObject({
      code: 'AI_HTTP_ERROR',
      status: 429,
    });
  });

  it('raises AI_INVALID_RESPONSE on unparseable JSON', async () => {
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token');
      },
    }) as unknown as Response);
    const provider = createFetchAiProvider({ fetchFn: fetchFn as unknown as typeof fetch });

    await expect(provider.complete(ask)).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
  });

  it('raises AI_EMPTY_RESPONSE rather than returning blank text', async () => {
    const fetchFn = vi.fn(async () => okResponse('   '));
    const provider = createFetchAiProvider({ fetchFn: fetchFn as unknown as typeof fetch });

    await expect(provider.complete(ask)).rejects.toMatchObject({ code: 'AI_EMPTY_RESPONSE' });
  });
});

describe('createStubAiProvider', () => {
  it('always flags its answers as degraded so no caller mistakes them for a model', async () => {
    const provider = createStubAiProvider();
    const result = await provider.complete(ask);

    expect(provider.isConfigured).toBe(false);
    expect(result.degraded).toBe(true);
    expect(result.reason).toBe('AI_NOT_CONFIGURED');
    expect(result.model).toContain('stub');
    expect(result.text).toContain('express delivery');
  });
});
