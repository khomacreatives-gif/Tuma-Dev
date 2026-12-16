/**
 * AI port implementations.
 *
 * The production path talks to any OpenAI-compatible `/chat/completions`
 * endpoint: Ollama (`http://127.0.0.1:11434/v1`), llama.cpp server, vLLM,
 * LM Studio, or a hosted gateway. No vendor SDK is imported — the wire format
 * is the contract.
 *
 * `createFetchAiProvider` is the general implementation.
 * `createStubAiProvider` is a deterministic, always-degraded stand-in used by
 * tests and offline builds; it never pretends to be a model.
 */

import type {
  AiCompletionRequest,
  AiCompletionResult,
  AiProvider,
} from './ports';

export const AI_DEFAULT_BASE_URL = 'http://127.0.0.1:11434/v1';
export const AI_DEFAULT_MODEL = 'tuma-local';
export const AI_DEFAULT_TIMEOUT_MS = 20_000;

export class AiProviderError extends Error {
  public readonly code: string;
  public readonly status?: number;

  constructor(message: string, code = 'AI_ERROR', status?: number) {
    super(message);
    this.name = 'AiProviderError';
    this.code = code;
    this.status = status;
  }
}

export interface FetchAiProviderOptions {
  /** Root of the OpenAI-compatible API, e.g. `http://127.0.0.1:11434/v1`. */
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

interface ChatCompletionPayload {
  choices?: Array<{ message?: { content?: unknown } }>;
  model?: unknown;
}

/**
 * Normalise a base URL so callers may pass it with or without a trailing slash
 * or the `/v1` suffix.
 */
export function normalizeBaseUrl(raw: string | undefined): string {
  const value = (raw || AI_DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  if (!value) return AI_DEFAULT_BASE_URL;
  return /\/v\d+$/.test(value) ? value : `${value}/v1`;
}

export function createFetchAiProvider(
  options: FetchAiProviderOptions = {}
): AiProvider {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const defaultModel = options.model || AI_DEFAULT_MODEL;
  const defaultTimeout = options.timeoutMs ?? AI_DEFAULT_TIMEOUT_MS;
  // Resolved lazily so a test can swap globalThis.fetch after construction.
  const resolveFetch = () => options.fetchFn ?? globalThis.fetch;

  return {
    kind: 'openai-compatible',
    isConfigured: true,

    async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
      const fetchFn = resolveFetch();
      if (typeof fetchFn !== 'function') {
        throw new AiProviderError(
          'No fetch implementation is available for the AI provider.',
          'AI_NO_FETCH'
        );
      }

      const model = request.model || defaultModel;
      const timeoutMs = request.timeoutMs ?? defaultTimeout;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const startedAt = Date.now();

      const messages = request.system
        ? [{ role: 'system', content: request.system }, ...request.messages]
        : request.messages;

      const body: Record<string, unknown> = { model, messages, stream: false };
      if (typeof request.temperature === 'number') body.temperature = request.temperature;
      if (typeof request.maxTokens === 'number') body.max_tokens = request.maxTokens;

      const headers: Record<string, string> = {
        'content-type': 'application/json',
      };
      if (options.apiKey) headers.authorization = `Bearer ${options.apiKey}`;

      let response: Response;
      try {
        response = await fetchFn(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (err) {
        const aborted = (err as { name?: string })?.name === 'AbortError';
        throw new AiProviderError(
          aborted
            ? `Local model did not respond within ${timeoutMs}ms.`
            : 'Could not reach the local model endpoint.',
          aborted ? 'AI_TIMEOUT' : 'AI_UNREACHABLE'
        );
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        throw new AiProviderError(
          `Local model returned HTTP ${response.status}.`,
          'AI_HTTP_ERROR',
          response.status
        );
      }

      let payload: ChatCompletionPayload;
      try {
        payload = (await response.json()) as ChatCompletionPayload;
      } catch {
        throw new AiProviderError(
          'Local model returned an unreadable payload.',
          'AI_INVALID_RESPONSE'
        );
      }

      const text = payload?.choices?.[0]?.message?.content;
      if (typeof text !== 'string' || !text.trim()) {
        throw new AiProviderError(
          'Local model returned an empty completion.',
          'AI_EMPTY_RESPONSE'
        );
      }

      return {
        text: text.trim(),
        model: typeof payload.model === 'string' ? payload.model : model,
        degraded: false,
        latencyMs: Date.now() - startedAt,
      };
    },
  };
}

/**
 * Deterministic provider for tests and offline builds. It returns a fixed
 * canned answer and ALWAYS flags `degraded: true`, so no caller can mistake a
 * stub answer for a model answer.
 */
export function createStubAiProvider(
  canned = 'Ask Tuma is running without a language model in this environment.'
): AiProvider {
  return {
    kind: 'local-fallback',
    isConfigured: false,

    async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
      const lastUser = [...request.messages].reverse().find((m) => m.role === 'user');
      return {
        text: lastUser ? `${canned} (echo: ${lastUser.content.slice(0, 120)})` : canned,
        model: 'stub:no-model',
        degraded: true,
        reason: 'AI_NOT_CONFIGURED',
        latencyMs: 0,
      };
    },
  };
}
