import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryBackend } from '../memoryAdapter';
import type { Backend } from '../ports';

/**
 * Proves the adapter contract is satisfiable without any vendor SDK.
 * If these pass with the memory backend, the same service code can run on
 * Postgres by supplying a different implementation.
 */
describe('backend ports / memory adapter', () => {
  let backend: Backend;

  beforeEach(() => {
    backend = new MemoryBackend().asBackend();
  });

  it('writes and reads a document', async () => {
    const ref = backend.data.doc('tasks/t1');
    await ref.set({ title: 'Buy groceries', status: 'open' });

    const snap = await ref.get();
    expect(snap.exists).toBe(true);
    expect(snap.id).toBe('t1');
    expect(snap.data()).toMatchObject({ title: 'Buy groceries', status: 'open' });
  });

  it('merges on set with merge flag', async () => {
    const ref = backend.data.doc('users/u1');
    await ref.set({ name: 'Chisomo', role: 'customer' });
    await ref.set({ role: 'runner' }, { merge: true });

    expect((await ref.get()).data()).toEqual({ name: 'Chisomo', role: 'runner' });
  });

  it('filters collection queries', async () => {
    const col = backend.data.collection('tasks');
    await backend.data.doc('tasks/a').set({ status: 'open', amount: 100 });
    await backend.data.doc('tasks/b').set({ status: 'closed', amount: 500 });
    await backend.data.doc('tasks/c').set({ status: 'open', amount: 300 });

    const res = await col.query({ filters: [{ field: 'status', op: '==', value: 'open' }] }).get();
    expect(res.size).toBe(2);
    expect(res.docs.map((d) => d.id).sort()).toEqual(['a', 'c']);
  });

  it('orders and limits a query', async () => {
    await backend.data.doc('tasks/a').set({ amount: 100 });
    await backend.data.doc('tasks/b').set({ amount: 500 });
    await backend.data.doc('tasks/c').set({ amount: 300 });

    const res = await backend.data
      .collection('tasks')
      .query({ orders: [{ field: 'amount', direction: 'desc' }], limit: 2 })
      .get();

    expect(res.docs.map((d) => d.id)).toEqual(['b', 'c']);
  });

  it('supports array-contains', async () => {
    await backend.data.doc('tasks/a').set({ tags: ['urgent', 'shopping'] });
    await backend.data.doc('tasks/b').set({ tags: ['courier'] });

    const res = await backend.data
      .collection('tasks')
      .query({ filters: [{ field: 'tags', op: 'array-contains', value: 'urgent' }] })
      .get();

    expect(res.size).toBe(1);
    expect(res.docs[0].id).toBe('a');
  });

  it('notifies doc subscribers', async () => {
    const ref = backend.data.doc('tasks/live');
    const seen: unknown[] = [];
    const unsub = ref.onSnapshot((s) => seen.push(s.data()));

    await ref.set({ status: 'open' });
    await ref.set({ status: 'done' });
    unsub();

    expect(seen).toEqual([undefined, { status: 'open' }, { status: 'done' }]);
  });

  it('deletes documents', async () => {
    const ref = backend.data.doc('tasks/gone');
    await ref.set({ a: 1 });
    await ref.delete();
    expect((await ref.get()).exists).toBe(false);
  });

  it('drives auth lifecycle', async () => {
    expect(backend.auth.currentUser).toBeNull();

    const user = await backend.auth.signInWithEmail('a@tuma.mw', 'secret');
    expect(user.email).toBe('a@tuma.mw');
    expect(backend.auth.currentUser?.uid).toBe(user.uid);
    expect(await user.getIdToken()).toContain('memory-token');

    await backend.auth.signOut();
    expect(backend.auth.currentUser).toBeNull();
  });

  it('emits auth state changes', async () => {
    const states: (string | null)[] = [];
    backend.auth.onAuthStateChanged((u) => states.push(u?.email ?? null));

    await backend.auth.signInWithEmail('b@tuma.mw', 'x');
    await backend.auth.signOut();

    expect(states).toEqual([null, 'b@tuma.mw', null]);
  });

  it('exposes collection path and generated ids', () => {
    const col = backend.data.collection('tasks');
    expect(col.path).toBe('tasks');
    const fresh = col.newDoc();
    expect(fresh.id).toMatch(/^auto-/);
  });
});
