/**
 * Minimal structured logger for Netlify Functions.
 *
 * Emits one JSON object per line to stdout/stderr. Netlify captures function
 * logs and forwards them to its log drains, so newline-delimited JSON is the
 * machine-readable format that survives the trip. Human-readable `console.log`
 * calls are fine for local debugging but cannot be alerted on.
 *
 * Design constraints:
 *   - Zero dependencies (must stay bundleable into every function).
 *   - Never throws (a broken logger must not take down a request).
 *   - Redacts secrets and personal data before serialising.
 *   - Emits a `requestId` so every line for one request can be joined, which
 *     is what makes an incident reconstructable after the fact.
 *
 * Usage:
 *   const log = createLogger('paychangu-webhook', { requestId });
 *   log.info('payment_verified', { txRef, amountMWK });
 *   log.error('verification_failed', err, { txRef });
 */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

/** Field names that must never reach the logs, matched case-insensitively. */
const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'securitypin',
  'securitypinhash',
  'pinhash',
  'token',
  'idtoken',
  'refreshtoken',
  'accesstoken',
  'authorization',
  'cookie',
  'secret',
  'secretkey',
  'webhooksecret',
  'apikey',
  'serviceaccountjson',
  'privatekey',
  'clientsecret',
  'cardnumber',
  'cvv',
  'pin',
]);

const REDACTED = '[redacted]';

/** Keys that look like PII: kept but masked so support can still correlate. */
const MASKED_KEYS = new Set(['customername', 'displayname', 'email', 'phonenumber', 'customerphone']);

function mask(value) {
  const s = String(value);
  if (s.length <= 4) return REDACTED;
  // Keep first 2 + last 2 so an operator can identify the record without
  // exposing it. e.g. +265991234001 -> +2…01
  return `${s.slice(0, 2)}…${s.slice(-2)}`;
}

function sanitize(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 4) return '[depth-limit]';
  if (Array.isArray(value)) return value.map((v) => sanitize(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return value;

  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const key = k.toLowerCase();
    if (REDACTED_KEYS.has(key)) {
      out[k] = REDACTED;
    } else if (MASKED_KEYS.has(key) && typeof v === 'string') {
      out[k] = mask(v);
    } else {
      out[k] = sanitize(v, depth + 1);
    }
  }
  return out;
}

function serializeError(err) {
  if (!err) return undefined;
  if (typeof err === 'string') return { message: err };
  return {
    name: err.name,
    message: err.message,
    code: err.code,
    statusCode: err.statusCode,
    // Stack only outside production: it is noisy and can leak paths.
    ...(process.env.NODE_ENV === 'production' ? {} : { stack: err.stack }),
  };
}

/**
 * @param {string} scope  Logical component, e.g. 'tasks-claim'.
 * @param {object} [base]  Fields attached to every line (e.g. requestId).
 */
export function createLogger(scope, base = {}) {
  const minLevel = LEVELS[process.env.LOG_LEVEL || 'info'] ?? LEVELS.info;

  function emit(level, message, context) {
    if (LEVELS[level] < minLevel) return;
    const line = {
      ts: new Date().toISOString(),
      level,
      scope,
      msg: message,
      ...sanitize(base),
      ...(context ? sanitize(context) : {}),
    };
    try {
      const text = JSON.stringify(line);
      if (level === 'error' || level === 'warn') process.stderr.write(`${text}\n`);
      else process.stdout.write(`${text}\n`);
    } catch {
      // Last-resort fallback; never let logging break the request.
      process.stderr.write(`{"level":"error","scope":"logger","msg":"serialize_failed"}\n`);
    }
  }

  return {
    debug: (msg, ctx) => emit('debug', msg, ctx),
    info: (msg, ctx) => emit('info', msg, ctx),
    warn: (msg, ctx) => emit('warn', msg, ctx),
    /** Accepts (msg, context) or (msg, error, context). */
    error: (msg, errOrCtx, maybeCtx) => {
      const isErr = errOrCtx instanceof Error || typeof errOrCtx === 'string';
      const ctx = isErr ? { ...(maybeCtx || {}), err: serializeError(errOrCtx) } : errOrCtx;
      emit('error', msg, ctx);
    },
    /** Returns a child logger with extra bound fields. */
    child: (extra) => createLogger(scope, { ...base, ...extra }),
  };
}

/**
 * Extracts a correlation id from a request, generating one when absent.
 * Netlify sets `x-nf-request-id`; we also honour `x-request-id`.
 */
export function requestIdFrom(req) {
  const existing =
    req?.headers?.get?.('x-nf-request-id') ||
    req?.headers?.get?.('x-request-id');
  if (existing) return existing;
  return `req_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export default createLogger;
