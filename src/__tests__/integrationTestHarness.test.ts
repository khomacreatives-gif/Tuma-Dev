import { describe, expect, it } from 'vitest';
import {
  generateTestNamespace,
  TestResourceRegistry,
  createTestCustomerProfile,
  createTestRunnerProfile,
  createTestOpsAdminProfile,
  createTestTaskDoc,
  runIntegrationTestPreflight,
  validateCleanupExecution,
  buildAuthUidPattern,
  isValidAuthUidForNamespace,
  validateFirestorePath,
  TUMA_TASK_ID_PATTERN,
  CleanupPlanSnapshot,
} from '../utils/integrationTestHarness';

describe('TUMA Integration Test Harness & Safety Infrastructure', () => {
  it('generates unique test namespaces with correct prefix', () => {
    const ns1 = generateTestNamespace('abc1');
    const ns2 = generateTestNamespace('xyz2');
    expect(ns1).toContain('abc1');
    expect(ns2).toContain('xyz2');
    expect(ns1).not.toBe(ns2);
    expect(ns1.startsWith('tuma_it_')).toBe(true);
  });

  it('TUMA_TASK_ID_PATTERN matches production task ID format', () => {
    expect(TUMA_TASK_ID_PATTERN.test('TUMA-LL-1234-ABCD')).toBe(true);
    expect(TUMA_TASK_ID_PATTERN.test('TUMA-BT-9999-A1F0')).toBe(true);
    expect(TUMA_TASK_ID_PATTERN.test('task_abc123')).toBe(false);
    expect(TUMA_TASK_ID_PATTERN.test('TUMA-LL-123-ABCD')).toBe(false);
    expect(TUMA_TASK_ID_PATTERN.test('TUMA-LL-12345-ABCD')).toBe(false);
    expect(TUMA_TASK_ID_PATTERN.test('TUMA-LL-1234-ABC')).toBe(false);
    expect(TUMA_TASK_ID_PATTERN.test('tuama-ll-1234-abcd')).toBe(false);
  });

  it('buildAuthUidPattern produces an anchored regex that accepts canonical UIDs only', () => {
    const ns = generateTestNamespace('uid1');
    const pattern = buildAuthUidPattern(ns);
    expect(pattern.test(`${ns}-auth-xyz789`)).toBe(true);
    expect(pattern.test(`${ns}-auth-A1B2C3`)).toBe(true);
    // Namespace embedded in the middle must NOT match (anchored).
    expect(pattern.test(`prefix-${ns}-auth-xyz`)).toBe(false);
    // Wrong namespace must NOT match.
    expect(pattern.test(`tuma_it_other-auth-xyz`)).toBe(false);
    // Missing delimiter must NOT match.
    expect(pattern.test(`${ns}-xyz789`)).toBe(false);
    // Non-alphanumeric suffix must NOT match.
    expect(pattern.test(`${ns}-auth-xyz_789`)).toBe(false);
    // Empty suffix must NOT match.
    expect(pattern.test(`${ns}-auth-`)).toBe(false);
  });

  it('TestResourceRegistry accepts valid canonical Auth UIDs and rejects malformed/embedded UIDs', () => {
    const ns = generateTestNamespace('uid2');
    const registry = new TestResourceRegistry(ns);
    const validUid = `${ns}-auth-customer1`;

    registry.registerAuthUser(validUid);
    expect(registry.getSize()).toBe(1);

    // Namespace embedded in an unrelated string: not canonical.
    expect(() => registry.registerAuthUser(`prefix-${ns}-auth-xyz`)).toThrow(
      /not a valid namespaced Auth UID/
    );
    // Wrong namespace.
    expect(() => registry.registerAuthUser('tuma_it_other-auth-xyz')).toThrow(
      /not a valid namespaced Auth UID/
    );
    // Empty UID.
    expect(() => registry.registerAuthUser('')).toThrow(/not a valid namespaced Auth UID/);
    // Missing delimiter.
    expect(() => registry.registerAuthUser(`${ns}-xyz`)).toThrow(/not a valid namespaced Auth UID/);
  });

  it('TestResourceRegistry rejects duplicate Auth UID registration', () => {
    const ns = generateTestNamespace('uid4');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-dup`;

    registry.registerAuthUser(uid);
    expect(() => registry.registerAuthUser(uid)).toThrow(/already registered/);
  });

  it('TestResourceRegistry requires registered auth_user before customer_profile registration', () => {
    const ns = generateTestNamespace('prof1');
    const registry = new TestResourceRegistry(ns);
    const authUid = `${ns}-auth-cust1`;

    // Cannot register customer_profile if auth_user is not registered
    expect(() => registry.registerCustomerProfile(authUid)).toThrow(/is not registered/);

    // After registering auth_user, profile registration succeeds
    registry.registerAuthUser(authUid);
    registry.registerCustomerProfile(authUid);
    expect(registry.getSize()).toBe(2);

    // Duplicate profile registration is rejected
    expect(() => registry.registerCustomerProfile(authUid)).toThrow(/already registered/);
  });

  it('TestResourceRegistry requires registered customer_profile before task registration', () => {
    const ns = generateTestNamespace('task1');
    const registry = new TestResourceRegistry(ns);
    const authUid = `${ns}-auth-cust1`;
    const taskId = 'TUMA-LL-1234-ABCD';

    // Cannot register task if customer_profile is not registered
    expect(() => registry.registerTask(taskId, authUid)).toThrow(/customer profile for uid/);

    registry.registerAuthUser(authUid);
    registry.registerCustomerProfile(authUid);

    // Task ID must match production format
    expect(() => registry.registerTask('invalid_task_id', authUid)).toThrow(/Invalid task ID/);

    // Valid task registration succeeds
    registry.registerTask(taskId, authUid);
    expect(registry.getSize()).toBe(3);

    // Duplicate task registration is rejected
    expect(() => registry.registerTask(taskId, authUid)).toThrow(/already registered/);
  });

  it('TestResourceRegistry requires registered parent task before handover_secret registration', () => {
    const ns = generateTestNamespace('sec1');
    const registry = new TestResourceRegistry(ns);
    const authUid = `${ns}-auth-cust1`;
    const taskId = 'TUMA-LL-1234-ABCD';

    // Cannot register secret if parent task is not registered
    expect(() => registry.registerHandoverSecret(taskId)).toThrow(/parent task.*is not registered/);

    registry.registerAuthUser(authUid);
    registry.registerCustomerProfile(authUid);
    registry.registerTask(taskId, authUid);

    // Secret registration succeeds
    registry.registerHandoverSecret(taskId);
    expect(registry.getSize()).toBe(4);

    // Duplicate secret registration is rejected
    expect(() => registry.registerHandoverSecret(taskId)).toThrow(/already registered/);
  });

  it('getCleanupPlanSnapshot produces defensive immutable clones', () => {
    const ns = generateTestNamespace('snap1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);

    const snapshot = registry.getCleanupPlanSnapshot();
    expect(snapshot.resources).toHaveLength(1);
    expect(snapshot.namespace).toBe(ns);

    // Attempting to mutate returned snapshot entry fails or does not affect registry
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.resources[0])).toBe(true);

    // Registry version matches
    expect(snapshot.registryVersion).toBe(registry.getRegistryVersion());
  });

  it('validateCleanupPlan passes for a valid snapshot from the same registry instance', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('val1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    const taskId = 'TUMA-LL-1234-ABCD';

    registry.registerAuthUser(uid);
    registry.registerCustomerProfile(uid);
    registry.registerTask(taskId, uid);
    registry.registerHandoverSecret(taskId);

    const snapshot = registry.getCleanupPlanSnapshot();

    expect(() => registry.validateCleanupPlan(snapshot, true)).not.toThrow();

    process.env = origEnv;
  });

  it('validateCleanupPlan rejects plans from another registry instance or stale plans', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('val2');
    const reg1 = new TestResourceRegistry(ns);
    const reg2 = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;

    reg1.registerAuthUser(uid);
    const snapshot1 = reg1.getCleanupPlanSnapshot();

    // Plan from reg1 rejected by reg2 (different instanceToken)
    expect(() => reg2.validateCleanupPlan(snapshot1, true)).toThrow(/was not generated by this registry/);

    // Stale plan rejected if registry resource set changed after snapshot
    reg1.registerCustomerProfile(uid);
    expect(() => reg1.validateCleanupPlan(snapshot1, true)).toThrow(/stale/);

    process.env = origEnv;
  });

  it('validateCleanupPlan rejects reconstructed/fake snapshot objects with copied visible properties', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('recon1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);

    const realSnapshot = registry.getCleanupPlanSnapshot();

    // Reconstruct a brand new object containing exact same fields and planId
    const fakeReconstructed: CleanupPlanSnapshot = {
      planId: realSnapshot.planId,
      instanceToken: realSnapshot.instanceToken,
      registryVersion: realSnapshot.registryVersion,
      namespace: realSnapshot.namespace,
      resources: realSnapshot.resources,
    };

    // Must be rejected because it is not the exact issued snapshot reference
    expect(() => registry.validateCleanupPlan(fakeReconstructed, true)).toThrow(
      /Supplied cleanup snapshot object does not match the exact issued snapshot object/
    );

    process.env = origEnv;
  });

  it('validateCleanupPlan supports multiple independent outstanding snapshots', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('multi1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);

    const snapshotA = registry.getCleanupPlanSnapshot();
    registry.registerCustomerProfile(uid);
    const snapshotB = registry.getCleanupPlanSnapshot();

    // Both snapshots are independently valid for their respective registry states when validated
    // Note: snapshotA is now stale because registry version changed when customerProfile was registered.
    // Let's test two snapshots issued without intermediate mutation.
    const regClean = new TestResourceRegistry(ns);
    regClean.registerAuthUser(uid);
    const snap1 = regClean.getCleanupPlanSnapshot();
    const snap2 = regClean.getCleanupPlanSnapshot();

    expect(() => regClean.validateCleanupPlan(snap1, true)).not.toThrow();
    expect(() => regClean.validateCleanupPlan(snap2, true)).not.toThrow();

    process.env = origEnv;
  });

  it('validateCleanupPlan preserves valid plan when validation fails (non-consuming failure)', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('fail1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);

    const snapshot = registry.getCleanupPlanSnapshot();

    // Validation fails due to missing confirmation flag
    expect(() => registry.validateCleanupPlan(snapshot, false)).toThrow();

    // Subsequent valid validation attempt must succeed (failed validation did not consume the plan)
    expect(() => registry.validateCleanupPlan(snapshot, true)).not.toThrow();

    process.env = origEnv;
  });

  it('validateCleanupPlan enforces replay protection (single-use validation)', () => {
    const origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';

    const ns = generateTestNamespace('replay1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);

    const snapshot = registry.getCleanupPlanSnapshot();

    // First validation succeeds
    expect(() => registry.validateCleanupPlan(snapshot, true)).not.toThrow();

    // Second validation fails (replay protection)
    expect(() => registry.validateCleanupPlan(snapshot, true)).toThrow(/replay protection/);

    process.env = origEnv;
  });

  it('validateFirestorePath validates exact users/{uid} and tasks/{taskId} segment structure', () => {
    expect(validateFirestorePath('users/customer_abc123')).toBe('users/customer_abc123');
    expect(validateFirestorePath('tasks/TUMA-LL-1234-ABCD')).toBe('tasks/TUMA-LL-1234-ABCD');
    expect(validateFirestorePath('tasks/TUMA-LL-1234-ABCD/secrets/handover')).toBe(
      'tasks/TUMA-LL-1234-ABCD/secrets/handover'
    );

    expect(() => validateFirestorePath('/users/uid')).toThrow(/invalid segment/);
    expect(() => validateFirestorePath('users/uid/')).toThrow(/invalid segment/);
    expect(() => validateFirestorePath('users/.')).toThrow(/invalid segment/);
    expect(() => validateFirestorePath('users/..')).toThrow(/invalid segment/);
    expect(() => validateFirestorePath('users')).toThrow(/segment/);
    expect(() => validateFirestorePath('tasks/task_abc123')).toThrow(/Invalid task ID/);
    expect(() => validateFirestorePath('pilotConfigurations/current')).toThrow(
      /Unknown Firestore collection/
    );
  });

  it('Test-data factories produce schema-compliant pure objects without plaintext PINs', () => {
    const ns = generateTestNamespace('fact1');
    const customer = createTestCustomerProfile(ns);
    const runner = createTestRunnerProfile(ns);
    const ops = createTestOpsAdminProfile(ns);
    const task = createTestTaskDoc(ns);

    expect(customer.uid).toContain(ns);
    expect(customer.role).toBe('customer');
    expect(customer.accountStatus).toBe('active');

    expect(runner.uid).toContain(ns);
    expect(runner.role).toBe('runner');
    expect(runner.accountStatus).toBe('active');
    expect(runner.operationalApprovalStatus).toBe('approved');

    expect(ops.uid).toContain(ns);
    expect(ops.role).toBe('operations_admin');

    expect(task.id).toBe('TUMA-LL-1234-ABCD');
    expect(task.customerId).toContain(ns);
    expect(task.status).toBe('request_received');
    // Ensure no plaintext handover PIN exists in public task schema
    expect((task as any).handoverPin).toBeUndefined();
  });
});
