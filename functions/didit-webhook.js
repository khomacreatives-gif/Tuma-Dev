const crypto = require('node:crypto');

const DIDIT_STATUS_MAP = Object.freeze({
  'Not Started': 'not_started',
  'In Progress': 'in_progress',
  Approved: 'approved',
  Declined: 'declined',
  'In Review': 'in_review',
  'Awaiting User': 'awaiting_user',
  Resubmitted: 'resubmitted',
  Expired: 'expired',
  Abandoned: 'abandoned',
  'Kyc Expired': 'kyc_expired',
});

function shortenFloats(value) {
  if (Array.isArray(value)) return value.map(shortenFloats);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [key, shortenFloats(child)])
    );
  }
  if (typeof value === 'number' && !Number.isInteger(value) && value % 1 === 0) {
    return Math.trunc(value);
  }
  return value;
}

function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, sortKeys(value[key])])
    );
  }
  return value;
}

function canonicalizeDiditPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Didit webhook payload must be a JSON object.');
  }
  return JSON.stringify(sortKeys(shortenFloats(payload)));
}

function signatureMatches(expectedDigest, candidate) {
  if (typeof candidate !== 'string' || !/^[0-9a-f]{64}$/i.test(candidate)) return false;
  const suppliedDigest = Buffer.from(candidate, 'hex');
  return suppliedDigest.length === expectedDigest.length &&
    crypto.timingSafeEqual(expectedDigest, suppliedDigest);
}

function verifyDiditSignatureV2({
  payload,
  signature,
  previousSignature,
  timestamp,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (typeof secret !== 'string' || !secret.trim()) return false;
  if (typeof timestamp !== 'string' || !/^\d{1,12}$/.test(timestamp)) return false;
  const timestampSeconds = Number(timestamp);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > 300) {
    return false;
  }

  let canonical;
  try {
    canonical = canonicalizeDiditPayload(payload);
  } catch {
    return false;
  }
  const expectedDigest = crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest();
  return signatureMatches(expectedDigest, signature) ||
    signatureMatches(expectedDigest, previousSignature);
}

function mapDiditStatus(providerStatus) {
  return DIDIT_STATUS_MAP[providerStatus] || 'unknown';
}

module.exports = {
  canonicalizeDiditPayload,
  mapDiditStatus,
  verifyDiditSignatureV2,
};
