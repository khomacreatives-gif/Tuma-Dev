'use strict';

/**
 * Deprecated legacy test-fixture seeder.
 *
 * This CommonJS helper wrote Auth and Firestore fixtures before validating the
 * pilot configuration and used an obsolete schema. It is intentionally
 * disabled before loading Firebase Admin. Use the guarded TypeScript
 * integration runner, which owns and cleans up its emulator-only fixtures.
 */
console.error(
  '[Deprecated] This CommonJS fixture seeder is disabled. ' +
    'Use scripts/runCustomerTaskCreationIntegration.ts for guarded emulator fixtures.'
);
process.exit(1);
