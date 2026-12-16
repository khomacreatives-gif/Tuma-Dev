/**
 * Netlify Functions request adapter.
 *
 * WHY THIS EXISTS
 * ---------------
 * TUMA handlers are written against the Web Fetch API (`req.method`,
 * `req.headers.get()`, `req.json()`) because that is what Vitest and
 * `fetch`-based tests exercise. But `netlify dev` and Netlify's production
 * Lambda runtime invoke handlers with an API-Gateway-style **event object**:
 *
 *   { path, httpMethod, headers, multiValueHeaders, body, isBase64Encoded, rawUrl }
 *
 * Calling a Web-Request handler with that object makes `req.method` undefined,
 * every method branch fall through, and the function return `undefined` —
 * which Netlify reports as the famously opaque
 *
 *   Your function response must have a numerical statusCode. You gave: undefined
 *
 * `normalizeNetlifyRequest()` accepts either shape and always yields a real
 * `Request`, so one handler serves local dev, production, and the test suite
 * without branching.
 */

const DEFAULT_ORIGIN = 'https://tumamw.com';

function headersFromEvent(event) {
  const out = new Headers();
  const multi = event.multiValueHeaders;
  if (multi && typeof multi === 'object') {
    for (const [key, values] of Object.entries(multi)) {
      if (Array.isArray(values)) {
        for (const v of values) out.append(key, String(v));
        continue;
      }
      if (values != null) out.set(key, String(values));
    }
  }
  const single = event.headers;
  if (single && typeof single === 'object') {
    for (const [key, value] of Object.entries(single)) {
      // Don't duplicate a header already covered by multiValueHeaders.
      if (multi && key in multi) continue;
      if (value != null) out.set(key, String(value));
    }
  }
  return out;
}

function bodyFromEvent(event) {
  const raw = event.body;
  if (raw == null || raw === '') return undefined;
  if (event.isBase64Encoded) {
    return Buffer.from(String(raw), 'base64');
  }
  return String(raw);
}

/**
 * @param {Request|object} input  Web Request, or a Netlify/Lambda event
 * @param {object} [context]      Netlify function context (unused, accepted for parity)
 * @returns {Request}
 */
export function normalizeNetlifyRequest(input, _context) {
  if (input instanceof Request) return input;

  // Already-adapted or partially mocked objects pass through untouched.
  if (!input || typeof input !== 'object') {
    return new Request(`${DEFAULT_ORIGIN}/`, { method: 'GET' });
  }

  const method = String(
    input.httpMethod || input.method || 'GET'
  ).toUpperCase();

  const path =
    input.rawUrl ||
    input.path ||
    (typeof input.url === 'string' ? input.url : '/');

  const url = path.startsWith('http')
    ? path
    : `${DEFAULT_ORIGIN}${path.startsWith('/') ? '' : '/'}${path}`;

  // GET/HEAD must not carry a body — the fetch spec rejects it.
  const body = method === 'GET' || method === 'HEAD' ? undefined : bodyFromEvent(input);

  return new Request(url, {
    method,
    headers: headersFromEvent(input),
    ...(body !== undefined ? { body } : {}),
  });
}

/**
 * Wrap a Web-Request handler so it accepts either calling convention.
 * The returned function keeps the same signature, so `export default`
 * replacements are drop-in.
 *
 * RESPONSE SHAPE — read this before changing the return value.
 * ----------------------------------------------------------
 * Netlify decides each function's runtime API version at build time from its
 * static exports (`@netlify/zip-it-and-ship-it` → `in_source_config`):
 *
 *   runtimeAPIVersion = (named `handler` exports === 0 && has default export) ? 2 : 1
 *
 * The two versions demand *opposite* return values, and there is no single
 * shape that satisfies both:
 *
 *   v2  the bundler calls the default export directly and requires a Web
 *       `Response`. Anything else throws
 *       "Function returned an unsupported value. Accepted types are 'Response'
 *       or 'undefined'".
 *
 *   v1  `lambda-local` invokes the export and Netlify reads `result.statusCode`
 *       (see `webResponseFromLambdaResponse`). A `Response` there yields
 *       `undefined`, surfacing as
 *       "Your function response must have a numerical statusCode".
 *
 * POLICY: every function in `netlify/functions` is deliberately **v2** — it
 * exports only a default and no named `handler`. That makes this wrapper's
 * return value exactly what Netlify wants, and it avoids v1's CommonJS build
 * shim, which repeatedly failed to resolve under `netlify dev` and surfaced as
 * `ENOENT ... <function>.js`. Do not add a named `handler` export to any of
 * these files; it silently flips the function to v1 and breaks its response.
 */
export function withNetlifyRequest(handler) {
  return async function adapted(req, context) {
    return handler(normalizeNetlifyRequest(req, context), context);
  };
}

/**
 * Convert a Web `Response` into a Lambda proxy response.
 * Any other value is passed through untouched, so handlers that already return
 * `{ statusCode, body }` keep working.
 */
export async function toLambdaResponse(response) {
  if (!(response instanceof Response)) return response;

  const headers = {};
  for (const [key, value] of response.headers.entries()) {
    headers[key] = value;
  }

  // 101/204/205/304 must not carry a body.
  const nullBody = response.status === 101 || response.status === 204 || response.status === 205 || response.status === 304;
  const body = nullBody ? '' : await response.text();

  return {
    statusCode: response.status,
    headers,
    body,
    isBase64Encoded: false,
  };
}
