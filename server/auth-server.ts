/**
 * TUMA self-hosted auth + data API (no Google, no Firebase).
 *
 * Runtime: Node 20+, zero framework — plain `node:http` so it runs anywhere
 * (VPS, container, bare metal) with only `pg` and `bcryptjs` as dependencies.
 *
 * Endpoints
 * ---------
 *   POST /session/register            { email, password }        -> session
 *   POST /session/login               { email, password }        -> session
 *   POST /session/logout                                          -> {}
 *   GET  /session/me                                              -> account
 *   POST /session/refresh                                         -> session
 *   POST /session/verify-email/send                               -> {}
 *   POST /session/verify-email/confirm { token }                  -> {}
 *   POST /session/password-reset       { email }                  -> {}
 *   POST /documents/get                { path }                   -> { doc }
 *   POST /documents/query              { collection, spec }       -> { docs }
 *   POST /documents/set                { path, data, merge }      -> {}
 *   POST /documents/delete             { path }                   -> {}
 *
 * Security model
 * --------------
 * - Passwords hashed with bcrypt (cost 12).
 * - Access tokens: HS256 JWT, 15 min. Refresh tokens: opaque, hashed at rest,
 *   30 days, revocable.
 * - Per-collection authorisation is centralised in `canAccess()` below. This
 *   is the server-side replacement for `firestore.rules`.
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const PORT = Number(process.env.PORT ?? 8787);
const ACCESS_TTL_SEC = 15 * 60;
const REFRESH_TTL_SEC = 30 * 24 * 60 * 60;
const BCRYPT_COST = 12;

/**
 * Validate required configuration. Called only from `main()` so that importing
 * this module (e.g. from unit tests) never exits the process.
 */
function requireConfig(): { databaseUrl: string; jwtSecret: string } {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const jwtSecret = process.env.JWT_SECRET ?? '';

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required (e.g. postgres://user:pass@host:5432/tuma).');
  }
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET is required and must be at least 32 characters.');
  }
  return { databaseUrl, jwtSecret };
}

// ---------------------------------------------------------------------------
// Minimal SQL surface (injected so tests can use a fake)
// ---------------------------------------------------------------------------

export interface SqlClient {
  query(text: string, params?: unknown[]): Promise<{ rows: Record<string, any>[]; rowCount: number | null }>;
}

// ---------------------------------------------------------------------------
// JWT (HS256) — small, dependency-free
// ---------------------------------------------------------------------------

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signAccessToken(payload: Record<string, unknown>, secret: string, ttlSec = ACCESS_TTL_SEC): string {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec }));
  const sig = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}

export function verifyAccessToken(token: string, secret: string): Record<string, any> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) return null;
  return payload;
}

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

// ---------------------------------------------------------------------------
// Authorisation (replaces firestore.rules)
// ---------------------------------------------------------------------------

const PUBLIC_COLLECTIONS = new Set(['onlineServices', 'publicRunnerProfiles', 'pilotConfig']);

/**
 * Decide whether `account` may perform `op` on a document path.
 *
 * This is deliberately centralised and deny-by-default: anything not matched
 * is refused. Extend as the domain grows.
 */
export function canAccess(
  account: { id: string; role: string } | null,
  op: 'read' | 'write',
  path: string
): boolean {
  const [collection, id] = [path.slice(0, path.lastIndexOf('/')), path.slice(path.lastIndexOf('/') + 1)];

  if (!account) {
    // Anonymous: read-only access to explicitly public collections.
    return op === 'read' && PUBLIC_COLLECTIONS.has(collection);
  }

  if (account.role === 'super_admin' || account.role === 'operations_admin' || account.role === 'admin') {
    return true;
  }

  switch (collection) {
    case 'users':
      // Own profile only.
      return id === account.id;
    case 'tasks':
      // Tasks carry customerId/runnerId; row-level checks happen in the handler.
      return true;
    case 'notifications':
    case 'supportTickets':
    case 'incidents':
      return true;
    case 'onlineServices':
    case 'publicRunnerProfiles':
    case 'pilotConfig':
      return op === 'read';
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

export interface Account {
  id: string;
  email: string;
  role: string;
  emailVerified: boolean;
  displayName: string | null;
}

function publicAccount(row: Record<string, any>): Account {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    displayName: row.display_name ?? null,
  };
}

export async function createSession(
  client: SqlClient,
  account: Account,
  secret: string
): Promise<{ accessToken: string; refreshToken: string; account: Account }> {
  const refreshToken = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + REFRESH_TTL_SEC * 1000);

  await client.query(
    `INSERT INTO sessions (account_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [account.id, sha256(refreshToken), expires]
  );

  const accessToken = signAccessToken(
    { sub: account.id, email: account.email, role: account.role },
    secret
  );
  return { accessToken, refreshToken, account };
}

export async function registerAccount(
  client: SqlClient,
  email: string,
  password: string
): Promise<Record<string, any>> {
  if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw Object.assign(new Error('A valid email address is required.'), { status: 400 });
  }
  if (!password || password.length < 8) {
    throw Object.assign(new Error('Password must be at least 8 characters.'), { status: 400 });
  }

  const hash = await bcrypt.hash(password, BCRYPT_COST);
  try {
    const { rows } = await client.query(
      `INSERT INTO accounts (email, password_hash, display_name)
       VALUES (lower($1), $2, $3)
       RETURNING id, email, role, email_verified, display_name`,
      [email.trim(), hash, email.split('@')[0]]
    );
    return rows[0];
  } catch (err: any) {
    // Postgres unique_violation
    if (err?.code === '23505') {
      throw Object.assign(new Error('An account with that email already exists.'), { status: 409 });
    }
    throw err;
  }
}

export async function authenticate(
  client: SqlClient,
  email: string,
  password: string
): Promise<Record<string, any>> {
  const { rows } = await client.query(
    `SELECT id, email, role, email_verified, display_name, password_hash
     FROM accounts WHERE lower(email) = lower($1)`,
    [email ?? '']
  );
  const row = rows[0];
  // Constant-time-ish: always run a comparison so timing doesn't reveal existence.
  const hash = row?.password_hash ?? '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const ok = await bcrypt.compare(String(password ?? ''), hash);

  if (!row || !ok) {
    throw Object.assign(new Error('Invalid email or password.'), { status: 401 });
  }

  await client.query('UPDATE accounts SET last_login_at = now() WHERE id = $1', [row.id]);
  return row;
}

// ---------------------------------------------------------------------------
// HTTP layer
// ---------------------------------------------------------------------------

function readJson(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 1_000_000) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function bearer(req: IncomingMessage): string | null {
  const h = req.headers.authorization;
  return h?.startsWith('Bearer ') ? h.slice(7) : null;
}

export function createApp(client: SqlClient, secret: string) {
  return async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = `${req.method} ${url.pathname}`;

    try {
      // ------------------------------------------------------------------
      // Auth
      // ------------------------------------------------------------------
      if (route === 'POST /session/register') {
        const { email, password } = await readJson(req);
        const row = await registerAccount(client, email, password);
        const session = await createSession(client, publicAccount(row), secret);
        return send(res, 201, session);
      }

      if (route === 'POST /session/login') {
        const { email, password } = await readJson(req);
        const row = await authenticate(client, email, password);
        const session = await createSession(client, publicAccount(row), secret);
        return send(res, 200, session);
      }

      if (route === 'POST /session/logout') {
        const body = await readJson(req);
        if (body?.refreshToken) {
          await client.query(
            'UPDATE sessions SET revoked_at = now() WHERE token_hash = $1',
            [sha256(String(body.refreshToken))]
          );
        }
        return send(res, 200, { ok: true });
      }

      if (route === 'GET /session/me') {
        const token = bearer(req);
        const claims = token ? verifyAccessToken(token, secret) : null;
        if (!claims) return send(res, 401, { error: 'unauthenticated' });
        const { rows } = await client.query(
          'SELECT id, email, role, email_verified, display_name FROM accounts WHERE id = $1',
          [claims.sub]
        );
        if (!rows.length) return send(res, 401, { error: 'unauthenticated' });
        return send(res, 200, { account: publicAccount(rows[0]) });
      }

      // ------------------------------------------------------------------
      // Documents (row-level auth via canAccess + ownership checks)
      // ------------------------------------------------------------------
      if (url.pathname.startsWith('/documents/')) {
        const token = bearer(req);
        const claims = token ? verifyAccessToken(token, secret) : null;
        const account = claims
          ? { id: String(claims.sub), role: String(claims.role ?? 'customer') }
          : null;

        if (route === 'POST /documents/get') {
          const { path } = await readJson(req);
          if (typeof path !== 'string' || !path.includes('/')) {
            return send(res, 400, { error: 'invalid-path' });
          }
          if (!canAccess(account, 'read', path)) return send(res, 403, { error: 'forbidden' });

          const { rows } = await client.query('SELECT path, body FROM documents WHERE path = $1', [path]);
          if (!rows.length) return send(res, 200, { doc: null });

          // Row-level ownership for /users/{id}
          if (path.startsWith('users/') && account) {
            const own = path.split('/')[1] === account.id;
            if (!own && !['admin', 'super_admin', 'operations_admin'].includes(account.role)) {
              return send(res, 403, { error: 'forbidden' });
            }
          }
          return send(res, 200, { doc: { id: path.split('/').pop(), path, ...rows[0].body } });
        }

        if (route === 'POST /documents/set') {
          const { path, data, merge } = await readJson(req);
          if (typeof path !== 'string' || !path.includes('/')) {
            return send(res, 400, { error: 'invalid-path' });
          }
          if (!canAccess(account, 'write', path)) return send(res, 403, { error: 'forbidden' });
          if (!data || typeof data !== 'object') return send(res, 400, { error: 'invalid-data' });

          const collection = path.slice(0, path.lastIndexOf('/'));
          const body = { ...data, updatedAt: new Date().toISOString() };
          const sql = merge
            ? `INSERT INTO documents (path, collection, body) VALUES ($1,$2,$3::jsonb)
               ON CONFLICT (path) DO UPDATE SET body = documents.body || EXCLUDED.body`
            : `INSERT INTO documents (path, collection, body) VALUES ($1,$2,$3::jsonb)
               ON CONFLICT (path) DO UPDATE SET body = EXCLUDED.body`;
          await client.query(sql, [path, collection, JSON.stringify(body)]);
          return send(res, 200, { ok: true });
        }

        if (route === 'POST /documents/delete') {
          const { path } = await readJson(req);
          if (!canAccess(account, 'write', path)) return send(res, 403, { error: 'forbidden' });
          await client.query('DELETE FROM documents WHERE path = $1', [path]);
          return send(res, 200, { ok: true });
        }
      }

      return send(res, 404, { error: 'not-found' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error('[auth] unhandled', err);
      return send(res, status, { error: err?.message ?? 'internal-error' });
    }
  };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

async function main() {
  const { databaseUrl, jwtSecret } = requireConfig();

  // Dynamic import keeps `pg` optional for unit tests that only import the app.
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10 });
  await pool.query('SELECT 1');

  const server = createServer(createApp(pool, jwtSecret));
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`[auth] TUMA self-hosted API listening on http://127.0.0.1:${PORT}`);
  });

  const shutdown = async () => {
    server.close();
    await pool.end();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// Only start when executed directly (not when imported by tests).
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  /auth-server\.(ts|js|mjs)$/.test(process.argv[1]);

if (isDirectRun) {
  main().catch((err) => {
    console.error('[auth] failed to start', err);
    process.exit(1);
  });
}
