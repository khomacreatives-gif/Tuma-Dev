/**
 * Backend resolver.
 *
 * Selects the active backend implementation once per process:
 *
 *   VITE_BACKEND=firebase  (default) → Firebase / Firestore
 *   VITE_BACKEND=memory              → in-memory (tests, offline dev)
 *   VITE_BACKEND=postgres            → self-hosted Postgres + local auth
 *
 * Application code should import `getBackend()` instead of `firebase/*`.
 */

import type { AiProvider, Backend } from './ports';
import { createFirebaseBackend } from './firebaseAdapter';
import { MemoryBackend } from './memoryAdapter';
import { createPostgresBackend, type SqlClient } from './postgresAdapter';
import { createFetchAiProvider, type FetchAiProviderOptions } from './aiAdapter';

export type BackendName = 'firebase' | 'memory' | 'postgres';

/** Optional Postgres wiring, injected by the host (browser never imports `pg`). */
export interface PostgresWiring {
  client: SqlClient;
  authBaseUrl: string;
  apiBaseUrl: string;
  /** Optional: attach an AI provider to the same backend. */
  ai?: AiProvider;
}

let postgresWiring: PostgresWiring | null = null;

/** Process-wide AI provider override, set via `configureAi`. */
let aiOverride: AiProvider | null = null;

/**
 * Register an AI provider. Passing `null` restores the default, which is
 * derived from `VITE_AI_BASE_URL` / `VITE_AI_MODEL` (see `getAiProvider`).
 */
export function configureAi(provider: AiProvider | null): void {
  aiOverride = provider;
  if (cached) cached = { ...cached, ai: provider ?? undefined };
}

/**
 * Register the Postgres SQL client + API endpoints.
 *
 * Kept as an injection point because `pg` is a Node-only package — the browser
 * bundle must never import it directly. In a self-hosted build this is called
 * once during bootstrap (see docs/self-hosting-migration.md).
 */
export function configurePostgres(wiring: PostgresWiring): void {
  postgresWiring = wiring;
  cached = null;
}

function readRequestedBackend(): BackendName {
  const raw =
    (typeof import.meta !== 'undefined' && (import.meta as any)?.env?.VITE_BACKEND) ||
    (typeof process !== 'undefined' && process?.env?.VITE_BACKEND) ||
    'firebase';
  const value = String(raw).trim().toLowerCase();
  if (value === 'memory' || value === 'postgres' || value === 'firebase') {
    return value;
  }
  return 'firebase';
}

let cached: Backend | null = null;

function readEnv(key: string): string | undefined {
  const fromVite =
    typeof import.meta !== 'undefined' ? (import.meta as any)?.env?.[key] : undefined;
  if (fromVite) return String(fromVite);
  const fromNode =
    typeof process !== 'undefined' ? process?.env?.[key] : undefined;
  return fromNode ? String(fromNode) : undefined;
}

/**
 * Resolve the AI provider. Defaults to the OpenAI-compatible adapter pointed at
 * `VITE_AI_BASE_URL` (Ollama's `http://127.0.0.1:11434/v1` when unset).
 *
 * The browser may only call the model through the `/api/ask-tuma` proxy; this
 * provider exists so that server-side code and tests share one interface
 * instead of each importing a vendor SDK.
 */
export function getAiProvider(options: FetchAiProviderOptions = {}): AiProvider {
  if (aiOverride) return aiOverride;
  return createFetchAiProvider({
    baseUrl: options.baseUrl ?? readEnv('VITE_AI_BASE_URL'),
    model: options.model ?? readEnv('VITE_AI_MODEL'),
    apiKey: options.apiKey ?? readEnv('VITE_AI_API_KEY'),
    timeoutMs: options.timeoutMs,
    fetchFn: options.fetchFn,
  });
}

export function getBackend(): Backend {
  if (cached) return cached;

  switch (readRequestedBackend()) {
    case 'memory': {
      const base = new MemoryBackend().asBackend();
      cached = aiOverride ? { ...base, ai: aiOverride } : base;
      break;
    }
    case 'postgres': {
      if (!postgresWiring) {
        throw new Error(
          '[TUMA backend] VITE_BACKEND=postgres requested but no Postgres wiring was configured. ' +
            'Call configurePostgres({ client, authBaseUrl, apiBaseUrl }) during bootstrap.'
        );
      }
      const base = createPostgresBackend(postgresWiring.client, {
        authBaseUrl: postgresWiring.authBaseUrl,
        apiBaseUrl: postgresWiring.apiBaseUrl,
      });
      const ai = aiOverride ?? postgresWiring.ai;
      cached = ai ? { ...base, ai } : base;
      break;
    }
    case 'firebase':
    default: {
      const base = createFirebaseBackend();
      cached = aiOverride ? { ...base, ai: aiOverride } : base;
      break;
    }
  }
  return cached;
}

/** Test helper: drop the memoised backend. */
export function resetBackend(): void {
  cached = null;
}

export function getBackendName(): BackendName {
  return readRequestedBackend();
}

export * from './ports';
export {
  AiProviderError,
  AI_DEFAULT_BASE_URL,
  AI_DEFAULT_MODEL,
  AI_DEFAULT_TIMEOUT_MS,
  createFetchAiProvider,
  createStubAiProvider,
  normalizeBaseUrl,
  type FetchAiProviderOptions,
} from './aiAdapter';
