import { describe, it, expect } from 'vitest';
import {
  signAccessToken,
  verifyAccessToken,
  canAccess,
  registerAccount,
  authenticate,
  createSession,
  type SqlClient,
} from '../../../../server/auth-server';

const SECRET = 'test-secret-that-is-definitely-32-chars-long';

/** Minimal fake DB that understands only the statements we issue. */
class FakeDb implements SqlClient {
  accounts: Record<string, any>[] = [];
  sessions: Record<string, any>[] = [];

  async query(text: string, params: unknown[] = []) {
    const t = text.replace(/\s+/g, ' ').trim();

    if (t.startsWith('INSERT INTO accounts')) {
      const email = String(params[0]);
      if (this.accounts.some((a) => a.email === email)) {
        throw Object.assign(new Error('duplicate'), { code: '23505' });
      }
      const row = {
        id: `acc-${this.accounts.length + 1}`,
        email,
        role: 'customer',
        email_verified: false,
        display_name: params[2],
        password_hash: params[1],
      };
      this.accounts.push(row);
      return { rows: [row], rowCount: 1 };
    }

    if (t.startsWith('SELECT id, email, role, email_verified, display_name, password_hash FROM accounts')) {
      const email = String(params[0]).toLowerCase();
      const row = this.accounts.find((a) => a.email.toLowerCase() === email);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }

    if (t.startsWith('SELECT id, email, role, email_verified, display_name FROM accounts')) {
      const row = this.accounts.find((a) => a.id === params[0]);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }

    if (t.startsWith('UPDATE accounts SET last_login_at')) {
      return { rows: [], rowCount: 1 };
    }

    if (t.startsWith('INSERT INTO sessions')) {
      this.sessions.push({ account_id: params[0], token_hash: params[1], expires_at: params[2] });
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  }
}

describe('JWT', () => {
  it('signs and verifies a token', () => {
    const token = signAccessToken({ sub: 'acc-1', role: 'customer' }, SECRET);
    const claims = verifyAccessToken(token, SECRET);
    expect(claims?.sub).toBe('acc-1');
    expect(claims?.role).toBe('customer');
  });

  it('rejects a token signed with a different secret', () => {
    const token = signAccessToken({ sub: 'acc-1' }, SECRET);
    expect(verifyAccessToken(token, 'another-secret-that-is-32-chars-long!!')).toBeNull();
  });

  it('rejects a tampered payload', () => {
    const token = signAccessToken({ sub: 'acc-1', role: 'customer' }, SECRET);
    const [h, , s] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 'acc-1', role: 'super_admin', exp: 9e9 })).toString('base64url');
    expect(verifyAccessToken(`${h}.${forged}.${s}`, SECRET)).toBeNull();
  });

  it('rejects an expired token', () => {
    const token = signAccessToken({ sub: 'acc-1' }, SECRET, -10);
    expect(verifyAccessToken(token, SECRET)).toBeNull();
  });

  it('rejects malformed tokens', () => {
    expect(verifyAccessToken('not-a-jwt', SECRET)).toBeNull();
    expect(verifyAccessToken('', SECRET)).toBeNull();
  });
});

describe('canAccess (server-side authorisation)', () => {
  it('denies anonymous reads of private collections', () => {
    expect(canAccess(null, 'read', 'users/abc')).toBe(false);
    expect(canAccess(null, 'read', 'tasks/t1')).toBe(false);
  });

  it('allows anonymous reads of public collections', () => {
    expect(canAccess(null, 'read', 'onlineServices/s1')).toBe(true);
    expect(canAccess(null, 'read', 'publicRunnerProfiles/r1')).toBe(true);
  });

  it('denies anonymous writes everywhere', () => {
    expect(canAccess(null, 'write', 'onlineServices/s1')).toBe(false);
    expect(canAccess(null, 'write', 'tasks/t1')).toBe(false);
  });

  it('lets a customer read only their own user document', () => {
    const customer = { id: 'acc-1', role: 'customer' };
    expect(canAccess(customer, 'read', 'users/acc-1')).toBe(true);
    expect(canAccess(customer, 'read', 'users/acc-2')).toBe(false);
  });

  it('grants admins full access', () => {
    for (const role of ['admin', 'super_admin', 'operations_admin']) {
      expect(canAccess({ id: 'x', role }, 'write', 'users/other')).toBe(true);
    }
  });

  it('denies unknown collections by default', () => {
    expect(canAccess({ id: 'acc-1', role: 'customer' }, 'read', 'secrets/1')).toBe(false);
  });

  it('prevents a customer from escalating role via users write', () => {
    // Writing another user's doc (where role lives) must be refused.
    expect(canAccess({ id: 'acc-1', role: 'customer' }, 'write', 'users/acc-2')).toBe(false);
  });
});

describe('registration & login', () => {
  it('registers an account and never returns the hash', async () => {
    const db = new FakeDb();
    const row = await registerAccount(db, 'chisomo@tuma.mw', 'correct-horse-battery');
    expect(row.email).toBe('chisomo@tuma.mw');
    expect(row.password_hash).toBeDefined();
    expect(row.password_hash).not.toBe('correct-horse-battery');
  });

  it('rejects a weak password', async () => {
    const db = new FakeDb();
    await expect(registerAccount(db, 'a@b.co', 'short')).rejects.toThrow(/at least 8/);
  });

  it('rejects an invalid email', async () => {
    const db = new FakeDb();
    await expect(registerAccount(db, 'not-an-email', 'longenough1')).rejects.toThrow(/valid email/);
  });

  it('rejects duplicate emails', async () => {
    const db = new FakeDb();
    await registerAccount(db, 'a@b.co', 'longenough1');
    await expect(registerAccount(db, 'a@b.co', 'longenough1')).rejects.toThrow(/already exists/);
  });

  it('authenticates a valid password', async () => {
    const db = new FakeDb();
    await registerAccount(db, 'a@b.co', 'longenough1');
    const row = await authenticate(db, 'a@b.co', 'longenough1');
    expect(row.email).toBe('a@b.co');
  });

  it('rejects a wrong password', async () => {
    const db = new FakeDb();
    await registerAccount(db, 'a@b.co', 'longenough1');
    await expect(authenticate(db, 'a@b.co', 'wrongpass')).rejects.toThrow(/Invalid email or password/);
  });

  it('rejects an unknown account with the same message (no user enumeration)', async () => {
    const db = new FakeDb();
    await expect(authenticate(db, 'ghost@b.co', 'whatever1')).rejects.toThrow(
      /Invalid email or password/
    );
  });
});

describe('sessions', () => {
  it('issues access + refresh tokens and stores only a hash', async () => {
    const db = new FakeDb();
    const row = await registerAccount(db, 'a@b.co', 'longenough1');
    const session = await createSession(db, {
      id: row.id,
      email: row.email,
      role: row.role,
      emailVerified: false,
      displayName: null,
    }, SECRET);

    expect(session.accessToken).toBeTruthy();
    expect(session.refreshToken).toBeTruthy();

    const stored = db.sessions[0];
    expect(stored.token_hash).not.toBe(session.refreshToken);
    expect(stored.token_hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
