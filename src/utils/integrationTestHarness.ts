/**
 * TUMA Phase 2B Integration Test Harness & Safety Infrastructure
 * Provides test-run namespace generation, isolated resource registries, typed factories,
 * preflight emulator guards, and safe cleanup planning.
 *
 * Ownership model: a registry instance is bound to exactly one validated namespace.
 * Every registered resource is explicitly associated with its owning identity through
 * typed registration methods. Auth UID ownership uses exact structural validation
 * (not substring matching). Firestore document paths are validated by exact
 * collection/document segment structure, so real production-generated resource IDs
 * (e.g. TUMA-LL-1234-ABCD) can be registered without being renamed to contain the
 * test namespace.
 *
 * Auth UID canonical format (documented):
 *   <namespace>-auth-<alphanumeric>
 *   e.g. tuma_it_1234567890_abc123-auth-xyz789
 * The namespace occupies the leading position, followed by the fixed delimiter
 * `-auth-` and an alphanumeric suffix. This is compatible with Firebase Auth UID
 * constraints (<=128 chars, no spaces) and the Admin SDK createUser({uid}) workflow.
 */

import { validateEmulatorIntegrationTestGuard } from '../../netlify/functions/utils/serverAuth.mjs';

/**
 * Format: tuma_it_<timestamp>_<random>
 */
const NAMESPACE_PREFIX = 'tuma_it_';

/**
 * Fixed delimiter separating the namespace from the Auth UID role suffix.
 */
const AUTH_UID_DELIMITER = '-auth-';

/**
 * Production task ID format, e.g. TUMA-LL-1234-ABCD.
 * Matches netlify/functions/tasks-create.mjs:
 *   `TUMA-${cityPrefix}-${shortRef}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`
 */
export const TUMA_TASK_ID_PATTERN = /^TUMA-[A-Z]{2}-\d{4}-[0-9A-F]{4}$/;

/**
 * Supported Firestore collections and their exact segment counts.
 */
const COLLECTION_SEGMENT_COUNTS: Record<string, number> = {
  users: 2,
  tasks: 2,
} as const;

/**
 * Generates a unique test-run namespace without network access.
 * Format: tuma_it_<timestamp>_<random>
 */
export function generateTestNamespace(customRandom?: string): string {
  const suffix = customRandom || Math.random().toString(36).substring(2, 10);
  return `${NAMESPACE_PREFIX}${Date.now()}_${suffix}`;
}

/**
 * Escapes a string for safe inclusion in a RegExp.
 */
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds an anchored RegExp that validates a canonical Auth UID for a given namespace.
 * Format: <namespace>-auth-<alphanumeric>
 */
export function buildAuthUidPattern(namespace: string): RegExp {
  return new RegExp('^' + escapeRegExp(namespace) + AUTH_UID_DELIMITER + '[A-Za-z0-9]+$');
}

/**
 * Validates that a UID string matches the canonical Auth UID format for a namespace.
 */
export function isValidAuthUidForNamespace(namespace: string, uid: string): boolean {
  if (typeof uid !== 'string' || uid.length === 0) {
    return false;
  }
  return buildAuthUidPattern(namespace).test(uid);
}

export interface TestResourceEntry {
  type: 'auth_user' | 'customer_profile' | 'task' | 'handover_secret';
  pathOrUid: string;
  namespace: string;
}

/**
 * Immutable snapshot of a cleanup plan, bound to the registry instance that generated it.
 */
export interface CleanupPlanSnapshot {
  planId: string;
  instanceToken: string;
  registryVersion: number;
  namespace: string;
  resources: ReadonlyArray<Readonly<TestResourceEntry>>;
}

/**
 * Returns the canonical customer profile path for a given Auth UID.
 */
export function customerProfilePath(uid: string): string {
  return `users/${uid}`;
}

/**
 * Returns the canonical task path for a given task ID.
 */
export function taskPath(taskId: string): string {
  return `tasks/${taskId}`;
}

/**
 * Returns the canonical handover secret path for a given task ID.
 */
export function handoverSecretPath(taskId: string): string {
  return `tasks/${taskId}/secrets/handover`;
}

/**
 * Splits a Firestore path into segments and rejects empty, '.', or '..' segments.
 * Leading/trailing slashes and double slashes produce empty segments and are rejected.
 */
function splitFirestorePath(path: string): string[] {
  if (typeof path !== 'string' || path.length === 0) {
    throw new Error('Firestore path must be a non-empty string.');
  }
  const segments = path.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') {
      throw new Error(
        `Firestore path '${path}' contains an invalid segment: '${segment}'. Empty, '.', and '..' segments are not permitted.`
      );
    }
  }
  return segments;
}

/**
 * Validates that a task ID matches the production-generated format.
 */
function isValidTaskId(taskId: string): boolean {
  return TUMA_TASK_ID_PATTERN.test(taskId);
}

/**
 * Validates a Firestore document path by exact collection/document segment structure.
 * Returns the canonical path (segments joined with '/').
 *
 * Supported structures:
 *   users/{uid}                    — exactly 2 segments
 *   tasks/{taskId}                 — exactly 2 segments, taskId matches production format
 *   tasks/{taskId}/secrets/handover — exactly 4 segments
 */
export function validateFirestorePath(path: string): string {
  const segments = splitFirestorePath(path);
  const collection = segments[0];

  if (!(collection in COLLECTION_SEGMENT_COUNTS)) {
    throw new Error(`Unknown Firestore collection '${collection}' in path '${path}'.`);
  }

  const expectedCount = COLLECTION_SEGMENT_COUNTS[collection];

  if (collection === 'tasks' && segments.length === 4) {
    // tasks/{taskId}/secrets/{secretId}
    if (segments[2] !== 'secrets' || segments[3] !== 'handover') {
      throw new Error(`Invalid subcollection path '${path}'. Only /secrets/handover is supported under tasks.`);
    }
    if (!isValidTaskId(segments[1])) {
      throw new Error(`Invalid task ID '${segments[1]}' in path '${path}'.`);
    }
    return segments.join('/');
  }

  if (segments.length !== expectedCount) {
    throw new Error(
      `Firestore path '${path}' has ${segments.length} segment(s); ${collection} documents require exactly ${expectedCount} segment(s).`
    );
  }

  if (collection === 'tasks') {
    if (!isValidTaskId(segments[1])) {
      throw new Error(`Invalid task ID '${segments[1]}' in path '${path}'.`);
    }
  }

  // users/{uid}: uid must be a non-empty string (already guaranteed by segment split)
  return segments.join('/');
}

/**
 * Unique token generated per TestResourceRegistry instance, used to bind cleanup
 * plans to their originating registry without exposing internal state.
 */
export function createInstanceToken(): string {
  return `tuma_it_registry_${Date.now()}_${Math.random().toString(36).substring(2, 14)}`;
}

/**
 * Internal issuance record associating an issued plan ID with its exact snapshot object
 * and immutable resource signature.
 */
interface IssuedPlanRecord {
  snapshot: CleanupPlanSnapshot;
  signature: string;
  consumed: boolean;
}

/**
 * In-memory test resource registry ensuring strict namespace isolation, exact
 * Firestore path ownership, explicit identity relationships, and private plan issuance binding.
 *
 * Registration relationships enforced:
 *   customer_profile  → requires a registered auth_user with the same uid/namespace
 *   task              → requires a registered customer_profile (users/{uid})
 *   handover_secret   → requires a registered parent task
 */
export class TestResourceRegistry {
  private namespace: string;
  private instanceToken: string;
  private registryVersion: number;
  private resources: Map<string, TestResourceEntry> = new Map();
  private registeredAuthUids: Set<string> = new Set();
  private registeredProfileUids: Set<string> = new Set();
  private registeredTaskIds: Set<string> = new Set();

  /**
   * Private issuance store mapping planId -> IssuedPlanRecord.
   * Ensures plan IDs are privately bound to the exact issued snapshot object and cannot
   * be forged or cross-used by reconstructed objects or other registries.
   */
  private issuedPlans: Map<string, IssuedPlanRecord> = new Map();

  constructor(namespace: string) {
    if (!namespace || !namespace.startsWith(NAMESPACE_PREFIX)) {
      throw new Error(`Invalid test namespace format: '${namespace}'. Must start with '${NAMESPACE_PREFIX}'.`);
    }
    this.namespace = namespace;
    this.instanceToken = createInstanceToken();
    this.registryVersion = 0;
  }

  public getNamespace(): string {
    return this.namespace;
  }

  public getInstanceToken(): string {
    return this.instanceToken;
  }

  public getRegistryVersion(): number {
    return this.registryVersion;
  }

  public getSize(): number {
    return this.resources.size;
  }

  private bumpVersion(): void {
    this.registryVersion += 1;
    // Bumping registry version invalidates previous outstanding plans as stale.
    this.issuedPlans.clear();
  }

  private cloneEntry(entry: TestResourceEntry): Readonly<TestResourceEntry> {
    return Object.freeze({ ...entry });
  }

  private computeResourceSignature(resources: ReadonlyArray<Readonly<TestResourceEntry>>): string {
    const sigList = resources.map((e) => `${e.type}:${e.pathOrUid}:${e.namespace}`).sort();
    return sigList.join('|');
  }

  /**
   * Registers an Auth UID using exact structural validation.
   * Format: <namespace>-auth-<alphanumeric>
   */
  public registerAuthUser(uid: string): void {
    if (!isValidAuthUidForNamespace(this.namespace, uid)) {
      throw new Error(
        `Auth UID '${uid}' is not a valid namespaced Auth UID for namespace '${this.namespace}'. Expected format: <namespace>${AUTH_UID_DELIMITER}<alphanumeric>.`
      );
    }
    const key = `auth:${uid}`;
    if (this.resources.has(key)) {
      throw new Error(`Auth UID '${uid}' is already registered in this test run.`);
    }
    this.resources.set(key, this.cloneEntry({ type: 'auth_user', pathOrUid: uid, namespace: this.namespace }));
    this.registeredAuthUids.add(uid);
    this.bumpVersion();
  }

  /**
   * Registers a customer profile at users/{uid}.
   * Requires a previously registered auth_user with the same uid in this registry.
   */
  public registerCustomerProfile(uid: string): void {
    const canonicalPath = customerProfilePath(uid);
    const key = `doc:${canonicalPath}`;
    if (this.resources.has(key)) {
      throw new Error(`Customer profile '${canonicalPath}' is already registered in this test run.`);
    }
    if (!this.registeredAuthUids.has(uid)) {
      throw new Error(
        `Cannot register customer profile '${canonicalPath}': auth UID '${uid}' is not registered in this test run.`
      );
    }
    this.resources.set(
      key,
      this.cloneEntry({ type: 'customer_profile', pathOrUid: canonicalPath, namespace: this.namespace })
    );
    this.registeredProfileUids.add(uid);
    this.bumpVersion();
  }

  /**
   * Registers a task at tasks/{taskId}, associated with a registered customer profile.
   * Requires a previously registered customer_profile whose uid owns the task.
   */
  public registerTask(taskId: string, customerUid: string): void {
    const canonicalPath = taskPath(taskId);
    const key = `doc:${canonicalPath}`;
    if (this.resources.has(key)) {
      throw new Error(`Task '${canonicalPath}' is already registered in this test run.`);
    }
    if (!isValidTaskId(taskId)) {
      throw new Error(`Invalid task ID '${taskId}'. Expected production format ${TUMA_TASK_ID_PATTERN.source}.`);
    }
    if (!this.registeredProfileUids.has(customerUid)) {
      throw new Error(
        `Cannot register task '${canonicalPath}': customer profile for uid '${customerUid}' is not registered in this test run.`
      );
    }
    this.resources.set(key, this.cloneEntry({ type: 'task', pathOrUid: canonicalPath, namespace: this.namespace }));
    this.registeredTaskIds.add(taskId);
    this.bumpVersion();
  }

  /**
   * Registers a handover secret at tasks/{taskId}/secrets/handover.
   * Requires a previously registered parent task.
   */
  public registerHandoverSecret(taskId: string): void {
    const canonicalPath = handoverSecretPath(taskId);
    const key = `doc:${canonicalPath}`;
    if (this.resources.has(key)) {
      throw new Error(`Handover secret '${canonicalPath}' is already registered in this test run.`);
    }
    if (!this.registeredTaskIds.has(taskId)) {
      throw new Error(
        `Cannot register handover secret '${canonicalPath}': parent task '${taskPath(taskId)}' is not registered in this test run.`
      );
    }
    this.resources.set(
      key,
      this.cloneEntry({ type: 'handover_secret', pathOrUid: canonicalPath, namespace: this.namespace })
    );
    this.bumpVersion();
  }

  /**
   * Returns an immutable cleanup plan snapshot bound to this registry instance.
   * Privately associates the issued planId with the exact snapshot object and resource signature.
   * Validation-only: no deletion is performed.
   */
  public getCleanupPlanSnapshot(): CleanupPlanSnapshot {
    const resources = Array.from(this.resources.values()).map((e) => this.cloneEntry(e));
    const frozenResources = Object.freeze(resources);
    const planId = `tuma_it_plan_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    const snapshot: CleanupPlanSnapshot = Object.freeze({
      planId,
      instanceToken: this.instanceToken,
      registryVersion: this.registryVersion,
      namespace: this.namespace,
      resources: frozenResources,
    });

    const signature = this.computeResourceSignature(frozenResources);
    this.issuedPlans.set(planId, {
      snapshot,
      signature,
      consumed: false,
    });

    return snapshot;
  }

  /**
   * Validates that a cleanup plan snapshot was generated by this exact registry
   * instance, is the exact issued snapshot object, matches the currently registered
   * resources, and has not been previously validated (replay protection).
   *
   * Validation-only: performs no deletion, no Firebase access, no network requests.
   * Fails non-consumingly on error. Marks plan as consumed only upon full success.
   */
  public validateCleanupPlan(snapshot: CleanupPlanSnapshot, confirmationFlag: boolean): void {
    runIntegrationTestPreflight();

    if (confirmationFlag !== true) {
      throw new Error('[TUMA Cleanup Safety] Cleanup aborted: explicit confirmation flag required.');
    }

    if (!snapshot || typeof snapshot !== 'object') {
      throw new Error('[TUMA Cleanup Safety] Invalid cleanup plan snapshot.');
    }

    if (snapshot.instanceToken !== this.instanceToken) {
      throw new Error(
        '[TUMA Cleanup Safety] SECURITY VIOLATION: Cleanup plan was not generated by this registry instance.'
      );
    }
    if (snapshot.namespace !== this.namespace) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Plan namespace '${snapshot.namespace}' does not match registry namespace '${this.namespace}'.`
      );
    }
    if (snapshot.registryVersion !== this.registryVersion) {
      throw new Error(
        '[TUMA Cleanup Safety] SECURITY VIOLATION: Cleanup plan is stale — the registry resource set has changed since the plan was generated.'
      );
    }
    if (typeof snapshot.planId !== 'string' || snapshot.planId.length === 0) {
      throw new Error('[TUMA Cleanup Safety] Invalid planId.');
    }

    const issuedRecord = this.issuedPlans.get(snapshot.planId);
    if (!issuedRecord) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Plan ID '${snapshot.planId}' was not issued by this registry instance.`
      );
    }

    // Strict issuance identity check: supplied snapshot object must be the exact issued object.
    if (issuedRecord.snapshot !== snapshot) {
      throw new Error(
        '[TUMA Cleanup Safety] SECURITY VIOLATION: Supplied cleanup snapshot object does not match the exact issued snapshot object (reconstructed object rejected).'
      );
    }

    if (issuedRecord.consumed) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Cleanup plan '${snapshot.planId}' has already been validated (replay protection).`
      );
    }

    const planResources = Array.isArray(snapshot.resources) ? snapshot.resources : [];
    const registered = Array.from(this.resources.values());

    if (planResources.length !== registered.length) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Plan contains ${planResources.length} resource(s); registry has ${registered.length}.`
      );
    }

    const currentSignature = this.computeResourceSignature(registered);
    if (issuedRecord.signature !== currentSignature) {
      throw new Error(
        '[TUMA Cleanup Safety] SECURITY VIOLATION: Cleanup plan signature does not match current registry resources.'
      );
    }

    const planSignatureList = planResources.map((e) => `${e.type}:${e.pathOrUid}:${e.namespace}`);
    if (new Set(planSignatureList).size !== planSignatureList.length) {
      throw new Error('[TUMA Cleanup Safety] SECURITY VIOLATION: Duplicate entries in cleanup plan.');
    }

    // All validation checks passed successfully. Now mark consumed.
    issuedRecord.consumed = true;
  }
}

/**
 * Pure typed factories for Phase 2B test entities.
 * These factories produce in-memory schema-compliant objects and never write to Firebase.
 */
export function createTestCustomerProfile(namespace: string, customUid?: string) {
  const uid = customUid || `${namespace}-auth-customer1`;
  return {
    uid,
    role: 'customer' as const,
    accountStatus: 'active' as const,
    email: `customer_${namespace}@tumamw.com`,
    emailVerified: true,
    phoneNumber: '+265991112233',
    cityHub: 'Lilongwe',
    createdAt: new Date().toISOString(),
  };
}

export function createTestRunnerProfile(namespace: string, customUid?: string) {
  const uid = customUid || `${namespace}-auth-runner1`;
  return {
    uid,
    role: 'runner' as const,
    accountStatus: 'active' as const,
    email: `runner_${namespace}@tumamw.com`,
    emailVerified: true,
    fullName: `Test Runner ${namespace}`,
    phoneNumber: '+265992223344',
    transportMethod: 'Motorbike (Kabaza)',
    contactVerificationStatus: 'verified' as const,
    identityVerificationStatus: 'approved' as const,
    operationalApprovalStatus: 'approved' as const,
    cityHub: 'Lilongwe',
    availability: 'available' as const,
    activeTaskId: null,
  };
}

export function createTestOpsAdminProfile(namespace: string, customUid?: string) {
  const uid = customUid || `${namespace}-auth-ops1`;
  return {
    uid,
    role: 'operations_admin' as const,
    accountStatus: 'active' as const,
    email: `ops_${namespace}@tumamw.com`,
    emailVerified: true,
    fullName: `Test Ops Admin ${namespace}`,
  };
}

export function createTestTaskDoc(namespace: string, customTaskId?: string, customerId?: string) {
  const id = customTaskId || 'TUMA-LL-1234-ABCD';
  const custUid = customerId || `${namespace}-auth-customer1`;
  return {
    id,
    referenceCode: `TUMA-${namespace.substring(8, 14).toUpperCase()}`,
    customerId: custUid,
    status: 'request_received' as const,
    cityHub: 'Lilongwe',
    assignedRunnerId: null,
    paymentPreference: 'mobile_money' as const,
    paymentStatus: 'verified' as const,
    customerRequirements: 'Test errand requirement',
    pickupLocation: { area: 'Area 3', landmark: 'Market' },
    destinationLocation: { area: 'Area 47', landmark: 'Mall' },
    timeline: [{ stage: 'request_received', completed: true, timestamp: new Date().toISOString() }],
  };
}

/**
 * Preflight integration test safety guard check.
 * Reuses validateEmulatorIntegrationTestGuard() and enforces strict test environment constraints.
 */
export function runIntegrationTestPreflight(): void {
  validateEmulatorIntegrationTestGuard();
  if (process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE !== 'true') {
    throw new Error('[TUMA Preflight] Integration test mode is not enabled (TUMA_EMULATOR_INTEGRATION_TEST_MODE != true).');
  }
}

/**
 * Guarded cleanup plan validator.
 * Refuses execution unless all safety prerequisites are met.
 */
export function validateCleanupExecution(
  namespace: string,
  plan: TestResourceEntry[],
  confirmationFlag: boolean
): void {
  runIntegrationTestPreflight();

  if (confirmationFlag !== true) {
    throw new Error('[TUMA Cleanup Safety] Cleanup aborted: explicit confirmation flag required.');
  }

  if (!namespace || !namespace.startsWith(NAMESPACE_PREFIX)) {
    throw new Error(`[TUMA Cleanup Safety] Invalid namespace format: '${namespace}'.`);
  }

  for (const entry of plan) {
    if (entry.namespace !== namespace) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Resource '${entry.pathOrUid}' is bound to namespace '${entry.namespace}', not '${namespace}'.`
      );
    }
    if (!entry.pathOrUid || typeof entry.pathOrUid !== 'string') {
      throw new Error(`[TUMA Cleanup Safety] Invalid resource path/UID: '${String(entry.pathOrUid)}'.`);
    }
    // Reject wildcard / prefix / glob-style entries in the cleanup plan.
    if (entry.pathOrUid.includes('*') || entry.pathOrUid.includes('...')) {
      throw new Error(
        `[TUMA Cleanup Safety] SECURITY VIOLATION: Wildcard or prefix-based resource '${entry.pathOrUid}' is not permitted in a cleanup plan.`
      );
    }
  }
}
