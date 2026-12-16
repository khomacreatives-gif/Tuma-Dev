/**
 * Emulator integration test for claim-support-ticket concurrent claiming.
 *
 * Run with:
 *   firebase emulators:exec --project demo-tumaapp --only firestore \
 *     "vitest run --no-file-parallelism tests/netlify-functions/claim-support-ticket.emulator.test.mjs"
 *
 * Uses the genuine Firebase Admin SDK Firestore transaction implementation
 * from claim-support-ticket.mjs. verifyFirebaseToken is injected as a mock
 * dependency that simulates role/active validation; the transaction itself is
 * NOT mocked — it is the real Admin SDK runTransaction().
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createClaimSupportTicketHandler } from '@netlify-functions/claim-support-ticket.mjs';
import { ServerAuthError, getAdminDbAdminSDK } from '@netlify-functions/utils/serverAuth.mjs';

const PROJECT_ID = 'demo-tumaapp';
const VALID_CLAIM_ROLES = ['super_admin', 'admin', 'operations_admin', 'financial_admin'];

const authUserQueue = [];
const mockVerifyFirebaseToken = vi.fn().mockImplementation(async (_req, options) => {
  const user = authUserQueue.shift();
  if (!user) {
    throw new ServerAuthError(401, 'unauthenticated', 'No user configured');
  }
  if (options.allowedRoles && !options.allowedRoles.includes(user.role)) {
    throw new ServerAuthError(403, 'permission-denied', 'You do not have permission.');
  }
  if (options.requireActive && user.accountStatus !== 'active') {
    throw new ServerAuthError(403, 'permission-denied', 'Account not active.');
  }
  return user;
});

function makeMockRequest(body = {}) {
  return {
    method: 'POST',
    headers: new Headers({ authorization: 'Bearer test-token', 'content-type': 'application/json' }),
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

describe('claim-support-ticket emulator concurrency', () => {
  let adminDb;
  let createdDocIds = [];

  beforeEach(async () => {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = PROJECT_ID;
    adminDb = await getAdminDbAdminSDK();
    vi.clearAllMocks();
    authUserQueue.length = 0;
  });

  afterEach(async () => {
    for (const docPath of createdDocIds) {
      try {
        const [collection, docId] = docPath.split('/');
        await adminDb.collection(collection).doc(docId).delete();
      } catch {
        // Ignore cleanup errors — best effort
      }
    }
    createdDocIds = [];
  });

  function track(docPath) {
    createdDocIds.push(docPath);
  }

  async function makeAdmin(uid, role = 'admin') {
    const email = `${uid}-${Date.now()}@example.test`;
    await adminDb.collection('users').doc(uid).set({
      role,
      accountStatus: 'active',
      fullName: `${uid} Name`,
      email,
    });
    track(`users/${uid}`);
    return { uid, email, emailVerified: true, role, profileExists: true, accountStatus: 'active', fullName: `${uid} Name` };
  }

  async function makeTicket(ticketId, category = 'general', claimedByUid = null) {
    await adminDb.collection('support_tickets').doc(ticketId).set({
      category,
      status: 'open',
      claimedByUid,
      claimedByName: null,
      createdAt: new Date().toISOString(),
    });
    track(`support_tickets/${ticketId}`);
  }

  it('exactly one administrator claims a ticket under concurrent access', async () => {
    const ticketId = `ticket-concurrent-${Date.now()}`;
    const [admin1, admin2] = await Promise.all([
      makeAdmin('admin-concurrent-1'),
      makeAdmin('admin-concurrent-2'),
    ]);
    await makeTicket(ticketId, 'general');

    // Queue distinct auth users for the two concurrent calls
    authUserQueue.push(admin1, admin2);

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    // Fire both claims concurrently (60s timeout for transaction retry)
    const [res1, res2] = await Promise.all([
      handler(makeMockRequest({ ticketId })),
      handler(makeMockRequest({ ticketId })),
    ]);

    const body1 = await responseJson(res1);
    const body2 = await responseJson(res2);

    // Exactly one should succeed (200), the other conflicted (409)
    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const successBody = res1.status === 200 ? body1 : body2;
    expect(successBody.success).toBe(true);
    expect(successBody.ticketId).toBe(ticketId);

    // Verify final ticket state: exactly one claimant
    const ticketSnap = await adminDb.collection('support_tickets').doc(ticketId).get();
    const ticketData = ticketSnap.data();
    expect(ticketData.claimedByUid).toBeDefined();
    expect(typeof ticketData.claimedByUid).toBe('string');
    expect(ticketData.status).toBe('in_progress');

    // Verify exactly one claim audit record exists for this ticket
    const auditSnap = await adminDb.collection('admin_audit_logs').get();
    const claimAudits = auditSnap.docs.filter(
      (d) => d.data().ticketId === ticketId &&
        (d.data().action === 'support_ticket_claim' || d.data().action === 'support_ticket_takeover')
    );
    expect(claimAudits.length).toBe(1);

    // Verify the audit record references the winning claimant
    const winningAudit = claimAudits[0].data();
    expect(winningAudit.newClaimant).toBeDefined();
    expect(winningAudit.previousClaimant).toBeNull();
  }, 60000);

  it('normal successful claim', async () => {
    const ticketId = `ticket-normal-${Date.now()}`;
    const [admin1] = await Promise.all([makeAdmin('admin-normal-1')]);
    await makeTicket(ticketId, 'general');

    authUserQueue.push(admin1);

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId }));
    const body = await responseJson(res);

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.ticketId).toBe(ticketId);
    expect(body.claimedByUid).toBe(admin1.uid);

    const ticketSnap = await adminDb.collection('support_tickets').doc(ticketId).get();
    expect(ticketSnap.data().claimedByUid).toBe(admin1.uid);
    expect(ticketSnap.data().status).toBe('in_progress');
  });

  it('unauthenticated request returns 401', async () => {
    authUserQueue.push(null); // queue is empty -> mock throws 401

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId: 'ticket-x' }));
    const body = await responseJson(res);

    expect(res.status).toBe(401);
    expect(body.error).toBe('unauthenticated');
  });

  it('unauthorized role returns 403', async () => {
    const ticketId = `ticket-role-${Date.now()}`;
    await makeTicket(ticketId, 'general');

    authUserQueue.push({
      uid: 'customer-uid',
      email: 'customer@test.com',
      emailVerified: true,
      role: 'customer',
      profileExists: true,
      accountStatus: 'active',
    });

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId }));
    const body = await responseJson(res);

    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('financial_admin claiming non-financial ticket returns 403', async () => {
    const ticketId = `ticket-fin-${Date.now()}`;
    const [admin1] = await Promise.all([makeAdmin('admin-fin-1', 'financial_admin')]);
    await makeTicket(ticketId, 'operational');

    authUserQueue.push(admin1);

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId }));
    const body = await responseJson(res);

    expect(res.status).toBe(403);
    expect(body.error).toBe('permission-denied');
  });

  it('ticket already claimed returns 409', async () => {
    const ticketId = `ticket-claimed-${Date.now()}`;
    const [admin1, admin2] = await Promise.all([
      makeAdmin('admin-claimed-1'),
      makeAdmin('admin-claimed-2'),
    ]);
    await makeTicket(ticketId, 'general', admin1.uid);

    authUserQueue.push(admin2);

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId }));
    const body = await responseJson(res);

    expect(res.status).toBe(409);
    expect(body.error).toBe('already-exists');
  });

  it('nonexistent ticket returns 404', async () => {
    const [admin1] = await Promise.all([makeAdmin('admin-404-1')]);

    authUserQueue.push(admin1);

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId: 'ticket-nonexistent-xyz' }));
    const body = await responseJson(res);

    expect(res.status).toBe(404);
    expect(body.error).toBe('not-found');
  });

  it('failed claim does not create successful-claim audit record', async () => {
    const ticketId = `ticket-audit-${Date.now()}`;
    const [admin1] = await Promise.all([makeAdmin('admin-audit-1')]);
    await makeTicket(ticketId, 'financial', admin1.uid);

    authUserQueue.push({
      uid: 'admin-audit-2',
      email: 'admin2@test.com',
      emailVerified: true,
      role: 'financial_admin',
      profileExists: true,
      accountStatus: 'active',
      fullName: 'Admin Two',
    });

    const handler = createClaimSupportTicketHandler({
      verifyToken: mockVerifyFirebaseToken,
      getDbAdminSDK: () => adminDb,
    });

    const res = await handler(makeMockRequest({ ticketId }));
    expect(res.status).toBe(409);

    // No claim audit record should exist for this failed attempt AND this ticket
    const auditSnap = await adminDb.collection('admin_audit_logs').get();
    const claimAudits = auditSnap.docs.filter(
      (d) => d.data().ticketId === ticketId &&
        (d.data().action === 'support_ticket_claim' || d.data().action === 'support_ticket_takeover')
    );
    expect(claimAudits.length).toBe(0);
  });
});
