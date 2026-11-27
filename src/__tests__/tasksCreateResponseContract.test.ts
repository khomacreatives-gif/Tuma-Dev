import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { createTasksCreateNetlifyHandler } from '../../netlify/functions/tasks-create.mjs';
import { ServerAuthError } from '../../netlify/functions/utils/serverAuth.mjs';

const require = createRequire(import.meta.url);
const pilot = require('../../functions/pilot-availability.js');

const validPayload = {
  cityHub: 'Lilongwe',
  category: 'pickup_delivery',
  description: 'Collect and deliver a sealed parcel',
  customerPhone: '+265 999 112 233',
  pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
  destination: { area: 'Old Town', landmark: 'Civic Offices' },
};

function makeEvent(body: unknown) {
  return {
    httpMethod: 'POST',
    path: '/api/tasks-create',
    rawUrl: 'http://localhost/api/tasks-create',
    headers: { authorization: 'Bearer test-token', 'content-type': 'application/json' },
    body: JSON.stringify(body),
    isBase64Encoded: false,
  };
}

function makeDb(failCommit = false) {
  const docs = new Map<string, Record<string, unknown>>();
  const db = {
    collection(name: string) {
      return {
        doc(id: string) {
          return {
            get: async () => ({
              exists: name === 'pilotConfigurations' && id === 'current',
              data: () => pilot.BOOTSTRAP_OPEN_PILOT_CONFIGURATION,
            }),
            collection: (subName: string) => ({
              doc: (subId: string) => ({ key: `${name}/${id}/${subName}/${subId}` }),
            }),
          };
        },
      };
    },
    batch() {
      const writes: Array<[string, Record<string, unknown>]> = [];
      return {
        set: (ref: { key?: string; __col?: string; __id?: string }, data: Record<string, unknown>) => {
          writes.push([ref.key || `${ref.__col}/${ref.__id}`, data]);
        },
        commit: async () => {
          if (failCommit) throw new Error('mock write failure');
          for (const [key, value] of writes) docs.set(key, value);
        },
      };
    },
  };
  return { db, docs };
}

function expectValidJsonResponse(response: Record<string, unknown>, status: number) {
  expect(typeof response.statusCode).toBe('number');
  expect(response.statusCode).toBe(status);
  expect((response.headers as Record<string, string>)['content-type']).toContain('application/json');
  expect(typeof response.body).toBe('string');
  return JSON.parse(response.body as string);
}

describe('tasks-create Netlify response contract', () => {
  it('returns a Lambda response object with serialized JSON on success', async () => {
    const { db } = makeDb();
    const handler = createTasksCreateNetlifyHandler({
      getDb: () => db as never,
      verifyToken: async () => ({ uid: 'customer-1', profile: { fullName: 'Customer One' } }) as never,
    });

    const response = await handler(makeEvent(validPayload));
    const payload = expectValidJsonResponse(response, 201);
    expect(payload.success).toBe(true);
    expect(payload.task.id).toMatch(/^TUMA-/);
    expect(payload.task.securityPin).toBeUndefined();
  });

  it('returns a numerical authentication error status', async () => {
    const handler = createTasksCreateNetlifyHandler({
      verifyToken: async () => { throw new ServerAuthError(401, 'unauthenticated', 'Invalid token.'); },
    });

    const payload = expectValidJsonResponse(await handler(makeEvent(validPayload)), 401);
    expect(payload.error).toBe('unauthenticated');
  });

  it('returns a numerical validation error status', async () => {
    const handler = createTasksCreateNetlifyHandler({
      verifyToken: async () => ({ uid: 'customer-1' }) as never,
    });

    const payload = expectValidJsonResponse(await handler(makeEvent({ ...validPayload, description: '' })), 400);
    expect(payload.error).toBe('INVALID_DESCRIPTION');
  });

  it('returns a numerical internal error status when the atomic write fails', async () => {
    const { db } = makeDb(true);
    const handler = createTasksCreateNetlifyHandler({
      getDb: () => db as never,
      verifyToken: async () => ({ uid: 'customer-1' }) as never,
    });

    const payload = expectValidJsonResponse(await handler(makeEvent(validPayload)), 500);
    expect(payload.error).toBe('internal');
  });
});
