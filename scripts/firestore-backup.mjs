/**
 * Firestore backup / restore / verify for TUMA.
 *
 *   node scripts/firestore-backup.mjs export  [--out dir]
 *   node scripts/firestore-backup.mjs restore <file> --yes
 *   node scripts/firestore-backup.mjs verify  <file>
 *
 * Deliberately dependency-free and driven by the same env contract as the
 * functions (`FIRESTORE_EMULATOR_HOST`, `GCLOUD_PROJECT`/`FIREBASE_PROJECT_ID`,
 * `FIREBASE_SERVICE_ACCOUNT_JSON`) so the tool cannot drift from the app.
 *
 * Export format is newline-... no: a single JSON document, sorted by path:
 *   { "meta": {...}, "documents": [ { "path", "fields", "createTime",
 *     "updateTime" } ] }
 * `fields` keeps Firestore's native typed representation, so a restore is
 * lossless (timestamps stay timestamps, integers stay integers).
 *
 * Scope note: this backs up the `documents` resource tree, not Firebase Auth
 * accounts. Auth users are backed up by `firebase auth:export` (see
 * docs/operations-runbook.md). Both are required for a complete recovery.
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';

/**
 * Loads `.env` without adding a dependency. Real environment variables always
 * win, so a deployment or CI job can override the file.
 */
function loadDotEnv() {
  const file = path.resolve(process.cwd(), '.env');
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadDotEnv();

const PROJECT_ID_KEYS = ['FIREBASE_PROJECT_ID', 'GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT'];
const PAGE_SIZE = 300;

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

function resolveProjectId() {
  const values = [...new Set(PROJECT_ID_KEYS.map((k) => process.env[k]?.trim()).filter(Boolean))];
  if (values.length > 1) fail(`conflicting project IDs: ${values.join(', ')}`);
  if (values.length === 1) return values[0];

  const raw = process.env.FIREBASE_CONFIG?.trim();
  if (raw) {
    try {
      const id = JSON.parse(raw)?.projectId;
      if (id) return id;
    } catch {
      /* fall through */
    }
  }

  const isEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST?.trim());
  if (isEmulator) return 'demo-tumaapp';

  fail('no project ID configured (set FIREBASE_PROJECT_ID or GCLOUD_PROJECT)');
}

function baseUrl() {
  const host = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  const projectId = resolveProjectId();
  const apiRoot = host
    ? `http://${host}/v1/projects/${projectId}/databases/(default)`
    : `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)`;
  return { root: `${apiRoot}/documents`, apiRoot, projectId, host };
}

async function authHeaders() {
  // The emulator bypasses rules only for an owner-style bearer token.
  if (process.env.FIRESTORE_EMULATOR_HOST?.trim()) {
    return { Authorization: 'Bearer owner' };
  }
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) {
    fail(
      'FIREBASE_SERVICE_ACCOUNT_JSON is required for a real project. ' +
        'Generate a service-account key with the "Cloud Datastore User" role and export it inline.'
    );
  }
  const sa = JSON.parse(raw);
  const token = await serviceAccountToken(sa);
  return { Authorization: `Bearer ${token}` };
}

/** Signs a JWT with the service account and exchanges it for an access token. */
async function serviceAccountToken(sa) {
  const { createSign } = await import('node:crypto');
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claims = {
    iss: sa.client_email,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const unsigned = `${b64(header)}.${b64(claims)}`;
  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  const signature = signer.sign(sa.private_key, 'base64url');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!res.ok) fail(`service-account token exchange failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  return json.access_token;
}

async function listDocuments() {
  const { root, apiRoot, projectId } = baseUrl();
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };
  const apiBase = apiRoot;
  const documents = [];

  const collections = [];
  let collectionPageToken = '';
  do {
    // The emulator implements listCollectionIds on the collection-resource
    // form (`.../documents:listCollectionIds`), not the database form.
    const res = await fetch(`${apiBase}/documents:listCollectionIds`, {
      method: 'POST',
      headers,
      body: JSON.stringify(collectionPageToken ? { pageToken: collectionPageToken } : {}),
    });
    if (!res.ok) fail(`listCollectionIds failed: ${res.status} ${await res.text()}`);
    const body = await res.json();
    collections.push(...(body.collectionIds || []));
    collectionPageToken = body.nextPageToken || '';
  } while (collectionPageToken);

  if (collections.length === 0) {
    console.log('  no root collections found');
    return { documents, projectId };
  }
  console.log(`  root collections: ${collections.sort().join(', ')}`);

  // Recursively walk each collection's documents and their sub-collections.
  async function walk(collectionPath) {
    let pageToken = '';
    do {
      const url =
        `${root}/${collectionPath}?pageSize=${PAGE_SIZE}` +
        `${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
      const res = await fetch(url, { headers });
      if (!res.ok) fail(`list failed for ${collectionPath}: ${res.status} ${await res.text()}`);
      const body = await res.json();

      for (const doc of body.documents || []) {
        const docPath = doc.name.split('/documents/')[1];
        if (!docPath) continue;
        documents.push({
          path: docPath,
          fields: doc.fields || {},
          createTime: doc.createTime,
          updateTime: doc.updateTime,
        });
        process.stdout.write(`\r  fetched ${documents.length} documents `);

        // Recurse into sub-collections.
        const subRes = await fetch(`${apiBase}/${docPath}:listCollectionIds`, {
          method: 'POST',
          headers,
          body: JSON.stringify({}),
        });
        if (subRes.ok) {
          const subBody = await subRes.json();
          for (const sub of subBody.collectionIds || []) {
            await walk(`${docPath}/${sub}`);
          }
        }
      }

      pageToken = body.nextPageToken || '';
    } while (pageToken);
  }

  for (const collectionId of collections) {
    await walk(collectionId);
  }

  process.stdout.write('\n');
  documents.sort((a, b) => a.path.localeCompare(b.path));
  return { documents, projectId };
}

function checksum(documents) {
  const h = createHash('sha256');
  for (const d of documents) {
    h.update(d.path);
    h.update(JSON.stringify(d.fields));
  }
  return h.digest('hex');
}

async function exportCommand(outDir) {
  const { root, projectId, host } = baseUrl();
  console.log(`Exporting from ${host ? `emulator ${host}` : 'production'} (project ${projectId})`);

  const { documents } = await listDocuments();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.resolve(outDir || 'backups', `tuma-${projectId}-${stamp}.json`);

  const payload = {
    meta: {
      version: 1,
      source: host ? 'emulator' : 'firestore',
      projectId,
      root,
      exportedAt: new Date().toISOString(),
      documentCount: documents.length,
      checksum: checksum(documents),
    },
    documents,
  };

  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(payload, null, 2), 'utf8');

  console.log(`Wrote ${documents.length} documents to ${target}`);
  console.log(`Checksum: ${payload.meta.checksum}`);
  return target;
}

async function readBackup(file) {
  const raw = JSON.parse(await readFile(file, 'utf8'));
  if (!raw?.meta || !Array.isArray(raw.documents)) fail(`${file} is not a TUMA Firestore backup`);
  const actual = checksum(raw.documents);
  if (raw.meta.checksum && actual !== raw.meta.checksum) {
    fail(`checksum mismatch: file says ${raw.meta.checksum}, content hashes to ${actual}`);
  }
  return raw;
}

async function verifyCommand(file) {
  const backup = await readBackup(file);
  const { root } = baseUrl();
  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };

  console.log(
    `Verifying ${backup.documents.length} documents (backup from ${backup.meta.exportedAt}, ` +
      `project ${backup.meta.projectId}) against ${root}`
  );

  let missing = 0;
  let differing = 0;
  for (const doc of backup.documents) {
    const res = await fetch(`${root}/${doc.path}`, { headers });
    if (res.status === 404) {
      missing += 1;
      console.log(`  MISSING  ${doc.path}`);
      continue;
    }
    if (!res.ok) fail(`read failed for ${doc.path}: ${res.status}`);
    const live = await res.json();
    if (JSON.stringify(live.fields || {}) !== JSON.stringify(doc.fields)) {
      differing += 1;
      console.log(`  DIFFERS  ${doc.path}`);
    }
  }

  console.log(
    `\n${backup.documents.length - missing - differing} identical, ${differing} differing, ${missing} missing`
  );
  if (missing || differing) process.exit(1);
  console.log('Backup matches the live dataset.');
}

async function restoreCommand(file, confirmed) {
  if (!confirmed) {
    fail(
      'restore overwrites documents. Re-run with --yes once you have confirmed the target ' +
        '(check FIRESTORE_EMULATOR_HOST / project id above).'
    );
  }
  const backup = await readBackup(file);
  const { root, projectId, host } = baseUrl();

  console.log(
    `Restoring ${backup.documents.length} documents from ${backup.meta.exportedAt} ` +
      `into ${host ? `emulator ${host}` : 'PRODUCTION'} (project ${projectId})`
  );

  const headers = { 'Content-Type': 'application/json', ...(await authHeaders()) };

  // Firestore :commit accepts at most 500 writes per call.
  const CHUNK = 400;
  for (let i = 0; i < backup.documents.length; i += CHUNK) {
    const slice = backup.documents.slice(i, i + CHUNK);
    const writes = slice.map((doc) => ({
      update: {
        name: `projects/${projectId}/databases/(default)/documents/${doc.path}`,
        fields: doc.fields,
      },
    }));
    const res = await fetch(`${root}:commit`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ writes }),
    });
    if (!res.ok) fail(`restore failed at offset ${i}: ${res.status} ${await res.text()}`);
    process.stdout.write(`\r  restored ${Math.min(i + CHUNK, backup.documents.length)}/${backup.documents.length}`);
  }
  process.stdout.write('\nRestore complete.\n');
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------
const argv = process.argv.slice(2);
const command = argv[0];

function argValue(name, fallback) {
  const i = argv.indexOf(name);
  return i !== -1 && argv[i + 1] ? argv[i + 1] : fallback;
}

switch (command) {
  case 'export':
    await exportCommand(argValue('--out'));
    break;
  case 'verify': {
    const file = argv[1];
    if (!file) fail('usage: firestore-backup.mjs verify <file>');
    await verifyCommand(file);
    break;
  }
  case 'restore': {
    const file = argv[1];
    if (!file) fail('usage: firestore-backup.mjs restore <file> --yes');
    await restoreCommand(file, argv.includes('--yes'));
    break;
  }
  default:
    fail('usage: firestore-backup.mjs <export|verify|restore> [file] [--out dir] [--yes]');
}
