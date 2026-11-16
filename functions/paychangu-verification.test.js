const test = require('node:test');
const assert = require('node:assert/strict');
const { matchesVerifiedPayment } = require('./paychangu-verification');

const verifiedResponse = {
  status: 'success',
  data: {
    event_type: 'checkout.payment',
    tx_ref: 'TUMA-task-1-attempt-1',
    status: 'success',
    currency: 'MWK',
    amount: 7500,
  },
};

test('verification accepts only a successful matching PayChangu payment', () => {
  assert.equal(
    matchesVerifiedPayment(verifiedResponse, 'TUMA-task-1-attempt-1', 7500),
    true
  );
});

test('verification rejects amount, currency, reference, and provider-status mismatches', () => {
  assert.equal(matchesVerifiedPayment(verifiedResponse, 'wrong-reference', 7500), false);
  assert.equal(matchesVerifiedPayment(verifiedResponse, 'TUMA-task-1-attempt-1', 1), false);
  assert.equal(
    matchesVerifiedPayment(
      { ...verifiedResponse, data: { ...verifiedResponse.data, currency: 'USD' } },
      'TUMA-task-1-attempt-1',
      7500
    ),
    false
  );
  assert.equal(
    matchesVerifiedPayment(
      { ...verifiedResponse, data: { ...verifiedResponse.data, event_type: 'other.event' } },
      'TUMA-task-1-attempt-1',
      7500
    ),
    false
  );
});
