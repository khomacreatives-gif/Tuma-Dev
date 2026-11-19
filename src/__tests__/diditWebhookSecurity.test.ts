import crypto from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canonicalizeDiditPayload,
  createDiditWebhookHandler,
  DIDIT_STATUS_MAP,
  mapDiditStatus,
  verifyDiditSignatureV2,
} from '../../netlify/functions/didit-webhook.mjs';
import { isApprovedActiveRunner } from '../lib/workspaceAccess';
import type { RunnerIdentityStatus, UserProfile } from '../types';

type StoreDoc = Record<string, unknown>;

function createInMemoryFirestore() {
  const collections = new Map<string, Map<string, StoreDoc>>();

  const getCol = (name: string) => {
    let col = collections.get(name);
    if (!col) {
      col = new Map<string, StoreDoc>();
      collections.set(name, col);
    }
    return col;
  };

  const makeSnap = (data: StoreDoc | undefined) => ({
    exists: Boolean(data),
    data: () => (data ? { ...data } : undefined),
    get: (field: string) => (data ? data[field] : undefined),
  });

  const makeRef = (colName: string, id: string) => ({
    _col: colName,
    _id: id,
    get: async () => makeSnap(getCol(colName).get(id)),
    set: async (data: StoreDoc, opts?: { merge?: boolean }) => {
      const col = getCol(colName);
      const existing = opts?.merge ? col.get(id) || {} : {};
      col.set(id, { ...existing, ...data });
    },
  });

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => makeRef(name, id),
    }),
    runTransaction: async <T,>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const pendingOps: Array<() => void> = [];
      const tx = {
        get: async (ref: ReturnType<typeof makeRef>) => ref.get(),
        set: (ref: ReturnType<typeof makeRef>, data: StoreDoc, opts?: { merge?: boolean }) => {
          pendingOps.push(() => {
            const col = getCol(ref._col);
            const existing = opts?.merge ? col.get(ref._id) || {} : {};
            col.set(ref._id, { ...existing, ...data });
          });
        },
      };
      const result = await fn(tx);
      for (const op of pendingOps) op();
      return result;
    },
  };

  return { db, getCol };
}

const SYNTHETIC_SECRET = 'synthetic-didit-webhook-secret-for-tests';
const WORKFLOW_ID = '35a0f030-cb78-49ef-8bf9-606851a8aff1';
const SESSION_ID = '80f51672-24dc-44b2-94f8-a9af68a567a5';

function signPayload(payload: Record<string, unknown>, secret = SYNTHETIC_SECRET): string {
  const canonical = canonicalizeDiditPayload(payload);
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

function makeSignedRequest({
  payload,
  timestamp,
  signature,
  previousSignature,
  rawBody,
  method = 'POST',
}: {
  payload?: Record<string, unknown>;
  timestamp?: string | null;
  signature?: string | null;
  previousSignature?: string | null;
  rawBody?: string;
  method?: string;
}): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (timestamp !== undefined && timestamp !== null) {
    headers.set('X-Timestamp', timestamp);
  }
  const computedSig =
    signature === undefined && payload ? signPayload(payload) : signature;
  if (computedSig !== undefined && computedSig !== null) {
    headers.set('X-Signature-V2', computedSig);
  }
  if (previousSignature !== undefined && previousSignature !== null) {
    headers.set('X-Signature-V2-Previous', previousSignature);
  }
  return new Request('https://tumamw.com/api/didit-webhook', {
    method,
    headers,
    body: rawBody !== undefined ? rawBody : JSON.stringify(payload || {}),
  });
}

function seedRunner(
  getCol: ReturnType<typeof createInMemoryFirestore>['getCol'],
  overrides: {
    uid?: string;
    accountStatus?: string;
    contactVerificationStatus?: string;
    identityVerificationStatus?: string;
    operationalApprovalStatus?: string;
    webhookTimestamp?: number;
    providerEventId?: string;
  } = {}
) {
  const uid = overrides.uid || 'runner-uid-1';
  getCol('users').set(uid, {
    uid,
    role: 'runner',
    fullName: 'Tadala Phiri',
    email: 'runner@example.test',
    emailVerified: true,
    accountStatus: overrides.accountStatus ?? 'pending',
    contactVerificationStatus: overrides.contactVerificationStatus ?? 'verified',
    identityVerificationStatus: overrides.identityVerificationStatus ?? 'in_progress',
    operationalApprovalStatus: overrides.operationalApprovalStatus ?? 'pending',
  });
  getCol('runner_verifications').set(uid, {
    runnerUid: uid,
    provider: 'didit',
    workflowId: WORKFLOW_ID,
    sessionId: SESSION_ID,
    providerStatus: 'In Progress',
    identityStatus: 'in_progress',
    ...(overrides.webhookTimestamp !== undefined
      ? { webhookTimestamp: overrides.webhookTimestamp }
      : {}),
    ...(overrides.providerEventId !== undefined
      ? { providerEventId: overrides.providerEventId }
      : {}),
  });
  return uid;
}

describe('Didit Netlify webhook security & status mapping (Defects A, B, C)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Defect A: Didit approval never grants, resets, or mutates operationalApprovalStatus', () => {
    it('sets identityVerificationStatus to approved while leaving pending operationalApprovalStatus unchanged', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol, {
        accountStatus: 'pending',
        contactVerificationStatus: 'verified',
        operationalApprovalStatus: 'pending',
      });
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-approve-pending-1',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds,
      };
      const res = await handler(makeSignedRequest({ payload, timestamp: String(nowSeconds) }));
      expect(res.status).toBe(200);

      const userDoc = getCol('users').get(uid)!;
      const verDoc = getCol('runner_verifications').get(uid)!;
      expect(userDoc.identityVerificationStatus).toBe('approved');
      expect(verDoc.identityStatus).toBe('approved');
      expect(userDoc.operationalApprovalStatus).toBe('pending');
      expect(userDoc.accountStatus).toBe('pending');
      expect(userDoc.contactVerificationStatus).toBe('verified');
      expect(isApprovedActiveRunner(userDoc as unknown as UserProfile)).toBe(false);
    });

    it('preserves existing operationalApprovalStatus === approved when Didit delivers Approved', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol, {
        accountStatus: 'active',
        contactVerificationStatus: 'verified',
        operationalApprovalStatus: 'approved',
      });
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-approve-already-approved-1',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds,
      };
      const res = await handler(makeSignedRequest({ payload, timestamp: String(nowSeconds) }));
      expect(res.status).toBe(200);

      const userDoc = getCol('users').get(uid)!;
      expect(userDoc.identityVerificationStatus).toBe('approved');
      expect(userDoc.operationalApprovalStatus).toBe('approved');
      expect(userDoc.accountStatus).toBe('active');
      expect(isApprovedActiveRunner(userDoc as unknown as UserProfile)).toBe(true);
    });

    it('preserves existing operationalApprovalStatus === rejected when Didit delivers Approved', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol, {
        accountStatus: 'pending',
        contactVerificationStatus: 'verified',
        operationalApprovalStatus: 'rejected',
      });
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-approve-rejected-ops-1',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds,
      };
      const res = await handler(makeSignedRequest({ payload, timestamp: String(nowSeconds) }));
      expect(res.status).toBe(200);

      const userDoc = getCol('users').get(uid)!;
      expect(userDoc.identityVerificationStatus).toBe('approved');
      expect(userDoc.operationalApprovalStatus).toBe('rejected');
      expect(isApprovedActiveRunner(userDoc as unknown as UserProfile)).toBe(false);
    });

    it('does not mutate operationalApprovalStatus on non-Approved statuses', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol, {
        accountStatus: 'active',
        operationalApprovalStatus: 'approved',
      });
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-declined-1',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Declined',
        timestamp: nowSeconds,
      };
      const res = await handler(makeSignedRequest({ payload, timestamp: String(nowSeconds) }));
      expect(res.status).toBe(200);

      const userDoc = getCol('users').get(uid)!;
      expect(userDoc.identityVerificationStatus).toBe('declined');
      expect(userDoc.operationalApprovalStatus).toBe('approved');
      expect(isApprovedActiveRunner(userDoc as unknown as UserProfile)).toBe(false);
    });
  });

  describe('Defect B: Canonical Didit status mapping covers all 10 provider statuses & fails closed', () => {
    const EXPECTED_STATUS_MAPPINGS: Array<[string, RunnerIdentityStatus]> = [
      ['Not Started', 'not_started'],
      ['In Progress', 'in_progress'],
      ['Approved', 'approved'],
      ['Declined', 'declined'],
      ['In Review', 'in_review'],
      ['Awaiting User', 'awaiting_user'],
      ['Resubmitted', 'resubmitted'],
      ['Expired', 'expired'],
      ['Abandoned', 'abandoned'],
      ['Kyc Expired', 'kyc_expired'],
    ];

    it.each(EXPECTED_STATUS_MAPPINGS)(
      'maps Didit provider status %s to %s end-to-end',
      async (providerStatus, expectedMapped) => {
        expect(mapDiditStatus(providerStatus)).toBe(expectedMapped);
        expect(DIDIT_STATUS_MAP[providerStatus]).toBe(expectedMapped);

        const { db, getCol } = createInMemoryFirestore();
        const uid = seedRunner(getCol, { operationalApprovalStatus: 'pending' });
        const nowSeconds = 1_780_000_000;
        const handler = createDiditWebhookHandler({
          getDb: () => db,
          getSecret: () => SYNTHETIC_SECRET,
          getNowMs: () => nowSeconds * 1000,
        });

        const payload = {
          event_id: `evt-${expectedMapped}`,
          session_id: SESSION_ID,
          workflow_id: WORKFLOW_ID,
          vendor_data: uid,
          webhook_type: 'status.updated',
          status: providerStatus,
          timestamp: nowSeconds,
        };
        const res = await handler(makeSignedRequest({ payload, timestamp: String(nowSeconds) }));
        expect(res.status).toBe(200);
        expect(getCol('users').get(uid)?.identityVerificationStatus).toBe(expectedMapped);
        expect(getCol('runner_verifications').get(uid)?.identityStatus).toBe(expectedMapped);
        expect(getCol('users').get(uid)?.operationalApprovalStatus).toBe('pending');
      }
    );

    it('maps unrecognized, case-mismatched, prototype-key, or malformed statuses to unknown and never approved', async () => {
      for (const badStatus of [
        'APPROVED',
        'approved',
        'Weird Provider Status',
        'toString',
        'constructor',
        '__proto__',
        '',
        null,
        undefined,
        123,
        {},
      ]) {
        expect(mapDiditStatus(badStatus)).toBe('unknown');
      }

      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol, { operationalApprovalStatus: 'pending' });
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      // Unknown provider status string still records fail-closed 'unknown' (not 'approved')
      const unknownRes = await handler(
        makeSignedRequest({
          payload: {
            event_id: 'evt-unknown-1',
            session_id: SESSION_ID,
            workflow_id: WORKFLOW_ID,
            vendor_data: uid,
            webhook_type: 'status.updated',
            status: 'Unexpected Future Status',
            timestamp: nowSeconds,
          },
          timestamp: String(nowSeconds),
        })
      );
      expect(unknownRes.status).toBe(200);
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('unknown');
      expect(getCol('runner_verifications').get(uid)?.identityStatus).toBe('unknown');
      expect(getCol('users').get(uid)?.operationalApprovalStatus).toBe('pending');

      // Empty or non-string status is rejected with 400
      const malformedRes = await handler(
        makeSignedRequest({
          payload: {
            event_id: 'evt-malformed-1',
            session_id: SESSION_ID,
            workflow_id: WORKFLOW_ID,
            vendor_data: uid,
            webhook_type: 'status.updated',
            status: '',
            timestamp: nowSeconds,
          },
          timestamp: String(nowSeconds),
        })
      );
      expect(malformedRes.status).toBe(400);
    });
  });

  describe('Defect C: Authoritative timestamp freshness and V2 signature verification', () => {
    it('accepts valid X-Signature-V2 and X-Signature-V2-Previous key-rotation headers with fresh X-Timestamp', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol);
      const nowSeconds = 1_780_000_000;
      const SYNTHETIC_PREVIOUS_SECRET = 'synthetic-previous-secret-for-tests';
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getPreviousSecret: () => SYNTHETIC_PREVIOUS_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload1 = {
        event_id: 'evt-sig-primary',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'In Review',
        timestamp: nowSeconds,
      };
      const primaryRes = await handler(
        makeSignedRequest({ payload: payload1, timestamp: String(nowSeconds) })
      );
      expect(primaryRes.status).toBe(200);
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('in_review');

      const payload2 = {
        event_id: 'evt-sig-previous',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds + 1,
      };
      const rotatedRes = await handler(
        makeSignedRequest({
          payload: payload2,
          timestamp: String(nowSeconds + 1),
          signature: 'f'.repeat(64),
          previousSignature: signPayload(payload2, SYNTHETIC_PREVIOUS_SECRET),
        })
      );
      expect(rotatedRes.status).toBe(200);
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('approved');
    });

    it('rejects missing, falsy, malformed, unparseable, and stale timestamps with 401 and never falls back to Date.now()', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol);
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-ts-check',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
      };

      const invalidTimestamps: Array<string | null> = [
        null, // missing X-Timestamp even when payload omits timestamp/created_at
        '',
        '0',
        '-100',
        'not-a-timestamp',
        '1780000000.5',
        String(nowSeconds - 301), // stale past
        String(nowSeconds + 301), // stale future
      ];

      for (const badTs of invalidTimestamps) {
        const res = await handler(
          makeSignedRequest({
            payload,
            timestamp: badTs,
          })
        );
        expect(res.status).toBe(401);
      }

      // Runner status must remain untouched after all rejected attempts
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('in_progress');
    });

    it('rejects missing, empty, malformed, wrong-secret, or tampered signatures with 401', async () => {
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol);
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const payload = {
        event_id: 'evt-bad-sig',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds,
      };

      const badSigs: Array<string | null> = [
        null,
        '',
        'not-a-hex-signature',
        'abcd',
        'g'.repeat(64),
        signPayload(payload, 'wrong-secret'),
        signPayload({ ...payload, status: 'Declined' }),
      ];

      for (const sig of badSigs) {
        const res = await handler(
          makeSignedRequest({
            payload,
            timestamp: String(nowSeconds),
            signature: sig,
          })
        );
        expect(res.status).toBe(401);
      }

      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('in_progress');
      expect(
        verifyDiditSignatureV2({
          payload,
          signature: signPayload(payload),
          timestamp: null,
          secret: SYNTHETIC_SECRET,
          nowSeconds,
        })
      ).toBe(false);
    });

    it('handles replay deduplication, stale event ordering, and ambiguous equal timestamps safely without logging secrets or payloads', async () => {
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { db, getCol } = createInMemoryFirestore();
      const uid = seedRunner(getCol);
      const nowSeconds = 1_780_000_000;
      const handler = createDiditWebhookHandler({
        getDb: () => db,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });

      const approvedPayload = {
        event_id: 'evt-order-1',
        session_id: SESSION_ID,
        workflow_id: WORKFLOW_ID,
        vendor_data: uid,
        webhook_type: 'status.updated',
        status: 'Approved',
        timestamp: nowSeconds,
        decision: { national_id_number: 'SENSITIVE-NRB-999' },
      };

      const first = await handler(
        makeSignedRequest({ payload: approvedPayload, timestamp: String(nowSeconds) })
      );
      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({ success: true, outcome: 'processed' });

      // Exact replay returns 200 duplicate without mutating
      const replay = await handler(
        makeSignedRequest({ payload: approvedPayload, timestamp: String(nowSeconds) })
      );
      expect(replay.status).toBe(200);
      expect(await replay.json()).toMatchObject({ success: true, duplicate: true });

      // Older created_at with new event_id is ignored as stale
      const olderPayload = {
        ...approvedPayload,
        event_id: 'evt-order-stale',
        status: 'In Progress',
        timestamp: nowSeconds - 10,
      };
      const staleRes = await handler(
        makeSignedRequest({ payload: olderPayload, timestamp: String(nowSeconds - 10) })
      );
      expect(staleRes.status).toBe(200);
      expect(await staleRes.json()).toMatchObject({ success: true, outcome: 'stale' });
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('approved');

      // Equal timestamp with different event_id is logged as ignoredAsAmbiguous
      const equalTsPayload = {
        ...approvedPayload,
        event_id: 'evt-order-equal-diff',
        status: 'Declined',
        timestamp: nowSeconds,
      };
      const equalRes = await handler(
        makeSignedRequest({ payload: equalTsPayload, timestamp: String(nowSeconds) })
      );
      expect(equalRes.status).toBe(200);
      expect(await equalRes.json()).toMatchObject({
        success: true,
        outcome: 'ambiguous_equal_timestamp',
      });
      expect(getCol('users').get(uid)?.identityVerificationStatus).toBe('approved');

      // Verify transaction failure logs only error message, never secret/signature/payload
      const failingDb = {
        collection: db.collection,
        runTransaction: async () => {
          throw new Error('simulated firestore unavailable');
        },
      };
      const failingHandler = createDiditWebhookHandler({
        getDb: () => failingDb,
        getSecret: () => SYNTHETIC_SECRET,
        getNowMs: () => nowSeconds * 1000,
      });
      const validSig = signPayload(approvedPayload);
      const failRes = await failingHandler(
        makeSignedRequest({
          payload: approvedPayload,
          timestamp: String(nowSeconds),
          signature: validSig,
        })
      );
      expect(failRes.status).toBe(500);
      const loggedText = errorSpy.mock.calls.flat().map(String).join(' ');
      expect(loggedText).not.toContain(SYNTHETIC_SECRET);
      expect(loggedText).not.toContain(validSig);
      expect(loggedText).not.toContain('SENSITIVE-NRB-999');
    });

    it('rejects payload lacking timestamp even if created_at is present (created_at never substitutes for timestamp)', () => {
      const nowSeconds = 1_780_000_000;
      const payload = { event_id: 'evt-ts-missing', created_at: nowSeconds, vendor_data: 'runner-1', status: 'Approved' };
      const sig = signPayload(payload);
      expect(verifyDiditSignatureV2({
        payload,
        signature: sig,
        timestamp: String(nowSeconds),
        secret: SYNTHETIC_SECRET,
        nowSeconds,
      })).toBe(false);
    });
  });
});
