const { HttpsError } = require('firebase-functions/v2/https');

/**
 * Enforces that a Cloud Function request comes from an authenticated Firebase user
 * whose ID token contains `email_verified === true`.
 * Never trusts Firestore document flags for email verification.
 */
function requireVerifiedEmailClaim(request, options = {}) {
  const {
    unauthenticatedMessage = 'Sign in with your TUMA account to continue.',
    unverifiedMessage = 'Please verify your email address before accessing this service.',
  } = options;

  const uid = request?.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', unauthenticatedMessage);
  }

  if (request?.auth?.token?.email_verified !== true) {
    throw new HttpsError('permission-denied', unverifiedMessage);
  }

  return uid;
}

module.exports = {
  requireVerifiedEmailClaim,
};
