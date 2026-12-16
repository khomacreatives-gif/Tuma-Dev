/**
 * Postgres implementation of the backend ports (self-hosted, no Google).
 *
 * Storage model: a document table (`db/schema.sql`) keyed by the app's existing
 * path convention (`tasks/abc123`), with the payload in a `jsonb` column. This
 * keeps service code identical while removing the vendor.
 *
 * The `pg` client is injected (`SqlClient`) so the translation logic can be
 * unit-tested without a live database — see __tests__/postgresAdapter.test.ts.
 */

import type {
  AuthProvider,
  AuthUser,
  Backend,
  CollectionRef,
  DataStore,
  DocumentRef,
  DocumentSnapshot,
  FunctionsProvider,
  QueryRef,
  QuerySnapshot,
  QuerySpec,
  Transaction,
  WriteBatch,
} from './ports';

// ---------------------------------------------------------------------------
// Minimal SQL client surface (satisfied by `pg.Pool`, or a fake in tests)
// ---------------------------------------------------------------------------

export interface SqlResult {
  rows: Record<string, any>[];
  rowCount: number | null;
}

export interface SqlClient {
  query(text: string, params?: unknown[]): Promise<SqlResult>;
}

// ---------------------------------------------------------------------------
// Query translation
// ---------------------------------------------------------------------------

export interface CompiledQuery {
  text: string;
  params: unknown[];
}

/**
 * Compile a QuerySpec into parameterised SQL.
 *
 * Field access goes through `body->>'field'` (text). Numeric/boolean fields are
 * cast by the caller when needed; for ordering we cast to text-comparable JSON
 * first to keep behaviour predictable across types.
 *
 * Operators are mapped to a whitelist — no string interpolation of SQL, ever.
 */
export function compileQuery(collection: string, spec?: QuerySpec): CompiledQuery {
  const params: unknown[] = [];
  const where: string[] = [];
  const push = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };

  const baseText = `SELECT path, body FROM documents WHERE collection = ${push(collection)}`;

  for (const f of spec?.filters ?? []) {
    const fieldExpr = `body->>${push(f.field)}`;
    switch (f.op) {
      case '==':
        where.push(`${fieldExpr} = ${push(String(f.value))}`);
        break;
      case '!=':
        where.push(`(${fieldExpr} IS NULL OR ${fieldExpr} <> ${push(String(f.value))})`);
        break;
      case '<':
        where.push(`${fieldExpr} < ${push(String(f.value))}`);
        break;
      case '<=':
        where.push(`${fieldExpr} <= ${push(String(f.value))}`);
        break;
      case '>':
        where.push(`${fieldExpr} > ${push(String(f.value))}`);
        break;
      case '>=':
        where.push(`${fieldExpr} >= ${push(String(f.value))}`);
        break;
      case 'in': {
        const arr = Array.isArray(f.value) ? f.value : [];
        if (arr.length === 0) {
          where.push('FALSE');
          break;
        }
        const list = arr.map((v) => push(String(v))).join(', ');
        where.push(`${fieldExpr} IN (${list})`);
        break;
      }
      case 'not-in': {
        const arr = Array.isArray(f.value) ? f.value : [];
        if (arr.length === 0) break;
        const list = arr.map((v) => push(String(v))).join(', ');
        where.push(`(${fieldExpr} IS NULL OR ${fieldExpr} NOT IN (${list}))`);
        break;
      }
      case 'array-contains': {
        // body->'field' @> '["value"]'
        where.push(`body->${push(f.field)} @> ${push(JSON.stringify([f.value]))}::jsonb`);
        break;
      }
      case 'array-contains-any': {
        const arr = Array.isArray(f.value) ? f.value : [];
        if (arr.length === 0) {
          where.push('FALSE');
          break;
        }
        where.push(`body->${push(f.field)} ?| ${push(arr.map(String))}::text[]`);
        break;
      }
    }
  }

  let text = baseText;
  if (where.length) text += ` AND ${where.join(' AND ')}`;

  const orders = spec?.orders ?? [];
  if (orders.length) {
    const clauses = orders
      .filter((o) => /^[A-Za-z0-9_.-]+$/.test(o.field)) // guard dynamic key
      .map((o) => `body->>${push(o.field)} ${o.direction === 'desc' ? 'DESC' : 'ASC'}`);
    if (clauses.length) text += ` ORDER BY ${clauses.join(', ')}`;
  }

  if (typeof spec?.limit === 'number' && spec.limit > 0) {
    text += ` LIMIT ${push(Math.floor(spec.limit))}`;
  }

  return { text, params };
}

function rowToSnapshot(row: Record<string, any>): DocumentSnapshot {
  return {
    id: String(row.path).split('/').pop() ?? '',
    path: row.path,
    exists: true,
    data: () => row.body,
  };
}

function upsertSql(path: string, collectionName: string, merge: boolean): string {
  if (merge) {
    return `INSERT INTO documents (path, collection, body)
            VALUES ($1, $2, $3::jsonb)
            ON CONFLICT (path) DO UPDATE
              SET body = documents.body || EXCLUDED.body`;
  }
  return `INSERT INTO documents (path, collection, body)
          VALUES ($1, $2, $3::jsonb)
          ON CONFLICT (path) DO UPDATE SET body = EXCLUDED.body`;
}

function splitPath(path: string): { collection: string; id: string } {
  const idx = path.lastIndexOf('/');
  return {
    collection: idx === -1 ? path : path.slice(0, idx),
    id: idx === -1 ? '' : path.slice(idx + 1),
  };
}

// ---------------------------------------------------------------------------
// DataStore
// ---------------------------------------------------------------------------

class PostgresDocumentRef implements DocumentRef {
  constructor(
    private readonly client: SqlClient,
    readonly path: string
  ) {}

  get id() {
    return splitPath(this.path).id;
  }

  async get(): Promise<DocumentSnapshot> {
    const { rows } = await this.client.query(
      'SELECT path, body FROM documents WHERE path = $1',
      [this.path]
    );
    if (!rows.length) {
      return { id: this.id, path: this.path, exists: false, data: () => undefined };
    }
    return rowToSnapshot(rows[0]);
  }

  async set(data: Record<string, unknown>, options?: { merge?: boolean }) {
    const { collection: col } = splitPath(this.path);
    await this.client.query(upsertSql(this.path, col, Boolean(options?.merge)), [
      this.path,
      col,
      JSON.stringify(data),
    ]);
  }

  async update(data: Record<string, unknown>) {
    const { rowCount } = await this.client.query(
      'UPDATE documents SET body = body || $2::jsonb WHERE path = $1',
      [this.path, JSON.stringify(data)]
    );
    if (!rowCount) throw new Error(`No document to update: ${this.path}`);
  }

  async delete() {
    await this.client.query('DELETE FROM documents WHERE path = $1', [this.path]);
  }

  onSnapshot(next: (snap: DocumentSnapshot) => void): () => void {
    // Live queries on Postgres require LISTEN/NOTIFY; not wired yet.
    void this.get().then(next);
    throw new Error(
      '[PostgresAdapter] onSnapshot is not implemented yet. Use polling or add LISTEN/NOTIFY.'
    );
  }
}

class PostgresQueryRef implements QueryRef {
  constructor(
    private readonly client: SqlClient,
    private readonly collectionName: string,
    private readonly spec?: QuerySpec
  ) {}

  async get(): Promise<QuerySnapshot> {
    const { text, params } = compileQuery(this.collectionName, this.spec);
    const { rows } = await this.client.query(text, params);
    const docs = rows.map(rowToSnapshot);
    return { docs, empty: docs.length === 0, size: docs.length };
  }

  onSnapshot(): () => void {
    throw new Error(
      '[PostgresAdapter] onSnapshot is not implemented yet. Use polling or add LISTEN/NOTIFY.'
    );
  }
}

class PostgresCollectionRef implements CollectionRef {
  constructor(
    private readonly client: SqlClient,
    readonly path: string
  ) {}

  doc(id: string) {
    return new PostgresDocumentRef(this.client, `${this.path}/${id}`);
  }

  newDoc() {
    // Postgres generates the canonical UUID on insert; we still need a path.
    const id = globalThis.crypto?.randomUUID?.() ?? `tmp-${Date.now()}`;
    return new PostgresDocumentRef(this.client, `${this.path}/${id}`);
  }

  async add(data: Record<string, unknown>) {
    const ref = this.newDoc();
    await ref.set(data);
    return ref;
  }

  query(spec?: QuerySpec) {
    return new PostgresQueryRef(this.client, this.path, spec);
  }
}

export class PostgresDataStore implements DataStore {
  readonly kind = 'postgres' as const;

  constructor(private readonly client: SqlClient) {}

  doc(path: string) {
    return new PostgresDocumentRef(this.client, path);
  }
  collection(path: string) {
    return new PostgresCollectionRef(this.client, path);
  }
  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    await this.client.query('BEGIN');
    try {
      const tx: Transaction = {
        get: async (ref: any) => ref.get(),
        set: (ref: any, data: any, options: any) => {
          void ref.set(data, options);
        },
        update: (ref: any, data: any) => {
          void ref.update(data);
        },
        delete: (ref: any) => {
          void ref.delete();
        },
      };
      const result = await fn(tx);
      await this.client.query('COMMIT');
      return result;
    } catch (err) {
      await this.client.query('ROLLBACK');
      throw err;
    }
  }
  writeBatch(): WriteBatch {
    const ops: (() => Promise<unknown>)[] = [];
    const self = this;
    const b: WriteBatch = {
      set(ref, data, options) {
        ops.push(() => (ref as PostgresDocumentRef).set(data, options));
        return b;
      },
      update(ref, data) {
        ops.push(() => (ref as PostgresDocumentRef).update(data));
        return b;
      },
      delete(ref) {
        ops.push(() => (ref as PostgresDocumentRef).delete());
        return b;
      },
      async commit() {
        await self.client.query('BEGIN');
        try {
          for (const op of ops) await op();
          await self.client.query('COMMIT');
        } catch (e) {
          await self.client.query('ROLLBACK');
          throw e;
        }
      },
    };
    return b;
  }
  readonly serverTimestamp = '__SERVER_TIMESTAMP__';
  increment(by: number) {
    return { __op: 'increment', by };
  }
  arrayUnion(values: unknown[]) {
    return { __op: 'arrayUnion', values };
  }
  arrayRemove(values: unknown[]) {
    return { __op: 'arrayRemove', values };
  }
}

// ---------------------------------------------------------------------------
// Auth / Functions — HTTP-backed stubs (server owns the real logic)
// ---------------------------------------------------------------------------

export interface PostgresAdapterConfig {
  /** Base URL of the self-hosted auth/session API (e.g. http://127.0.0.1:8787). */
  authBaseUrl: string;
  /** Base URL of the self-hosted functions API. */
  apiBaseUrl: string;
}

export class HttpAuthProvider implements AuthProvider {
  readonly kind = 'oidc' as const;
  private user: AuthUser | null = null;

  constructor(private readonly config: PostgresAdapterConfig) {}

  get currentUser() {
    return this.user;
  }

  onAuthStateChanged(next: (u: AuthUser | null) => void) {
    next(this.user);
    return () => {};
  }

  private async post(path: string, body: unknown) {
    const res = await fetch(`${this.config.authBaseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'include',
    });
    if (!res.ok) throw new Error(`Auth request failed (${res.status}) at ${path}`);
    return res.json();
  }

  private toUser(payload: any): AuthUser {
    return {
      uid: payload.id,
      email: payload.email ?? null,
      displayName: payload.displayName ?? null,
      emailVerified: Boolean(payload.emailVerified),
      phoneNumber: null,
      photoURL: null,
      getIdToken: async () => String(payload.accessToken ?? ''),
      reload: async () => {},
    };
  }

  async signInWithEmail(email: string, password: string) {
    const data = await this.post('/session/login', { email, password });
    this.user = this.toUser(data);
    return this.user;
  }
  async signUpWithEmail(email: string, password: string) {
    const data = await this.post('/session/register', { email, password });
    this.user = this.toUser(data);
    return this.user;
  }
  async signOut() {
    await this.post('/session/logout', {});
    this.user = null;
  }
  async sendEmailVerification() {
    await this.post('/session/verify-email/send', {});
  }
  async sendPasswordResetEmail(email: string) {
    await this.post('/session/password-reset', { email });
  }
}

export class HttpFunctionsProvider implements FunctionsProvider {
  readonly kind = 'http' as const;
  constructor(private readonly config: PostgresAdapterConfig) {}
  async call<TRequest, TResponse>(name: string, data?: TRequest): Promise<TResponse> {
    const res = await fetch(`${this.config.apiBaseUrl}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data ?? {}),
      credentials: 'include',
    });
    if (!res.ok) {
      let detail = '';
      try {
        detail = JSON.stringify(await res.json());
      } catch {
        /* ignore */
      }
      throw new Error(`[functions:${name}] ${res.status} ${detail}`);
    }
    return res.json() as Promise<TResponse>;
  }
}

export function createPostgresBackend(
  client: SqlClient,
  config: PostgresAdapterConfig
): Backend {
  return {
    label: 'postgres',
    data: new PostgresDataStore(client),
    auth: new HttpAuthProvider(config),
    functions: new HttpFunctionsProvider(config),
  };
}
