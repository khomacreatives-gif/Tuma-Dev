import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import {
  generateTestNamespace,
  createTestCustomerProfile,
  createTestRunnerProfile,
  createTestTaskDoc,
  runIntegrationTestPreflight,
} from '../utils/integrationTestHarness';
import { createTaskHandoverVerifyHandler } from '@netlify-functions/tasks-handover-verify.mjs';
import { computePinHash } from '../services/taskFirestore.service';

const originalEnv = { ...process.env };
// Restore env vars individually: reassigning `process.env` itself breaks the
// Admin SDK/gRPC env handling in Vitest workers and hangs Firestore writes.
function restoreEnv(snapshot: NodeJS.ProcessEnv) {
  for (const key of Object.keys(process.env)) {
    if (!(key in snapshot)) delete process.env[key];
  }
  for (const [key, value] of Object.entries(snapshot)) {
    if (value !== undefined) process.env[key] = value;
  }
}
let adminApp: any;
let adminDb: any;

function createMockRequest(body: Record<string, unknown>, token: string) {
  return new Request('http://127.0.0.1:8888/api/tasks-handover-verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

async function setupEmulatorClients() {
  if (getApps().length === 0) {
    adminApp = initializeApp({
      projectId: 'demo-tumaapp',
    });
  } else {
    adminApp = getApps()[0];
  }

  adminDb = getFirestore(adminApp);
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (emulatorHost) {
    adminDb.settings({
      host: emulatorHost,
      ssl: false,
    });
  }
}

async function seedHandoverTask(
  ns: string,
  runnerUid: string,
  customerUid: string,
  pin = '1234'
) {
  const taskId = `TUMA-LL-1234-${ns.slice(-4).toUpperCase()}`;
  const pinHash = await computePinHash(pin);

  const taskData: any = createTestTaskDoc(ns);
  taskData.id = taskId;
  taskData.customerId = customerUid;
  taskData.assignedRunnerId = runnerUid;
  taskData.status = 'ready_for_handover';
  taskData.handoverStatus = 'awaiting_runner_pin';
  taskData.failedPinAttempts = 0;
  taskData.securityPinHash = pinHash;
  taskData.timeline = [
    { stage: 'request_received', completed: true, current: false, timestamp: new Date().toISOString() },
    { stage: 'runner_assigned', completed: true, current: false, timestamp: new Date().toISOString() },
    { stage: 'heading_to_pickup', completed: true, current: false, timestamp: new Date().toISOString() },
    { stage: 'in_progress', completed: true, current: false, timestamp: new Date().toISOString() },
    { stage: 'ready_for_handover', completed: true, current: true, timestamp: new Date().toISOString() },
  ];
  taskData.handoverEvents = [];

  await adminDb.collection('users').doc(customerUid).set(createTestCustomerProfile(ns));
  await adminDb.collection('users').doc(runnerUid).set({
    ...createTestRunnerProfile(ns),
    uid: runnerUid,
    activeTaskId: taskId,
    availability: 'busy',
  });
  await adminDb.collection('tasks').doc(taskId).set(taskData);
  await adminDb.collection('tasks').doc(taskId).collection('secrets').doc('handover').set({
    securityPin: pin,
  });

  return { taskId, pinHash };
}

function makeHandler(runnerUid: string) {
  const token = `runner-token-${runnerUid}`;
  return createTaskHandoverVerifyHandler({
    verifyToken: async (req: Request) => {
      const authHeader = req.headers.get('authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new Error('Missing token');
      }
      const providedToken = authHeader.slice(7);
      if (providedToken !== token) {
        throw new Error('Invalid token');
      }
      return { uid: runnerUid, email: 'runner@tumamw.com' };
    },
    getAdminTransactionDb: async () => adminDb,
  });
}

beforeAll(async () => {
  restoreEnv(originalEnv);
  process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
  process.env.GCLOUD_PROJECT = 'demo-tumaapp';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

  await runIntegrationTestPreflight();
  await setupEmulatorClients();
}, 120000);

afterAll(async () => {
  restoreEnv(originalEnv);

  if (adminDb) {
    const collections = await adminDb.listCollections();
    for (const col of collections) {
      const snapshot = await col.limit(500).get();
      const batch = adminDb.batch();
      snapshot.docs.forEach((doc: any) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
}, 60000);

describe('Stage 5E-2A: Handover Concurrency Verification (Emulator Integration)', () => {
  const baseNs = generateTestNamespace('concur');
  const runnerUid = `${baseNs}-auth-runner1`;
  const customerUid = `${baseNs}-auth-cust1`;
  const runnerToken = `runner-token-${runnerUid}`;

  it('Test A: Single valid handover completes once', async () => {
    const { taskId } = await seedHandoverTask(baseNs, runnerUid, customerUid, '1234');

    const handler = makeHandler(runnerUid);
    const res = await handler(createMockRequest({ taskId, pin: '1234' }, runnerToken));
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.replayed).toBe(false);

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('completed');
    expect(taskData.handoverStatus).toBe('handover_confirmed');

    const runnerSnap = await adminDb.collection('users').doc(runnerUid).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBeNull();
    expect(runnerData.availability).toBe('available');
  }, 120000);

  it('Test B: Two concurrent valid requests → exactly one completion', async () => {
    const ns = generateTestNamespace('concur2');
    const runnerUid2 = `${ns}-auth-runner1`;
    const customerUid2 = `${ns}-auth-cust1`;
    const runnerToken2 = `runner-token-${runnerUid2}`;

    const { taskId } = await seedHandoverTask(ns, runnerUid2, customerUid2, '1234');
    const handler = makeHandler(runnerUid2);

    const [res1, res2] = await Promise.all([
      handler(createMockRequest({ taskId, pin: '1234' }, runnerToken2)),
      handler(createMockRequest({ taskId, pin: '1234' }, runnerToken2)),
    ]);

    const [data1, data2] = await Promise.all([res1.json(), res2.json()]);

    const successCount = [data1, data2].filter((d) => d.success).length;
    const replayedCount = [data1, data2].filter((d) => d.replayed).length;

    expect(successCount).toBe(2);
    expect(replayedCount).toBe(1);

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('completed');
    expect(taskData.handoverStatus).toBe('handover_confirmed');

    const runnerSnap = await adminDb.collection('users').doc(runnerUid2).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBeNull();
    expect(runnerData.availability).toBe('available');
  }, 120000);

  it('Test C: Five concurrent valid requests → exactly one completion', async () => {
    const ns = generateTestNamespace('concur5');
    const runnerUid5 = `${ns}-auth-runner1`;
    const customerUid5 = `${ns}-auth-cust1`;
    const runnerToken5 = `runner-token-${runnerUid5}`;

    const { taskId } = await seedHandoverTask(ns, runnerUid5, customerUid5, '1234');
    const handler = makeHandler(runnerUid5);

    const promises = Array.from({ length: 5 }, () =>
      handler(createMockRequest({ taskId, pin: '1234' }, runnerToken5))
    );
    const responses = await Promise.all(promises);
    const data = await Promise.all(responses.map((r) => r.json()));

    const successCount = data.filter((d) => d.success).length;
    const replayedCount = data.filter((d) => d.replayed).length;

    expect(successCount).toBe(5);
    expect(replayedCount).toBe(4);

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('completed');
    expect(taskData.handoverStatus).toBe('handover_confirmed');

    const runnerSnap = await adminDb.collection('users').doc(runnerUid5).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBeNull();
    expect(runnerData.availability).toBe('available');
  }, 120000);

  it('Test D: Lost response retry → replay without duplicate side effects', async () => {
    const ns = generateTestNamespace('retry1');
    const runnerUidR = `${ns}-auth-runner1`;
    const customerUidR = `${ns}-auth-cust1`;
    const runnerTokenR = `runner-token-${runnerUidR}`;

    const { taskId } = await seedHandoverTask(ns, runnerUidR, customerUidR, '1234');
    const handler = makeHandler(runnerUidR);

    const res1 = await handler(createMockRequest({ taskId, pin: '1234' }, runnerTokenR));
    const data1 = await res1.json();

    expect(res1.status).toBe(200);
    expect(data1.success).toBe(true);
    expect(data1.replayed).toBe(false);

    const res2 = await handler(createMockRequest({ taskId, pin: '1234' }, runnerTokenR));
    const data2 = await res2.json();

    expect(res2.status).toBe(200);
    expect(data2.success).toBe(true);
    expect(data2.replayed).toBe(true);

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('completed');
    expect(taskData.handoverStatus).toBe('handover_confirmed');

    const runnerSnap = await adminDb.collection('users').doc(runnerUidR).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBeNull();
    expect(runnerData.availability).toBe('available');
  }, 120000);

  it('Test E: Concurrent invalid PINs → correct attempt counting, lockout on 3rd', async () => {
    const ns = generateTestNamespace('badpin1');
    const runnerUidB = `${ns}-auth-runner1`;
    const customerUidB = `${ns}-auth-cust1`;
    const runnerTokenB = `runner-token-${runnerUidB}`;

    const { taskId } = await seedHandoverTask(ns, runnerUidB, customerUidB, '1234');
    const handler = makeHandler(runnerUidB);

    const promises = Array.from({ length: 5 }, () =>
      handler(createMockRequest({ taskId, pin: '9999' }, runnerTokenB))
    );
    const responses = await Promise.all(promises);
    const data = await Promise.all(responses.map((r) => r.json()));

    const errorCount = data.filter((d) => d.error === 'INCORRECT_PIN').length;
    const lockedCount = data.filter((d) => d.error === 'HANDOVER_LOCKED').length;

    expect(errorCount).toBe(3);
    expect(lockedCount).toBe(2);

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.failedPinAttempts).toBe(3);
    expect(taskData.handoverStatus).toBe('needs_ops_review');
    expect(taskData.status).toBe('ready_for_handover');

    const runnerSnap = await adminDb.collection('users').doc(runnerUidB).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBe(taskId);
    expect(runnerData.availability).toBe('busy');
  }, 120000);

  it('Test F: Invalid lifecycle states rejected (request_received, runner_assigned, etc.)', async () => {
    const ns = generateTestNamespace('badstate');
    const runnerUidS = `${ns}-auth-runner1`;
    const customerUidS = `${ns}-auth-cust1`;
    const runnerTokenS = `runner-token-${runnerUidS}`;

    const { taskId } = await seedHandoverTask(ns, runnerUidS, customerUidS, '1234');

    await adminDb.collection('tasks').doc(taskId).update({
      status: 'request_received',
      handoverStatus: 'awaiting_runner_pin',
    });

    const handler = makeHandler(runnerUidS);
    const res = await handler(createMockRequest({ taskId, pin: '1234' }, runnerTokenS));
    const data = await res.json();

    expect(res.status).toBe(409);
    expect(data.error).toBe('INVALID_TASK_STATUS');
    expect(data.message).toContain('ready_for_handover');
    expect(data.message).toContain('request_received');

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('request_received');
  }, 120000);

  it('Test G: Runner state consistency maintained under concurrency', async () => {
    const ns = generateTestNamespace('runcons');
    const runnerUidG = `${ns}-auth-runner1`;
    const customerUidG = `${ns}-auth-cust1`;
    const runnerTokenG = `runner-token-${runnerUidG}`;

    const { taskId } = await seedHandoverTask(ns, runnerUidG, customerUidG, '1234');
    const handler = makeHandler(runnerUidG);

    const promises = Array.from({ length: 3 }, () =>
      handler(createMockRequest({ taskId, pin: '1234' }, runnerTokenG))
    );
    await Promise.all(promises);

    const runnerSnap = await adminDb.collection('users').doc(runnerUidG).get();
    const runnerData = runnerSnap.data()!;
    expect(runnerData.activeTaskId).toBeNull();
    expect(runnerData.availability).toBe('available');

    const taskSnap = await adminDb.collection('tasks').doc(taskId).get();
    const taskData = taskSnap.data()!;
    expect(taskData.status).toBe('completed');
    expect(taskData.handoverStatus).toBe('handover_confirmed');
    expect(taskData.assignedRunnerId).toBe(runnerUidG);
  }, 120000);
});