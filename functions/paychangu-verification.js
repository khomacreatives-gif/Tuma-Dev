function matchesVerifiedPayment(verification, txRef, expectedAmountMWK) {
  const payment = verification?.data;
  return verification?.status === 'success' &&
    payment !== null &&
    typeof payment === 'object' &&
    payment.tx_ref === txRef &&
    payment.currency === 'MWK' &&
    Number.isSafeInteger(Number(payment.amount)) &&
    Number(payment.amount) === expectedAmountMWK &&
    (!payment.event_type || payment.event_type === 'checkout.payment');
}

module.exports = { matchesVerifiedPayment };
