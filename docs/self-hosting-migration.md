# TUMA — Self-hosting migration

Status of the migration away from Google/Firebase toward a self-hosted stack.

## Architecture

```
src/services/
  backend/
    ports.ts            Vendor-neutral interfaces (DataStore / AuthProvider / AIProvider / FunctionsProvider)
    firebaseAdapter.ts  Firebase implementation      ← default today
    postgresAdapter.ts  Postgres implementation      ← new
    memoryAdapter.ts    In-memory implementation     ← tests / offline
    aiAdapter.ts        OpenAI-compatible AI impl    ← Ollama / llama.cpp / vLLM
    index.ts            getBackend() + getAiProvider() resolvers
server/
  auth-server.ts        Self-hosted auth + document API (node:http + pg)
db/
  schema.sql            Postgres schema
```

Application code should depend on the ports via `getBackend()`, never on
`firebase/*` directly.

## The AI port

`AIProvider` is the fourth port. It is deliberately thin — one method:

```ts
interface AiProvider {
  readonly kind: 'openai-compatible' | 'ollama' | 'local-fallback';
  readonly isConfigured: boolean;
  complete(request: AiCompletionRequest): Promise<AiCompletionResult>;
}
```

`createFetchAiProvider()` speaks the OpenAI `/chat/completions` wire format, so
Ollama, llama.cpp server, vLLM, LM Studio and hosted gateways all work without a
vendor SDK. Resolution order for `getAiProvider()`:

1. A provider passed to `configureAi(provider)` (tests, custom wiring).
2. `VITE_AI_BASE_URL` / `VITE_AI_MODEL` / `VITE_AI_API_KEY`.
3. `http://127.0.0.1:11434/v1` with model `tuma-local`.

Failures are typed, not silent: `AI_UNREACHABLE`, `AI_TIMEOUT`,
`AI_HTTP_ERROR`, `AI_INVALID_RESPONSE`, `AI_EMPTY_RESPONSE`.

**Degradation contract.** When the model cannot answer, the server returns the
deterministic FAQ text with `degraded: true` and a `reason`. That flag survives
all the way to the UI, which must show the answer as a fallback rather than as a
model answer. `createStubAiProvider()` always sets `degraded: true` for exactly
this reason — a stub can never masquerade as a model.

## Selecting a backend

| `VITE_BACKEND` | Backend | Use |
|---|---|---|
| `firebase` (default) | Firestore + Firebase Auth | current production |
| `postgres` | Postgres + self-hosted auth | target self-hosted |
| `memory` | in-process Map | tests, offline dev |

For `postgres`, wire the SQL client during bootstrap (the browser bundle must
never import `pg`):

```ts
import { configurePostgres } from './src/services/backend';

configurePostgres({
  client: sqlClient,                       // anything with query(text, params)
  authBaseUrl: 'http://127.0.0.1:8787',
  apiBaseUrl:  'http://127.0.0.1:8787',
});
```

## Running the self-hosted stack

```bash
# 1. Database
createdb tuma
psql "$DATABASE_URL" -f db/schema.sql

# 2. Auth + document API
export DATABASE_URL=postgres://user:pass@127.0.0.1:5432/tuma
export JWT_SECRET="$(openssl rand -base64 48)"
npm run server:auth

# 3. Local AI (Ollama example)
ollama pull llama3.2
export TUMA_AI_BASE_URL=http://127.0.0.1:11434/v1
export TUMA_AI_MODEL=llama3.2

# 4. App
VITE_BACKEND=postgres npm run dev
```

## Security model

Firestore rules (`firestore.rules`) are replaced by **server-side authorisation**
in `server/auth-server.ts`:

- `canAccess(account, op, path)` — deny-by-default, centralised.
- Row-level ownership for `users/{id}` enforced in the `/documents/get` handler.
- Passwords: bcrypt, cost 12.
- Access tokens: HS256 JWT, 15 min. Refresh tokens: opaque, SHA-256 hashed at
  rest, revocable, 30 days.
- Login uses a constant-work comparison so account existence is not leaked.

## What is NOT done yet

- **Live queries** — `onSnapshot` is not implemented on the Postgres adapter
  (needs `LISTEN/NOTIFY`). Firestore remains the only provider with live updates.
- **Service migration** — the ~20 `src/services/*.ts` modules still import
  `firebase/firestore` directly. The ports exist and are tested; migrating each
  service is mechanical but not yet done.
- **Google OAuth** — `AuthService.signInWithGoogle` still uses Firebase's Google
  provider. Email/password works on both backends.
- **Storage** — file uploads are not abstracted yet.
- **Data migration** — no Firestore → Postgres data transfer script.

## Verification

```bash
npm run lint      # tsc --noEmit          -> 0 errors
npm run build     # tsc && vite build      -> exit 0
npm test          # emulators:exec + vitest -> 50 files / 508 tests, all passing
```

`npm test` must be the entry point: it wraps vitest in `firebase emulators:exec`.
Running bare `npx vitest run` leaves the 9 `*.rules.test.ts` files failing with
`ECONNREFUSED 127.0.0.1:8088`, because they need the Firestore emulator. If the
suite fails with emulator connection errors, check for an orphaned `java`
process holding port 8088 before assuming a code regression.

Adapter, Postgres, auth-server and AI-client tests live in
`src/services/backend/__tests__/` and under `src/__tests__/`.
