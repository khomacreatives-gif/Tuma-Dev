const DIDIT_SESSION_URL = 'https://verification.didit.me/v3/session/';

class DiditApiError extends Error {
  constructor(message, statusCode = null) {
    super(message);
    this.name = 'DiditApiError';
    this.statusCode = statusCode;
  }
}

function parseHostedUrl(value) {
  if (typeof value !== 'string' || value.length > 4096) {
    throw new DiditApiError('Didit returned an invalid hosted verification URL.');
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new DiditApiError('Didit returned an invalid hosted verification URL.');
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new DiditApiError('Didit returned an invalid hosted verification URL.');
  }
  return url.toString();
}

async function createDiditSession({
  apiKey,
  workflowId,
  vendorData,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof apiKey !== 'string' || !apiKey.trim()) {
    throw new DiditApiError('Didit API credentials are not configured.');
  }
  if (typeof workflowId !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workflowId)) {
    throw new DiditApiError('A valid Didit workflow ID is not configured.');
  }
  if (typeof vendorData !== 'string' || !vendorData.trim() || vendorData.length > 128) {
    throw new DiditApiError('A valid verification subject is required.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new DiditApiError('The Didit API client is unavailable.');
  }

  let response;
  try {
    response = await fetchImpl(DIDIT_SESSION_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': apiKey.trim(),
      },
      body: JSON.stringify({
        workflow_id: workflowId,
        vendor_data: vendorData,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new DiditApiError('The Didit session request failed.');
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new DiditApiError('Didit returned an invalid response.', response.status);
  }
  if (!response.ok) {
    throw new DiditApiError('Didit could not create a verification session.', response.status);
  }

  if (typeof body?.session_id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.session_id) ||
      typeof body.status !== 'string' || !body.status.trim() ||
      typeof body.expires_at !== 'string' || !Number.isFinite(Date.parse(body.expires_at))) {
    throw new DiditApiError('Didit returned an incomplete session response.');
  }

  return {
    sessionId: body.session_id,
    url: parseHostedUrl(body.url),
    providerStatus: body.status,
    expiresAt: new Date(body.expires_at).toISOString(),
  };
}

module.exports = { createDiditSession, DiditApiError };
