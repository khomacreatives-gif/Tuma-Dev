/**
 * TUMA authoritative standalone integration runner for customer task creation.
 * Legacy CommonJS copies are deprecated and terminate before initializing Firebase or making requests.
 * Co-ordinates:
 * 1. Preflight emulator guard validation (`demo-tumaapp`, Auth 9099, Firestore 8088, integration test mode).
 * 2. In-memory synthetic fixture creation (Auth user with example.test email & crypto password, Firestore profile).
 * 3. Netlify Dev orchestrator start (loopback 127.0.0.1:8888) with explicit child environment.
 * 4. Staged direct-TCP readiness: Vite 3000, then Netlify proxy 8888. No HTTP readiness probe.
 * 5. Client sign-in against Auth emulator to obtain valid Firebase ID token.
 * 6. Submission of one valid task creation request payload.
 * 7. Immediate task ID extraction and TestResourceRegistry registration (with orphan detection).
 * 8. Firestore read-back verification of task and isolated handover secret.
 * 9. Guaranteed finally-block shutdown of Netlify Dev and validated exact test-data cleanup.
 *
 * Invocation (the caller MUST supply and validate the emulator env):
 *   firebase emulators:exec --project demo-tumaapp --only auth,firestore \
 *     "npx tsx scripts/runCustomerTaskCreationIntegration.ts"
 *
 * Required caller-supplied variables:
 *   TUMA_EMULATOR_INTEGRATION_TEST_MODE=true
 *   GCLOUD_PROJECT=demo-tumaapp
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8088
 */

import * as crypto from 'node:crypto';
import { initializeApp as initAdmin } from 'firebase-admin/app';
import { getAuth as getAdminAuth } from 'firebase-admin/auth';
import { getFirestore as getAdminFirestore } from 'firebase-admin/firestore';
import { initializeApp as initClient } from 'firebase/app';
import { getAuth as getClientAuth, signInWithEmailAndPassword, connectAuthEmulator } from 'firebase/auth';

import {
  generateTestNamespace,
  TestResourceRegistry,
  runIntegrationTestPreflight,
  createTestCustomerProfile,
  TUMA_TASK_ID_PATTERN,
} from '../src/utils/integrationTestHarness';

import {
  FunctionsReadinessError,
  IntegrationFailureError,
  NetlifyDevOrchestrator,
  executeAfterFunctionsReadiness,
  executeTaskCreationTest,
  formatErrorDetailsForLog,
  persistIntegrationFailureDiagnostics,
  redactSensitiveData,
  sanitizeErrorDetails,
  validateIntegrationRunnerEnvironment,
  type CleanupDiagnosticInfo,
  type IntegrationFailureContext,
} from '../src/utils/integrationTestRunner';
import {
  createIntegrationPilotConfigurationFixture,
  ensureValidIntegrationPilotConfiguration,
  runAfterPilotConfigurationFixtureValidation,
} from '../src/utils/integrationPilotConfiguration';
import type { PilotLaunchSettings } from '../src/types';

type AdminAuth = ReturnType<typeof getAdminAuth>;
type AdminFirestore = ReturnType<typeof getAdminFirestore>;

function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function expectedPinHash(pin: string): string {
  return crypto.createHash('sha256').update(String(pin).trim()).digest('hex');
}

function safeDiagnosticMessage(error: unknown): string {
  try {
    return redactSensitiveData(error instanceof Error ? error.message : String(error));
  } catch {
    return '[DIAGNOSTIC_CAPTURE_FAILED]';
  }
}

function safeConsoleError(message: string): void {
  try {
    console.error(message);
  } catch {
    // Diagnostic reporting must never replace the original integration failure.
  }
}

function buildCleanupDiagnosticInfo(remaining: string[]): CleanupDiagnosticInfo {
  return {
    outcome: remaining.length === 0 ? 'completed' : 'failed',
    completedAt: new Date().toISOString(),
    errors: remaining.slice(0, 8).map((entry) => safeDiagnosticMessage(entry)),
  };
}

/**
 * Deletes only resources already registered in this run's namespace-bound registry.
 * The cleanup plan must pass the existing registry validation before any deletion.
 */
async function cleanupRegisteredResources(
  adminAuth: AdminAuth,
  adminDb: AdminFirestore,
  registry: TestResourceRegistry,
  seededPilotConfig: boolean
): Promise<string[]> {
  const snapshot = registry.getCleanupPlanSnapshot();
  registry.validateCleanupPlan(snapshot, true);

  const remaining: string[] = [];
  const entries = [...snapshot.resources].reverse();

  for (const entry of entries) {
    try {
      if (entry.type === 'auth_user') {
        await adminAuth.deleteUser(entry.pathOrUid);
      } else {
        await adminDb.doc(entry.pathOrUid).delete();
      }
    } catch (err) {
      remaining.push(`${entry.type}:${entry.pathOrUid}`);
      console.error(
        `[IntegrationRunner] Cleanup failed for ${entry.type}:${entry.pathOrUid}: ${redactSensitiveData(
          err instanceof Error ? err.message : String(err)
        )}`
      );
    }
  }

  if (seededPilotConfig) {
    try {
      await adminDb.collection('pilotConfigurations').doc('current').delete();
    } catch (err) {
      remaining.push('pilot_config:pilotConfigurations/current');
      console.error(
        `[IntegrationRunner] Cleanup failed for pilotConfigurations/current: ${redactSensitiveData(
          err instanceof Error ? err.message : String(err)
        )}`
      );
    }
  }

  return remaining;
}

async function runIntegration(pilotFixture: PilotLaunchSettings) {
  console.log('[IntegrationRunner] Starting TUMA Customer Task Creation Integration Test Runner...');

  // 2. Initialize Admin SDK (the shared serverAuth guard runs before Admin initialization).
  const adminApp = initAdmin({ projectId: 'demo-tumaapp' });
  const adminAuth = getAdminAuth(adminApp);
  const adminDb = getAdminFirestore(adminApp);

  // 3. Setup Test Namespace and Registry
  const namespace = generateTestNamespace('cli1');
  const registry = new TestResourceRegistry(namespace);
  const authUid = `${namespace}-auth-customer1`;
  const syntheticEmail = `customer_${namespace}@example.test`;
  const securePassword = crypto.randomBytes(32).toString('hex') + 'A1!';

  let orchestrator: NetlifyDevOrchestrator | null = null;
  let seededPilotConfig = false;
  let verificationPassed = false;
  let cleanupRemaining: string[] = [];
  let failureContext: IntegrationFailureContext | null = null;
  let taskCreationPostCount = 0;

  try {
    // Validate the existing emulator config, or seed the already validated fixture,
    // before creating any test users/profiles or starting local services.
    const pilotRef = adminDb.collection('pilotConfigurations').doc('current');
    const pilotConfigResult = await ensureValidIntegrationPilotConfiguration(
      pilotFixture,
      () => pilotRef.get(),
      (validatedFixture) => pilotRef.set(validatedFixture)
    );
    seededPilotConfig = pilotConfigResult.seeded;
    console.log(
      seededPilotConfig
        ? '[IntegrationRunner] Seeded validated emulator pilot configuration.'
        : '[IntegrationRunner] Existing valid pilot configuration preserved.'
    );

    registry.registerAuthUser(authUid);
    console.log(`[IntegrationRunner] Registered Auth user UID: ${authUid}`);

    // 4. Create Auth User in Emulator
    await adminAuth.createUser({
      uid: authUid,
      email: syntheticEmail,
      password: securePassword,
      emailVerified: true,
    });
    console.log('[IntegrationRunner] Created Auth user in emulator.');

    // 5. Create Customer Profile in Firestore
    const profileData = createTestCustomerProfile(namespace, authUid);
    await adminDb.collection('users').doc(authUid).set(profileData);
    registry.registerCustomerProfile(authUid);
    console.log('[IntegrationRunner] Created and registered customer profile in Firestore.');

    // 7. Initialize Client SDK & Sign In to get ID Token
    const clientApp = initClient({
      apiKey: 'fake-api-key-for-emulator',
      projectId: 'demo-tumaapp',
    });
    const clientAuth = getClientAuth(clientApp);
    connectAuthEmulator(clientAuth, 'http://127.0.0.1:9099', { disableWarnings: true });

    const userCredential = await signInWithEmailAndPassword(clientAuth, syntheticEmail, securePassword);
    const idToken = await userCredential.user.getIdToken();
    console.log('[IntegrationRunner] Successfully signed in customer and obtained ID token.');

    // 8. Start Netlify Dev Orchestrator with staged direct-TCP readiness
    orchestrator = new NetlifyDevOrchestrator({ port: 8888 });
    console.log('[IntegrationRunner] Starting Netlify Dev server on port 8888...');
    await orchestrator.start();
    const timings = orchestrator.getStartupTimings();
    console.log(
      `[IntegrationRunner] Startup timings: launchedAt=${timings.launchedAt ?? 'unknown'} ` +
        `frameworkReadyAt=${timings.frameworkReadyAt ?? 'unknown'} ` +
        `proxyReadyAt=${timings.proxyReadyAt ?? 'unknown'} ` +
        `frameworkToProxyMs=${timings.frameworkToProxyMs ?? 'unknown'}`
    );
    console.log('[IntegrationRunner] Netlify proxy is ready.');
    console.log('[IntegrationRunner] Waiting for verified Netlify Functions-ready marker...');

    // 9. Stabilization gate, then exactly one Task Creation Test request.
    const taskPayload = {
      customerId: authUid,
      cityHub: 'Lilongwe',
      category: 'pickup_delivery',
      categoryTitle: 'Pickups & Deliveries',
      title: 'Integration Test Errand',
      description: 'Automated test task creation via Netlify HTTP endpoint',
      customerName: 'Test Customer',
      customerPhone: '+265991112233',
      pickup: { area: 'Area 3', landmark: 'Market' },
      destination: { area: 'Area 47', landmark: 'Mall' },
      travelDistanceRange: 'short_trip',
      urgency: 'standard',
      paymentPreference: 'mobile_money',
      hasItemBudget: false,
    };

    const readinessOrchestrator = orchestrator;
    assertCondition(readinessOrchestrator, '[IntegrationRunner] Netlify orchestrator is unavailable.');

    let result: Awaited<ReturnType<typeof executeTaskCreationTest>>;
    try {
      const gated = await executeAfterFunctionsReadiness(
        () => readinessOrchestrator.waitForFunctionsReadiness(),
        async () => {
          if (taskCreationPostCount !== 0) {
            throw new Error('[IntegrationRunner] Task-creation POST count invariant violated.');
          }
          taskCreationPostCount = 1;
          console.log(`[IntegrationRunner] taskCreationPostCount=${taskCreationPostCount}`);
          console.log('[IntegrationRunner] Submitting POST /api/tasks-create request...');
          return executeTaskCreationTest(
            'http://127.0.0.1:8888/api/tasks-create',
            idToken,
            taskPayload,
            registry
          );
        }
      );

      const gateDiag = gated.readiness.diagnostics;
      console.log(
        `[IntegrationRunner] Functions readiness gate succeeded: ` +
          `status=${gateDiag.status} markerSource=${gateDiag.markerSource ?? 'none'} ` +
          `marker=${gateDiag.markerText ?? 'none'} observedChunks=${gateDiag.observedChunks}`
      );
      result = gated.requestResult;
    } catch (err) {
      if (err instanceof FunctionsReadinessError) {
        const gateDiag = err.readiness.diagnostics;
        console.error(
          `[IntegrationRunner] Functions readiness gate failed: reason=${gateDiag.failureReason ?? 'unknown'} ` +
            `timeout=${gateDiag.timedOut} markerObserved=${gateDiag.markerObserved} ` +
            `observedChunks=${gateDiag.observedChunks}`
        );
        const gateContext: IntegrationFailureContext = {
          failedAt: new Date().toISOString(),
          stage: 'functions_readiness_gate',
          errorDetails: sanitizeErrorDetails(err),
        };
        failureContext = gateContext;
        throw new IntegrationFailureError(
          `[IntegrationRunner] Functions readiness gate failed: ${
            gateDiag.failureReason ?? 'unknown'
          }`,
          gateContext
        );
      }
      throw err;
    }

    if (!result.success || !result.taskId) {
      if (result.orphanCandidate && result.taskId) {
        try {
          registry.registerTask(result.taskId, authUid);
          registry.registerHandoverSecret(result.taskId);
        } catch (regErr) {
          console.error(
            `[IntegrationRunner] Orphan registration warning: ${redactSensitiveData(
              regErr instanceof Error ? regErr.message : String(regErr)
            )}`
          );
        }
      }
      let failureDetails = result.errorDetails;
      if (!failureDetails) {
        try {
          failureDetails = sanitizeErrorDetails(
            new Error(result.error ?? 'Unknown task creation request failure')
          );
        } catch (captureError) {
          failureDetails = {
            kind: 'error',
            name: 'DiagnosticCaptureError',
            message: safeDiagnosticMessage(captureError),
          };
        }
      }

      const requestContext: IntegrationFailureContext = {
        failedAt: new Date().toISOString(),
        stage: 'task_creation_request',
        errorDetails: failureDetails,
      };
      failureContext = requestContext;
      throw new IntegrationFailureError(
        `[IntegrationRunner] Task creation failed: ${result.error ?? 'unknown request failure'}`,
        requestContext
      );
    }

    console.log(`[IntegrationRunner] HTTP status: ${result.status ?? 'unknown'}`);
    console.log(
      `[IntegrationRunner] Sanitized response: success=${result.response?.success === true} ` +
        `taskId=${result.taskId} referenceCode=${String(
          (result.response?.task as { referenceCode?: unknown } | undefined)?.referenceCode ?? 'unknown'
        )}`
    );
    console.log(`[IntegrationRunner] Task created successfully with ID: ${result.taskId}`);
    console.log(`[IntegrationRunner] Test resource registry size: ${registry.getSize()}`);

    // 10. Firestore Read-back Verification
    console.log('[IntegrationRunner] Verifying Firestore records...');
    const taskDocSnap = await adminDb.collection('tasks').doc(result.taskId).get();
    assertCondition(
      taskDocSnap.exists,
      `[IntegrationRunner] Verification failed: Task document tasks/${result.taskId} not found in Firestore emulator.`
    );

    const taskData = taskDocSnap.data()!;
    assertCondition(
      TUMA_TASK_ID_PATTERN.test(result.taskId),
      `[IntegrationRunner] Verification failed: invalid task ID format '${result.taskId}'.`
    );
    assertCondition(
      taskData.customerId === authUid,
      `[IntegrationRunner] Verification failed: Task customerId mismatch. Expected ${authUid}, got ${taskData.customerId}`
    );
    assertCondition(
      taskData.status === 'request_received',
      `[IntegrationRunner] Verification failed: Task initial status incorrect. Expected 'request_received', got '${taskData.status}'`
    );
    assertCondition(
      typeof taskData.referenceCode === 'string' && taskData.referenceCode.length > 0,
      '[IntegrationRunner] Verification failed: referenceCode is missing.'
    );
    assertCondition(
      result.response?.task?.referenceCode === undefined ||
        result.response.task.referenceCode === taskData.referenceCode,
      '[IntegrationRunner] Verification failed: response referenceCode does not match stored task.'
    );
    assertCondition(
      taskData.cityHub === taskPayload.cityHub &&
        taskData.title === taskPayload.title &&
        taskData.description === taskPayload.description &&
        taskData.customerName === taskPayload.customerName &&
        taskData.customerPhone === taskPayload.customerPhone &&
        taskData.category === taskPayload.category &&
        taskData.travelDistanceRange === taskPayload.travelDistanceRange &&
        taskData.urgency === taskPayload.urgency &&
        taskData.paymentPreference === taskPayload.paymentPreference &&
        taskData.pickup?.landmark === taskPayload.pickup.landmark &&
        taskData.destination?.landmark === taskPayload.destination.landmark,
      '[IntegrationRunner] Verification failed: stored task details do not match the submitted fixture.'
    );
    assertCondition(
      typeof taskData.pickup?.area === 'string' &&
        taskData.pickup.area.length > 0 &&
        typeof taskData.destination?.area === 'string' &&
        taskData.destination.area.length > 0,
      '[IntegrationRunner] Verification failed: canonical pickup/destination area is missing.'
    );
    assertCondition(
      typeof taskData.createdAtIso === 'string' && !Number.isNaN(Date.parse(taskData.createdAtIso)) &&
        typeof taskData.createdAt?.toDate === 'function' &&
        typeof taskData.updatedAt?.toDate === 'function',
      '[IntegrationRunner] Verification failed: required timestamps are missing or invalid.'
    );

    const pricingModule: any = await import('../../functions/payment-pricing.js');
    const pricing = pricingModule.default ?? pricingModule;
    const expectedFare = pricing.calculateAuthoritativeServiceFare({
      category: taskData.category,
      pickup: { area: taskData.pickup.area },
      destination: { area: taskData.destination.area },
      travelDistanceRange: taskData.travelDistanceRange,
      urgency: taskData.urgency,
    });
    const fareMatches = pricing.taskFareMatchesAuthoritativeFare(taskData, expectedFare) === true;
    console.log(
      `[IntegrationRunner] Pricing components: base=${expectedFare.baseServiceFeeMWK} ` +
        `travel=${expectedFare.travelDistanceFeeMWK} urgency=${expectedFare.urgencyFeeMWK} ` +
        `total=${expectedFare.serviceFeeTotalMWK} runner=${expectedFare.runnerEarningsMWK}`
    );
    assertCondition(
      fareMatches,
      '[IntegrationRunner] Verification failed: stored fare breakdown does not match authoritative pricing.'
    );

    const secretSnap = await adminDb
      .collection('tasks')
      .doc(result.taskId)
      .collection('secrets')
      .doc('handover')
      .get();
    assertCondition(
      secretSnap.exists,
      `[IntegrationRunner] Verification failed: Handover secret subcollection document tasks/${result.taskId}/secrets/handover not found.`
    );

    const secretData = secretSnap.data()!;
    assertCondition(
      typeof secretData.securityPin === 'string' && /^\d{4}$/.test(secretData.securityPin),
      '[IntegrationRunner] Verification failed: handover PIN is missing or malformed.'
    );
    assertCondition(
      secretData.taskId === result.taskId,
      '[IntegrationRunner] Verification failed: handover secret taskId mismatch.'
    );
    assertCondition(
      typeof taskData.securityPinHash === 'string' && /^[a-f0-9]{64}$/.test(taskData.securityPinHash),
      '[IntegrationRunner] Verification failed: public task securityPinHash is missing or malformed.'
    );
    assertCondition(
      !('securityPin' in taskData),
      '[IntegrationRunner] Verification failed: public task document leaked plaintext securityPin.'
    );
    assertCondition(
      taskData.securityPinHash === secretData.securityPinHash &&
        taskData.securityPinHash === expectedPinHash(secretData.securityPin),
      '[IntegrationRunner] Verification failed: public hash does not match isolated PIN hash.'
    );
    console.log('[IntegrationRunner] PIN separation and hash verification passed.');

    verificationPassed = true;
  } finally {
    if (orchestrator) {
      console.log('[IntegrationRunner] Stopping Netlify Dev server...');
      try {
        await orchestrator.stop();
        console.log('[IntegrationRunner] Netlify Dev stopped.');
      } catch (err) {
        cleanupRemaining.push(
          `netlify_process:${redactSensitiveData(err instanceof Error ? err.message : String(err))}`
        );
      }
    }

    try {
      const remaining = await cleanupRegisteredResources(adminAuth, adminDb, registry, seededPilotConfig);
      cleanupRemaining.push(...remaining);
      if (remaining.length === 0) {
        console.log('[IntegrationRunner] Validated test-resource cleanup completed.');
      }
    } catch (err) {
      cleanupRemaining.push(
        `cleanup_plan:${redactSensitiveData(err instanceof Error ? err.message : String(err))}`
      );
    }

    if (failureContext) {
      const cleanupInfo = buildCleanupDiagnosticInfo(cleanupRemaining);
      safeConsoleError(`[IntegrationRunner] Cleanup outcome: ${cleanupInfo.outcome}`);
      for (const cleanupError of cleanupInfo.errors) {
        safeConsoleError(`[IntegrationRunner] Cleanup failure: ${cleanupError}`);
      }

      if (orchestrator) {
        try {
          const evidence = persistIntegrationFailureDiagnostics({
            failureTimestamp: failureContext.failedAt,
            stage: failureContext.stage,
            errorDetails: failureContext.errorDetails,
            netlify: orchestrator.getDiagnosticSnapshot(),
            cleanup: cleanupInfo,
            ...(failureContext.stage === 'task_creation_request'
              ? {
                  request: {
                    method: 'POST',
                    url: 'http://127.0.0.1:8888/api/tasks-create',
                  },
                }
              : {}),
          });
          failureContext.diagnosticPath = evidence.path;
          safeConsoleError(
            `[IntegrationRunner] Failure diagnostics saved: ${evidence.path} (${evidence.bytes} bytes).`
          );
        } catch (err) {
          failureContext.diagnosticPersistenceError = safeDiagnosticMessage(err);
          safeConsoleError(
            `[IntegrationRunner] Failure diagnostics could not be saved: ${failureContext.diagnosticPersistenceError}`
          );
        }
      } else {
        failureContext.diagnosticPersistenceError = 'Netlify orchestrator was not available.';
        safeConsoleError(
          '[IntegrationRunner] Failure diagnostics could not be saved: Netlify orchestrator was not available.'
        );
      }
    }
  }

  if (!verificationPassed) {
    throw new Error('[IntegrationRunner] Verification did not complete.');
  }
  if (cleanupRemaining.length > 0) {
    throw new Error(`[IntegrationRunner] Cleanup incomplete: ${cleanupRemaining.join(', ')}`);
  }

  console.log('[IntegrationRunner] ALL INTEGRATION TESTS AND VERIFICATIONS PASSED SUCCESSFULLY.');
}

async function main() {
  // Validate caller-supplied emulator configuration before any SDK initialization or network access.
  validateIntegrationRunnerEnvironment();
  runIntegrationTestPreflight();
  console.log('[IntegrationRunner] Preflight emulator guard passed successfully.');

  const pilotFixture = createIntegrationPilotConfigurationFixture();
  await runAfterPilotConfigurationFixtureValidation(pilotFixture, runIntegration);
}

main().catch((err) => {
  const details = sanitizeErrorDetails(err);
  const failureContext = err instanceof IntegrationFailureError ? err.diagnosticContext : null;

  safeConsoleError(`[IntegrationRunner] FATAL ERROR: ${details.message}`);
  safeConsoleError(
    `[IntegrationRunner] Error diagnostics:\n${formatErrorDetailsForLog(
      failureContext?.errorDetails ?? details
    )}`
  );

  if (failureContext?.diagnosticPath) {
    safeConsoleError(`[IntegrationRunner] Diagnostic evidence: ${failureContext.diagnosticPath}`);
  }
  if (failureContext?.diagnosticPersistenceError) {
    safeConsoleError(
      `[IntegrationRunner] Diagnostic persistence failure: ${failureContext.diagnosticPersistenceError}`
    );
  }

  process.exit(1);
});
