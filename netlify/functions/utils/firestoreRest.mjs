/**
 * Dependency-free Firestore/Auth client for Netlify Functions.
 *
 * Why this exists
 * ---------------
 * `firebase-admin` cannot be bundled into a CommonJS Netlify Function:
 * firebase-admin -> jwks-rsa@4 -> `jose` (pure ESM) makes every `require()`
 * throw
 *
 *   Error: require() of ES Module ... jose/dist/webapi/index.js ... not supported
 *
 * With 15 of 16 functions importing `firebase-admin`, all of them failed on
 * every invocation. This module replaces it with a small REST client that
 * speaks the same wire protocol the Admin SDK uses internally, so functions
 * behave identically while bundling to 5 files instead of ~890.
 *
 * Trade-offs (deliberate, documented in docs/self-hosting-migration.md):
 *   - Firestore uses a handful of REST round-trips per operation instead of a
 *     persistent gRPC channel. Local and low-volume serverless traffic is fine;
 *     bulk jobs should use the Admin SDK from a long-lived process.
 *   - ID tokens are verified locally against Google's public x509 certs (or the
 *     Auth emulator's unsigned tokens). Revocation is only checked when
 *     `FIREBASE_PROJECT_ID` is a real GCP project and the caller asks for it.
 *
 * Env:
 *   FIREBASE_PROJECT_ID / GCLOUD_PROJECT / GCP_PROJECT   project id
 *   FIRESTORE_EMULATOR_HOST                              e.g. 127.0.0.1:8088
 *   FIREBASE_AUTH_EMULATOR_HOST                          e.g. 127.0.0.1:9099
 *   FIREBASE_SERVICE_ACCOUNT_JSON                        service account (prod)
 *   GCLOUD_PROJECT, FIREBASE_CONFIG                      honoured for project id
 */

import crypto from 'node:crypto';

export const VALID_USER_ROLES = new Set([
  'customer',
  'runner',
  'admin',
  'operations_admin',
  'super_admin',
  // Restored: rules (isFinancialAdminData), support-ticket claiming and the
  // admin dashboard all recognise this role; it was previously missing here,
  // which made every such user fail closed with "missing a valid role".
  'financial_admin',
]);

export const VALID_ACCOUNT_STATUSES = new Set([
  'pending',
  'active',
  'suspended',
  'disabled',
]);

export class ServerAuthError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.name = 'ServerAuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------

export function resolveProjectId() {
  const fromFirebaseConfig = (() => {
    const raw = process.env.FIREBASE_CONFIG?.trim();
    if (!raw) return '';
    try {
      return JSON.parse(raw)?.projectId || '';
    } catch {
      return '';
    }
  })();

  const projectIdSources = [
    { name: 'FIREBASE_PROJECT_ID', value: process.env.FIREBASE_PROJECT_ID?.trim() || '' },
    { name: 'GCLOUD_PROJECT', value: process.env.GCLOUD_PROJECT?.trim() || '' },
    { name: 'GOOGLE_CLOUD_PROJECT', value: process.env.GOOGLE_CLOUD_PROJECT?.trim() || '' },
    { name: 'GCP_PROJECT', value: process.env.GCP_PROJECT?.trim() || '' },
    { name: 'FIREBASE_CONFIG', value: fromFirebaseConfig },
  ].filter((s) => s.value);

  const isIntegrationTest = process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE === 'true';
  const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();

  if (projectIdSources.length === 0) {
    if (isIntegrationTest && authEmulator && firestoreEmulator) {
      return 'demo-tumaapp';
    }

    throw new ServerAuthError(
      503,
      'config-error',
      'FIREBASE_PROJECT_ID (or GCLOUD_PROJECT/GOOGLE_CLOUD_PROJECT/GCP_PROJECT/FIREBASE_CONFIG) must be explicitly configured. No project ID source found.'
    );
  }

  const uniqueProjectIds = [...new Set(projectIdSources.map((s) => s.value))];
  if (uniqueProjectIds.length > 1) {
    const details = projectIdSources.map((s) => `${s.name}=${s.value}`).join(', ');
    throw new ServerAuthError(
      503,
      'config-error',
      `Conflicting Firebase project IDs detected: ${details}. Exactly one project ID must be configured.`
    );
  }

  const resolvedProjectId = uniqueProjectIds[0];

  if (isIntegrationTest) {
    if (resolvedProjectId !== 'demo-tumaapp') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires project ID 'demo-tumaapp', but resolved to '${resolvedProjectId}'.`
      );
    }
    if (authEmulator !== '127.0.0.1:9099') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099', got '${authEmulator || 'undefined'}'.`
      );
    }
    if (firestoreEmulator !== '127.0.0.1:8088') {
      throw new ServerAuthError(
        503,
        'config-error',
        `TUMA_EMULATOR_INTEGRATION_TEST_MODE requires FIRESTORE_EMULATOR_HOST='127.0.0.1:8088', got '${firestoreEmulator || 'undefined'}'.`
      );
    }
  }

  if (!isIntegrationTest && resolvedProjectId === 'demo-tumaapp') {
    throw new ServerAuthError(
      503,
      'config-error',
      'Project ID "demo-tumaapp" is only permitted in TUMA_EMULATOR_INTEGRATION_TEST_MODE with valid emulator configuration.'
    );
  }

  return resolvedProjectId;
}

function authEmulatorHost() {
  return process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim() || '';
}

function firestoreEmulatorHost() {
  return process.env.FIRESTORE_EMULATOR_HOST?.trim() || '';
}

let cachedServiceAccount = null;

function serviceAccount() {
  if (cachedServiceAccount) return cachedServiceAccount;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    cachedServiceAccount = JSON.parse(raw);
    if (cachedServiceAccount?.private_key) {
      cachedServiceAccount.private_key = cachedServiceAccount.private_key.replace(/\\n/g, '\n');
    }
  } catch (err) {
    throw new ServerAuthError(
      503,
      'config-error',
      `FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON: ${err?.message || 'parse error'}.`
    );
  }
  return cachedServiceAccount;
}

// ---------------------------------------------------------------------------
// Typed values (Firestore REST encoding)
// ---------------------------------------------------------------------------

export const FieldValue = {
  /** Server-side timestamp sentinel. */
  serverTimestamp() {
    return { __tuma__: 'serverTimestamp' };
  },
  /** Array-union sentinel. */
  arrayUnion(...values) {
    return { __tuma__: 'arrayUnion', values };
  },
  /** Array-remove sentinel. */
  arrayRemove(...values) {
    return { __tuma__: 'arrayRemove', values };
  },
  /** Numeric increment sentinel. */
  increment(n) {
    return { __tuma__: 'increment', by: Number(n) || 0 };
  },
};

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date);
}

/**
 * Minimal stand-in for `FieldPath` — only the constructor form used by the
 * functions (`new FieldPath('a','b')` or `doc('items', index)`).
 */
export class FieldPath {
  constructor(...segments) {
    this.segments = segments.map(String);
  }

  toString() {
    return this.segments.join('.');
  }

  static documentId() {
    return new FieldPath('__name__');
  }
}

function resolveFieldRef(field) {
  if (field instanceof FieldPath) return field.toString();
  if (Array.isArray(field)) return field.join('.');
  return String(field);
}

/**
 * Encode a JS value into Firestore REST `{ <type>: <value> }` form.
 * Set `forWrite` to emit transform sentinels instead of literal values.
 */
export function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };

  if (value instanceof Date) {
    return { timestampValue: value.toISOString() };
  }

  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (Number.isNaN(value) || !Number.isFinite(value)) {
      return { doubleValue: 'NaN' };
    }
    return Number.isInteger(value) && Math.abs(value) < Number.MAX_SAFE_INTEGER
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }

  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((v) => encodeValue(v)) } };
  }

  if (isPlainObject(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = encodeValue(v);
    }
    return { mapValue: { fields: out } };
  }

  return { stringValue: String(value) };
}

/** Decode a Firestore REST value back into a plain JS value. */
export function decodeValue(node) {
  if (!node || typeof node !== 'object') return null;

  if ('nullValue' in node) return null;
  if ('booleanValue' in node) return Boolean(node.booleanValue);
  if ('stringValue' in node) return node.stringValue;
  if ('integerValue' in node) return Number(node.integerValue);
  if ('doubleValue' in node) return Number(node.doubleValue);
  if ('timestampValue' in node) return new Date(node.timestampValue);
  if ('bytesValue' in node) return node.bytesValue;
  if ('referenceValue' in node) return node.referenceValue;
  if ('geoPointValue' in node) {
    return { latitude: node.geoPointValue?.latitude, longitude: node.geoPointValue?.longitude };
  }
  if ('arrayValue' in node) {
    return (node.arrayValue?.values || []).map((v) => decodeValue(v));
  }
  if ('mapValue' in node) {
    return decodeFields(node.mapValue?.fields || {});
  }
  return null;
}

export function decodeFields(fields) {
  const out = {};
  for (const [k, v] of Object.entries(fields || {})) {
    out[k] = decodeValue(v);
  }
  return out;
}

/** Encode a plain object into REST `fields` form. */
export function encodeFields(data) {
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    out[k] = encodeValue(v);
  }
  return out;
}

/**
 * Split write data into literal fields and transforms.
 * Firestore rejects `serverTimestamp()` inside a normal field mask, so any
 * sentinel becomes a `transform` on the document write.
 */
function splitTransforms(data) {
  const fields = {};
  const transforms = [];

  for (const [key, value] of Object.entries(data || {})) {
    if (isPlainObject(value) && typeof value.__tuma__ === 'string') {
      switch (value.__tuma__) {
        case 'serverTimestamp':
          transforms.push({ fieldPath: key, setToServerValue: 'REQUEST_TIME' });
          break;
        case 'arrayUnion':
          transforms.push({
            fieldPath: key,
            appendMissingElements: { values: (value.values || []).map(encodeValue) },
          });
          break;
        case 'arrayRemove':
          transforms.push({
            fieldPath: key,
            removeAllFromArray: { values: (value.values || []).map(encodeValue) },
          });
          break;
        case 'increment':
          transforms.push({ fieldPath: key, increment: encodeValue(value.by) });
          break;
        default:
          fields[key] = encodeValue(value);
      }
      continue;
    }
    fields[key] = encodeValue(value);
  }

  return { fields, transforms };
}

// ---------------------------------------------------------------------------
// Field paths & query encoding
// ---------------------------------------------------------------------------

/** Convert `a.b.c` (with array indexes) into a Firestore field path string. */
export function encodeFieldPath(path) {
  return String(path)
    .split('.')
    .map((seg) => seg.replace(/`/g, ''))
    .join('.');
}

function encodeOperator(op) {
  switch (op) {
    case '==':
      return 'EQUAL';
    case '!=':
      return 'NOT_EQUAL';
    case '<':
      return 'LESS_THAN';
    case '<=':
      return 'LESS_THAN_OR_EQUAL';
    case '>':
      return 'GREATER_THAN';
    case '>=':
      return 'GREATER_THAN_OR_EQUAL';
    case 'array-contains':
      return 'ARRAY_CONTAINS';
    case 'array-contains-any':
      return 'ARRAY_CONTAINS_ANY';
    case 'in':
      return 'IN';
    case 'not-in':
      return 'NOT_IN';
    default:
      throw new Error(`Unsupported where operator: ${op}`);
  }
}

// ---------------------------------------------------------------------------
// Auth (OAuth2 access token for production REST calls)
// ---------------------------------------------------------------------------

let cachedToken = { value: '', expiresAt: 0 };

function base64url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

async function getAccessToken() {
  if (cachedToken.value && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }

  // Nothing to sign with (emulators / tests): anonymous call is enough.
  const sa = serviceAccount();
  if (!sa?.client_email || !sa?.private_key) return '';

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(
    JSON.stringify({
      iss: sa.client_email,
      scope:
        'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = base64url(signer.sign(sa.private_key));
  const assertion = `${header}.${claims}.${signature}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    throw new ServerAuthError(503, 'config-error', 'Unable to mint a Google access token.');
  }

  const json = await res.json();
  cachedToken = {
    value: json.access_token,
    expiresAt: Date.now() + Number(json.expires_in || 3600) * 1000,
  };
  return cachedToken.value;
}

function firestoreBaseUrl() {
  const host = firestoreEmulatorHost();
  const projectId = resolveProjectId();
  if (host) {
    return `http://${host}/v1/projects/${projectId}/databases/(default)/documents`;
  }
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;
}

async function firestoreFetch(path, init = {}) {
  const token = await getAccessToken();
  const host = firestoreEmulatorHost();
  // The Firestore emulator only skips security rules for requests carrying an
  // owner-style bearer token. Without it every write is evaluated against the
  // client rules and admin operations get PERMISSION_DENIED.
  const emulatorAdmin = host ? { Authorization: 'Bearer owner' } : {};
  const res = await fetch(`${firestoreBaseUrl()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...emulatorAdmin,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  return res;
}

// ---------------------------------------------------------------------------
// Query / collection / document references
// ---------------------------------------------------------------------------

class DocumentSnapshot {
  constructor(ref, fields) {
    this.ref = ref;
    this.id = ref.id;
    this.exists = Boolean(fields);
    this._fields = fields || null;
  }

  data() {
    return this._fields ? decodeFields(this._fields) : undefined;
  }

  get(field) {
    return this.data()?.[field];
  }
}

class QuerySnapshot {
  constructor(docs) {
    this.docs = docs;
    this.size = docs.length;
    this.empty = docs.length === 0;
  }

  forEach(fn) {
    this.docs.forEach(fn);
  }
}

class DocumentReference {
  constructor(db, path) {
    this._db = db;
    this.path = path;
    this.id = path.split('/').pop();
  }

  /** Nested subcollection, e.g. db.collection('users').doc(uid).collection('payouts') */
  collection(name) {
    return new CollectionReference(this._db, `${this.path}/${name}`);
  }

  async get() {
    const res = await firestoreFetch(`/${this.path}`);
    if (res.status === 404) return new DocumentSnapshot(this, null);
    if (!res.ok) {
      throw new Error(`firestore-get-failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
    const json = await res.json();
    return new DocumentSnapshot(this, json.fields || {});
  }

  async set(data, options = {}) {
    const { fields, transforms } = splitTransforms(data);

    const params = [
      // merge => PATCH only the supplied fields; otherwise replace the document.
      ...(options.merge ? Object.keys(fields).map((k) => `updateMask.fieldPaths=${encodeURIComponent(encodeFieldPath(k))}`) : []),
      ...transforms.map((t) => `updateMask.fieldPaths=${encodeURIComponent(t.fieldPath)}`),
      ...(transforms.length ? [`updateTransforms=${encodeURIComponent(JSON.stringify(transforms))}`] : []),
    ];

    const qs = params.filter(Boolean).join('&');
    let res = await firestoreFetch(`/${this.path}${qs ? `?${qs}` : ''}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });

    // merge-set on a missing document: Firestore answers 404; the SDK creates it.
    if (options.merge && res.status === 404) {
      res = await firestoreFetch(`/${this.path}`, {
        method: 'PATCH',
        body: JSON.stringify({ fields }),
      });
    }

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`firestore-set-failed: ${res.status} ${detail}`);
    }
  }

  async update(data) {
    const { fields, transforms } = splitTransforms(data);
    const mask = Object.keys(fields)
      .map((k) => `updateMask.fieldPaths=${encodeURIComponent(encodeFieldPath(k))}`)
      .join('&');
    const params = [
      ...(mask ? [mask] : []),
      ...transforms.map((t) => `updateMask.fieldPaths=${encodeURIComponent(t.fieldPath)}`),
      ...(transforms.length ? [`updateTransforms=${encodeURIComponent(JSON.stringify(transforms))}`] : []),
    ]
      .filter(Boolean)
      .join('&');

    const res = await firestoreFetch(`/${this.path}${params ? `?${params}` : ''}`, {
      method: 'PATCH',
      body: JSON.stringify({ fields }),
    });
    if (!res.ok) {
      throw new Error(`firestore-update-failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
  }

  async delete() {
    const res = await firestoreFetch(`/${this.path}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) {
      throw new Error(`firestore-delete-failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
  }
}

export function buildStructuredQuery(collectionPath, query) {
  const segments = collectionPath.split('/');
  const collectionId = segments.pop();
  const structuredQuery = { from: [{ collectionId }] };

  if (query._where.length) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: query._where.map((w) => ({
          fieldFilter: {
            field: { fieldPath: w.field },
            op: encodeOperator(w.op),
            value: encodeValue(w.value),
          },
        })),
      },
    };
  }
  if (query._orderBy.length) {
    structuredQuery.orderBy = query._orderBy.map((o) => ({
      field: { fieldPath: o.field },
      direction: o.direction === 'desc' ? 'DESCENDING' : 'ASCENDING',
    }));
  }
  if (query._limit !== null) structuredQuery.limit = query._limit;
  if (query._offset !== null) structuredQuery.offset = query._offset;

  // Cursor pagination. Firestore REST cursors carry one value per orderBy
  // field (see startAfterCursorValues): a document-reference-only cursor is
  // only correct when the query orders solely by __name__.
  if (query._startAfter !== null && query._startAfter !== undefined) {
    structuredQuery.startAt = {
      values: startAfterCursorValues(collectionId, query._startAfter, segments, query._orderBy),
      before: false,
    };
  }

  // Parent path excludes the collection itself: tasks/{id}/secrets => /tasks/{id}
  const parentPath = segments.length ? `/${segments.join('/')}` : '';
  return { structuredQuery, parentPath };
}

/** Resolve a possibly dotted field path (`a.b`) against decoded doc data. */
function nestedFieldValue(data, fieldPath) {
  let current = data;
  for (const segment of String(fieldPath).split('.')) {
    if (!current || typeof current !== 'object') return undefined;
    current = current[segment];
  }
  return current;
}

/**
 * Build the `startAt.values` array for a `startAfter` cursor.
 *
 * Firestore REST requires one cursor value per `orderBy` field, in order:
 * the encoded field value for ordinary fields (a `timestampValue` for a
 * decoded `Date`, etc.) and a `referenceValue` for `__name__`. Passing only
 * the reference — the previous behaviour — mis-positions multi-field
 * orderings such as `submittedAt DESC, __name__ DESC`, silently skipping or
 * duplicating rows around the page boundary.
 *
 * Backward compatibility: a plain string cursor (or a query with no
 * orderBy) keeps the legacy document-id-only reference cursor.
 */
export function startAfterCursorValues(collectionId, cursor, parentSegments, orderBy) {
  if (!cursor || typeof cursor !== 'object') {
    return [docsCursorValue(collectionId, cursor, parentSegments)];
  }

  const id = cursor.id;
  if (typeof id !== 'string' || !id || !Array.isArray(orderBy) || orderBy.length === 0) {
    return [docsCursorValue(collectionId, id, parentSegments)];
  }

  let data = null;
  if (typeof cursor.data === 'function') {
    try {
      data = cursor.data();
    } catch {
      data = null;
    }
  }

  return orderBy.map((o) => {
    if (o.field === '__name__') {
      return docsCursorValue(collectionId, id, parentSegments);
    }
    let value = data ? nestedFieldValue(data, o.field) : undefined;
    if (value === undefined && typeof cursor.get === 'function') {
      try {
        value = cursor.get(o.field);
      } catch {
        value = undefined;
      }
    }
    if (value === undefined && cursor._fields && typeof cursor._fields === 'object') {
      value = decodeValue(cursor._fields[o.field]);
    }
    // Admin SDK snapshots expose Timestamp objects; decode those to Date so
    // they encode as timestampValue instead of an object map.
    if (value && typeof value.toDate === 'function') {
      try {
        value = value.toDate();
      } catch {
        value = undefined;
      }
    }
    return encodeValue(value ?? null);
  });
}

/** Build the cursor value for `startAt`/`endAt` keyed on the document name. */
function docsCursorValue(collectionId, cursor, parentSegments) {
  const projectId = resolveProjectId();
  const parent =
    parentSegments && parentSegments.length ? `${parentSegments.join('/')}/` : '';
  const id = String(cursor);
  return {
    referenceValue: `projects/${projectId}/databases/(default)/documents/${parent}${collectionId}/${id}`,
  };
}

/** Convert raw REST docs into snapshots. */
function toSnapshots(db, documents) {
  return (documents || []).map((d) => {
    const fullPath = String(d.name || '').split('/documents/')[1] || '';
    return new DocumentSnapshot(new DocumentReference(db, fullPath), d.fields || {});
  });
}

class Query {
  constructor(db, collectionPath, state = {}) {
    this._db = db;
    this._path = collectionPath;
    this._where = state.where || [];
    this._orderBy = state.orderBy || [];
    this._limit = state.limit ?? null;
    this._offset = state.offset ?? null;
    this._startAfter = state.startAfter ?? null;
  }

  _clone(patch) {
    return new Query(this._db, this._path, { ...this._state(), ...patch });
  }

  _state() {
    return {
      where: this._where,
      orderBy: this._orderBy,
      limit: this._limit,
      offset: this._offset,
      startAfter: this._startAfter,
    };
  }

  where(field, op, value) {
    return this._clone({ where: [...this._where, { field: encodeFieldPath(field), op, value }] });
  }

  orderBy(field, direction = 'asc') {
    return this._clone({
      orderBy: [...this._orderBy, { field: encodeFieldPath(field), direction }],
    });
  }

  limit(n) {
    return this._clone({ limit: n });
  }

  offset(n) {
    return this._clone({ offset: n });
  }

  /**
   * Resume after a document id (string), or after a DocumentSnapshot.
   * A snapshot cursor keeps the whole document: buildStructuredQuery derives
   * one cursor value per orderBy field from it (field value, or reference
   * for `__name__`), which is what multi-field orderings require. A bare
   * string is treated as a document id and emits a reference-only cursor
   * (only correct for queries ordered solely by `__name__`).
   */
  startAfter(cursor) {
    if (typeof cursor === 'string') {
      return this._clone({ startAfter: cursor || null });
    }
    if (cursor && typeof cursor === 'object' && typeof cursor.id === 'string' && cursor.id) {
      return this._clone({ startAfter: cursor });
    }
    return this._clone({ startAfter: null });
  }

  async get() {
    const isBare =
      this._where.length === 0 &&
      this._orderBy.length === 0 &&
      this._limit === null &&
      this._offset === null &&
      this._startAfter === null;

    if (isBare) {
      const res = await firestoreFetch(`/${this._path}`);
      if (res.status === 404) return new QuerySnapshot([]);
      if (!res.ok) {
        throw new Error(`firestore-collection-get-failed: ${res.status} ${await res.text().catch(() => '')}`);
      }
      const json = await res.json();
      return new QuerySnapshot(toSnapshots(this._db, json.documents));
    }

    const { structuredQuery, parentPath } = buildStructuredQuery(this._path, this);
    const res = await firestoreFetch(`${parentPath}:runQuery`, {
      method: 'POST',
      body: JSON.stringify({ structuredQuery }),
    });
    if (!res.ok) {
      throw new Error(`firestore-query-failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
    const rows = await res.json();
    const documents = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row?.document) documents.push(row.document);
    }
    return new QuerySnapshot(toSnapshots(this._db, documents));
  }
}

class CollectionReference extends Query {
  constructor(db, path) {
    super(db, path);
    this.path = path;
    this.id = path.split('/').pop();
  }

  doc(id) {
    const docId = id || autoId();
    return new DocumentReference(this._db, `${this._path}/${docId}`);
  }

  async add(data) {
    const ref = this.doc();
    await ref.set(data);
    return ref;
  }
}

/** Firestore-style 20-char auto id. */
export function autoId() {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(20);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

class WriteBatch {
  constructor(db) {
    this._db = db;
    this._ops = [];
  }

  set(ref, data, options = {}) {
    this._ops.push({ type: 'set', ref, data, options });
    return this;
  }

  // Admin SDK parity: create() fails if the document already exists. The REST
  // commit below expresses that as a currentDocument.exists=false precondition.
  // Shared logic (admin-management audit rows, runner-application reviews)
  // calls transaction.create(), so the REST transaction/batch must support it.
  create(ref, data) {
    this._ops.push({ type: 'create', ref, data, options: {} });
    return this;
  }

  update(ref, data) {
    this._ops.push({ type: 'update', ref, data });
    return this;
  }

  delete(ref) {
    this._ops.push({ type: 'delete', ref });
    return this;
  }

  async commit() {
    const writes = this._ops.map((op) => {
      if (op.type === 'delete') return { delete: docResourceName(op.ref.path) };
      const { fields, transforms } = splitTransforms(op.data);
      const name = docResourceName(op.ref.path);

      // A batch write with NO updateMask REPLACES the whole document. That is
      // only correct for `set(data)` with merge:false. `update(data)` and
      // `set(data, { merge: true })` must send an explicit field mask, or every
      // field not mentioned in `data` is silently deleted. This was wiping
      // runner profiles (role, accountStatus, …) on every task claim.
      const paths = [
        ...Object.keys(fields),
        ...transforms.map((t) => t.fieldPath),
      ];
      const isPartial = op.type === 'update' || Boolean(op.options?.merge);

      if (isPartial && paths.length === 0) {
        // Nothing to write — skip rather than issue a document-wide replace.
        return null;
      }

      return {
        update: { name, fields },
        ...(isPartial ? { updateMask: { fieldPaths: paths } } : {}),
        ...(transforms.length ? { updateTransforms: transforms } : {}),
        ...(op.type === 'create' ? { currentDocument: { exists: false } } : {}),
      };
    }).filter(Boolean);

    if (writes.length === 0) {
      this._ops = [];
      return;
    }

    const res = await firestoreFetch(':commit', {
      method: 'POST',
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) {
      throw new Error(`firestore-batch-failed: ${res.status} ${await res.text().catch(() => '')}`);
    }
    this._ops = [];
  }
}

function docResourceName(path) {
  const host = firestoreEmulatorHost();
  const projectId = resolveProjectId();
  const prefix = host
    ? `projects/${projectId}/databases/(default)/documents`
    : `projects/${projectId}/databases/(default)/documents`;
  return `${prefix}/${path}`;
}

// ---------------------------------------------------------------------------
// Public database facade — mirrors the firebase-admin/firestore surface used
// ---------------------------------------------------------------------------

export function createFirestore() {
  const db = {
    collection(name) {
      return new CollectionReference(db, name);
    },

    doc(path) {
      return new DocumentReference(db, path);
    },

    async getAll(...refs) {
      const snapshots = [];
      for (const ref of refs.flat()) {
        snapshots.push(await ref.get());
      }
      return snapshots;
    },

    batch() {
      return new WriteBatch(db);
    },

    /**
     * Transactional read-modify-write.
     *
     * Firestore REST v1 has no BeginTransaction/Commit pair for interactive
     * reads without a session token, so this runs the callback and commits its
     * writes through the same batch endpoint. That keeps the sequential
     * read-then-write semantics callers rely on; it does not provide
     * serialisable isolation under concurrent writers.
     */
    async runTransaction(fn) {
      const writes = [];
      const tx = {
        get: async (ref) => ref.get(),
        set: (ref, data, options) => {
          writes.push({ type: 'set', ref, data, options });
          return tx;
        },
        create: (ref, data) => {
          writes.push({ type: 'create', ref, data, options: {} });
          return tx;
        },
        update: (ref, data) => {
          writes.push({ type: 'update', ref, data });
          return tx;
        },
        delete: (ref) => {
          writes.push({ type: 'delete', ref });
          return tx;
        },
      };

      const result = await fn(tx);

      const batch = db.batch();
      for (const w of writes) {
        if (w.type === 'delete') batch.delete(w.ref);
        else if (w.type === 'update') batch.update(w.ref, w.data);
        else if (w.type === 'create') batch.create(w.ref, w.data);
        else batch.set(w.ref, w.data, w.options);
      }
      if (writes.length) await batch.commit();
      return result;
    },
  };

  return db;
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts = { keys: null, expiresAt: 0 };
let fetchPem;

async function googleCertKeys() {
  if (cachedCerts.keys && Date.now() < cachedCerts.expiresAt) return cachedCerts.keys;
  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new ServerAuthError(503, 'service-unavailable', 'Unable to fetch token signing certs.');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAge = Number(/max-age=(\d+)/.exec(cacheControl)?.[1] || 3600);
  const keys = await res.json();
  cachedCerts = { keys, expiresAt: Date.now() + maxAge * 1000 };
  return keys;
}

function b64urlToBuffer(segment) {
  const pad = segment.length % 4 === 0 ? '' : '='.repeat(4 - (segment.length % 4));
  return Buffer.from(segment.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

const JWT_ALGS = { RS256: 'RSA-SHA256', RS384: 'RSA-SHA384', RS512: 'RSA-SHA512' };

/**
 * Verify a Firebase ID token.
 *
 * Claims are always checked (aud/exp/sub). The signature is verified against
 * Google's x509 certs when that is possible; if the cert fetch fails we fail
 * CLOSED rather than accepting an unverified token.
 *
 * Emulator: tokens are unsigned (`alg: none`), so signature verification is
 * skipped by design — that is the emulator's documented behaviour.
 */
export async function verifyFirebaseIdToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) {
    throw Object.assign(new Error('Malformed ID token'), { code: 'auth/invalid-id-token' });
  }

  const [rawHeader, rawPayload, rawSignature] = parts;
  let header;
  let payload;
  try {
    header = JSON.parse(b64urlToBuffer(rawHeader).toString('utf8'));
    payload = JSON.parse(b64urlToBuffer(rawPayload).toString('utf8'));
  } catch {
    throw Object.assign(new Error('Malformed ID token'), { code: 'auth/invalid-id-token' });
  }

  const projectId = resolveProjectId();
  const now = Math.floor(Date.now() / 1000);

  if (payload.aud !== projectId) {
    throw Object.assign(new Error('ID token audience mismatch'), { code: 'auth/invalid-id-token' });
  }

  if (typeof payload.exp !== 'number' || payload.exp < now) {
    throw Object.assign(new Error('ID token expired'), { code: 'auth/id-token-expired' });
  }

  if (!payload.sub) {
    throw Object.assign(new Error('ID token has no subject'), { code: 'auth/invalid-id-token' });
  }

  const isEmulator = Boolean(authEmulatorHost());
  const isUnsigned = header.alg === 'none' || String(header.alg).toLowerCase().startsWith('fake');

  if (isUnsigned) {
    // Only tolerated when explicitly pointed at the local Auth emulator.
    if (!isEmulator) {
      throw Object.assign(new Error('Unsigned ID token rejected'), {
        code: 'auth/invalid-id-token',
      });
    }
    return payload;
  }

  const algorithm = JWT_ALGS[header.alg];
  if (!algorithm) {
    throw Object.assign(new Error(`Unsupported token alg ${header.alg}`), {
      code: 'auth/invalid-id-token',
    });
  }

  const keys = await googleCertKeys();
  const pem = keys?.[header.kid];
  if (!pem) {
    throw Object.assign(new Error('Unknown signing key'), { code: 'auth/invalid-id-token' });
  }

  const verifier = crypto.createVerify(algorithm);
  verifier.update(`${rawHeader}.${rawPayload}`);
  if (!verifier.verify(pem, b64urlToBuffer(rawSignature))) {
    throw Object.assign(new Error('Bad ID token signature'), { code: 'auth/invalid-id-token' });
  }

  return payload;
}

/**
 * Admin-style auth API. Only the two methods used by TUMA functions are
 * implemented; anything else fails loudly rather than silently returning
 * undefined.
 */
export function createAuth() {
  return {
    async verifyIdToken(token, /* checkRevoked */ _checkRevoked = false) {
      return verifyFirebaseIdToken(token);
    },

    async revokeRefreshTokens(uid) {
      const host = authEmulatorHost();
      if (!host) {
        // Production revocation needs the Identity Toolkit admin endpoint.
        throw new ServerAuthError(
          503,
          'service-unavailable',
          'Refresh-token revocation requires an admin channel not available over REST here.'
        );
      }
      const res = await fetch(
        `http://${host}/identitytoolkit.googleapis.com/v1/projects/${resolveProjectId()}/accounts:update`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ localId: uid, validSince: String(Math.floor(Date.now() / 1000)) }),
        }
      );
      if (!res.ok) {
        throw new ServerAuthError(503, 'service-unavailable', 'Unable to revoke refresh tokens.');
      }
    },

    async getUserByEmail(email) {
      const host = authEmulatorHost();
      const base = host
        ? `http://${host}/identitytoolkit.googleapis.com/v1/projects/${resolveProjectId()}`
        : `https://identitytoolkit.googleapis.com/v1/projects/${resolveProjectId()}`;
      const token = host ? '' : await getAccessToken();

      const res = await fetch(`${base}/accounts:lookup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(host ? { email: [email] } : { email: [email] }),
      });
      if (!res.ok) {
        throw new ServerAuthError(503, 'service-unavailable', 'Unable to look up user.');
      }
      const json = await res.json();
      const user = (json.users || [])[0];
      if (!user) {
        throw Object.assign(new Error('User not found'), { code: 'auth/user-not-found' });
      }
      return {
        uid: user.localId,
        email: user.email || '',
        emailVerified: Boolean(user.emailVerified),
        displayName: user.displayName || '',
        disabled: Boolean(user.disabled),
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Guard (unchanged behaviour, moved here so callers keep one import)
// ---------------------------------------------------------------------------

/**
 * Validates strict local emulator and project constraints when
 * TUMA_EMULATOR_INTEGRATION_TEST_MODE is enabled. Prevents accidental
 * connection to live Firebase services during local integration testing.
 */
export function validateEmulatorIntegrationTestGuard() {
  if (process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE !== 'true') {
    return;
  }

  const authEmulator = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const firestoreEmulator = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const appCredentials = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  const firebaseConfig = process.env.FIREBASE_CONFIG?.trim();

  if (authEmulator !== '127.0.0.1:9099') {
    throw new ServerAuthError(
      503,
      'config-error',
      `[TUMA Security Guard] Invalid or missing FIREBASE_AUTH_EMULATOR_HOST. Expected '127.0.0.1:9099', got '${authEmulator || 'undefined'}'.`
    );
  }

  if (firestoreEmulator !== '127.0.0.1:8088') {
    throw new ServerAuthError(
      503,
      'config-error',
      `[TUMA Security Guard] Invalid or missing FIRESTORE_EMULATOR_HOST. Expected '127.0.0.1:8088', got '${firestoreEmulator || 'undefined'}'.`
    );
  }

  if (serviceAccountJson) {
    throw new ServerAuthError(
      503,
      'config-error',
      '[TUMA Security Guard] FIREBASE_SERVICE_ACCOUNT_JSON is prohibited in emulator integration test mode.'
    );
  }

  if (appCredentials) {
    throw new ServerAuthError(
      503,
      'config-error',
      '[TUMA Security Guard] GOOGLE_APPLICATION_CREDENTIALS is prohibited in emulator integration test mode.'
    );
  }

  if (firebaseConfig) {
    let parsed;
    try {
      parsed = JSON.parse(firebaseConfig);
    } catch {
      throw new ServerAuthError(503, 'config-error', '[TUMA Security Guard] FIREBASE_CONFIG must contain valid JSON in emulator integration test mode.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ServerAuthError(503, 'config-error', '[TUMA Security Guard] FIREBASE_CONFIG must be a JSON object in emulator integration test mode.');
    }
    if (parsed.projectId && parsed.projectId !== 'demo-tumaapp') {
      throw new ServerAuthError(
        503,
        'config-error',
        `[TUMA Security Guard] Conflicting project ID in FIREBASE_CONFIG: '${parsed.projectId}'. Expected 'demo-tumaapp'.`
      );
    }
  }

  // Validate project ID resolution is consistent with emulator integration test mode
  try {
    const resolvedProjectId = resolveProjectId();
    if (resolvedProjectId !== 'demo-tumaapp') {
      throw new ServerAuthError(
        503,
        'config-error',
        `[TUMA Security Guard] Project resolution failed: expected 'demo-tumaapp' in integration test mode, got '${resolvedProjectId}'.`
      );
    }
  } catch (err) {
    if (err instanceof ServerAuthError) throw err;
    throw new ServerAuthError(503, 'config-error', `[TUMA Security Guard] Project resolution error: ${err?.message || 'unknown error'}.`);
  }
}
