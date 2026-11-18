/**
 * TUMA Netlify Serverless Function: Didit KYC Session Creator (/api/didit-session)
 */
import { verifyFirebaseToken, jsonResponse } from './utils/serverAuth.mjs';

const WORKFLOW_ID = 'bc635fa3-eb81-4844-ae8c-41fc5b42701a';

export async function defaultHandler(req, context) {
  if (req.method !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  const apiKey = process.env.DIDIT_API_KEY?.trim();
  if (!apiKey) {
    return jsonResponse(500, { error: 'DIDIT_API_KEY is not configured.' });
  }

  let authUser;
  try {
    authUser = await verifyFirebaseToken(req);
  } catch (err) {
    return jsonResponse(401, { error: 'Unauthorized', message: err.message });
  }

  try {
    const res = await fetch('https://verification.didit.me/v3/session/', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        workflow_id: WORKFLOW_ID,
        vendor_data: authUser.uid,
        callback: 'https://tumamw.com/verify/done',
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error('[DiditSession] API error:', data);
      return jsonResponse(res.status, { error: 'session_create_failed', detail: data });
    }

    return jsonResponse(200, { url: data.url, session_id: data.session_id });
  } catch (err) {
    console.error('[DiditSession] Fetch failed:', err);
    return jsonResponse(502, { error: 'session_create_error', message: err.message });
  }
}

export const config = { path: '/api/didit-session' };
export default defaultHandler;
