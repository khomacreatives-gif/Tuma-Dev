/**
 * In-memory backend — used for tests and offline development.
 *
 * Implements the same ports as the Firebase adapter so services can run with no
 * network, no emulator and no vendor SDK. Not durable: state lives in a Map.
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
  Unsubscribe,
  WriteBatch,
} from './ports';

type Store = Map<string, Record<string, unknown>>;
type Listener = () => void;

function matches(doc: Record<string, unknown> | undefined, spec?: QuerySpec): boolean {
  if (!spec?.filters?.length) return true;
  if (!doc) return false;
  return spec.filters.every((f) => {
    const v: any = (doc as any)[f.field];
    switch (f.op) {
      case '==':
        return v === f.value;
      case '!=':
        return v !== f.value;
      case '<':
        return v < (f.value as any);
      case '<=':
        return v <= (f.value as any);
      case '>':
        return v > (f.value as any);
      case '>=':
        return v >= (f.value as any);
      case 'in':
        return Array.isArray(f.value) && (f.value as unknown[]).includes(v);
      case 'not-in':
        return Array.isArray(f.value) && !(f.value as unknown[]).includes(v);
      case 'array-contains':
        return Array.isArray(v) && v.includes(f.value);
      case 'array-contains-any':
        return Array.isArray(v) && Array.isArray(f.value) && f.value.some((x: unknown) => v.includes(x));
      default:
        return false;
    }
  });
}

export class MemoryBackend {
  private store: Store = new Map();
  private listeners = new Set<Listener>();
  private seq = 0;

  reset() {
    this.store.clear();
    this.emit();
  }

  private emit() {
    for (const l of this.listeners) l();
  }

  private subscribe(l: Listener): Unsubscribe {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  private snap(path: string): DocumentSnapshot {
    const data = this.store.get(path);
    return {
      id: path.split('/').pop() ?? '',
      path,
      exists: data !== undefined,
      data: () => data,
    };
  }

  private docRef(path: string): DocumentRef {
    const self = this;
    return {
      id: path.split('/').pop() ?? '',
      path,
      async get() {
        return self.snap(path);
      },
      async set(data, options) {
        const prev = self.store.get(path);
        self.store.set(
          path,
          options?.merge && prev ? { ...prev, ...data } : { ...data }
        );
        self.emit();
      },
      async update(data) {
        const prev = self.store.get(path);
        if (!prev) throw new Error(`No document to update: ${path}`);
        self.store.set(path, { ...prev, ...data });
        self.emit();
      },
      async delete() {
        self.store.delete(path);
        self.emit();
      },
      onSnapshot(next) {
        next(self.snap(path));
        return self.subscribe(() => next(self.snap(path)));
      },
    };
  }

  private collectionRef(path: string): CollectionRef {
    const self = this;
    const make = (base: string): CollectionRef => ({
      path: base,
      doc: (id: string) => self.docRef(`${base}/${id}`),
      newDoc: () => self.docRef(`${base}/auto-${++self.seq}`),
      async add(data) {
        const ref = self.docRef(`${base}/auto-${++self.seq}`);
        await ref.set(data);
        return ref;
      },
      query(spec?: QuerySpec): QueryRef {
        const rows = () => {
          const out: DocumentSnapshot[] = [];
          for (const [p, d] of self.store.entries()) {
            const parent = p.slice(0, p.lastIndexOf('/'));
            if (parent === base && matches(d, spec)) {
              out.push({
                id: p.split('/').pop() ?? '',
                path: p,
                exists: true,
                data: () => d,
              });
            }
          }
          for (const o of spec?.orders ?? []) {
            out.sort((a, b) => {
              const av: any = (a.data() as any)?.[o.field];
              const bv: any = (b.data() as any)?.[o.field];
              const cmp = av < bv ? -1 : av > bv ? 1 : 0;
              return o.direction === 'desc' ? -cmp : cmp;
            });
          }
          return typeof spec?.limit === 'number' ? out.slice(0, spec.limit) : out;
        };
        return {
          async get(): Promise<QuerySnapshot> {
            const docs = rows();
            return { docs, empty: docs.length === 0, size: docs.length };
          },
          onSnapshot(next) {
            const push = () => {
              const docs = rows();
              next({ docs, empty: docs.length === 0, size: docs.length });
            };
            push();
            return self.subscribe(push);
          },
        };
      },
    });
    return make(path);
  }

  readonly data: DataStore = {
    kind: 'memory',
    doc: (path: string) => this.docRef(path),
    collection: (path: string) => this.collectionRef(path),
    async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
      const tx: Transaction = {
        get: async (ref: any) =>
          ref && 'q' in ref ? ref.q.get() : ref.get(),
        set: (ref, data, options) => {
          void ref.set(data, options);
        },
        update: (ref, data) => {
          void ref.update(data);
        },
        delete: (ref) => {
          void ref.delete();
        },
      };
      return fn(tx);
    },
    writeBatch(): WriteBatch {
      const ops: (() => void)[] = [];
      const b: WriteBatch = {
        set(ref, data, options) {
          ops.push(() => void ref.set(data, options));
          return b;
        },
        update(ref, data) {
          ops.push(() => void ref.update(data));
          return b;
        },
        delete(ref) {
          ops.push(() => void ref.delete());
          return b;
        },
        async commit() {
          ops.forEach((op) => op());
        },
      };
      return b;
    },
    serverTimestamp: { __sentinel: 'serverTimestamp' },
    increment: (by: number) => ({ __sentinel: 'increment', by }),
    arrayUnion: (values: unknown[]) => ({ __sentinel: 'arrayUnion', values }),
    arrayRemove: (values: unknown[]) => ({ __sentinel: 'arrayRemove', values }),
  };

  readonly auth: AuthProvider = this.createAuth();
  readonly functions: FunctionsProvider = {
    kind: 'http',
    async call<TRequest, TResponse>(name: string, data?: TRequest) {
      throw new Error(
        `[MemoryBackend] No handler registered for "${name}". Register one in tests.`
      );
    },
  } as FunctionsProvider;

  private createAuth(): AuthProvider {
    let user: AuthUser | null = null;
    const subs = new Set<(u: AuthUser | null) => void>();
    const notify = () => subs.forEach((s) => s(user));
    const make = (email: string): AuthUser => ({
      uid: `mem-${email}`,
      email,
      displayName: email.split('@')[0],
      emailVerified: true,
      phoneNumber: null,
      photoURL: null,
      getIdToken: async () => `memory-token-${email}`,
      reload: async () => {},
    });
    return {
      kind: 'local',
      get currentUser() {
        return user;
      },
      onAuthStateChanged(next) {
        subs.add(next);
        next(user);
        return () => subs.delete(next);
      },
      async signInWithEmail(email) {
        user = make(email);
        notify();
        return user;
      },
      async signUpWithEmail(email) {
        user = make(email);
        notify();
        return user;
      },
      async signOut() {
        user = null;
        notify();
      },
      async sendEmailVerification() {},
      async sendPasswordResetEmail() {},
    };
  }

  asBackend(): Backend {
    return {
      label: 'memory',
      data: this.data,
      auth: this.auth,
      functions: this.functions,
    };
  }
}
