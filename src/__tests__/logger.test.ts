/**
 * Structured logger contract.
 *
 * Two things matter here and neither is cosmetic:
 *   1. Secrets and PII never reach the log stream — logs get shipped to third
 *      parties (Netlify drains, log providers) and retained for months.
 *   2. Lines are valid JSON with a correlation id, so an incident can be
 *      reconstructed by joining on `requestId` instead of grepping prose.
 */
import { describe, expect, it, vi } from 'vitest';
import { createLogger, requestIdFrom } from '@netlify-functions/utils/logger.mjs';

function capture(fn: () => void): string[] {
  const lines: string[] = [];
  const out = vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: any) => {
    lines.push(String(chunk));
    return true;
  }) as any);
  const err = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: any) => {
    lines.push(String(chunk));
    return true;
  }) as any);
  try {
    fn();
  } finally {
    out.mockRestore();
    err.mockRestore();
  }
  return lines.map((l) => l.trim()).filter(Boolean);
}

describe('structured logger', () => {
  it('emits one JSON object per line with scope, level and timestamp', () => {
    const lines = capture(() => {
      createLogger('tasks-claim', { requestId: 'req_1' }).info('task_claimed', { taskId: 'T-1' });
    });

    expect(lines).toHaveLength(1);
    const parsed = JSON.parse(lines[0]);
    expect(parsed).toMatchObject({
      level: 'info',
      scope: 'tasks-claim',
      msg: 'task_claimed',
      requestId: 'req_1',
      taskId: 'T-1',
    });
    expect(typeof parsed.ts).toBe('string');
    expect(Number.isNaN(Date.parse(parsed.ts))).toBe(false);
  });

  it('redacts secrets in any position', () => {
    const lines = capture(() => {
      createLogger('paychangu-webhook').info('x', {
        txRef: 'TX-1',
        authorization: 'Bearer sec-live-abc',
        nested: { webhookSecret: 'whsec_123', securityPin: '1234' },
        apiKey: 'k',
      });
    });

    const parsed = JSON.parse(lines[0]);
    expect(parsed.authorization).toBe('[redacted]');
    expect(parsed.nested.webhookSecret).toBe('[redacted]');
    expect(parsed.nested.securityPin).toBe('[redacted]');
    expect(parsed.apiKey).toBe('[redacted]');
    // Non-sensitive operational identifiers survive for correlation.
    expect(parsed.txRef).toBe('TX-1');
    expect(lines[0]).not.toContain('sec-live-abc');
    expect(lines[0]).not.toContain('1234');
  });

  it('masks PII but keeps it correlatable', () => {
    const lines = capture(() => {
      createLogger('didit-webhook').info('kyc', {
        email: 'runner@example.com',
        phoneNumber: '+265991234001',
      });
    });

    const parsed = JSON.parse(lines[0]);
    expect(parsed.email).toBe('ru…om');
    expect(parsed.phoneNumber).toBe('+2…01');
    expect(lines[0]).not.toContain('runner@example.com');
  });

  it('serialises Error objects including statusCode', () => {
    const lines = capture(() => {
      const err: any = new Error('boom');
      err.statusCode = 503;
      err.code = 'config-error';
      createLogger('s').error('failed', err, { step: 'verify' });
    });

    const parsed = JSON.parse(lines[0]);
    expect(parsed.err).toMatchObject({ message: 'boom', statusCode: 503, code: 'config-error' });
    expect(parsed.step).toBe('verify');
  });

  it('routes warn/error to stderr', () => {
    const stderrLines: string[] = [];
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: any) => {
      stderrLines.push(String(chunk));
      return true;
    }) as any);
    const out = vi.spyOn(process.stdout, 'write').mockImplementation((() => true) as any);
    try {
      createLogger('s').error('e');
      createLogger('s').warn('w');
      createLogger('s').info('i');
    } finally {
      err.mockRestore();
      out.mockRestore();
    }
    expect(stderrLines).toHaveLength(2);
  });

  it('respects LOG_LEVEL', () => {
    const prev = process.env.LOG_LEVEL;
    process.env.LOG_LEVEL = 'warn';
    try {
      const lines = capture(() => {
        const log = createLogger('s');
        log.debug('d');
        log.info('i');
        log.warn('w');
      });
      expect(lines.map((l) => JSON.parse(l).msg)).toEqual(['w']);
    } finally {
      if (prev === undefined) delete process.env.LOG_LEVEL;
      else process.env.LOG_LEVEL = prev;
    }
  });

  it('derives a request id from headers, generating one when absent', () => {
    const withHeader = requestIdFrom({
      headers: { get: (k: string) => (k === 'x-nf-request-id' ? 'nf-123' : null) },
    });
    expect(withHeader).toBe('nf-123');

    const generated = requestIdFrom({ headers: { get: () => null } });
    expect(generated).toMatch(/^req_/);
  });

  it('child loggers inherit bound fields', () => {
    const lines = capture(() => {
      createLogger('s', { requestId: 'r1' }).child({ taskId: 'T9' }).info('m');
    });
    expect(JSON.parse(lines[0])).toMatchObject({ requestId: 'r1', taskId: 'T9' });
  });
});
