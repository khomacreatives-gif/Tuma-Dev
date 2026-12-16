import { describe, it, expect, beforeEach } from 'vitest';
import {
  compileQuery,
  PostgresDataStore,
  createPostgresBackend,
  type SqlClient,
  type SqlResult,
} from '../postgresAdapter';

/**
 * A fake SQL client that records statements and replays scripted rows.
 * Verifies that the adapter produces parameterised SQL (never interpolated)
 * and the right semantics, without needing a live Postgres.
 */
class FakeClient implements SqlClient {
  calls: { text: string; params?: unknown[] }[] = [];
  private responses: SqlResult[] = [];

  queue(rows: Record<string, any>[], rowCount?: number) {
    this.responses.push({ rows, rowCount: rowCount ?? rows.length });
    return this;
  }

  async query(text: string, params?: unknown[]): Promise<SqlResult> {
    this.calls.push({ text, params });
    return this.responses.shift() ?? { rows: [], rowCount: 0 };
  }

  get last() {
    return this.calls[this.calls.length - 1];
  }
}

describe('compileQuery', () => {
  it('produces a bare collection select', () => {
    const { text, params } = compileQuery('tasks');
    expect(text).toBe('SELECT path, body FROM documents WHERE collection = $1');
    expect(params).toEqual(['tasks']);
  });

  it('parameterises filters instead of interpolating', () => {
    const { text, params } = compileQuery('tasks', {
      filters: [{ field: 'status', op: '==', value: "open'; DROP TABLE documents;--" }],
    });
    // The injection payload must appear only as a bound parameter.
    expect(text).not.toContain('DROP TABLE');
    expect(text).toContain('body->>$2 = $3');
    expect(params).toContain("open'; DROP TABLE documents;--");
  });

  it('maps in / not-in to IN lists', () => {
    const { text, params } = compileQuery('tasks', {
      filters: [{ field: 'status', op: 'in', value: ['open', 'closed'] }],
    });
    expect(text).toContain('IN ($3, $4)');
    expect(params).toEqual(expect.arrayContaining(['open', 'closed']));
  });

  it('maps array-contains to jsonb containment', () => {
    const { text, params } = compileQuery('tasks', {
      filters: [{ field: 'tags', op: 'array-contains', value: 'urgent' }],
    });
    expect(text).toContain('@>');
    expect(params).toContain(JSON.stringify(['urgent']));
  });

  it('applies ordering and limit', () => {
    const { text, params } = compileQuery('tasks', {
      orders: [{ field: 'createdAt', direction: 'desc' }],
      limit: 25,
    });
    expect(text).toMatch(/ORDER BY body->>\$\d+ DESC/);
    expect(text).toMatch(/LIMIT \$\d+/);
    expect(params).toContain(25);
  });

  it('rejects unsafe order fields rather than injecting them', () => {
    const { text } = compileQuery('tasks', {
      orders: [{ field: 'createdAt; DROP TABLE documents', direction: 'asc' }],
    });
    expect(text).not.toContain('DROP TABLE');
    expect(text).not.toContain('ORDER BY');
  });
});

describe('PostgresDataStore', () => {
  let client: FakeClient;
  let store: PostgresDataStore;

  beforeEach(() => {
    client = new FakeClient();
    store = new PostgresDataStore(client);
  });

  it('reads a document by path', async () => {
    client.queue([{ path: 'tasks/t1', body: { title: 'Errand' } }]);
    const snap = await store.doc('tasks/t1').get();

    expect(client.last.text).toContain('SELECT path, body FROM documents WHERE path = $1');
    expect(client.last.params).toEqual(['tasks/t1']);
    expect(snap.exists).toBe(true);
    expect(snap.data()).toEqual({ title: 'Errand' });
  });

  it('returns exists=false for a missing document', async () => {
    client.queue([]);
    const snap = await store.doc('tasks/nope').get();
    expect(snap.exists).toBe(false);
    expect(snap.data()).toBeUndefined();
  });

  it('upserts on set with the correct collection', async () => {
    await store.doc('tasks/t2').set({ title: 'A' });
    expect(client.last.text).toContain('ON CONFLICT (path) DO UPDATE');
    expect(client.last.params?.[0]).toBe('tasks/t2');
    expect(client.last.params?.[1]).toBe('tasks');
    expect(client.last.params?.[2]).toBe(JSON.stringify({ title: 'A' }));
  });

  it('merges jsonb on set with merge', async () => {
    await store.doc('tasks/t3').set({ b: 2 }, { merge: true });
    expect(client.last.text).toContain('documents.body || EXCLUDED.body');
  });

  it('throws when updating a missing document', async () => {
    client.queue([], 0);
    await expect(store.doc('tasks/ghost').update({ a: 1 })).rejects.toThrow(
      /No document to update/
    );
  });

  it('runs queries through compileQuery', async () => {
    client.queue([{ path: 'tasks/x', body: { status: 'open' } }]);
    const res = await store
      .collection('tasks')
      .query({ filters: [{ field: 'status', op: '==', value: 'open' }] })
      .get();

    expect(res.size).toBe(1);
    expect(res.docs[0].id).toBe('x');
    expect(client.last.params?.[0]).toBe('tasks');
  });

  it('add() creates a doc and returns its ref', async () => {
    const ref = await store.collection('tasks').add({ title: 'New' });
    expect(ref.path.startsWith('tasks/')).toBe(true);
    expect(client.last.text).toContain('ON CONFLICT');
  });

  it('wraps batch commits in a transaction', async () => {
    await store.writeBatch().set(store.doc('tasks/a'), { a: 1 }).commit();
    const texts = client.calls.map((c) => c.text);
    expect(texts[0]).toBe('BEGIN');
    expect(texts[texts.length - 1]).toBe('COMMIT');
  });

  it('rolls back a batch that fails', async () => {
    client.queue([], 0); // update on missing doc fails
    const batch = store.writeBatch();
    batch.update(store.doc('tasks/missing'), { a: 1 });
    await expect(batch.commit()).rejects.toThrow();
    expect(client.calls.map((c) => c.text)).toContain('ROLLBACK');
  });
});

describe('createPostgresBackend', () => {
  it('exposes data/auth/functions with the postgres label', () => {
    const backend = createPostgresBackend(new FakeClient(), {
      authBaseUrl: 'http://127.0.0.1:8787',
      apiBaseUrl: 'http://127.0.0.1:8788',
    });
    expect(backend.label).toBe('postgres');
    expect(backend.data.kind).toBe('postgres');
    expect(backend.auth.kind).toBe('oidc');
    expect(backend.functions.kind).toBe('http');
  });
});
