/**
 * TUMA Netlify Serverless Function: Didit KYC Session Creator (/api/didit-session)
 */
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

if (!getApps().length) {
  initializeApp();
}

const WORKFLOW_ID = 'bc635fa3-eb81-4844-ae8c-41fc5b42701a';

export async function defaultHandler(req, context) {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const apiKey = process.env.DIDIT_API_KEY?.trim();
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'DIDIT_API_KEY is not configured.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON body.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const authHeader = req.headers.get('authorization') || '';
  let verifiedUid = userId;

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decoded = await getAuth().verifyIdToken(token);
      if (decoded && decoded.uid) {
        verifiedUid = decoded.uid;
      }
    } catch (err) {
      console.warn('[DiditSession] ID token verification warning:', err);
    }
  }

  if (!verifiedUid || verifiedUid.length > 128) {
    return new Response(JSON.stringify({ error: 'Unauthorized: valid userId or auth token required.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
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
        vendor_data: verifiedUid,
        callback: 'https://tumamw.com/verify/done',
      }),
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json();
    if (!res.ok) {
      console.error('[DiditSession] API error:', data);
      return new Response(JSON.stringify({ error: 'session_create_failed', detail: data }), {
        status: res.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ url: data.url, session_id: data.session_id }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[DiditSession] Fetch failed:', err);
    return new Response(JSON.stringify({ error: 'session_create_error', message: err.message }), {
      status: 502,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}

export const config = { path: '/api/didit-session' };
export default defaultHandler;
