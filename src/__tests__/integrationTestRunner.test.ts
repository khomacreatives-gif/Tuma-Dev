import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { EventEmitter } from 'node:events';
import {
  FunctionsReadinessError,
  IntegrationFailureError,
  NetlifyDevOrchestrator,
  executeAfterFunctionsReadiness,
  executeTaskCreationTest,
  appendAndTruncateBytes,
  formatErrorDetailsForLog,
  persistIntegrationFailureDiagnostics,
  redactSensitiveData,
  sanitizeErrorDetails,
  serializeFailureDiagnostics,
  validateIntegrationRunnerEnvironment,
  type FailureDiagnosticPayload,
  type FunctionsReadinessDiagnostic,
  type FunctionsReadinessFailureReason,
  type FunctionsReadinessResult,
} from '../utils/integrationTestRunner';
import { generateTestNamespace, TestResourceRegistry } from '../utils/integrationTestHarness';

function createMockChildProcess() {
  const proc = new EventEmitter() as any;
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  proc.pid = 12345;
  proc.killed = false;
  proc.kill = vi.fn().mockImplementation((signal?: NodeJS.Signals) => {
    proc.killed = true;
    proc.emit('exit', 0, signal ?? 'SIGTERM');
    proc.stdout.emit('close');
    proc.stderr.emit('close');
    proc.emit('close', 0, signal ?? 'SIGTERM');
    return true;
  });
  return proc;
}

function createReadyTcpProbe(delayMs = 200) {
  return vi.fn(
    async (_port: number) =>
      new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(true), delayMs);
        timer.unref?.();
      })
  );
}

function createOrchestrator(mockProc: any, overrides: Record<string, any> = {}) {
  const fetchMock = overrides.fetchImpl ?? vi.fn();
  const tcpProbeImpl = overrides.tcpProbeImpl ?? createReadyTcpProbe();
  const processGroupKillImpl =
    overrides.processGroupKillImpl ??
    vi.fn((_pid: number, signal: NodeJS.Signals) => {
      mockProc.kill(signal);
    });

  const orchestrator = new NetlifyDevOrchestrator({
    frameworkPort: 3000,
    frameworkReadyTimeoutMs: 1000,
    readinessTimeoutMs: 1000,
    pollIntervalMs: 10,
    lifecycleFallbackMs: 50,
    shutdownTimeoutMs: 30,
    // Deterministic POSIX mode prevents any real Windows taskkill spawn during tests.
    platform: 'linux',
    spawnImpl: () => mockProc,
    processGroupKillImpl,
    ...overrides,
    tcpProbeImpl,
    fetchImpl: fetchMock as any,
  });

  return { orchestrator, fetchMock, tcpProbeImpl, processGroupKillImpl };
}

async function expectStartFailure(startPromise: Promise<void>, expected: string | RegExp) {
  try {
    await startPromise;
    expect.fail('Expected start() to reject');
  } catch (err: any) {
    expect(err.message).toMatch(expected);
    return err.message as string;
  }
}

function makeFailurePayload(overrides: Partial<FailureDiagnosticPayload> = {}): FailureDiagnosticPayload {
  return {
    failureTimestamp: '2026-11-25T12:00:00.000Z',
    stage: 'task_creation_request',
    errorDetails: sanitizeErrorDetails(
      Object.assign(new Error('fetch failed password=persist-leak'), { code: 'UND_ERR_SOCKET' })
    ),
    netlify: {
      capturedAt: '2026-11-25T12:00:01.000Z',
      state: 'EXITED',
      stdout: 'late stdout password=out-leak',
      stderr: 'late stderr token=err-leak',
      processEvents: [],
      latestProcessFailure: null,
      captureIssue: null,
      startupTimings: {},
      functionsReadiness: {
        status: 'failed',
        observationStartedAt: '2026-11-25T12:00:00.100Z',
        completedAt: '2026-11-25T12:00:01.100Z',
        markerObserved: false,
        markerSource: null,
        markerText: null,
        failureReason: 'timeout',
        timedOut: true,
        observedChunks: 3,
      },
    },
    cleanup: {
      outcome: 'failed',
      completedAt: '2026-11-25T12:00:02.000Z',
      errors: ['cleanup_plan:token=cleanup-leak'],
    },
    request: {
      method: 'POST',
      url: 'http://127.0.0.1:8888/api/tasks-create',
    },
    ...overrides,
  };
}

const FUNCTIONS_READY_MARKER_TEXT = 'Functions server is listening on 60039';

function createManualClock(startMs = 1_800_000_000_000) {
  let nowMs = startMs;
  let nextId = 1;
  const timers = new Map<number, { at: number; callback: () => void; cancelled: boolean }>();

  return {
    now: (): number => nowMs,
    setTimeout: (callback: () => void, ms: number): number => {
      const id = nextId++;
      timers.set(id, { at: nowMs + ms, callback, cancelled: false });
      return id;
    },
    clearTimeout: (handle: unknown): void => {
      const timer = timers.get(handle as number);
      if (timer) timer.cancelled = true;
    },
    advance: (ms: number): void => {
      const target = nowMs + ms;
      while (true) {
        const due = Array.from(timers.entries())
          .filter(([, timer]) => !timer.cancelled && timer.at <= target)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        nowMs = due[1].at;
        due[1].callback();
      }
      nowMs = target;
    },
    pendingCount: (): number =>
      Array.from(timers.values()).filter((timer) => !timer.cancelled).length,
  };
}

function makeReadinessDiagnostic(
  overrides: Partial<FunctionsReadinessDiagnostic> = {}
): FunctionsReadinessDiagnostic {
  return {
    status: 'failed',
    observationStartedAt: '2026-11-25T12:00:00.000Z',
    completedAt: '2026-11-25T12:00:01.000Z',
    markerObserved: false,
    markerSource: null,
    markerText: null,
    failureReason: 'timeout',
    timedOut: true,
    observedChunks: 0,
    ...overrides,
  };
}

function makeReadinessResult(
  overrides: Partial<FunctionsReadinessResult> = {}
): FunctionsReadinessResult {
  return {
    success: false,
    diagnostics: makeReadinessDiagnostic(),
    failureReason: 'timeout',
    ...overrides,
  };
}

function gateOptions(clock: ReturnType<typeof createManualClock>) {
  return {
    timeoutMs: 1000,
    nowImpl: clock.now,
    setTimeoutImpl: clock.setTimeout,
    clearTimeoutImpl: clock.clearTimeout,
  };
}

describe('TUMA Controlled Integration Test Runner & Orchestrator', () => {
  let origEnv: NodeJS.ProcessEnv;

  beforeEach(() => {
    origEnv = { ...process.env };
    process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';
    process.env.GCLOUD_PROJECT = 'demo-tumaapp';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
    delete process.env.GOOGLE_CLOUD_PROJECT;
    delete process.env.GCP_PROJECT;
    delete process.env.FIREBASE_CONFIG;
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
  });

  afterEach(() => {
    process.env = origEnv;
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('NetlifyDevOrchestrator preflight fails when integration test mode is disabled', () => {
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;

    const orchestrator = new NetlifyDevOrchestrator();
    expect(() => orchestrator.preflight()).toThrow();
  });

  it('NetlifyDevOrchestrator preflight accepts valid emulator configuration', () => {
    const orchestrator = new NetlifyDevOrchestrator();
    expect(() => orchestrator.preflight()).not.toThrow();
  });

  it('runner environment guard requires caller-supplied integration test mode', () => {
    delete process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE;
    expect(() => validateIntegrationRunnerEnvironment()).toThrow(/must be supplied explicitly by the caller/);
  });

  it('runner environment guard rejects non-loopback Auth emulator hosts', () => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9098';
    expect(() => validateIntegrationRunnerEnvironment()).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);
  });

  it('runner environment guard rejects service-account credentials', () => {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = '/tmp/production.json';
    expect(() => validateIntegrationRunnerEnvironment()).toThrow(/GOOGLE_APPLICATION_CREDENTIALS is prohibited/);
  });

  it('runner environment guard accepts strict caller-supplied loopback configuration', () => {
    expect(() => validateIntegrationRunnerEnvironment()).not.toThrow();
  });

  it('executeTaskCreationTest successfully registers task and handover secret when API succeeds', async () => {
    const ns = generateTestNamespace('exec1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;
    registry.registerAuthUser(uid);
    registry.registerCustomerProfile(uid);

    const taskId = 'TUMA-LL-1234-ABCD';
    const mockResponse = {
      ok: true,
      status: 201,
      json: async () => ({
        success: true,
        task: { id: taskId, customerId: uid },
      }),
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse);
    vi.stubGlobal('fetch', fetchMock);

    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: uid, cityHub: 'Lilongwe' },
      registry
    );

    expect(result.success).toBe(true);
    expect(result.taskId).toBe(taskId);
    expect(result.orphanCandidate).toBe(false);
    expect(registry.getSize()).toBe(4); // auth_user + customer_profile + task + handover_secret
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('executeTaskCreationTest flags orphanCandidate = true if server creates task but registry registration fails', async () => {
    const ns = generateTestNamespace('orph1');
    const registry = new TestResourceRegistry(ns);
    const uid = `${ns}-auth-cust1`;

    const taskId = 'TUMA-LL-9999-ABCD';
    const mockResponse = {
      ok: true,
      status: 201,
      json: async () => ({
        success: true,
        task: { id: taskId, customerId: uid },
      }),
    };

    const fetchMock = vi.fn().mockResolvedValue(mockResponse);
    vi.stubGlobal('fetch', fetchMock);

    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: uid, cityHub: 'Lilongwe' },
      registry
    );

    expect(result.success).toBe(false);
    expect(result.taskId).toBe(taskId);
    expect(result.orphanCandidate).toBe(true);
    expect(result.error).toContain('test registry registration failed');
  });

  it('captures stdout output in startup failure details (Scenario 1)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.stdout.emit('data', Buffer.from('Server building...'));
    mockProc.emit('exit', 1, null);
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    await expectStartFailure(startPromise, /\[stdout\]\nServer building\.\.\./);
    await orchestrator.stop();
  });

  it('captures stderr output in startup failure details (Scenario 2)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.stderr.emit('data', 'Port 8888 in use');
    mockProc.emit('exit', 1, null);
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    await expectStartFailure(startPromise, /\[stderr\]\nPort 8888 in use/);
    await orchestrator.stop();
  });

  it('captures stdout and stderr independently (Scenario 3)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.stdout.emit('data', 'Netlify CLI v17.0.0');
    mockProc.stderr.emit('data', 'Error: Port 8888 already bound');
    mockProc.emit('exit', 1, null);
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    const message = await expectStartFailure(startPromise, /exited prematurely/);
    expect(message).toContain('[stdout]\nNetlify CLI v17.0.0');
    expect(message).toContain('[stderr]\nError: Port 8888 already bound');
    await orchestrator.stop();
  });

  it('returns explicit no-output diagnostic when neither stream produces data (Scenario 4)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    const message = await expectStartFailure(startPromise, /exited prematurely/);
    expect(message).toContain('(no stdout captured)');
    expect(message).toContain('(no stderr captured)');
    await orchestrator.stop();
  });

  it('includes captured stdout and stderr in readiness timeout failures with redaction', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc, {
      frameworkReadyTimeoutMs: 150,
      readinessTimeoutMs: 150,
      pollIntervalMs: 10,
      tcpProbeImpl: vi.fn(async (port: number) => port === 3000),
    });

    const startPromise = orchestrator.start();
    mockProc.stdout.emit(
      'data',
      Buffer.from('Netlify Dev waiting on Vite; password=spawn-leak Authorization: Bearer token-leak\n')
    );
    mockProc.stderr.emit('data', 'api_key=secret-leak securityPin=1234\n');

    let message: string;
    try {
      message = await expectStartFailure(
        startPromise,
        /Timed out waiting for Netlify proxy readiness on port 8888 after Vite readiness/
      );
    } finally {
      await orchestrator.stop();
    }

    expect(message).toContain('[stdout]');
    expect(message).toContain('Netlify Dev waiting on Vite');
    expect(message).toContain('[stderr]');
    expect(message).toContain('api_key=');
    expect(message).toContain('[REDACTED_PASSWORD]');
    expect(message).toContain('[REDACTED_TOKEN]');
    expect(message).not.toContain('spawn-leak');
    expect(message).not.toContain('token-leak');
    expect(message).not.toContain('secret-leak');
    expect(message).not.toContain('1234');
  });

  it('enforces 10KB byte buffer limit per stream (Scenario 5 & 6)', () => {
    const hugeChunk = 'A'.repeat(12000);
    const truncated = appendAndTruncateBytes('', hugeChunk, 10000);
    expect(Buffer.byteLength(truncated, 'utf-8')).toBe(10000);
  });

  it('safely handles multi-byte UTF-8 character boundaries during truncation (Scenario 7)', () => {
    const emojiStr = '🚀'.repeat(3000); // 12000 bytes
    const truncated = appendAndTruncateBytes('', emojiStr, 10000);
    expect(() => Buffer.from(truncated, 'utf-8')).not.toThrow();
    expect(Buffer.byteLength(truncated, 'utf-8')).toBeLessThanOrEqual(10000);
  });

  it('redacts spawn exceptions and settles synchronously (Scenario 8)', async () => {
    const orchestrator = new NetlifyDevOrchestrator({
      readinessTimeoutMs: 200,
      pollIntervalMs: 10,
      spawnImpl: () => {
        throw new Error('ENOENT command not found password=spawn-leak');
      },
      fetchImpl: vi.fn().mockRejectedValue(new Error('unused')) as any,
    });

    const message = await expectStartFailure(orchestrator.start(), /Synchronous spawn exception: ENOENT/);
    expect(message).not.toContain('spawn-leak');
    expect(message).toContain('[REDACTED_PASSWORD]');
    expect(orchestrator.getState()).toBe('FAILED');
  });

  it('handles process error events without leaking secrets (Scenario 16)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.emit('error', new Error('spawn failed token=error-leak'));

    const message = await expectStartFailure(startPromise, /Failed to spawn Netlify Dev process/);
    expect(message).not.toContain('error-leak');
    expect(message).toContain('[REDACTED_TOKEN]');
    expect(orchestrator.getState()).toBe('FAILED');
    await orchestrator.stop();
  });

  it('premature exit includes exit code and signal (Scenario 9)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 137, 'SIGKILL');
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    await expectStartFailure(startPromise, /code 137 \(signal SIGKILL\)/);
    await orchestrator.stop();
  });

  it('handles exit followed by close without duplicate rejection (Scenario 10)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);
    mockProc.emit('close', 1, null);

    await expectStartFailure(startPromise, /Netlify Dev process exited prematurely/);
    await expect(orchestrator.stop()).resolves.toBeUndefined();
  });

  it('includes output delivered between exit and close events (Scenario 11)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc, {
      tcpProbeImpl: createReadyTcpProbe(),
      lifecycleFallbackMs: 100,
    });

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    mockProc.stderr.emit('data', 'Late panic message');
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    const message = await expectStartFailure(startPromise, /Late panic message/);
    expect(message).not.toContain('diagnostic fallback');
    expect(orchestrator.didStartupLifecycleUseFallback()).toBe(false);
    await orchestrator.stop();
  });

  it('finalizes only after both stream close events are observed', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);
    await new Promise((resolve) => setImmediate(resolve));

    expect(orchestrator.getState()).toBe('EXITED');
    mockProc.stdout.emit('close');
    expect(orchestrator.getState()).toBe('EXITED');
    mockProc.stderr.emit('close');

    await expectStartFailure(startPromise, /exited prematurely/);
    await orchestrator.stop();
  });

  it('uses a bounded, visible fallback when stream close events never arrive', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc, {
      tcpProbeImpl: createReadyTcpProbe(),
      lifecycleFallbackMs: 20,
    });

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);

    const message = await expectStartFailure(startPromise, /diagnostic fallback/);
    expect(message).toContain('20ms');
    expect(orchestrator.didStartupLifecycleUseFallback()).toBe(true);
    await orchestrator.stop();
  });

  it('readiness polling halts promptly after actual process termination (Scenario 12)', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc, {
      readinessTimeoutMs: 5000,
      pollIntervalMs: 10,
    });

    const startPromise = orchestrator.start();
    mockProc.emit('exit', 1, null);

    await expectStartFailure(startPromise, /terminated during readiness polling|exited prematurely/);
    expect(['EXITED', 'CLOSED', 'FAILED']).toContain(orchestrator.getState());
    await orchestrator.stop();
  });

  it('childProcess.killed alone does not determine process state transitions (Scenario 13)', async () => {
    const mockProc = createMockChildProcess();
    mockProc.killed = true;
    const killGroup = vi.fn((_pid: number, signal: NodeJS.Signals) => {
      mockProc.kill(signal);
    });
    const { orchestrator } = createOrchestrator(mockProc, {
      tcpProbeImpl: createReadyTcpProbe(),
      processGroupKillImpl: killGroup,
    });

    const startPromise = orchestrator.start();
    expect(orchestrator.getState()).toBe('SPAWNED');
    mockProc.emit('exit', 1, null);
    await expectStartFailure(startPromise, /exited prematurely/);

    // A stale `killed` flag must not suppress an actual termination attempt.
    await orchestrator.stop();
    expect(killGroup).toHaveBeenCalledWith(12345, 'SIGTERM');
  });

  it('successful startup remains successful (Scenario 14)', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    const { orchestrator } = createOrchestrator(mockProc, { fetchImpl: fetchMock });

    await expect(orchestrator.start()).resolves.toBeUndefined();
    expect(orchestrator.getState()).toBe('RUNNING');
    await orchestrator.stop();
  });

  it('normal shutdown remains successful and exposes STOPPING (Scenario 15)', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    const processGroupKillImpl = vi.fn();
    const { orchestrator } = createOrchestrator(mockProc, {
      fetchImpl: fetchMock,
      processGroupKillImpl,
      shutdownTimeoutMs: 100,
    });

    await orchestrator.start();
    const stopPromise = orchestrator.stop();
    expect(orchestrator.getState()).toBe('STOPPING');
    expect(processGroupKillImpl).toHaveBeenCalledWith(12345, 'SIGTERM');
    mockProc.emit('close', 0, 'SIGTERM');
    await stopPromise;
    expect(orchestrator.getState()).toBe('CLOSED');
  });

  it('uses POSIX process-group termination arguments on non-Windows platforms', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    const processGroupKillImpl = vi.fn(() => {
      mockProc.emit('close', 0, 'SIGTERM');
    });
    const taskkillImpl = vi.fn().mockReturnValue({} as any);
    const { orchestrator } = createOrchestrator(mockProc, {
      platform: 'linux',
      fetchImpl: fetchMock,
      processGroupKillImpl,
      terminationSpawnImpl: taskkillImpl,
    });

    await orchestrator.start();
    await orchestrator.stop();

    expect(processGroupKillImpl).toHaveBeenCalledWith(12345, 'SIGTERM');
    expect(taskkillImpl).not.toHaveBeenCalled();
  });

  it('uses taskkill /pid /f /t on Windows platforms', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    const taskkillImpl = vi.fn().mockImplementation(() => {
      mockProc.emit('close', 0, null);
      return {} as any;
    });
    const processGroupKillImpl = vi.fn();
    const { orchestrator } = createOrchestrator(mockProc, {
      platform: 'win32',
      fetchImpl: fetchMock,
      terminationSpawnImpl: taskkillImpl,
      processGroupKillImpl,
    });

    await orchestrator.start();
    await orchestrator.stop();

    expect(taskkillImpl).toHaveBeenCalledWith('taskkill', ['/pid', '12345', '/f', '/t']);
    expect(processGroupKillImpl).not.toHaveBeenCalled();
  });

  it('repeated stop calls share one shutdown promise', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    const { orchestrator } = createOrchestrator(mockProc, { fetchImpl: fetchMock });

    await orchestrator.start();
    const first = orchestrator.stop();
    const second = orchestrator.stop();
    expect(second).toBe(first);
    await first;
  });

  it('redacts secrets returned in API error messages', async () => {
    const ns = generateTestNamespace('apierr');
    const registry = new TestResourceRegistry(ns);
    const fetchMock = vi.fn().mockResolvedValue({
      status: 400,
      json: async () => ({
        success: false,
        message: 'invalid password=api-leak handoverPin: 4321',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: `${ns}-auth-cust1`, cityHub: 'Lilongwe' },
      registry
    );

    expect(result.success).toBe(false);
    expect(result.error).not.toContain('api-leak');
    expect(result.error).not.toContain('4321');
    expect(result.error).toContain('[REDACTED_PASSWORD]');
    expect(result.error).toContain('[REDACTED_PIN]');
  });

  it('redacts tokens, passwords, PINs and private keys in diagnostic output', () => {
    const rawOutput =
      'Bearer eyJhbGci.secret.token password: "mySecretPassword123" securityPin: "1234" -----BEGIN PRIVATE KEY-----\nMIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQC...\n-----END PRIVATE KEY-----';
    const redacted = redactSensitiveData(rawOutput);

    expect(redacted).not.toContain('eyJhbGci.secret.token');
    expect(redacted).not.toContain('mySecretPassword123');
    expect(redacted).not.toContain('1234');
    expect(redacted).toContain('[REDACTED_TOKEN]');
    expect(redacted).toContain('[REDACTED_PASSWORD]');
    expect(redacted).toContain('[REDACTED_PIN]');
    expect(redacted).toContain('[REDACTED_PRIVATE_KEY]');
  });

  it('redacts unquoted, quoted and colon-separated credential forms', () => {
    const redacted = redactSensitiveData(
      'password=plainPass password: colonPass "password": "quotedPass" securityPin=9876 handoverPin: "4567" pin: 1111'
    );

    for (const secret of ['plainPass', 'colonPass', 'quotedPass', '9876', '4567', '1111']) {
      expect(redacted).not.toContain(secret);
    }
    expect(redacted).toContain('[REDACTED_PASSWORD]');
    expect(redacted.match(/\[REDACTED_PIN\]/g)).toHaveLength(3);
  });

  it('redacts raw JWTs and all supported private-key block headers', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.signature-value';
    const keys = [
      '-----BEGIN PRIVATE KEY-----\nPKCS8_DATA\n-----END PRIVATE KEY-----',
      '-----BEGIN RSA PRIVATE KEY-----\nRSA_DATA\n-----END RSA PRIVATE KEY-----',
      '-----BEGIN EC PRIVATE KEY-----\nEC_DATA\n-----END EC PRIVATE KEY-----',
      '-----BEGIN OPENSSH PRIVATE KEY-----\nSSH_DATA\n-----END OPENSSH PRIVATE KEY-----',
      '-----BEGIN ENCRYPTED PRIVATE KEY-----\nENC_DATA\n-----END ENCRYPTED PRIVATE KEY-----',
    ];

    const redacted = redactSensitiveData(`${jwt}\n${keys.join('\n')}`);
    expect(redacted).not.toContain(jwt);
    expect(redacted).toContain('[REDACTED_JWT]');
    for (const marker of ['PKCS8_DATA', 'RSA_DATA', 'EC_DATA', 'SSH_DATA', 'ENC_DATA']) {
      expect(redacted).not.toContain(marker);
    }
    expect(redacted.match(/\[REDACTED_PRIVATE_KEY\]/g)).toHaveLength(5);
  });

  it('redacts service-account style fields', () => {
    const redacted = redactSensitiveData(
      '{"client_email":"svc@example.test","private_key_id":"key-id-123","client_secret":"shh-secret","api_key":"api-leak"}'
    );

    for (const secret of ['svc@example.test', 'key-id-123', 'shh-secret', 'api-leak']) {
      expect(redacted).not.toContain(secret);
    }
    expect(redacted).toContain('[REDACTED_TOKEN]');
  });

  it('uses staged direct-TCP readiness and never probes the application endpoint', async () => {
    const mockProc = createMockChildProcess();
    const fetchMock = vi.fn();
    const tcpProbeImpl = vi.fn(async (port: number) => port === 3000 || port === 8888);
    const { orchestrator } = createOrchestrator(mockProc, {
      fetchImpl: fetchMock,
      tcpProbeImpl,
    });

    await expect(orchestrator.start()).resolves.toBeUndefined();

    const probedPorts = tcpProbeImpl.mock.calls.map((call) => call[0]);
    expect(probedPorts).toContain(3000);
    expect(probedPorts).toContain(8888);
    expect(fetchMock).not.toHaveBeenCalled();

    const timings = orchestrator.getStartupTimings();
    expect(timings.launchedAt).toBeDefined();
    expect(timings.frameworkReadyAt).toBeDefined();
    expect(timings.proxyReadyAt).toBeDefined();
    expect(typeof timings.frameworkToProxyMs).toBe('number');
    await orchestrator.stop();
  });

  it('does not report RUNNING after Vite readiness until proxy readiness succeeds', async () => {
    const mockProc = createMockChildProcess();
    const killGroup = vi.fn((_pid: number, signal: NodeJS.Signals) => {
      mockProc.kill(signal);
    });
    const { orchestrator } = createOrchestrator(mockProc, {
      frameworkReadyTimeoutMs: 200,
      readinessTimeoutMs: 120,
      tcpProbeImpl: vi.fn(async (port: number) => port === 3000),
      processGroupKillImpl: killGroup,
    });

    const startedAt = Date.now();
    await expectStartFailure(
      orchestrator.start(),
      /Timed out waiting for Netlify proxy readiness on port 8888 after Vite readiness/
    );
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(100);
    expect(orchestrator.getState()).toBe('FAILED');

    await orchestrator.stop();
    expect(killGroup).toHaveBeenCalledWith(12345, 'SIGTERM');
    expect(orchestrator.getStartupTimings().proxyReadyAt).toBeUndefined();
  });

  it('redacts secrets in the final startup diagnostic payload', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    const startPromise = orchestrator.start();
    mockProc.stderr.emit(
      'data',
      'boot failed password=final-leak securityPin=2468 Authorization: Bearer eyJhbGci.final.sig'
    );
    mockProc.emit('exit', 1, null);
    mockProc.stdout.emit('close');
    mockProc.stderr.emit('close');

    const message = await expectStartFailure(startPromise, /exited prematurely/);
    expect(message).toContain('[stderr]');
    expect(message).not.toContain('final-leak');
    expect(message).not.toContain('2468');
    expect(message).not.toContain('eyJhbGci.final.sig');
    expect(message).toContain('[REDACTED_PASSWORD]');
    expect(message).toContain('[REDACTED_PIN]');
    expect(message).toContain('[REDACTED_TOKEN]');
    await orchestrator.stop();
  });

  it('captures redacted stdout and stderr after readiness in diagnostic snapshots', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    await expect(orchestrator.start()).resolves.toBeUndefined();

    mockProc.stdout.emit('data', Buffer.from('late stdout ok password=out-leak\n'));
    mockProc.stderr.emit('data', 'late stderr ok token=err-leak\n');

    const snapshot = orchestrator.getDiagnosticSnapshot();
    expect(snapshot.state).toBe('RUNNING');
    expect(snapshot.stdout).toContain('late stdout ok');
    expect(snapshot.stdout).toContain('[REDACTED_PASSWORD]');
    expect(snapshot.stdout).not.toContain('out-leak');
    expect(snapshot.stderr).toContain('late stderr ok');
    expect(snapshot.stderr).toContain('[REDACTED_TOKEN]');
    expect(snapshot.stderr).not.toContain('err-leak');

    mockProc.stdout.emit('data', 'A'.repeat(12000));
    const boundedSnapshot = orchestrator.getDiagnosticSnapshot();
    expect(Buffer.byteLength(boundedSnapshot.stdout, 'utf-8')).toBeLessThanOrEqual(10000);
    expect(Buffer.byteLength(boundedSnapshot.stderr, 'utf-8')).toBeLessThanOrEqual(10000);

    await orchestrator.stop();
  });

  it('records a post-readiness process error without claiming the process is still running', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator, processGroupKillImpl } = createOrchestrator(mockProc);

    await expect(orchestrator.start()).resolves.toBeUndefined();
    expect(processGroupKillImpl).not.toHaveBeenCalled();

    const processError = Object.assign(new Error('post error token=error-leak'), { code: 'EPIPE' });
    mockProc.emit('error', processError);

    const snapshot = orchestrator.getDiagnosticSnapshot();
    expect(snapshot.state).toBe('FAILED');
    expect(snapshot.latestProcessFailure?.event).toBe('error');
    expect(snapshot.latestProcessFailure?.postReadiness).toBe(true);
    expect(snapshot.latestProcessFailure?.expected).toBe(false);
    expect(snapshot.latestProcessFailure?.errorDetails?.code).toBe('EPIPE');
    expect(snapshot.latestProcessFailure?.message).toContain('[REDACTED_TOKEN]');
    expect(snapshot.latestProcessFailure?.message).not.toContain('error-leak');
    expect(processGroupKillImpl).not.toHaveBeenCalled();

    await orchestrator.stop();
    expect(processGroupKillImpl).toHaveBeenCalledTimes(1);
  });

  it('records post-readiness exit and close events without duplicate state corruption', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator, processGroupKillImpl } = createOrchestrator(mockProc);

    await expect(orchestrator.start()).resolves.toBeUndefined();

    mockProc.emit('exit', 137, 'SIGKILL');
    expect(orchestrator.getState()).toBe('EXITED');

    mockProc.emit('close', 137, 'SIGKILL');
    mockProc.emit('close', 137, 'SIGKILL');

    const snapshot = orchestrator.getDiagnosticSnapshot();
    expect(snapshot.state).toBe('CLOSED');
    expect(snapshot.latestProcessFailure?.event).toBe('exit');
    expect(snapshot.latestProcessFailure?.code).toBe(137);
    expect(snapshot.latestProcessFailure?.signal).toBe('SIGKILL');
    expect(snapshot.latestProcessFailure?.postReadiness).toBe(true);
    expect(snapshot.processEvents.filter((event) => event.event === 'close')).toHaveLength(1);
    expect(processGroupKillImpl).not.toHaveBeenCalled();

    await orchestrator.stop();
    expect(processGroupKillImpl).toHaveBeenCalledTimes(1);
  });

  it('preserves nested fetch error structure, code, and redacted details', async () => {
    const ns = generateTestNamespace('fetchdiag');
    const registry = new TestResourceRegistry(ns);
    const cause = Object.assign(new Error('socket reset token=cause-leak'), {
      code: 'ECONNRESET',
      errno: 'ECONNRESET',
    });
    const fetchError = Object.assign(new Error('fetch failed password=fetch-leak'), {
      code: 'UND_ERR_SOCKET',
      cause,
    });
    const fetchMock = vi.fn().mockRejectedValue(fetchError);
    vi.stubGlobal('fetch', fetchMock);

    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: `${ns}-auth-cust1`, cityHub: 'Lilongwe' },
      registry
    );

    expect(result.success).toBe(false);
    expect(result.errorDetails?.name).toBe('Error');
    expect(result.errorDetails?.code).toBe('UND_ERR_SOCKET');
    expect(result.errorDetails?.category).toBe('network');
    expect(result.errorDetails?.cause?.code).toBe('ECONNRESET');
    expect(result.errorDetails?.cause?.system?.errno).toBe('ECONNRESET');
    expect(result.error).toContain('[REDACTED_PASSWORD]');
    expect(result.error).not.toContain('fetch-leak');
    expect(result.errorDetails?.cause?.message).toContain('[REDACTED_TOKEN]');
    expect(result.errorDetails?.cause?.message).not.toContain('cause-leak');

    const formatted = formatErrorDetailsForLog(result.errorDetails!);
    expect(formatted).toContain('UND_ERR_SOCKET');
    expect(formatted).toContain('ECONNRESET');
    expect(formatted).not.toContain('fetch-leak');
    expect(formatted).not.toContain('cause-leak');
  });

  it('handles non-Error thrown values safely with redaction', async () => {
    const ns = generateTestNamespace('throwval');
    const registry = new TestResourceRegistry(ns);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue('plain password=plain-leak'));

    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: `${ns}-auth-cust1`, cityHub: 'Lilongwe' },
      registry
    );

    expect(result.success).toBe(false);
    expect(result.errorDetails?.kind).toBe('thrown_value');
    expect(result.errorDetails?.name).toBe('string');
    expect(result.errorDetails?.message).toContain('[REDACTED_PASSWORD]');
    expect(result.errorDetails?.message).not.toContain('plain-leak');
  });

  it('bounds deeply nested and circular causes without breaking error reporting', async () => {
    const ns = generateTestNamespace('deepcause');
    const registry = new TestResourceRegistry(ns);
    const root: any = new Error('deep password=deep-leak');
    root.code = 'ECONNREFUSED';
    let cursor: any = root;
    for (let index = 0; index < 10; index += 1) {
      const next: any = { message: `level ${index}`, code: 'ECONNRESET' };
      cursor.cause = next;
      cursor = next;
    }
    cursor.cause = cursor;

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(root));
    const result = await executeTaskCreationTest(
      'http://127.0.0.1:8888/api/tasks-create',
      'fake-token',
      { customerId: `${ns}-auth-cust1`, cityHub: 'Lilongwe' },
      registry
    );

    expect(() => JSON.stringify(result.errorDetails)).not.toThrow();
    const formatted = formatErrorDetailsForLog(result.errorDetails!);
    expect(formatted).toContain('ECONNREFUSED');
    expect(formatted).toContain('DIAGNOSTIC_DEPTH_LIMIT_REACHED');
    expect(formatted).not.toContain('deep-leak');
    expect(Buffer.byteLength(formatted, 'utf-8')).toBeLessThanOrEqual(6000);

    const circularRoot: any = new Error('circular');
    circularRoot.cause = circularRoot;
    const circularDetails = sanitizeErrorDetails(circularRoot);
    expect(circularDetails.cause?.kind).toBe('circular_reference');
    expect(() => JSON.stringify(circularDetails)).not.toThrow();
  });

  it('persists unique bounded redacted failure evidence without overwriting prior files', () => {
    const writes: Array<{ path: string; contents: string }> = [];
    const ensureDirectoryImpl = vi.fn();
    const directory = 'C:\\fake\\tuma-diagnostics';
    const base = makeFailurePayload();
    const payload: FailureDiagnosticPayload = {
      ...base,
      netlify: {
        ...base.netlify,
        stdout: 'X'.repeat(40000),
        stderr: 'Y'.repeat(40000),
      },
    };

    const persistenceOptions = {
      directory,
      ensureDirectoryImpl,
      writeFileImpl: (filePath: string, contents: string): void => {
        writes.push({ path: filePath, contents });
      },
      timestampImpl: () => '2026-11-25T12:00:00.000Z',
    };

    const first = persistIntegrationFailureDiagnostics(payload, {
      ...persistenceOptions,
      uniqueIdImpl: () => 'first-id',
    });
    const second = persistIntegrationFailureDiagnostics(payload, {
      ...persistenceOptions,
      uniqueIdImpl: () => 'second-id',
    });

    const smallSerializable = serializeFailureDiagnostics(makeFailurePayload());
    expect(smallSerializable).toContain('task_creation_request');
    expect(smallSerializable).toContain('[REDACTED_PASSWORD]');
    expect(smallSerializable).not.toContain('persist-leak');

    expect(ensureDirectoryImpl).toHaveBeenCalledWith(directory);
    expect(first.path).not.toBe(second.path);
    expect(writes).toHaveLength(2);
    expect(writes[0].contents).toContain('[REDACTED_TOKEN]');
    expect(writes[0].contents).not.toContain('cleanup-leak');
    expect(writes[0].contents).not.toContain('out-leak');
    expect(writes[0].contents).toContain('[DIAGNOSTIC_OUTPUT_TRUNCATED]');
    expect(second.bytes).toBeLessThanOrEqual(60000);
  });

  it('removes managed listeners during cleanup so later output is not collected', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);

    await expect(orchestrator.start()).resolves.toBeUndefined();
    mockProc.stdout.emit('data', 'captured before cleanup');
    const beforeStop = orchestrator.getDiagnosticSnapshot().stdout;
    expect(beforeStop).toContain('captured before cleanup');

    await orchestrator.stop();

    mockProc.stdout.emit('data', 'after cleanup');
    mockProc.stderr.emit('data', 'after cleanup');
    mockProc.emit('exit', 0, null);
    mockProc.emit('close', 0, null);

    expect(orchestrator.getDiagnosticSnapshot().stdout).toBe(beforeStop);
    expect(mockProc.stdout.listenerCount('data')).toBe(0);
    expect(mockProc.stderr.listenerCount('data')).toBe(0);
    expect(mockProc.listenerCount('error')).toBe(0);
    expect(mockProc.listenerCount('exit')).toBe(0);
    expect(mockProc.listenerCount('close')).toBe(0);
  });

  it('keeps the original request failure distinct from cleanup failures in serialized evidence', () => {
    const errorDetails = sanitizeErrorDetails(
      Object.assign(new Error('fetch failed password=orig-leak'), { code: 'ECONNRESET' })
    );
    const original = new IntegrationFailureError('Task creation failed: fetch failed', {
      failedAt: '2026-11-25T12:00:00.000Z',
      stage: 'task_creation_request',
      errorDetails,
    });

    const cleanupFailure = new Error('cleanup failed token=cleanup-leak');
    let caught: unknown;
    try {
      try {
        throw original;
      } finally {
        expect(redactSensitiveData(cleanupFailure.message)).toContain('[REDACTED_TOKEN]');
      }
    } catch (err) {
      caught = err;
    }

    const serialized = serializeFailureDiagnostics(makeFailurePayload({ errorDetails }));
    expect(caught).toBe(original);
    expect(serialized).toContain('fetch failed');
    expect(serialized).toContain('"outcome": "failed"');
    expect(serialized).toContain('cleanup_plan:token=[REDACTED_TOKEN]');
    expect(serialized).not.toContain('orig-leak');
    expect(serialized).not.toContain('cleanup-leak');
  });

  it('Functions gate succeeds when the verified marker arrives in one stdout chunk', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit('data', `⬥ ${FUNCTIONS_READY_MARKER_TEXT}\n`);
    const result = await gatePromise;

    expect(result.success).toBe(true);
    expect(result.diagnostics.status).toBe('succeeded');
    expect(result.diagnostics.markerObserved).toBe(true);
    expect(result.diagnostics.markerSource).toBe('stdout');
    expect(result.diagnostics.markerText).toContain(FUNCTIONS_READY_MARKER_TEXT);
    expect(result.diagnostics.timedOut).toBe(false);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate succeeds from a complete stdout marker captured before the gate is called', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    mockProc.stdout.emit('data', `⬥ ${FUNCTIONS_READY_MARKER_TEXT}\n`);

    const result = await orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    expect(result.success).toBe(true);
    expect(result.diagnostics.status).toBe('succeeded');
    expect(result.diagnostics.markerObserved).toBe(true);
    expect(result.diagnostics.markerSource).toBe('stdout');
    expect(result.diagnostics.markerText).toContain(FUNCTIONS_READY_MARKER_TEXT);
    expect(result.diagnostics.observedChunks).toBe(0);
    expect(result.diagnostics.completedAt).toBe(result.diagnostics.observationStartedAt);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate succeeds from a stdout marker split across chunks before the gate is called', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    mockProc.stdout.emit('data', 'unrelated prefix Functions server is listen');
    mockProc.stdout.emit('data', 'ing on 60039\nunrelated suffix');

    const result = await orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    expect(result.success).toBe(true);
    expect(result.diagnostics.status).toBe('succeeded');
    expect(result.diagnostics.markerObserved).toBe(true);
    expect(result.diagnostics.markerSource).toBe('stdout');
    expect(result.diagnostics.markerText).toContain('Functions server is listening on 60039');
    expect(result.diagnostics.observedChunks).toBe(0);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate succeeds from a marker surrounded by unrelated stdout captured before the gate is called', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    mockProc.stdout.emit('data', 'VITE v6.4.6 ready in 3089 ms\n');
    mockProc.stdout.emit('data', '⬥ Loaded function tasks-create\n');
    mockProc.stdout.emit('data', `⬥ ${FUNCTIONS_READY_MARKER_TEXT}\n`);
    mockProc.stdout.emit('data', 'Local dev server ready: http://localhost:8888\n');

    const snapshotBeforeGate = orchestrator.getDiagnosticSnapshot();
    expect(snapshotBeforeGate.stdout).toContain('VITE v6.4.6 ready in 3089 ms');
    expect(snapshotBeforeGate.stdout).toContain('Local dev server ready: http://localhost:8888');

    const result = await orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    expect(result.success).toBe(true);
    expect(result.diagnostics.status).toBe('succeeded');
    expect(result.diagnostics.markerObserved).toBe(true);
    expect(result.diagnostics.markerSource).toBe('stdout');
    expect(result.diagnostics.markerText).toContain(FUNCTIONS_READY_MARKER_TEXT);
    expect(result.diagnostics.markerText).not.toContain('Local dev server ready');
    expect(result.diagnostics.observedChunks).toBe(0);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate times out when only unrelated stdout was captured before the gate is called', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    mockProc.stdout.emit('data', 'VITE v6.4.6 ready in 3089 ms\n');
    mockProc.stdout.emit('data', '⬥ Loaded function tasks-create\n');
    mockProc.stdout.emit('data', 'Local dev server ready: http://localhost:8888\n');

    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));
    expect(clock.pendingCount()).toBe(1);
    expect(orchestrator.getFunctionsReadinessDiagnostic().status).toBe('waiting');

    clock.advance(1000);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('timeout');
    expect(result.diagnostics.status).toBe('failed');
    expect(result.diagnostics.markerObserved).toBe(false);
    expect(result.diagnostics.markerSource).toBeNull();
    expect(result.diagnostics.timedOut).toBe(true);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate rejects a marker emitted on stderr because the verified source is stdout only', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stderr.emit('data', FUNCTIONS_READY_MARKER_TEXT);
    clock.advance(1000);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('timeout');
    expect(result.diagnostics.markerObserved).toBe(false);
    expect(result.diagnostics.markerSource).toBeNull();
    await orchestrator.stop();
  });

  it('Functions gate succeeds when the verified marker is split across stdout chunks', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit('data', 'unrelated prefix Functions server is listen');
    mockProc.stdout.emit('data', 'ing on 60039\nunrelated suffix');
    const result = await gatePromise;

    expect(result.success).toBe(true);
    expect(result.diagnostics.markerSource).toBe('stdout');
    expect(result.diagnostics.markerText).toContain('Functions server is listening on 60039');
    await orchestrator.stop();
  });

  it('Functions gate succeeds when the marker is surrounded by unrelated ANSI-decorated output', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit(
      'data',
      'Loaded function tasks-create\n' +
        '⬥ \u001B[92mFunctions server is listening on 60039\u001B[39m\n' +
        'unrelated diagnostic line\n'
    );
    const result = await gatePromise;

    expect(result.success).toBe(true);
    expect(result.diagnostics.markerObserved).toBe(true);
    expect(result.diagnostics.markerText).not.toContain('\u001B');
    await orchestrator.stop();
  });

  it('Functions gate does not succeed on unrelated startup messages', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit('data', 'VITE v6.4.6 ready in 3089 ms\n');
    mockProc.stdout.emit('data', '⬥ Loaded function tasks-create\n');
    mockProc.stdout.emit('data', 'Local dev server ready: http://localhost:8888\n');
    clock.advance(1000);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('timeout');
    expect(result.diagnostics.markerObserved).toBe(false);
    await orchestrator.stop();
  });

  it('Functions gate times out and rejects when the marker never appears', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    clock.advance(999);
    expect(clock.pendingCount()).toBe(1);
    clock.advance(1);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('timeout');
    expect(result.diagnostics.status).toBe('failed');
    expect(result.diagnostics.timedOut).toBe(true);
    expect(result.diagnostics.observationStartedAt).not.toBeNull();
    expect(result.diagnostics.completedAt).not.toBeNull();
    await orchestrator.stop();
  });

  it('Functions gate rejects immediately on a child-process error while waiting', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.emit('error', Object.assign(new Error('process error token=gate-leak'), { code: 'EPIPE' }));
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('process_error');
    expect(result.diagnostics.timedOut).toBe(false);
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate rejects immediately on a child-process exit while waiting', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.emit('exit', 1, null);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('process_exit');
    expect(orchestrator.getState()).toBe('EXITED');
    await orchestrator.stop();
  });

  it('Functions gate rejects immediately on a child-process close while waiting', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.emit('close', 1, null);
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('process_close');
    expect(clock.pendingCount()).toBe(0);
    await orchestrator.stop();
  });

  it('Functions gate rejects when the stdout stream closes before the marker', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit('close');
    const result = await gatePromise;

    expect(result.success).toBe(false);
    expect(result.failureReason).toBe('stdout_close');
    expect(result.diagnostics.markerObserved).toBe(false);
    await orchestrator.stop();
  });

  it('Functions gate settles only once when the marker appears more than once', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const firstPromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    mockProc.stdout.emit('data', FUNCTIONS_READY_MARKER_TEXT);
    mockProc.stdout.emit('data', FUNCTIONS_READY_MARKER_TEXT);
    const first = await firstPromise;
    const second = await orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    expect(first.success).toBe(true);
    expect(second.success).toBe(true);
    expect(second.diagnostics.status).toBe('succeeded');
    expect(second.diagnostics.failureReason).toBeNull();
    expect(second.diagnostics.observedChunks).toBe(1);
    await orchestrator.stop();
  });

  it('Functions gate ignores a late marker after timeout', async () => {
    const mockProc = createMockChildProcess();
    const { orchestrator } = createOrchestrator(mockProc);
    const clock = createManualClock();

    await expect(orchestrator.start()).resolves.toBeUndefined();
    const gatePromise = orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    clock.advance(1000);
    const timedOut = await gatePromise;
    mockProc.stdout.emit('data', FUNCTIONS_READY_MARKER_TEXT);
    const afterLateMarker = await orchestrator.waitForFunctionsReadiness(gateOptions(clock));

    expect(timedOut.failureReason).toBe('timeout');
    expect(afterLateMarker.success).toBe(false);
    expect(afterLateMarker.failureReason).toBe('timeout');
    expect(afterLateMarker.diagnostics.markerObserved).toBe(false);
    expect(afterLateMarker.diagnostics.observedChunks).toBe(0);
    await orchestrator.stop();
  });

  it('gated executor invokes the request callback after successful readiness', async () => {
    const readiness = makeReadinessResult({
      success: true,
      failureReason: undefined,
      diagnostics: makeReadinessDiagnostic({
        status: 'succeeded',
        markerObserved: true,
        markerSource: 'stdout',
        markerText: FUNCTIONS_READY_MARKER_TEXT,
        failureReason: null,
        timedOut: false,
      }),
    });
    const request = vi.fn().mockResolvedValue('task-result');

    const gated = await executeAfterFunctionsReadiness(async () => readiness, request);

    expect(request).toHaveBeenCalledTimes(1);
    expect(gated.requestExecuted).toBe(true);
    expect(gated.requestResult).toBe('task-result');
    expect(gated.readiness.success).toBe(true);
  });

  it('gated executor never invokes the request callback after a timeout', async () => {
    const readiness = makeReadinessResult();
    const request = vi.fn().mockResolvedValue('must-not-run');

    await expect(executeAfterFunctionsReadiness(async () => readiness, request)).rejects.toBeInstanceOf(
      FunctionsReadinessError
    );
    expect(request).not.toHaveBeenCalled();
  });

  it('gated executor never invokes the request callback after a process failure', async () => {
    const readiness = makeReadinessResult({
      failureReason: 'process_exit',
      diagnostics: makeReadinessDiagnostic({
        failureReason: 'process_exit',
        timedOut: false,
      }),
    });
    const request = vi.fn().mockResolvedValue('must-not-run');

    await expect(executeAfterFunctionsReadiness(async () => readiness, request)).rejects.toBeInstanceOf(
      FunctionsReadinessError
    );
    expect(request).not.toHaveBeenCalled();
  });
});
