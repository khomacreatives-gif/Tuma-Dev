'use strict';

/**
 * Deprecated legacy integration runner.
 *
 * This CommonJS version predates the validated pilot fixture, emulator guard,
 * Functions-readiness gate, one-request invariant, and ownership-based cleanup.
 * It is intentionally disabled before loading Firebase or starting any service.
 * Use scripts/runCustomerTaskCreationIntegration.ts as the sole integration entry point.
 */
console.error(
  '[Deprecated] This CommonJS integration runner is disabled. ' +
    'Use scripts/runCustomerTaskCreationIntegration.ts.'
);
process.exit(1);
