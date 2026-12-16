/**
 * Dependency-free HTTP helpers for Netlify Functions.
 *
 * Deliberately free of ANY import — including `firebase-admin`. Public
 * endpoints (e.g. `ask-tuma`) import from here so that their bundled
 * dependency tree stays small and free of the `firebase-admin` →
 * `jwks-rsa` → `jose` ESM/CJS conflict that otherwise breaks the function
 * at load time.
 */

/**
 * Build a JSON `Response` with no-store caching.
 */
export function jsonResponse(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

/**
 * Read and parse a JSON request body, returning `undefined` when the body is
 * empty or not valid JSON (callers decide how to handle that).
 */
export async function readJsonBody(req) {
  try {
    const text = await req.text();
    if (!text || !text.trim()) return undefined;
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
