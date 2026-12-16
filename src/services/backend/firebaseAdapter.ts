/**
 * Firebase implementation of the backend ports.
 *
 * This is a thin translation layer: it owns every `firebase/*` import so that
 * application services can depend on `ports.ts` instead of the SDK directly.
 */

import {
  collection as fsCollection,
  doc as fsDoc,
  getDoc as fsGetDoc,
  getDocs as fsGetDocs,
  setDoc as fsSetDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
  addDoc as fsAddDoc,
  onSnapshot as fsOnSnapshot,
  query as fsQuery,
  where as fsWhere,
  orderBy as fsOrderBy,
  limit as fsLimit,
  startAfter as fsStartAfter,
  runTransaction as fsRunTransaction,
  writeBatch as fsWriteBatch,
  serverTimestamp as fsServerTimestamp,
  increment as fsIncrement,
  arrayUnion as fsArrayUnion,
  arrayRemove as fsArrayRemove,
  Timestamp,
  type CollectionReference,
  type DocumentReference,
  type DocumentData,
  type Query,
  type Unsubscribe as FsUnsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  onAuthStateChanged as fbOnAuthStateChanged,
  signOut as fbSignOut,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';

import { auth, db, functions } from '../../lib/firebase';
import type {
  AuthProvider,
  AuthUser,
  CollectionRef,
  DataStore,
  DocumentRef,
  DocumentSnapshot,
  FunctionsProvider,
  QueryRef,
  QuerySnapshot,
  QuerySpec,
  Backend,
  Transaction,
  WriteBatch,
} from './ports';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Convert our plain QuerySpec into a Firestore Query. */
function buildQuery(
  base: CollectionReference,
  spec?: QuerySpec
): Query<DocumentData> {
  if (!spec) return fsQuery(base);

  const parts: any[] = [];
  for (const f of spec.filters ?? []) {
    // Firestore requires operator names identical to our FilterOp union.
    parts.push(fsWhere(f.field, f.op as any, f.value));
  }
  for (const o of spec.orders ?? []) {
    parts.push(fsOrderBy(o.field, o.direction));
  }
  if (typeof spec.limit === 'number') {
    parts.push(fsLimit(spec.limit));
  }
  if (spec.startAfter !== undefined) {
    parts.push(fsStartAfter(spec.startAfter));
  }
  return fsQuery(base, ...parts);
}

function toDocSnapshot(d: DocumentReference, snap: { id: string; exists: () => boolean; data: () => DocumentData | undefined }): DocumentSnapshot {
  return {
    id: snap.id,
    path: d.path,
    exists: snap.exists(),
    data: () => snap.data(),
  };
}

// ---------------------------------------------------------------------------
// DataStore
// ---------------------------------------------------------------------------

class FirebaseDocumentRef implements DocumentRef {
  constructor(private readonly ref: DocumentReference) {}
  get id() {
    return this.ref.id;
  }
  get path() {
    return this.ref.path;
  }
  async get(): Promise<DocumentSnapshot> {
    const snap = await fsGetDoc(this.ref);
    return toDocSnapshot(this.ref, snap as any);
  }
  async set(data: Record<string, unknown>, options?: { merge?: boolean }) {
    const target = this.ref as DocumentReference<DocumentData>;
    if (options?.merge) {
      await fsSetDoc(target, data, { merge: true });
    } else {
      await fsSetDoc(target, data);
    }
  }
  async update(data: Record<string, unknown>) {
    await fsUpdateDoc(this.ref as DocumentReference<DocumentData>, data);
  }
  async delete() {
    await fsDeleteDoc(this.ref);
  }
  onSnapshot(next: (snap: DocumentSnapshot) => void, error?: (e: Error) => void) {
    const unsub: FsUnsubscribe = fsOnSnapshot(
      this.ref,
      (snap) => next(toDocSnapshot(this.ref, snap as any)),
      (err) => error?.(err)
    );
    return unsub;
  }
}

class FirebaseQueryRef implements QueryRef {
  constructor(private readonly q: Query<DocumentData>) {}
  async get(): Promise<QuerySnapshot> {
    const snap = await fsGetDocs(this.q);
    const docs = snap.docs.map((d) => ({
      id: d.id,
      path: d.ref.path,
      exists: d.exists(),
      data: () => d.data(),
    }));
    return { docs, empty: snap.empty, size: snap.size };
  }
  onSnapshot(next: (snap: QuerySnapshot) => void, error?: (e: Error) => void) {
    const unsub: FsUnsubscribe = fsOnSnapshot(
      this.q,
      (snap) => {
        const docs = snap.docs.map((d) => ({
          id: d.id,
          path: d.ref.path,
          exists: d.exists(),
          data: () => d.data(),
        }));
        next({ docs, empty: snap.empty, size: snap.size });
      },
      (err) => error?.(err)
    );
    return unsub;
  }
}

class FirebaseCollectionRef implements CollectionRef {
  constructor(private readonly ref: CollectionReference) {}
  get path() {
    return this.ref.path;
  }
  doc(id: string) {
    return new FirebaseDocumentRef(fsDoc(this.ref, id));
  }
  newDoc() {
    return new FirebaseDocumentRef(fsDoc(this.ref));
  }
  async add(data: Record<string, unknown>) {
    const created = await fsAddDoc(this.ref, data);
    return new FirebaseDocumentRef(created);
  }
  query(spec?: QuerySpec) {
    return new FirebaseQueryRef(buildQuery(this.ref, spec));
  }
}

class FirebaseTransaction implements Transaction {
  constructor(private readonly tx: any) {}
  async get(ref: DocumentRef | CollectionRef) {
    const target: any = (ref as any).ref ?? (ref as any).q;
    const snap = await this.tx.get(target);
    if ('docs' in snap) {
      const docs = snap.docs.map((d: any) => ({
        id: d.id,
        path: d.ref.path,
        exists: d.exists(),
        data: () => d.data(),
      }));
      return { docs, empty: snap.empty, size: snap.size } as QuerySnapshot;
    }
    return {
      id: snap.id,
      path: target.path,
      exists: snap.exists(),
      data: () => snap.data(),
    } as DocumentSnapshot;
  }
  set(ref: DocumentRef, data: Record<string, unknown>, options?: { merge?: boolean }) {
    this.tx.set((ref as any).ref, data, options);
  }
  update(ref: DocumentRef, data: Record<string, unknown>) {
    this.tx.update((ref as any).ref, data);
  }
  delete(ref: DocumentRef) {
    this.tx.delete((ref as any).ref);
  }
}

class FirebaseWriteBatch implements WriteBatch {
  constructor(private readonly batch: any) {}
  set(ref: DocumentRef, data: Record<string, unknown>, options?: { merge?: boolean }) {
    this.batch.set((ref as any).ref, data, options);
    return this;
  }
  update(ref: DocumentRef, data: Record<string, unknown>) {
    this.batch.update((ref as any).ref, data);
    return this;
  }
  delete(ref: DocumentRef) {
    this.batch.delete((ref as any).ref);
    return this;
  }
  async commit() {
    await this.batch.commit();
  }
}

export class FirestoreDataStore implements DataStore {
  readonly kind = 'firestore' as const;

  doc(path: string) {
    return new FirebaseDocumentRef(fsDoc(db, path));
  }
  collection(path: string) {
    return new FirebaseCollectionRef(fsCollection(db, path));
  }
  runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return fsRunTransaction(db, (tx) => fn(new FirebaseTransaction(tx)));
  }
  writeBatch() {
    return new FirebaseWriteBatch(fsWriteBatch(db));
  }
  readonly serverTimestamp = fsServerTimestamp();
  increment(by: number) {
    return fsIncrement(by);
  }
  arrayUnion(values: unknown[]) {
    return fsArrayUnion(...values);
  }
  arrayRemove(values: unknown[]) {
    return fsArrayRemove(...values);
  }
}

/** Structural timestamp guard so callers never import Firestore's type. */
export function isTimestampLike(value: unknown): value is { toMillis(): number; toDate(): Date } {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as any).toMillis === 'function' &&
    typeof (value as any).toDate === 'function'
  );
}

export { Timestamp };

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

function toAuthUser(u: any): AuthUser {
  return {
    uid: u.uid,
    email: u.email ?? null,
    displayName: u.displayName ?? null,
    emailVerified: Boolean(u.emailVerified),
    phoneNumber: u.phoneNumber ?? null,
    photoURL: u.photoURL ?? null,
    getIdToken: (force?: boolean) => u.getIdToken(force),
    reload: () => u.reload(),
  };
}

export class FirebaseAuthProvider implements AuthProvider {
  readonly kind = 'firebase' as const;

  get currentUser(): AuthUser | null {
    return auth.currentUser ? toAuthUser(auth.currentUser) : null;
  }
  onAuthStateChanged(next: (user: AuthUser | null) => void) {
    return fbOnAuthStateChanged(auth, (u) => next(u ? toAuthUser(u) : null));
  }
  async signInWithEmail(email: string, password: string) {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return toAuthUser(cred.user);
  }
  async signUpWithEmail(email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return toAuthUser(cred.user);
  }
  async signOut() {
    await fbSignOut(auth);
  }
  async sendEmailVerification() {
    if (!auth.currentUser) throw new Error('No authenticated user.');
    await sendEmailVerification(auth.currentUser);
  }
  async sendPasswordResetEmail(email: string) {
    await sendPasswordResetEmail(auth, email);
  }
}

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------

export class FirebaseFunctionsProvider implements FunctionsProvider {
  readonly kind = 'firebase-functions' as const;

  async call<TRequest = Record<string, unknown>, TResponse = unknown>(
    name: string,
    data?: TRequest
  ): Promise<TResponse> {
    const fn = httpsCallable<TRequest, TResponse>(functions, name);
    const result = await fn(data as TRequest);
    return result.data;
  }
}

// ---------------------------------------------------------------------------
// Composite
// ---------------------------------------------------------------------------

export function createFirebaseBackend(): Backend {
  return {
    label: 'firebase',
    data: new FirestoreDataStore(),
    auth: new FirebaseAuthProvider(),
    functions: new FirebaseFunctionsProvider(),
  };
}
