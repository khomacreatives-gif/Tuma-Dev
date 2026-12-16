/**
 * TUMA Netlify Serverless Function: Server-Mediated Public Online Service Catalogue (/api/online-catalogue)
 * Read-only endpoint that queries active listings and authoritatively verifies each provider's
 * parent online_provider_profiles/{providerId} status === 'approved' via Firebase Admin SDK.
 */
import { FieldPath, getAdminDb, withNetlifyRequest } from './utils/serverAuth.mjs';
 FieldPath 
import onlineCatalogue from '../../functions/online-catalogue.js';
 getAdminDb 

const { OnlineCatalogueError, listPublicOnlineListings } = onlineCatalogue;

const PRODUCTION_ALLOWED_ORIGINS = new Set([
  'https://tumamw.com',
  'https://www.tumamw.com',
]);

function getConfiguredExtraOrigins() {
  const raw = process.env.TUMA_ALLOWED_ORIGINS;
  if (typeof raw !== 'string' || !raw.trim()) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function isAllowedCatalogueOrigin(origin) {
  if (typeof origin !== 'string' || !origin.trim()) return false;
  let parsed;
  try {
    parsed = new URL(origin.trim());
  } catch {
    return false;
  }
  if (parsed.username || parsed.password) return false;

  const normalized = parsed.origin;
  if (PRODUCTION_ALLOWED_ORIGINS.has(normalized)) return true;

  const extras = getConfiguredExtraOrigins();
  if (extras.includes(normalized)) return true;

  const isNonProd =
    process.env.CONTEXT !== 'production' && process.env.NODE_ENV !== 'production';
  if (
    isNonProd &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  ) {
    return true;
  }

  return false;
}

function buildSecurityHeaders(allowedOrigin) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
  };
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
  }
  return headers;
}

function catalogueJsonResponse(status, payload, allowedOrigin = null, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildSecurityHeaders(allowedOrigin),
      ...extraHeaders,
    },
  });
}

export function createOnlineCatalogueHandler({
  getDb = getAdminDb,
  documentIdFieldPath = FieldPath.documentId(),
} = {}) {
  return async function handleOnlineCatalogue(req) {
    const rawOrigin = req?.headers?.get?.('origin') || req?.headers?.get?.('Origin') || '';
    const hasOrigin = Boolean(rawOrigin.trim());
    let allowedOrigin = null;

    if (hasOrigin) {
      if (!isAllowedCatalogueOrigin(rawOrigin)) {
        return catalogueJsonResponse(403, {
          success: false,
          error: 'forbidden-origin',
          message: 'Origin is not permitted to access this endpoint.',
        });
      }
      allowedOrigin = new URL(rawOrigin.trim()).origin;
    }

    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildSecurityHeaders(allowedOrigin),
      });
    }

    if (req.method !== 'GET') {
      return catalogueJsonResponse(
        405,
        {
          success: false,
          error: 'method-not-allowed',
          message: 'GET is required.',
        },
        allowedOrigin,
        { Allow: 'GET, OPTIONS' }
      );
    }

    let searchParams;
    try {
      const parsedUrl = new URL(req.url, 'https://tumamw.com');
      searchParams = parsedUrl.searchParams;
    } catch {
      return catalogueJsonResponse(
        400,
        {
          success: false,
          error: 'invalid-argument',
          message: 'Malformed request URL.',
        },
        allowedOrigin
      );
    }

    for (const paramName of ['categoryId', 'limit', 'cursor']) {
      if (searchParams.getAll(paramName).length > 1) {
        return catalogueJsonResponse(
          400,
          {
            success: false,
            error: 'invalid-argument',
            message: `Duplicate query parameter "${paramName}" is not permitted.`,
          },
          allowedOrigin
        );
      }
    }

    const categoryId = searchParams.get('categoryId') ?? undefined;
    const limit = searchParams.get('limit') ?? undefined;
    const cursor = searchParams.get('cursor') ?? undefined;

    try {
      const db = getDb();
      const result = await listPublicOnlineListings({
        db,
        categoryId,
        limit,
        cursor,
        documentIdFieldPath,
      });

      return catalogueJsonResponse(
        200,
        {
          success: true,
          ...result,
        },
        allowedOrigin
      );
    } catch (err) {
      if (err instanceof OnlineCatalogueError) {
        return catalogueJsonResponse(
          err.statusCode,
          {
            success: false,
            error: err.code,
            message: err.message,
          },
          allowedOrigin
        );
      }
      console.error('[OnlineCatalogue] Unexpected catalogue fetch failure:', err?.message || err);
      return catalogueJsonResponse(
        500,
        {
          success: false,
          error: 'internal',
          message: 'Unable to load online service listings right now. Please try again.',
        },
        allowedOrigin
      );
    }
  };
}

export const defaultHandler = createOnlineCatalogueHandler();
export const config = { path: '/api/online-catalogue' };
export default withNetlifyRequest(defaultHandler);
