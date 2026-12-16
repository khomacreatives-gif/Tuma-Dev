/**
 * TUMA Backend Ports (adapter layer)
 * ==================================
 *
 * Vendor-neutral interfaces for the three backend capabilities the app needs:
 *
 *   1. DataStore  — document persistence + live queries
 *   2. AuthProvider — identity, sessions, tokens
 *   3. FunctionsProvider — server-side callable operations
 *
 * Why this exists
 * ---------------
 * The application code currently talks to Firebase directly from ~20 service
 * modules. That makes the vendor impossible to replace without a rewrite.
 * These ports let us put each provider behind a stable contract:
 *
 *   FirebaseProvider  (today)  ──┐
 *                                 ├──► DataStore / AuthProvider / Functions
 *   PostgresProvider  (step 3)  ──┘
 *
 * The chosen implementation is resolved once, via `getBackend()` in
 * `src/services/backend/index.ts`, driven by `VITE_BACKEND`.
 *
 * Design rules
 * ------------
 * - No Firebase types may leak through these interfaces.
 * - Query filters/orders/limits are expressed as plain data, not builder objects.
 * - Timestamps use a abstract `AdapterTimestamp` wrapper so providers can map
 *   to their native type (Firestore Timestamp, Postgres timestamptz, …).
 */

// ---------------------------------------------------------------------------
// Query model
// ---------------------------------------------------------------------------

export type FilterOp =
  | '=='
  | '!='
  | '<'
  | '<='
  | '>'
  | '>='
  | 'in'
  | 'not-in'
  | 'array-contains'
  | 'array-contains-any';

export interface QueryFilter {
  field: string;
  op: FilterOp;
  value: unknown;
}

export interface QueryOrder {
  field: string;
  direction: 'asc' | 'desc';
}

export interface QuerySpec {
  filters?: QueryFilter[];
  orders?: QueryOrder[];
  limit?: number;
  startAfter?: unknown;
}

// ---------------------------------------------------------------------------
// Snapshot model
// ---------------------------------------------------------------------------

export interface DocumentSnapshot<T = Record<string, unknown>> {
  id: string;
  /** Path such as `tasks/abc123`. */
  path: string;
  exists: boolean;
  data(): T | undefined;
}

export interface QuerySnapshot<T = Record<string, unknown>> {
  docs: DocumentSnapshot<T>[];
  empty: boolean;
  size: number;
}

export type Unsubscribe = () => void;

/** Opaque wrapper for a server-assigned timestamp. */
export interface AdapterTimestamp {
  readonly _kind: 'timestamp';
  /** Milliseconds since epoch, for interop and sorting. */
  toMillis(): number;
  toDate(): Date;
}

// ---------------------------------------------------------------------------
// DataStore port
// ---------------------------------------------------------------------------

export interface DataStore {
  readonly kind: 'firestore' | 'postgres' | 'memory';

  /** Build a document reference handle (no I/O). */
  doc(path: string): DocumentRef;
  /** Build a collection reference handle (no I/O). */
  collection(path: string): CollectionRef;

  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
  writeBatch(): WriteBatch;

  /** Sentinel used in place of `serverTimestamp()`. */
  readonly serverTimestamp: unknown;
  /** Sentinel used for atomic numeric increment. */
  increment(by: number): unknown;
  arrayUnion(values: unknown[]): unknown;
  arrayRemove(values: unknown[]): unknown;
}

export interface DocumentRef {
  readonly id: string;
  readonly path: string;
  get(): Promise<DocumentSnapshot>;
  set(data: Record<string, unknown>, options?: { merge?: boolean }): Promise<void>;
  update(data: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
  onSnapshot(
    next: (snap: DocumentSnapshot) => void,
    error?: (err: Error) => void
  ): Unsubscribe;
}

export interface CollectionRef {
  readonly path: string;
  /** Child document by id. */
  doc(id: string): DocumentRef;
  /** Generate a new document ref with a fresh id (no write). */
  newDoc(): DocumentRef;
  add(data: Record<string, unknown>): Promise<DocumentRef>;
  query(spec?: QuerySpec): QueryRef;
}

export interface QueryRef {
  get(): Promise<QuerySnapshot>;
  onSnapshot(
    next: (snap: QuerySnapshot) => void,
    error?: (err: Error) => void
  ): Unsubscribe;
}

export interface Transaction {
  get(ref: DocumentRef | CollectionRef): Promise<DocumentSnapshot | QuerySnapshot>;
  set(ref: DocumentRef, data: Record<string, unknown>, options?: { merge?: boolean }): void;
  update(ref: DocumentRef, data: Record<string, unknown>): void;
  delete(ref: DocumentRef): void;
}

export interface WriteBatch {
  set(ref: DocumentRef, data: Record<string, unknown>, options?: { merge?: boolean }): WriteBatch;
  update(ref: DocumentRef, data: Record<string, unknown>): WriteBatch;
  delete(ref: DocumentRef): WriteBatch;
  commit(): Promise<void>;
}

// ---------------------------------------------------------------------------
// Auth port
// ---------------------------------------------------------------------------

export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  photoURL: string | null;
  /** Provider-issued token. Required by server-side authorisation. */
  getIdToken(forceRefresh?: boolean): Promise<string>;
  reload(): Promise<void>;
}

export interface AuthProvider {
  readonly kind: 'firebase' | 'oidc' | 'local';

  readonly currentUser: AuthUser | null;

  onAuthStateChanged(next: (user: AuthUser | null) => void): Unsubscribe;

  signInWithEmail(email: string, password: string): Promise<AuthUser>;
  signUpWithEmail(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;

  sendEmailVerification(): Promise<void>;
  sendPasswordResetEmail(email: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// AI port
// ---------------------------------------------------------------------------

/**
 * A single turn of model conversation. Deliberately provider-neutral: the
 * Gemini `user`/`model` vocabulary and the OpenAI `user`/`assistant` vocabulary
 * both map onto this without leaking either name into callers.
 */
export interface AiChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiCompletionRequest {
  /** Turns to send, oldest first. The final turn is the user's question. */
  messages: AiChatTurn[];
  /** Optional system/behaviour instruction. */
  system?: string;
  /** Overrides the provider's default model for this one call. */
  model?: string;
  temperature?: number;
  maxTokens?: number;
  /** Abort a slow local model rather than hanging the request. */
  timeoutMs?: number;
}

export interface AiCompletionResult {
  text: string;
  model: string;
  /**
   * Present when the provider could not reach the model and returned a
   * deterministic fallback instead. Callers MUST surface this to the user —
   * a degraded answer must never be presented as a model answer.
   */
  degraded?: boolean;
  /** Machine-readable cause when `degraded` is true (e.g. `AI_TIMEOUT`). */
  reason?: string;
  latencyMs?: number;
}

export interface AiProvider {
  readonly kind: 'openai-compatible' | 'ollama' | 'local-fallback';

  /** True when a real model is configured and reachable in principle. */
  readonly isConfigured: boolean;

  complete(request: AiCompletionRequest): Promise<AiCompletionResult>;
}

// ---------------------------------------------------------------------------
// Functions port
// ---------------------------------------------------------------------------

export interface FunctionsProvider {
  readonly kind: 'firebase-functions' | 'http';

  /** Invoke a server-side callable operation and return its payload. */
  call<TRequest = Record<string, unknown>, TResponse = unknown>(
    name: string,
    data?: TRequest
  ): Promise<TResponse>;
}

// ---------------------------------------------------------------------------
// Composite backend
// ---------------------------------------------------------------------------

export interface Backend {
  readonly label: 'firebase' | 'postgres' | 'memory';
  readonly data: DataStore;
  readonly auth: AuthProvider;
  readonly functions: FunctionsProvider;
  /** Optional: not every deployment serves chat. */
  readonly ai?: AiProvider;
}
