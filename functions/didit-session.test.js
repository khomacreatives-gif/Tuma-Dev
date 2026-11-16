const test = require('node:test');
const assert = require('node:assert/strict');
const { createDiditSession } = require('./didit-session');

const workflowId = '35a0f030-cb78-49ef-8bf9-606851a8aff1';
const sessionId = '80f51672-24dc-44b2-94f8-a9af68a567a5';

test('creates a Didit V3 session with the authenticated UID as vendor_data', async () => {
  let requestUrl;
  let requestOptions;
  const result = await createDiditSession({
    apiKey: 'sandbox-test-key',
    workflowId,
    vendorData: 'firebase-user-uid',
    fetchImpl: async (url, options) => {
      requestUrl = url;
      requestOptions = options;
      return {
        ok: true,
        status: 201,
        json: async () => ({
          session_id: sessionId,
          session_token: 'do-not-return-or-store',
          url: 'https://verify.didit.me/session/example',
          status: 'Not Started',
          expires_at: '2026-03-01T10:00:00Z',
        }),
      };
    },
  });

  assert.equal(requestUrl, 'https://verification.didit.me/v3/session/');
  assert.equal(requestOptions.method, 'POST');
  assert.equal(requestOptions.headers['x-api-key'], 'sandbox-test-key');
  assert.deepEqual(JSON.parse(requestOptions.body), {
    workflow_id: workflowId,
    vendor_data: 'firebase-user-uid',
  });
  assert.deepEqual(result, {
    sessionId,
    url: 'https://verify.didit.me/session/example',
    providerStatus: 'Not Started',
    expiresAt: '2026-03-01T10:00:00.000Z',
  });
  assert.equal('session_token' in result, false);
});

test('does not expose provider error bodies or accept non-HTTPS hosted URLs', async () => {
  await assert.rejects(
    createDiditSession({
      apiKey: 'sandbox-test-key',
      workflowId,
      vendorData: 'firebase-user-uid',
      fetchImpl: async () => ({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'private provider response' }),
      }),
    }),
    (error) => error.message === 'Didit could not create a verification session.' &&
      !error.message.includes('private provider response')
  );

  await assert.rejects(
    createDiditSession({
      apiKey: 'sandbox-test-key',
      workflowId,
      vendorData: 'firebase-user-uid',
      fetchImpl: async () => ({
        ok: true,
        status: 201,
        json: async () => ({
          session_id: sessionId,
          url: 'http://verify.didit.me/session/example',
          status: 'Not Started',
          expires_at: '2026-03-01T10:00:00Z',
        }),
      }),
    }),
    /invalid hosted verification URL/
  );
});
