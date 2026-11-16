const crypto = require('node:crypto');
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  canonicalizeDiditPayload,
  mapDiditStatus,
  verifyDiditSignatureV2,
} = require('./didit-webhook');

const secret = 'local-synthetic-webhook-secret';

function sign(payload, timestamp) {
  const canonical = canonicalizeDiditPayload(payload);
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

test('verifies V3 signatures for recursively sorted Unicode JSON', () => {
  const payload = {
    unicode: 'José',
    nested: { z: {}, a: [{ score: 1.0, name: 'Élodie' }] },
    event_id: 'fa276d97-3045-4855-bcf9-dd4328b9b8cb',
  };
  const timestamp = '1774970000';
  const signature = sign(payload, timestamp);

  assert.equal(verifyDiditSignatureV2({
    payload,
    signature,
    timestamp,
    secret,
    nowSeconds: Number(timestamp),
  }), true);
  assert.equal(verifyDiditSignatureV2({
    payload: { ...payload, unicode: 'Jose' },
    signature,
    timestamp,
    secret,
    nowSeconds: Number(timestamp),
  }), false);
  assert.equal(verifyDiditSignatureV2({
    payload,
    previousSignature: signature,
    timestamp,
    secret,
    nowSeconds: Number(timestamp),
  }), true);
});

test('rejects stale timestamps, malformed signatures, and unknown status spellings', () => {
  const payload = { webhook_type: 'status.updated', status: 'Approved' };
  const timestamp = '1774970000';
  const signature = sign(payload, timestamp);

  assert.equal(verifyDiditSignatureV2({
    payload,
    signature,
    timestamp,
    secret,
    nowSeconds: Number(timestamp) + 301,
  }), false);
  assert.equal(verifyDiditSignatureV2({
    payload,
    signature: 'not-a-digest',
    timestamp,
    secret,
    nowSeconds: Number(timestamp),
  }), false);
  assert.equal(mapDiditStatus('Approved'), 'approved');
  assert.equal(mapDiditStatus('Kyc Expired'), 'kyc_expired');
  assert.equal(mapDiditStatus('APPROVED'), 'unknown');
});
