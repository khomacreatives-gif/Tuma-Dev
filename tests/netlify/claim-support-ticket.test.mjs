/**
 * Regression tests for claim-support-ticket handler factory.
 * Tests handler logic via injected mock deps — no Firebase emulator needed.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createClaimSupportTicketHandler } from '../../netlify/functions/claim-support-ticket.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    arrayUnion: (...values) => ({ __tuma__: 'arrayUnion', values }),
    serverTimestamp: () => ({ __tuma__: 'serverTimestamp' }),
  },
}));

const defaultAuthUser = {
  uid: 'admin-uid',
  email: 'admin@test.com',
  emailVerified: true,
  role: 'super_admin',
  profileExists: true,
  accountStatus: 'active',
};

const defaultTicketData = {
  category: 'general',
  claimedByUid: null,
  claimedByName: null,
  claimedAt: null,
};

function makeMockRequest(body = {}) {
  return {
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer valid-token', 'content-type': 'application/json' }),
    json: async () => body,
  };
}

async function responseJson(res) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function docSnapshot(fields = null, id = null) {
  return {
    exists: fields !== null,
    id: id,
    data: () => fields,
    get: (f) => (fields ? fields[f] : undefined),
  };
}

function makeAdminDbMock(ticketData = defaultTicketData, withTransaction = true) {
  const mockGetDoc = vi.fn().mockResolvedValue(docSnapshot(ticketData));
  const mockAdminDb = {
    collection: () => ({
      doc: () => ({
        get: mockGetDoc,
        update: vi.fn().mockResolvedValue(undefined),
        set: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  };
  if (withTransaction) {
    mockAdminDb.runTransaction = async (fn) => {
      const tx = {
        get: mockGetDoc,
        update: vi.fn().mockResolvedValue(undefined),
        set: vi.fn().mockResolvedValue(undefined),
        collection: () => ({
          doc: () => ({
            get: mockGetDoc,
            update: vi.fn().mockResolvedValue(undefined),
            set: vi.fn().mockResolvedValue(undefined),
          }),
        }),
        doc: () => ({
          get: mockGetDoc,
          update: vi.fn().mockResolvedValue(undefined),
          set: vi.fn().mockResolvedValue(undefined),
        }),
      };
      return await fn(tx);
    };
  }
  return mockAdminDb;
}

function makeHandler(deps = {}) {
  const mockVerifyToken = deps.verifyToken || vi.fn().mockResolvedValue(defaultAuthUser);
  const ticketData = deps.ticketData || defaultTicketData;
  return createClaimSupportTicketHandler({
    verifyToken: mockVerifyToken,
    getDbAdminSDK: () => makeAdminDbMock(ticketData, true),
  });
}

describe('createClaimSupportTicketHandler', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 when verifyToken rejects', async () => {
    const mockVerify = vi.fn().mockRejectedValue(new ServerAuthError(401, 'unauthenticated', 'Auth failed'));
    const handler = createClaimSupportTicketHandler({ verifyToken: mockVerify });
    const res = await handler(makeMockRequest({ ticketId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('returns 405 for invalid HTTP method (GET)', async () => {
    const handler = makeHandler();
    const req = { method: 'GET', headers: new Headers({ authorization: 'Bearer valid' }), json: async () => ({}) };
    const res = await handler(req);
    const body = await responseJson(res);
    expect(res.status).toBe(405);
    expect(body.error).toBe('method-not-allowed');
  });

  it('returns 400 when ticketId missing', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest({}));
    const body = await responseJson(res);
    expect(res.status).toBe(400);
    expect(body.error).toBe('invalid-argument');
  });

  it('returns 404 when ticket not found', async () => {
    const mockGetDoc = vi.fn().mockResolvedValue(docSnapshot(null));
    const handler = createClaimSupportTicketHandler({
      verifyToken: vi.fn().mockResolvedValue(defaultAuthUser),
      getDbAdminSDK: () => ({
        collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
        runTransaction: async (fn) => fn({
          collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
          doc: () => ({ get: mockGetDoc }),
        }),
      }),
    });
    const res = await handler(makeMockRequest({ ticketId: 'nonexistent' }));
    const body = await responseJson(res);
    expect(res.status).toBe(404);
    expect(body.error).toBe('not-found');
  });

  it('returns 403 for financial_admin claiming non-financial ticket', async () => {
    const mockVerify = vi.fn().mockResolvedValue({ ...defaultAuthUser, role: 'financial_admin' });
    const mockGetDoc = vi.fn().mockResolvedValue(docSnapshot({ category: 'operational', claimedByUid: null }));
    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerify,
      getDbAdminSDK: () => ({
        collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
        runTransaction: async (fn) => fn({
          collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
          doc: () => ({ get: mockGetDoc }),
        }),
      }),
    });
    const res = await handler(makeMockRequest({ ticketId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('returns 409 when ticket already claimed by another admin', async () => {
    const mockGetDoc = vi.fn().mockResolvedValue(docSnapshot({ category: 'financial', claimedByUid: 'other-uid', claimedByName: 'Other Admin' }));
    const handler = createClaimSupportTicketHandler({
      verifyToken: vi.fn().mockResolvedValue(defaultAuthUser),
      getDbAdminSDK: () => ({
        collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
        runTransaction: async (fn) => fn({
          collection: () => ({ doc: () => ({ get: mockGetDoc }) }),
          doc: () => ({ get: mockGetDoc }),
        }),
      }),
    });
    const res = await handler(makeMockRequest({ ticketId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(409);
    expect(body.error).toBe('already-exists');
  });

  it('returns 200 on successful claim', async () => {
    const handler = makeHandler();
    const res = await handler(makeMockRequest({ ticketId: 't1' }));
    const body = await responseJson(res);
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.ticketId).toBe('t1');
    expect(body.claimedByUid).toBe('admin-uid');
  });
});
