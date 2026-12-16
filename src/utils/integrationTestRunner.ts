/**
 * TUMA Phase 2B Controlled Integration Test Runner & Process Orchestrator
 * Manages Netlify Dev child-process spawning on Windows/POSIX, health polling,
 * environment isolation preflight, and orphan detection for task creation tests.
 *
 * Redaction note: the patterns below cover common token/password/PIN/key formats.
 * They are defensive diagnostics, not a guarantee against every conceivable secret.
 */

import { spawn, ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TestResourceRegistry, runIntegrationTestPreflight } from './integrationTestHarness';

type FetchImpl = typeof globalThis.fetch;
export type TcpProbeImpl = (port: number, signal?: AbortSignal) => Promise<boolean>;

export interface RunnerOptions {
  port?: number;
  /** Vite/framework port. Readiness for this port is distinct from proxy readiness. */
  frameworkPort?: number;
  /** Bounded wait for Vite/framework readiness before the proxy window starts. */
  frameworkReadyTimeoutMs?: number;
  /** Proxy readiness window measured from confirmed Vite/framework readiness. */
  readinessTimeoutMs?: number;
  pollIntervalMs?: number;
  env?: Record<string, string>;
  spawnImpl?: typeof spawn;
  /** Retained for API compatibility; readiness no longer performs HTTP probes. */
  fetchImpl?: FetchImpl;
  /** Direct loopback TCP probe used for Vite and Netlify proxy readiness. */
  tcpProbeImpl?: TcpProbeImpl;
  /** Injectable platform for deterministic platform-specific termination tests. */
  platform?: NodeJS.Platform;
  /** Injectable POSIX process-group signal sender. Receives the positive child PID. */
  processGroupKillImpl?: (pid: number, signal: NodeJS.Signals) => void;
  /** Injectable spawn used only for Windows taskkill. */
  terminationSpawnImpl?: typeof spawn;
  /** Bounded fallback for a missing stream-close/process-close event. */
  lifecycleFallbackMs?: number;
  /** Bounded fallback for a missing shutdown event. */
  shutdownTimeoutMs?: number;
  /** Bounded post-proxy observation window for the verified Functions-ready marker. */
  functionsReadinessTimeoutMs?: number;
}

export interface TaskCreationResponse {
  success?: boolean;
  replayed?: boolean;
  task?: {
    id: string;
    [key: string]: unknown;
  };
  error?: string;
  message?: string;
  id?: string;
}

export type ProcessLifecycleState =
  | 'UNSTARTED'
  | 'SPAWNED'
  | 'RUNNING'
  | 'STOPPING'
  | 'EXITED'
  | 'CLOSED'
  | 'FAILED';

export interface StartupTimings {
  launchedAt?: string;
  frameworkReadyAt?: string;
  proxyReadyAt?: string;
  frameworkToProxyMs?: number;
}

export type ErrorCategory = 'network' | 'application' | 'unknown';

export interface SanitizedErrorDetails {
  kind: 'error' | 'thrown_value' | 'circular_reference' | 'depth_limit' | 'cause_limit';
  name: string;
  message: string;
  category?: ErrorCategory;
  code?: string;
  stack?: string;
  system?: Record<string, string>;
  cause?: SanitizedErrorDetails;
  causes?: SanitizedErrorDetails[];
}

export type ProcessLifecycleEventName = 'error' | 'exit' | 'close' | 'stdout_close' | 'stderr_close';

export interface RecordedProcessEvent {
  at: string;
  event: ProcessLifecycleEventName;
  expected: boolean;
  postReadiness: boolean;
  code?: number | null;
  signal?: string | null;
  message?: string;
  errorDetails?: SanitizedErrorDetails;
}

export interface NetlifyDiagnosticSnapshot {
  capturedAt: string;
  state: ProcessLifecycleState;
  stdout: string;
  stderr: string;
  processEvents: RecordedProcessEvent[];
  latestProcessFailure: RecordedProcessEvent | null;
  captureIssue: string | null;
  startupTimings: StartupTimings;
  functionsReadiness: FunctionsReadinessDiagnostic;
}

export interface CleanupDiagnosticInfo {
  outcome: 'completed' | 'failed' | 'not_run';
  completedAt: string;
  errors: string[];
}

export interface FailureDiagnosticPayload {
  failureTimestamp: string;
  stage: string;
  errorDetails: SanitizedErrorDetails;
  netlify: NetlifyDiagnosticSnapshot;
  cleanup: CleanupDiagnosticInfo;
  request?: {
    method: string;
    url: string;
  };
}

export interface DiagnosticWriteResult {
  path: string;
  bytes: number;
}

export interface DiagnosticPersistenceOptions {
  directory?: string;
  ensureDirectoryImpl?: (directory: string) => void;
  writeFileImpl?: (filePath: string, contents: string) => void;
  timestampImpl?: () => string;
  uniqueIdImpl?: () => string;
}

export interface IntegrationFailureContext {
  failedAt: string;
  stage: string;
  errorDetails: SanitizedErrorDetails;
  diagnosticPath?: string;
  diagnosticPersistenceError?: string;
}

/**
 * Carries sanitized request-failure context without replacing the original error message.
 */
export class IntegrationFailureError extends Error {
  readonly diagnosticContext: IntegrationFailureContext;

  constructor(message: string, diagnosticContext: IntegrationFailureContext) {
    super(message);
    this.name = 'IntegrationFailureError';
    this.diagnosticContext = diagnosticContext;
  }
}

export type FunctionsReadinessGateStatus = 'not_started' | 'waiting' | 'succeeded' | 'failed';

export type FunctionsReadinessFailureReason =
  | 'timeout'
  | 'process_error'
  | 'process_exit'
  | 'process_close'
  | 'stdout_close'
  | 'stderr_close'
  | 'process_unusable';

export interface FunctionsReadinessDiagnostic {
  status: FunctionsReadinessGateStatus;
  observationStartedAt: string | null;
  completedAt: string | null;
  markerObserved: boolean;
  markerSource: 'stdout' | null;
  markerText: string | null;
  failureReason: FunctionsReadinessFailureReason | null;
  timedOut: boolean;
  observedChunks: number;
}

export interface FunctionsReadinessResult {
  success: boolean;
  diagnostics: FunctionsReadinessDiagnostic;
  failureReason?: FunctionsReadinessFailureReason;
}

export interface GatedExecutionResult<T> {
  readiness: FunctionsReadinessResult;
  requestResult: T;
  requestExecuted: true;
}

export type FunctionsReadinessTimerHandle = unknown;

export interface FunctionsReadinessGateOptions {
  /** Hard maximum observation period. Defaults to 120000 ms. */
  timeoutMs?: number;
  nowImpl?: () => number;
  setTimeoutImpl?: (callback: () => void, ms: number) => FunctionsReadinessTimerHandle;
  clearTimeoutImpl?: (handle: FunctionsReadinessTimerHandle) => void;
}

/**
 * Thrown when the Functions-readiness gate fails. The task-creation request callback
 * is never invoked when this error is produced.
 */
export class FunctionsReadinessError extends Error {
  readonly readiness: FunctionsReadinessResult;

  constructor(readiness: FunctionsReadinessResult) {
    super(`[FunctionsReadinessGate] ${readiness.failureReason ?? 'readiness_not_established'}`);
    this.name = 'FunctionsReadinessError';
    this.readiness = readiness;
  }
}

interface FunctionsReadinessState {
  status: FunctionsReadinessGateStatus;
  observationStartedAtMs: number | null;
  completedAtMs: number | null;
  markerObserved: boolean;
  markerSource: 'stdout' | null;
  markerText: string | null;
  failureReason: FunctionsReadinessFailureReason | null;
  observedChunks: number;
  buffers: { stdout: string; stderr: string };
  waiters: Array<() => void>;
  timeoutMs: number;
  timer: FunctionsReadinessTimerHandle | null;
  nowImpl: () => number;
  setTimeoutImpl: (callback: () => void, ms: number) => FunctionsReadinessTimerHandle;
  clearTimeoutImpl: (handle: FunctionsReadinessTimerHandle) => void;
}

const MAX_BYTE_BUFFER_SIZE = 10000; // 10KB byte buffer limit per stream
const DEFAULT_LIFECYCLE_FALLBACK_MS = 2000;
const DEFAULT_SHUTDOWN_TIMEOUT_MS = 5000;
const DEFAULT_FRAMEWORK_PORT = 3000;
const DEFAULT_FRAMEWORK_READY_TIMEOUT_MS = 120000;
const DEFAULT_PROXY_READY_TIMEOUT_MS = 240000;
const TCP_PROBE_TIMEOUT_MS = 1000;
const MAX_PROCESS_LIFECYCLE_EVENTS = 8;
const MAX_ERROR_TEXT_BYTES = 2000;
const MAX_ERROR_STACK_BYTES = 4000;
const MAX_ERROR_SYSTEM_FIELD_BYTES = 200;
const MAX_ERROR_CAUSE_DEPTH = 4;
const MAX_ERROR_CAUSES = 8;
const MAX_FORMATTED_ERROR_BYTES = 6000;
const MAX_DIAGNOSTIC_FILE_BYTES = 60000;
const DEFAULT_DIAGNOSTICS_DIRECTORY_NAME = 'tuma-integration-diagnostics';
const DEFAULT_FUNCTIONS_READINESS_TIMEOUT_MS = 120000;
const MAX_GATE_BUFFER_BYTES = 8192;
/**
 * Verified against the installed Netlify CLI. Emitted by log() on stdout from the
 * server.listen callback in startWebServer(), only when Netlify Dev runs with --debug.
 */
const FUNCTIONS_READY_MARKER_PATTERN = /Functions server is listening on\s+\d+/i;

/**
 * Truncates and converts a string or Buffer into a UTF-8 string bounded to maxBytes,
 * taking care not to cut in the middle of a multi-byte UTF-8 sequence.
 */
export function appendAndTruncateBytes(
  existing: string,
  chunk: string | Buffer,
  maxBytes: number = MAX_BYTE_BUFFER_SIZE
): string {
  const chunkBuffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf-8') : chunk;
  const existingBuffer = Buffer.from(existing, 'utf-8');
  const combined = Buffer.concat([existingBuffer, chunkBuffer]);

  if (combined.length <= maxBytes) {
    return combined.toString('utf-8');
  }

  // Keep the trailing maxBytes.
  let sliceStart = combined.length - maxBytes;
  // Advance past any UTF-8 continuation byte (0x80-0xBF).
  while (sliceStart < combined.length && (combined[sliceStart] & 0xc0) === 0x80) {
    sliceStart++;
  }

  return combined.subarray(sliceStart).toString('utf-8');
}

/**
 * Redacts common credential shapes from diagnostic text.
 *
 * Handled: Bearer tokens, JWT-shaped tokens, named credential fields with
 * `:` or `=` and quoted/unquoted values, and PKCS#1/#8/OpenSSH/Encrypted
 * private-key blocks. Not claimed to cover every possible secret encoding.
 */
const NETWORK_ERROR_CODE_PATTERN =
  /^(ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|ECONNABORTED|UND_ERR_[A-Z0-9_]+|ERR_NETWORK|FETCH_ERROR)$/i;
const NETWORK_ERROR_TEXT_PATTERN =
  /\b(fetch failed|network error|socket|connection reset|connection refused|broken pipe|econnreset|econnrefused|etimedout|und_err_)\b/i;
const SYSTEM_ERROR_KEYS = [
  'errno',
  'syscall',
  'address',
  'port',
  'host',
  'hostname',
  'reason',
  'phase',
  'operation',
  'dest',
  'local',
  'remote',
  'family',
] as const;

function safeDiagnosticText(value: unknown, maxBytes: number): string {
  let raw: string;
  try {
    raw = typeof value === 'string' ? value : String(value);
  } catch {
    raw = '[UNSERIALIZABLE_VALUE]';
  }
  return redactSensitiveData(appendAndTruncateBytes('', raw, maxBytes));
}

function stripAnsiSequences(value: string): string {
  return value
    // CSI sequences, including color codes such as \u001b[92m and cursor movement.
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, '')
    // OSC sequences, terminated by BEL or ST.
    .replace(/\u001B\][^\u0007\u001B]*(?:\u0007|\u001B\\)/g, '');
}

function emptyFunctionsReadinessDiagnostic(): FunctionsReadinessDiagnostic {
  return {
    status: 'not_started',
    observationStartedAt: null,
    completedAt: null,
    markerObserved: false,
    markerSource: null,
    markerText: null,
    failureReason: null,
    timedOut: false,
    observedChunks: 0,
  };
}

function primitiveDiagnosticValue(value: unknown): string | undefined {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return safeDiagnosticText(value, MAX_ERROR_SYSTEM_FIELD_BYTES);
  }
  return undefined;
}

function isErrorLike(value: unknown): value is Error {
  return (
    value instanceof Error ||
    (typeof value === 'object' && value !== null && typeof (value as { message?: unknown }).message === 'string')
  );
}

interface ErrorSanitizationState {
  seen: WeakSet<object>;
  remainingCauses: number;
  networkSignal: boolean;
}

function markNetworkSignal(state: ErrorSanitizationState, ...values: Array<string | undefined>): void {
  for (const value of values) {
    if (!value) continue;
    if (NETWORK_ERROR_CODE_PATTERN.test(value.trim()) || NETWORK_ERROR_TEXT_PATTERN.test(value)) {
      state.networkSignal = true;
      return;
    }
  }
}

function causeLimitDetail(): SanitizedErrorDetails {
  return {
    kind: 'cause_limit',
    name: 'DiagnosticCauseLimit',
    message: '[DIAGNOSTIC_CAUSE_LIMIT_REACHED]',
  };
}

function buildSanitizedErrorDetails(
  value: unknown,
  state: ErrorSanitizationState,
  depth: number
): SanitizedErrorDetails {
  if (depth > MAX_ERROR_CAUSE_DEPTH) {
    return {
      kind: 'depth_limit',
      name: 'DiagnosticDepthLimit',
      message: '[DIAGNOSTIC_DEPTH_LIMIT_REACHED]',
    };
  }

  if (typeof value !== 'object' || value === null) {
    const message = safeDiagnosticText(value, MAX_ERROR_TEXT_BYTES);
    markNetworkSignal(state, message);
    return {
      kind: 'thrown_value',
      name: value === null ? 'null' : typeof value,
      message,
    };
  }

  const objectValue = value as Record<string, unknown>;
  if (state.seen.has(objectValue)) {
    return {
      kind: 'circular_reference',
      name: 'CircularReference',
      message: '[CIRCULAR_REFERENCE]',
    };
  }
  state.seen.add(objectValue);

  const errorLike = isErrorLike(value);
  const rawName = errorLike
    ? typeof objectValue.name === 'string' && objectValue.name.length > 0
      ? objectValue.name
      : value.constructor?.name || 'Error'
    : 'ThrownValue';
  const rawMessage = errorLike ? objectValue.message : objectValue;
  const name = safeDiagnosticText(rawName, 120);
  const message = safeDiagnosticText(rawMessage, MAX_ERROR_TEXT_BYTES);
  const code = primitiveDiagnosticValue(objectValue.code);
  const stack =
    errorLike && typeof objectValue.stack === 'string'
      ? safeDiagnosticText(objectValue.stack, MAX_ERROR_STACK_BYTES)
      : undefined;

  const system: Record<string, string> = {};
  for (const key of SYSTEM_ERROR_KEYS) {
    const systemValue = primitiveDiagnosticValue(objectValue[key]);
    if (systemValue !== undefined) system[key] = systemValue;
  }

  markNetworkSignal(state, code, message, stack);

  const details: SanitizedErrorDetails = {
    kind: errorLike ? 'error' : 'thrown_value',
    name,
    message,
    code,
    stack,
    system: Object.keys(system).length > 0 ? system : undefined,
  };

  const nested: SanitizedErrorDetails[] = [];
  const hasCause = Object.prototype.hasOwnProperty.call(objectValue, 'cause');
  const hasAggregateErrors = Array.isArray(objectValue.errors);

  if (hasCause && objectValue.cause !== undefined && objectValue.cause !== null) {
    if (state.remainingCauses > 0) {
      state.remainingCauses -= 1;
      nested.push(buildSanitizedErrorDetails(objectValue.cause, state, depth + 1));
    } else {
      nested.push(causeLimitDetail());
    }
  }

  if (hasAggregateErrors) {
    for (const aggregateError of objectValue.errors as unknown[]) {
      if (state.remainingCauses <= 0) {
        nested.push(causeLimitDetail());
        break;
      }
      state.remainingCauses -= 1;
      nested.push(buildSanitizedErrorDetails(aggregateError, state, depth + 1));
    }
  }

  if (nested.length === 1 && !hasAggregateErrors) {
    details.cause = nested[0];
  } else if (nested.length > 0) {
    details.causes = nested;
  }

  return details;
}

/**
 * Produces a bounded, redacted, cycle-safe diagnostic representation of any thrown value.
 */
export function sanitizeErrorDetails(value: unknown): SanitizedErrorDetails {
  const state: ErrorSanitizationState = {
    seen: new WeakSet<object>(),
    remainingCauses: MAX_ERROR_CAUSES,
    networkSignal: false,
  };
  const details = buildSanitizedErrorDetails(value, state, 0);
  details.category = state.networkSignal ? 'network' : details.kind === 'error' ? 'application' : 'unknown';
  return details;
}

/**
 * Formats sanitized error details for concise console reporting.
 */
export function formatErrorDetailsForLog(details: SanitizedErrorDetails): string {
  const lines: string[] = [];

  const append = (prefix: string, detail: SanitizedErrorDetails): void => {
    lines.push(
      `${prefix}kind=${detail.kind} name=${detail.name} message=${detail.message}` +
        (detail.category ? ` category=${detail.category}` : '') +
        (detail.code ? ` code=${detail.code}` : '')
    );
    if (detail.system) lines.push(`${prefix}system=${JSON.stringify(detail.system)}`);
    if (detail.stack) lines.push(`${prefix}stack=${detail.stack}`);
    if (detail.cause) append(`${prefix}cause.`, detail.cause);
    if (detail.causes) {
      detail.causes.forEach((cause, index) => append(`${prefix}causes[${index}].`, cause));
    }
  };

  append('', details);
  return appendAndTruncateBytes('', redactSensitiveData(lines.join('\n')), MAX_FORMATTED_ERROR_BYTES);
}

export function redactSensitiveData(text: string): string {
  if (!text) return text;

  const credentialName =
    'client[_-]?id|client[_-]?email|client[_-]?secret|private[_-]?key(?:_id)?|access[_-]?token|refresh[_-]?token|id[_-]?token|security[_-]?pin|handover[_-]?pin|password|passwd|pwd|secret|token|api[_-]?key|authorization|pin';

  const fieldPattern = new RegExp(
    `(["']?)\\b(${credentialName})\\b\\1(\\s*[:=]\\s*)(["']?)([^\\r\\n"'\\s,;}]+)(["']?)`,
    'gi'
  );

  const redactionLabel = (name: string): string => {
    const normalized = name.toLowerCase().replace(/[_-]/g, '');
    if (/password|passwd|pwd/.test(normalized)) return '[REDACTED_PASSWORD]';
    if (/pin/.test(normalized)) return '[REDACTED_PIN]';
    if (/token|authorization|secret|apikey|clientid|clientemail|privatekey/.test(normalized)) {
      return '[REDACTED_TOKEN]';
    }
    return '[REDACTED_CREDENTIAL]';
  };

  return text
    // Private-key blocks first so their contents cannot be re-matched by field rules.
    .replace(
      /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z ]+ )?PRIVATE KEY-----/g,
      '[REDACTED_PRIVATE_KEY]'
    )
    // Bearer tokens, including JWTs, before raw-JWT matching so the label stays token-specific.
    .replace(/(Bearer\s+)([A-Za-z0-9._~+/=-]+)/gi, '$1[REDACTED_TOKEN]')
    // Raw JWTs, including those not preceded by "Bearer".
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]')
    // Named credential fields: password=value, "password": "value", securityPin=1234, etc.
    .replace(
      fieldPattern,
      (
        _match: string,
        nameQuote: string,
        name: string,
        separator: string,
        valueQuote: string,
        value: string,
        valueClose: string
      ) => {
        if (value.startsWith('[REDACTED_')) return _match;
        return `${nameQuote}${name}${nameQuote}${separator}${valueQuote}${redactionLabel(name)}${valueClose}`;
      }
    );
}

/**
 * Serializes a failure payload into bounded, redacted, cycle-safe JSON text.
 */
export function serializeFailureDiagnostics(payload: FailureDiagnosticPayload): string {
  const seen = new WeakSet<object>();
  let encoded: string;
  try {
    encoded =
      JSON.stringify(
        payload,
        (_key, value) => {
          if (typeof value === 'bigint') return `[BIGINT:${value.toString()}]`;
          if (value instanceof Error) return sanitizeErrorDetails(value);
          if (typeof value === 'object' && value !== null) {
            if (seen.has(value)) return '[CIRCULAR_REFERENCE]';
            seen.add(value);
          }
          return value;
        },
        2
      ) ?? '{}';
  } catch {
    encoded = '{"serializationError":"[DIAGNOSTIC_SERIALIZATION_FAILED]"}';
  }

  const redacted = redactSensitiveData(encoded);
  const truncationSuffix = '\n[DIAGNOSTIC_OUTPUT_TRUNCATED]';
  const suffixBytes = Buffer.byteLength(truncationSuffix, 'utf8');
  if (Buffer.byteLength(redacted, 'utf8') <= MAX_DIAGNOSTIC_FILE_BYTES) {
    return redacted;
  }
  return (
    appendAndTruncateBytes('', redacted, MAX_DIAGNOSTIC_FILE_BYTES - suffixBytes) + truncationSuffix
  );
}

/**
 * Writes a uniquely named failure evidence file under a temporary directory.
 * Existing files are never overwritten ('wx' on the default writer).
 */
export function persistIntegrationFailureDiagnostics(
  payload: FailureDiagnosticPayload,
  options: DiagnosticPersistenceOptions = {}
): DiagnosticWriteResult {
  const directory = options.directory ?? join(tmpdir(), DEFAULT_DIAGNOSTICS_DIRECTORY_NAME);
  const timestampImpl = options.timestampImpl ?? (() => new Date().toISOString());
  const uniqueIdImpl = options.uniqueIdImpl ?? (() => randomUUID());
  const safeTimestamp = safeDiagnosticText(timestampImpl(), 80).replace(/[^0-9A-Za-z._-]/g, '_');
  const safeUniqueId = safeDiagnosticText(uniqueIdImpl(), 80).replace(/[^0-9A-Za-z._-]/g, '_');
  const filePath = join(directory, `task-creation-failure-${safeTimestamp}-${safeUniqueId}.json`);
  const contents = serializeFailureDiagnostics(payload);

  const ensureDirectoryImpl =
    options.ensureDirectoryImpl ?? ((target: string): void => void mkdirSync(target, { recursive: true }));
  const writeFileImpl =
    options.writeFileImpl ??
    ((target: string, data: string): void => void writeFileSync(target, data, { encoding: 'utf8', flag: 'wx' }));

  ensureDirectoryImpl(directory);
  writeFileImpl(filePath, contents);

  return { path: filePath, bytes: Buffer.byteLength(contents, 'utf8') };
}

/**
 * Strict, caller-supplied environment validation for the standalone runner.
 * This function never modifies process.env and never authorizes test mode itself.
 */
export function validateIntegrationRunnerEnvironment(): void {
  const mode = process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE?.trim();
  if (mode !== 'true') {
    throw new Error(
      '[TUMA Runner Guard] TUMA_EMULATOR_INTEGRATION_TEST_MODE=true must be supplied explicitly by the caller.'
    );
  }

  const project = process.env.GCLOUD_PROJECT?.trim();
  if (project !== 'demo-tumaapp') {
    throw new Error(
      `[TUMA Runner Guard] Invalid or missing GCLOUD_PROJECT. Expected 'demo-tumaapp', got '${project || 'undefined'}'.`
    );
  }

  for (const name of ['GOOGLE_CLOUD_PROJECT', 'GCP_PROJECT'] as const) {
    const value = process.env[name]?.trim();
    if (value && value !== 'demo-tumaapp') {
      throw new Error(`[TUMA Runner Guard] Conflicting ${name}: '${value}'. Expected 'demo-tumaapp'.`);
    }
  }

  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
  if (authHost !== '127.0.0.1:9099') {
    throw new Error(
      `[TUMA Runner Guard] Invalid or missing FIREBASE_AUTH_EMULATOR_HOST. Expected '127.0.0.1:9099', got '${authHost || 'undefined'}'.`
    );
  }

  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (firestoreHost !== '127.0.0.1:8088') {
    throw new Error(
      `[TUMA Runner Guard] Invalid or missing FIRESTORE_EMULATOR_HOST. Expected '127.0.0.1:8088', got '${firestoreHost || 'undefined'}'.`
    );
  }

  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) {
    throw new Error('[TUMA Runner Guard] FIREBASE_SERVICE_ACCOUNT_JSON is prohibited in emulator integration mode.');
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim()) {
    throw new Error('[TUMA Runner Guard] GOOGLE_APPLICATION_CREDENTIALS is prohibited in emulator integration mode.');
  }

  const firebaseConfig = process.env.FIREBASE_CONFIG?.trim();
  if (firebaseConfig) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(firebaseConfig);
    } catch {
      throw new Error('[TUMA Runner Guard] FIREBASE_CONFIG must be valid JSON when supplied.');
    }
    const configuredProject =
      typeof parsed === 'object' && parsed !== null && 'projectId' in parsed
        ? (parsed as { projectId?: unknown }).projectId
        : undefined;
    if (configuredProject && configuredProject !== 'demo-tumaapp') {
      throw new Error(
        `[TUMA Runner Guard] Conflicting project ID in FIREBASE_CONFIG: '${String(configuredProject)}'. Expected 'demo-tumaapp'.`
      );
    }
  }

  // Preserve the existing shared/server-side emulator guard.
  runIntegrationTestPreflight();
}

interface ListenerRegistration {
  emitter: { on: (event: string, listener: (...args: any[]) => void) => unknown; removeListener: (event: string, listener: (...args: any[]) => void) => unknown };
  event: string;
  listener: (...args: any[]) => void;
}

function defaultProcessGroupKill(pid: number, signal: NodeJS.Signals): void {
  // Negative PID signals the process group. Never called with the orchestrator's own PID.
  process.kill(-pid, signal);
}

/**
 * Bounded loopback TCP-only readiness probe. No HTTP request is issued.
 */
function probeTcpPort(port: number, signal?: AbortSignal, timeoutMs = TCP_PROBE_TIMEOUT_MS): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(false);
      return;
    }

    const socket = new Socket();
    let settled = false;
    const finish = (ready: boolean): void => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      socket.removeAllListeners();
      socket.destroy();
      resolve(ready);
    };
    const onAbort = (): void => finish(false);

    signal?.addEventListener('abort', onAbort, { once: true });
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect({ host: '127.0.0.1', port });
  });
}

export class NetlifyDevOrchestrator {
  private netlifyProcess: ChildProcess | null = null;
  private stopPromise: Promise<void> | null = null;
  private readonly port: number;
  private readonly frameworkPort: number;
  private readonly frameworkReadyTimeoutMs: number;
  private readonly readinessTimeoutMs: number;
  private readonly pollIntervalMs: number;
  private readonly env: Record<string, string>;
  private readonly spawnFn: typeof spawn;
  private readonly tcpProbe: TcpProbeImpl;
  private readonly platform: NodeJS.Platform;
  private readonly processGroupKill: (pid: number, signal: NodeJS.Signals) => void;
  private readonly terminationSpawnFn: typeof spawn;
  private readonly lifecycleFallbackMs: number;
  private readonly shutdownTimeoutMs: number;
  private readonly functionsReadinessTimeoutMs: number;
  private state: ProcessLifecycleState = 'UNSTARTED';
  private readinessAbort: AbortController | null = null;
  private shutdownFallbackUsed = false;
  private startupLifecycleFallbackUsed = false;
  private startupTimings: StartupTimings = {};
  private cleanupManagedListeners: (() => void) | null = null;
  private diagnosticSnapshotProvider: (() => NetlifyDiagnosticSnapshot) | null = null;
  private functionsReadiness: FunctionsReadinessState | null = null;

  constructor(options: RunnerOptions = {}) {
    this.port = options.port || 8888;
    this.frameworkPort = options.frameworkPort ?? DEFAULT_FRAMEWORK_PORT;
    this.frameworkReadyTimeoutMs = options.frameworkReadyTimeoutMs ?? DEFAULT_FRAMEWORK_READY_TIMEOUT_MS;
    this.readinessTimeoutMs = options.readinessTimeoutMs ?? DEFAULT_PROXY_READY_TIMEOUT_MS;
    this.pollIntervalMs = options.pollIntervalMs || 1000;
    this.env = options.env || {};
    this.spawnFn = options.spawnImpl || spawn;
    this.tcpProbe = options.tcpProbeImpl || ((port, signal) => probeTcpPort(port, signal));
    this.platform = options.platform || process.platform;
    this.processGroupKill = options.processGroupKillImpl || defaultProcessGroupKill;
    this.terminationSpawnFn = options.terminationSpawnImpl || spawn;
    this.lifecycleFallbackMs = options.lifecycleFallbackMs || DEFAULT_LIFECYCLE_FALLBACK_MS;
    this.shutdownTimeoutMs = options.shutdownTimeoutMs || DEFAULT_SHUTDOWN_TIMEOUT_MS;
    this.functionsReadinessTimeoutMs =
      options.functionsReadinessTimeoutMs ?? DEFAULT_FUNCTIONS_READINESS_TIMEOUT_MS;
  }

  public getState(): ProcessLifecycleState {
    return this.state;
  }

  public didShutdownUseFallback(): boolean {
    return this.shutdownFallbackUsed;
  }

  public didStartupLifecycleUseFallback(): boolean {
    return this.startupLifecycleFallbackUsed;
  }

  public getStartupTimings(): StartupTimings {
    return { ...this.startupTimings };
  }

  /**
   * Returns a bounded, redacted snapshot of Netlify output and lifecycle evidence.
   */
  public getDiagnosticSnapshot(): NetlifyDiagnosticSnapshot {
    if (!this.diagnosticSnapshotProvider) {
      return {
        capturedAt: new Date().toISOString(),
        state: this.getState(),
        stdout: '',
        stderr: '',
        processEvents: [],
        latestProcessFailure: null,
        captureIssue: null,
        startupTimings: { ...this.startupTimings },
        functionsReadiness: this.getFunctionsReadinessDiagnostic(),
      };
    }
    return this.diagnosticSnapshotProvider();
  }

  public preflight(): void {
    runIntegrationTestPreflight();
  }

  public async start(): Promise<void> {
    this.preflight();

    if (this.netlifyProcess || this.state === 'RUNNING' || this.state === 'SPAWNED') {
      throw new Error('[NetlifyOrchestrator] Netlify Dev is already running.');
    }

    this.shutdownFallbackUsed = false;
    this.startupLifecycleFallbackUsed = false;
    this.stopPromise = null;
    this.cleanupManagedListeners = null;
    this.diagnosticSnapshotProvider = null;
    this.functionsReadiness = null;
    this.startupTimings = { launchedAt: new Date().toISOString() };

    const childEnv: Record<string, string> = {
      ...(process.env as Record<string, string>),
      ...this.env,
      PORT: String(this.port),
      BROWSER: 'none',
      NO_UPDATE_NOTIFIER: '1',
      NETLIFY_TELEMETRY_DISABLED: '1',
      TUMA_EMULATOR_INTEGRATION_TEST_MODE: 'true',
      GCLOUD_PROJECT: 'demo-tumaapp',
      GOOGLE_CLOUD_PROJECT: 'demo-tumaapp',
      GCP_PROJECT: 'demo-tumaapp',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8088',
    };

    const isWindows = this.platform === 'win32';
    const npxCmd = isWindows ? 'npx.cmd' : 'npx';
    const controller = new AbortController();
    this.readinessAbort = controller;

    return new Promise<void>((resolve, reject) => {
      let startSettled = false;
      let readinessSucceeded = false;
      let stdoutBuffer = '';
      let stderrBuffer = '';
      let stdoutClosed = false;
      let stderrClosed = false;
      let processExited = false;
      let processClosed = false;
      let exitCode: number | null = null;
      let exitSignal: string | null = null;
      let lifecycleFallbackUsed = false;
      let lifecycleFallbackTimer: NodeJS.Timeout | null = null;
      let captureIssue: string | null = null;
      const processEvents: RecordedProcessEvent[] = [];
      let latestProcessFailure: RecordedProcessEvent | null = null;
      const listeners: ListenerRegistration[] = [];

      const copyProcessEvent = (event: RecordedProcessEvent): RecordedProcessEvent => ({ ...event });

      const listen = (
        emitter: ListenerRegistration['emitter'],
        event: string,
        listener: (...args: any[]) => void
      ): void => {
        emitter.on(event, listener);
        listeners.push({ emitter, event, listener });
      };

      const clearLifecycleFallback = (): void => {
        if (lifecycleFallbackTimer) {
          clearTimeout(lifecycleFallbackTimer);
          lifecycleFallbackTimer = null;
        }
      };

      const armLifecycleFallback = (): void => {
        if (lifecycleFallbackTimer || stdoutClosed || stderrClosed) return;
        lifecycleFallbackTimer = setTimeout(() => {
          lifecycleFallbackTimer = null;
          lifecycleFallbackUsed = true;
          this.startupLifecycleFallbackUsed = true;
          // Treat the bounded fallback as stream completion for diagnostic purposes.
          stdoutClosed = true;
          stderrClosed = true;
          maybeFinalizePrematureExit();
        }, this.lifecycleFallbackMs);
      };

      const cleanupStartListeners = (): void => {
        clearLifecycleFallback();
        for (const registration of listeners.splice(0)) {
          registration.emitter.removeListener(registration.event, registration.listener);
        }
      };

      const recordCaptureIssue = (source: string, error: unknown): void => {
        if (captureIssue) return;
        const message = error instanceof Error ? error.message : String(error);
        captureIssue = safeDiagnosticText(`${source}: ${message}`, 300);
      };

      const recordProcessEvent = (
        event: ProcessLifecycleEventName,
        extra: Partial<RecordedProcessEvent> = {}
      ): void => {
        const expected = this.state === 'STOPPING' || this.state === 'FAILED';
        const recorded: RecordedProcessEvent = {
          at: new Date().toISOString(),
          event,
          expected,
          postReadiness: readinessSucceeded,
          ...extra,
        };
        const previous = processEvents[processEvents.length - 1];
        if (
          previous &&
          previous.event === event &&
          previous.code === recorded.code &&
          previous.signal === recorded.signal &&
          previous.message === recorded.message
        ) {
          return;
        }
        processEvents.push(recorded);
        if (processEvents.length > MAX_PROCESS_LIFECYCLE_EVENTS) {
          processEvents.shift();
        }
        const isPrimaryProcessEvent = event === 'error' || event === 'exit' || event === 'close';
        if (!expected && isPrimaryProcessEvent && (event !== 'close' || !latestProcessFailure)) {
          latestProcessFailure = recorded;
        }
      };

      this.cleanupManagedListeners = cleanupStartListeners;
      this.diagnosticSnapshotProvider = (): NetlifyDiagnosticSnapshot => ({
        capturedAt: new Date().toISOString(),
        state: this.getState(),
        stdout: redactSensitiveData(stdoutBuffer),
        stderr: redactSensitiveData(stderrBuffer),
        processEvents: processEvents.map(copyProcessEvent),
        latestProcessFailure: latestProcessFailure ? copyProcessEvent(latestProcessFailure) : null,
        captureIssue,
        startupTimings: { ...this.startupTimings },
        functionsReadiness: this.getFunctionsReadinessDiagnostic(),
      });

      const buildDiagnosticError = (reason: string): Error => {
        const safeReason = redactSensitiveData(reason);
        const stdoutPart = stdoutBuffer.trim()
          ? `\n[stdout]\n${redactSensitiveData(stdoutBuffer.trim())}`
          : '\n[stdout] (no stdout captured)';
        const stderrPart = stderrBuffer.trim()
          ? `\n[stderr]\n${redactSensitiveData(stderrBuffer.trim())}`
          : '\n[stderr] (no stderr captured)';
        const fallbackPart = lifecycleFallbackUsed
          ? `\n[diagnostic fallback] stream completion was not observed within ${this.lifecycleFallbackMs}ms.`
          : '';
        return new Error(
          `[NetlifyOrchestrator] ${safeReason} code ${exitCode ?? 'null'} (signal ${exitSignal ?? 'none'}).${stdoutPart}${stderrPart}${fallbackPart}`
        );
      };

      const failStartup = (error: Error): void => {
        if (startSettled) return;
        startSettled = true;
        this.state = 'FAILED';
        controller.abort();
        // stop() clears the managed listeners once shutdown settles.
        void this.stop().catch(() => undefined);
        reject(error);
      };

      const succeedStartup = (): void => {
        if (startSettled) return;
        startSettled = true;
        readinessSucceeded = true;
        this.state = 'RUNNING';
        // Managed stdout/stderr and lifecycle listeners intentionally remain attached
        // through cleanup so post-readiness failures are observable.
        resolve();
      };

      const maybeFinalizePrematureExit = (): void => {
        if (startSettled) return;
        if (!processExited && !processClosed) return;
        // ChildProcess 'close' already implies stdio completion; otherwise both
        // stream 'close' events (or the bounded fallback) are required.
        if (!processClosed && (!stdoutClosed || !stderrClosed)) return;
        failStartup(buildDiagnosticError('Netlify Dev process exited prematurely with'));
      };

      try {
        this.state = 'SPAWNED';
        this.netlifyProcess = this.spawnFn(
          npxCmd,
          [
            'netlify',
            'dev',
            '--port',
            String(this.port),
            '--no-open',
            '--debug',
            '--offline',
            '--skip-gitignore',
          ],
          {
            env: childEnv,
            stdio: ['ignore', 'pipe', 'pipe'],
            // POSIX needs a dedicated process group for safe descendant termination.
            detached: !isWindows,
            shell: isWindows,
          }
        );
      } catch (spawnErr) {
        this.netlifyProcess = null;
        failStartup(
          new Error(
            `[NetlifyOrchestrator] Synchronous spawn exception: ${redactSensitiveData((spawnErr as Error).message)}`
          )
        );
        return;
      }

      const processRef = this.netlifyProcess;

      listen(processRef.stdout as unknown as ListenerRegistration['emitter'], 'data', (chunk: Buffer | string) => {
        try {
          stdoutBuffer = appendAndTruncateBytes(stdoutBuffer, chunk);
          this.observeFunctionsReadinessChunk('stdout', chunk);
        } catch (err) {
          recordCaptureIssue('stdout capture failed', err);
        }
      });
      listen(processRef.stderr as unknown as ListenerRegistration['emitter'], 'data', (chunk: Buffer | string) => {
        try {
          stderrBuffer = appendAndTruncateBytes(stderrBuffer, chunk);
          this.observeFunctionsReadinessChunk('stderr', chunk);
        } catch (err) {
          recordCaptureIssue('stderr capture failed', err);
        }
      });

      listen(processRef.stdout as unknown as ListenerRegistration['emitter'], 'close', () => {
        stdoutClosed = true;
        recordProcessEvent('stdout_close');
        this.failFunctionsReadinessGate('stdout_close');
        maybeFinalizePrematureExit();
      });
      listen(processRef.stderr as unknown as ListenerRegistration['emitter'], 'close', () => {
        stderrClosed = true;
        recordProcessEvent('stderr_close');
        this.failFunctionsReadinessGate('stderr_close');
        maybeFinalizePrematureExit();
      });

      listen(processRef, 'error', (err: Error) => {
        let details: SanitizedErrorDetails;
        try {
          details = sanitizeErrorDetails(err);
        } catch (captureError) {
          details = {
            kind: 'error',
            name: 'DiagnosticCaptureError',
            message: safeDiagnosticText(captureError, 300),
          };
          recordCaptureIssue('process error capture failed', captureError);
        }
        recordProcessEvent('error', { message: details.message, errorDetails: details });
        this.failFunctionsReadinessGate('process_error');
        if (!startSettled) {
          failStartup(
            new Error(`[NetlifyOrchestrator] Failed to spawn Netlify Dev process: ${details.message}`)
          );
          return;
        }
        if (this.state !== 'STOPPING' && this.state !== 'FAILED') {
          this.state = 'FAILED';
        }
      });

      listen(processRef, 'exit', (code: number | null, signal: string | null) => {
        processExited = true;
        exitCode = code;
        exitSignal = signal;
        recordProcessEvent('exit', { code, signal });
        this.failFunctionsReadinessGate('process_exit');
        if (this.state === 'RUNNING' || this.state === 'SPAWNED') {
          this.state = 'EXITED';
        }
        armLifecycleFallback();
        maybeFinalizePrematureExit();
      });

      listen(processRef, 'close', (code: number | null, signal: string | null) => {
        processClosed = true;
        if (code !== null) exitCode = code;
        if (signal !== null) exitSignal = signal;
        recordProcessEvent('close', { code: exitCode, signal: exitSignal });
        this.failFunctionsReadinessGate('process_close');
        if (this.state !== 'FAILED') {
          this.state = 'CLOSED';
        }
        armLifecycleFallback();
        maybeFinalizePrematureExit();
      });

      this.pollReadiness(controller.signal)
        .then(() => succeedStartup())
        .catch((err) => {
          failStartup(buildDiagnosticError((err as Error).message));
        });
    });
  }

  private async pollReadiness(signal: AbortSignal): Promise<void> {
    const launchedAtMs = Date.now();
    const stopped = (): boolean =>
      signal.aborted ||
      !this.netlifyProcess ||
      this.state === 'EXITED' ||
      this.state === 'CLOSED' ||
      this.state === 'FAILED' ||
      this.state === 'STOPPING';

    const probe = async (port: number): Promise<boolean> => {
      try {
        return await this.tcpProbe(port, signal);
      } catch {
        return false;
      }
    };

    // Stage 1: Vite/framework readiness on port 3000. This is not proxy readiness.
    let frameworkReadyAtMs: number | null = null;
    const frameworkDeadline = launchedAtMs + this.frameworkReadyTimeoutMs;
    while (Date.now() < frameworkDeadline) {
      if (stopped()) {
        throw new Error('Netlify Dev process terminated during readiness polling.');
      }
      if (await probe(this.frameworkPort)) {
        frameworkReadyAtMs = Date.now();
        this.startupTimings.frameworkReadyAt = new Date(frameworkReadyAtMs).toISOString();
        break;
      }
      if (stopped()) {
        throw new Error('Netlify Dev process terminated during readiness polling.');
      }
      await this.waitForPollInterval(signal);
    }

    if (frameworkReadyAtMs === null) {
      throw new Error(`Timed out waiting for Vite/framework readiness on port ${this.frameworkPort}.`);
    }

    // Stage 2: Netlify proxy readiness on port 8888, bounded from framework readiness.
    const proxyDeadline = frameworkReadyAtMs + this.readinessTimeoutMs;
    while (Date.now() < proxyDeadline) {
      if (stopped()) {
        throw new Error('Netlify Dev process terminated during readiness polling.');
      }
      if (await probe(this.port)) {
        const proxyReadyAtMs = Date.now();
        this.startupTimings.proxyReadyAt = new Date(proxyReadyAtMs).toISOString();
        this.startupTimings.frameworkToProxyMs = proxyReadyAtMs - frameworkReadyAtMs;
        return;
      }
      if (stopped()) {
        throw new Error('Netlify Dev process terminated during readiness polling.');
      }
      await this.waitForPollInterval(signal);
    }

    throw new Error(
      `Timed out waiting for Netlify proxy readiness on port ${this.port} after Vite readiness.`
    );
  }

  private waitForPollInterval(signal: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve();
        return;
      }

      let timer: NodeJS.Timeout | undefined;
      const cleanup = (): void => {
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = (): void => {
        if (timer) clearTimeout(timer);
        cleanup();
        resolve();
      };
      timer = setTimeout(() => {
        cleanup();
        resolve();
      }, this.pollIntervalMs);
      timer.unref?.();
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Returns the current bounded, sanitized Functions-readiness gate diagnostic.
   */
  public getFunctionsReadinessDiagnostic(): FunctionsReadinessDiagnostic {
    const state = this.functionsReadiness;
    if (!state) return emptyFunctionsReadinessDiagnostic();

    return {
      status: state.status,
      observationStartedAt:
        state.observationStartedAtMs === null
          ? null
          : new Date(state.observationStartedAtMs).toISOString(),
      completedAt: state.completedAtMs === null ? null : new Date(state.completedAtMs).toISOString(),
      markerObserved: state.markerObserved,
      markerSource: state.markerSource,
      markerText: state.markerText,
      failureReason: state.failureReason,
      timedOut: state.failureReason === 'timeout',
      observedChunks: state.observedChunks,
    };
  }

  /**
   * Waits for the verified Netlify Functions-ready marker after proxy TCP readiness.
   * Fail-closed: no HTTP probe is issued and no task endpoint is contacted here.
   */
  public async waitForFunctionsReadiness(
    options: FunctionsReadinessGateOptions = {}
  ): Promise<FunctionsReadinessResult> {
    const nowImpl = options.nowImpl ?? (() => Date.now());
    const setTimeoutImpl =
      options.setTimeoutImpl ?? ((callback: () => void, ms: number) => setTimeout(callback, ms));
    const clearTimeoutImpl =
      options.clearTimeoutImpl ?? ((handle: FunctionsReadinessTimerHandle) => {
        clearTimeout(handle as NodeJS.Timeout);
      });
    const configuredTimeout = options.timeoutMs ?? this.functionsReadinessTimeoutMs;
    const timeoutMs = Number.isFinite(configuredTimeout) ? Math.max(0, configuredTimeout) : 0;

    let state = this.functionsReadiness;
    if (!state) {
      state = {
        status: 'not_started',
        observationStartedAtMs: null,
        completedAtMs: null,
        markerObserved: false,
        markerSource: null,
        markerText: null,
        failureReason: null,
        observedChunks: 0,
        buffers: { stdout: '', stderr: '' },
        waiters: [],
        timeoutMs,
        timer: null,
        nowImpl,
        setTimeoutImpl,
        clearTimeoutImpl,
      };
      this.functionsReadiness = state;
    }

    if (state.status === 'succeeded' || state.status === 'failed') {
      return this.buildFunctionsReadinessResult();
    }

    if (state.status === 'waiting') {
      return new Promise<FunctionsReadinessResult>((resolve) => {
        state!.waiters.push(() => resolve(this.buildFunctionsReadinessResult()));
      });
    }

    state.status = 'waiting';
    state.observationStartedAtMs = nowImpl();
    state.completedAtMs = null;
    state.markerObserved = false;
    state.markerSource = null;
    state.markerText = null;
    state.failureReason = null;
    state.observedChunks = 0;
    state.buffers.stdout = appendAndTruncateBytes(
      '',
      stripAnsiSequences(this.getDiagnosticSnapshot().stdout),
      MAX_GATE_BUFFER_BYTES
    );
    state.buffers.stderr = appendAndTruncateBytes(
      '',
      stripAnsiSequences(this.getDiagnosticSnapshot().stderr),
      MAX_GATE_BUFFER_BYTES
    );
    state.timeoutMs = timeoutMs;
    state.nowImpl = nowImpl;
    state.setTimeoutImpl = setTimeoutImpl;
    state.clearTimeoutImpl = clearTimeoutImpl;

    const processUnusable =
      !this.netlifyProcess ||
      this.state === 'FAILED' ||
      this.state === 'EXITED' ||
      this.state === 'CLOSED' ||
      this.state === 'STOPPING';
    if (processUnusable) {
      this.failFunctionsReadinessGate('process_unusable');
      return this.buildFunctionsReadinessResult();
    }

    const preBufferedMatch = FUNCTIONS_READY_MARKER_PATTERN.exec(state.buffers.stdout);
    if (preBufferedMatch) {
      state.markerObserved = true;
      state.markerSource = 'stdout';
      state.markerText = safeDiagnosticText(preBufferedMatch[0], 200);
      this.settleFunctionsReadinessGate('succeeded', null);
      return this.buildFunctionsReadinessResult();
    }

    state.timer = state.setTimeoutImpl(() => {
      this.failFunctionsReadinessGate('timeout');
    }, state.timeoutMs);
    (state.timer as { unref?: () => void } | null)?.unref?.();

    return new Promise<FunctionsReadinessResult>((resolve) => {
      state!.waiters.push(() => resolve(this.buildFunctionsReadinessResult()));
    });
  }

  private buildFunctionsReadinessResult(): FunctionsReadinessResult {
    const diagnostics = this.getFunctionsReadinessDiagnostic();
    return {
      success: diagnostics.status === 'succeeded',
      diagnostics,
      failureReason: diagnostics.failureReason ?? undefined,
    };
  }

  private observeFunctionsReadinessChunk(source: 'stdout' | 'stderr', chunk: Buffer | string): void {
    const state = this.functionsReadiness;
    if (!state || state.status !== 'waiting') return;

    state.observedChunks += 1;
    const normalized = stripAnsiSequences(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
    state.buffers[source] = appendAndTruncateBytes(
      state.buffers[source],
      normalized,
      MAX_GATE_BUFFER_BYTES
    );

    // Verified Netlify CLI evidence: the marker is written by log(), which uses stdout only.
    if (source !== 'stdout') return;

    const match = FUNCTIONS_READY_MARKER_PATTERN.exec(state.buffers.stdout);
    if (!match) return;

    state.markerObserved = true;
    state.markerSource = 'stdout';
    state.markerText = safeDiagnosticText(match[0], 200);
    this.settleFunctionsReadinessGate('succeeded', null);
  }

  private failFunctionsReadinessGate(reason: FunctionsReadinessFailureReason): void {
    this.settleFunctionsReadinessGate('failed', reason);
  }

  private settleFunctionsReadinessGate(
    status: 'succeeded' | 'failed',
    reason: FunctionsReadinessFailureReason | null
  ): void {
    const state = this.functionsReadiness;
    if (!state || state.status !== 'waiting') return;

    state.status = status;
    state.failureReason = reason;
    state.completedAtMs = state.nowImpl();
    if (state.timer !== null) {
      state.clearTimeoutImpl(state.timer);
      state.timer = null;
    }

    const waiters = state.waiters.splice(0);
    for (const waiter of waiters) {
      try {
        waiter();
      } catch {
        // A waiter must never prevent other waiters from settling.
      }
    }
  }

  /**
   * Safely terminates Netlify Dev and its descendants across operating systems.
   * Repeated calls share one cleanup operation.
   */
  public stop(): Promise<void> {
    if (this.stopPromise) return this.stopPromise;
    this.readinessAbort?.abort();
    this.failFunctionsReadinessGate('process_unusable');

    if (!this.netlifyProcess) {
      const clearManaged = this.cleanupManagedListeners;
      this.cleanupManagedListeners = null;
      clearManaged?.();
      if (this.state !== 'FAILED') this.state = 'CLOSED';
      return Promise.resolve();
    }

    const proc = this.netlifyProcess;
    if (this.state !== 'FAILED') this.state = 'STOPPING';

    this.stopPromise = new Promise<void>((resolve) => {
      const stopListeners: ListenerRegistration[] = [];
      let settled = false;
      let fallbackTimer: NodeJS.Timeout | null = null;
      this.shutdownFallbackUsed = false;

      const listen = (
        emitter: ListenerRegistration['emitter'],
        event: string,
        listener: (...args: any[]) => void
      ): void => {
        emitter.on(event, listener);
        stopListeners.push({ emitter, event, listener });
      };

      const cleanup = (): void => {
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
        const clearManaged = this.cleanupManagedListeners;
        this.cleanupManagedListeners = null;
        clearManaged?.();
        for (const registration of stopListeners.splice(0)) {
          registration.emitter.removeListener(registration.event, registration.listener);
        }
      };

      const finish = (): void => {
        if (settled) return;
        settled = true;
        cleanup();
        if (this.state !== 'FAILED') this.state = 'CLOSED';
        this.netlifyProcess = null;
        resolve();
      };

      const sendSignal = (signal: NodeJS.Signals): void => {
        if (this.platform === 'win32') {
          if (!proc.pid) return;
          try {
            this.terminationSpawnFn('taskkill', ['/pid', String(proc.pid), '/f', '/t']);
          } catch {
            // taskkill failures are handled by the bounded fallback.
          }
          return;
        }

        if (!proc.pid || proc.pid <= 1) {
          try {
            proc.kill(signal);
          } catch {
            // Already terminated; fallback will settle.
          }
          return;
        }

        try {
          this.processGroupKill(proc.pid, signal);
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code;
          // ESRCH means the group is already gone. EPERM still allows the bounded fallback.
          if (code !== 'ESRCH') {
            try {
              proc.kill(signal);
            } catch {
              // Ignore; fallback will settle.
            }
          }
        }
      };

      listen(proc, 'exit', () => {
        // 'exit' alone is not proof that stdio has closed; wait for 'close' or fallback.
        if (this.state !== 'FAILED') this.state = 'STOPPING';
      });
      listen(proc, 'close', () => {
        finish();
      });

      sendSignal('SIGTERM');

      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        this.shutdownFallbackUsed = true;
        sendSignal('SIGKILL');
        finish();
      }, this.shutdownTimeoutMs);
      fallbackTimer.unref?.();
    });

    return this.stopPromise;
  }
}

/**
 * Request-gating seam: the request callback is invoked only after the gate succeeds.
 */
export async function executeAfterFunctionsReadiness<T>(
  gateImpl: () => Promise<FunctionsReadinessResult>,
  requestImpl: () => Promise<T>
): Promise<GatedExecutionResult<T>> {
  const readiness = await gateImpl();
  if (!readiness.success) {
    throw new FunctionsReadinessError(readiness);
  }

  const requestResult = await requestImpl();
  return { readiness, requestResult, requestExecuted: true };
}

export interface TaskCreationTestResult {
  success: boolean;
  status?: number;
  response?: TaskCreationResponse;
  taskId?: string;
  error?: string;
  errorDetails?: SanitizedErrorDetails;
  orphanCandidate?: boolean;
}

/**
 * Handles task creation request execution, response parsing, and safe orphan-candidate detection
 * if task registration fails after server creation.
 */
export async function executeTaskCreationTest(
  apiUrl: string,
  idToken: string,
  requestPayload: Record<string, unknown>,
  registry: TestResourceRegistry,
  options: {
    idempotencyKey?: string;
    timeoutMs?: number;
    fetchImpl?: FetchImpl;
    signal?: AbortSignal;
  } = {}
): Promise<TaskCreationTestResult> {
  const fetchImpl: FetchImpl = options.fetchImpl ?? globalThis.fetch;
  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? 30_000;
  const idempotencyKey = options.idempotencyKey ?? randomUUID();

  let response: Response;
  try {
    const request = fetchImpl(apiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(requestPayload),
      signal: controller.signal,
    });
    let timeout: NodeJS.Timeout | undefined;
    let abortListener: (() => void) | undefined;
    try {
      const races: Promise<Response>[] = [
        request,
        new Promise<never>((_, reject) => {
          timeout = setTimeout(() => {
            controller.abort();
            reject(Object.assign(
              new Error(`Task creation request exceeded ${timeoutMs} ms deadline.`),
              { code: 'TUMA_REQUEST_TIMEOUT' }
            ));
          }, timeoutMs);
          timeout.unref?.();
        }),
      ];
      if (options.signal) {
        let rejectInterrupted!: (reason: Error) => void;
        abortListener = () => {
          controller.abort();
          rejectInterrupted(Object.assign(
            new Error('Integration run interrupted.'),
            { code: 'TUMA_REQUEST_INTERRUPTED' }
          ));
        };
        const interrupted = new Promise<never>((_, reject) => {
          rejectInterrupted = reject;
        });
        if (options.signal.aborted) abortListener();
        else options.signal.addEventListener('abort', abortListener, { once: true });
        races.push(interrupted);
      }
      response = await Promise.race(races);
    } finally {
      if (timeout) clearTimeout(timeout);
      if (abortListener) options.signal?.removeEventListener('abort', abortListener);
    }
  } catch (err) {
    let details: SanitizedErrorDetails;
    try {
      details = sanitizeErrorDetails(err);
    } catch (captureError) {
      details = {
        kind: 'error',
        name: 'DiagnosticCaptureError',
        message: safeDiagnosticText(captureError, MAX_ERROR_TEXT_BYTES),
      };
    }
    return {
      success: false,
      error: `Network error during task creation: ${details.message}`,
      errorDetails: details,
      orphanCandidate: false,
    };
  }

  let data: TaskCreationResponse;
  try {
    data = (await response.json()) as TaskCreationResponse;
  } catch {
    return {
      success: false,
      status: response.status,
      error: `Failed to parse JSON response (status ${response.status}).`,
      orphanCandidate: false,
    };
  }

  const taskId = data.task?.id || data.id;
  const isReplayed = data.replayed === true || data.task?.replayed === true;

  if (!taskId) {
    return {
      success: false,
      status: response.status,
      response: data,
      taskId,
      error: redactSensitiveData(
        data.message || data.error || `Task creation failed with status ${response.status}.`
      ),
      orphanCandidate: false,
    };
  }

  // Attempt to register task and handover secret in the registry.
  // Skip registration for replayed responses (idempotency replays return same task).
  if (!isReplayed) {
    try {
      registry.registerTask(taskId, requestPayload.customerId as string);
      registry.registerHandoverSecret(taskId);
    } catch (regErr) {
      // Server created task successfully, but registry registration failed (orphan candidate).
      return {
        success: false,
        status: response.status,
        response: data,
        taskId,
        error: redactSensitiveData(
          `Task created on server (${taskId}), but test registry registration failed: ${(regErr as Error).message}`
        ),
        orphanCandidate: true,
      };
    }
  }

  return {
    success: true,
    status: response.status,
    response: data,
    taskId,
    orphanCandidate: false,
  };
}
