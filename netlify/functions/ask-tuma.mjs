/**
 * TUMA Netlify Serverless Function: Ask Tuma AI Assistant (/api/ask-tuma)
 * Server-side Gemini integration answering TUMA platform questions safely
 * without exposing API keys or accessing/fabricating private user records.
 */

import { GoogleGenAI } from '@google/genai';
import { jsonResponse } from './utils/serverAuth.mjs';

export const GEMINI_MODEL = 'gemini-4-hydrogen';
export const MAX_MESSAGE_LENGTH = 1500;
export const MAX_HISTORY_TURNS = 10;
export const DEFAULT_TIMEOUT_MS = 15000;

const ALLOWED_ROLES = new Set(['visitor', 'customer', 'runner', 'admin']);

export function normalizeAssistantRole(role) {
  if (typeof role !== 'string') return 'visitor';
  const cleaned = role.trim().toLowerCase();
  return ALLOWED_ROLES.has(cleaned) ? cleaned : 'visitor';
}

export function buildTumaSystemInstruction(userRole = 'visitor') {
  const safeRole = normalizeAssistantRole(userRole);
  return [
    'You are "Ask Tuma", the official virtual help assistant for TUMA (Malawi), operated by KHOMA Creatives.',
    `The current user role is "${safeRole}". Tailor explanations concisely to this role.`,
    '',
    'Natural Language & Typo Tolerance:',
    '- Understand normal human communication, informal Malawian English phrasing, abbreviations, and common misspellings (e.g., "runnner" or "runer" -> runner; "admn" or "admin" -> administrator/support; "verfy" or "verify" -> verification; "dint work" or "not going through" -> payment problem; "where is my order" or "my task" -> task tracking request; "send somthing" -> errand/delivery request).',
    '- Never correct or embarrass the user about spelling; focus purely on understanding their intent and offering helpful, professional guidance.',
    '',
    'Verified TUMA platform facts (never contradict or invent beyond these):',
    '- Service regions: Lilongwe, Blantyre, Zomba, and Mzuzu in Malawi.',
    '- Currency: All pricing and fees are strictly in Malawian Kwacha (MWK).',
    '- Errand pricing & commission: Minimum base service fee is MWK 5,000, plus a distance/transport allowance (from MWK 1,500 same-area up to MWK 6,500 longer trip, or specific Lilongwe zone tariffs), optional urgency fees (MWK 1,000 same-day, MWK 2,500 express), and optional handling surcharges for heavy, fragile, or multi-stop errands. Runners receive 80% of commissionable service fees and TUMA receives 20%. Shopping/item budgets are separate from the service fee.',
    '- Customer booking & payments: Customers create errands in the Customer Portal and pay service fees via PayChangu checkout. Digital wallet top-ups are NOT active for live payments; advise customers to use PayChangu.',
    '- Handover security: Physical deliveries use a 4-digit handover PIN shown to the customer and verified by the runner on delivery, with a 3-attempt lockout for safety (Operations handles overrides if locked).',
    '- Runner onboarding: Applicants tap "Become a Runner", verify their email, submit their application, complete National ID verification via Didit, and then wait for separate TUMA Operations approval before accepting errands.',
    '- Online Services: Customers can browse approved online providers in the Online Services catalogue (business, career, creative, admin, research). Providers must apply and receive Operations approval. Projects follow quotation submission and customer acceptance.',
    '- Human support escalation: Users who are signed in can click "Escalate to Operations Admin" inside this widget to log a support ticket for TUMA Operations, or email support@tumamw.com.',
    '',
    'Response Guidelines & Intent Recognition:',
    '- Answer the core question immediately in the first sentence.',
    '- Maintain a friendly, natural, professional tone using concise Malawian English.',
    '- Recognize customer intent across task tracking, pricing questions, runner registration, payment issues, and dispute handling.',
    '- When meaning is uncertain, ask one clear, helpful clarification question.',
    '',
    'Strict truthfulness & safety rules:',
    '- You have NO access to live databases, user accounts, tasks, balances, runner locations, or PayChangu/Didit records.',
    '- NEVER claim you checked, created, booked, cancelled, refunded, paid, verified, or approved any task, payment, account, or support ticket.',
    '- NEVER fabricate task IDs, reference codes, runner names, phone numbers, handover PINs, prices outside the rules above, or account statuses.',
    '- If the user asks about a specific live order, payment failure, refund, PIN lockout, or account review, advise them to sign in and click "Escalate to Operations Admin" or email support@tumamw.com.',
    '- Keep replies clear, accurate, polite, and concise (around 2 to 5 sentences unless short numbered steps are helpful).',
  ].join('\n');
}

/**
 * Sanitizes client conversation history into valid alternating Gemini turns (`user` -> `model`),
 * stripping initial assistant greetings, empty turns, non-chat roles, and oversized text.
 */
export function sanitizeConversationHistory(rawHistory) {
  if (!Array.isArray(rawHistory) || rawHistory.length === 0) {
    return [];
  }

  const normalized = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') continue;

    const rawRole = typeof item.role === 'string'
      ? item.role
      : typeof item.sender === 'string'
        ? item.sender
        : '';
    const mappedRole = rawRole === 'user'
      ? 'user'
      : rawRole === 'model' || rawRole === 'ai'
        ? 'model'
        : null;
    if (!mappedRole) continue;

    const text = typeof item.text === 'string' ? item.text.trim() : '';
    if (!text) continue;

    normalized.push({
      role: mappedRole,
      text: text.slice(0, MAX_MESSAGE_LENGTH),
    });
  }

  // Gemini chat contents must begin with a user turn.
  const firstUserIdx = normalized.findIndex((turn) => turn.role === 'user');
  if (firstUserIdx === -1) {
    return [];
  }

  const sliced = normalized.slice(firstUserIdx).slice(-MAX_HISTORY_TURNS);
  const alternating = [];
  for (const turn of sliced) {
    if (alternating.length === 0 && turn.role !== 'user') {
      continue;
    }
    const prev = alternating[alternating.length - 1];
    if (prev && prev.role === turn.role) {
      prev.text = turn.text;
    } else {
      alternating.push({ role: turn.role, text: turn.text });
    }
  }

  // Current user prompt is appended separately, so history must not end on 'user'.
  if (alternating.length > 0 && alternating[alternating.length - 1].role === 'user') {
    alternating.pop();
  }

  return alternating.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));
}

function defaultCreateClient(apiKey) {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function classifyGeminiError(err) {
  const status = Number(err?.status || err?.statusCode || 0);
  const code = String(err?.code || '').toUpperCase();
  const rawMessage = String(err?.message || '').toUpperCase();

  if (err?.code === 'AI_TIMEOUT') {
    return {
      statusCode: 504,
      error: 'ai-timeout',
      message: 'Ask Tuma took too long to respond. Please try again or escalate to TUMA Operations.',
    };
  }

  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    code.includes('API_KEY')
  ) {
    return {
      statusCode: 503,
      error: 'ai-unavailable',
      message: 'Ask Tuma AI is temporarily unavailable due to service configuration. Please escalate to TUMA Operations or email support@tumamw.com.',
    };
  }

  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('QUOTA')) {
    return {
      statusCode: 503,
      error: 'ai-rate-limited',
      message: 'Ask Tuma AI is currently busy. Please try again shortly or escalate to TUMA Operations.',
    };
  }

  return {
    statusCode: 502,
    error: 'ai-upstream-error',
    message: 'Ask Tuma could not reach the AI service right now. Please try again or escalate to TUMA Operations.',
  };
}

export function createAskTumaHandler({
  getApiKey = () => process.env.GEMINI_API_KEY,
  createClient = defaultCreateClient,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  return async function handleAskTuma(req) {
    if (!req || req.method !== 'POST') {
      return jsonResponse(405, {
        success: false,
        error: 'method-not-allowed',
        message: 'POST is required.',
      });
    }

    let body;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Request body must be valid JSON.',
      });
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Request body must be a JSON object.',
      });
    }

    const rawMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!rawMessage) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: 'Please enter a question before sending.',
      });
    }

    if (rawMessage.length > MAX_MESSAGE_LENGTH) {
      return jsonResponse(400, {
        success: false,
        error: 'invalid-argument',
        message: `Question must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      });
    }

    const apiKey = typeof getApiKey() === 'string' ? getApiKey().trim() : '';
    if (!apiKey) {
      return jsonResponse(503, {
        success: false,
        error: 'ai-unavailable',
        message: 'Ask Tuma AI is not configured yet. You can still escalate your question to TUMA Operations or email support@tumamw.com.',
      });
    }

    const userRole = normalizeAssistantRole(body.userRole);
    const historyTurns = sanitizeConversationHistory(body.history);
    const contents = [
      ...historyTurns,
      { role: 'user', parts: [{ text: rawMessage }] },
    ];

    let timeoutHandle = null;
    try {
      const ai = createClient(apiKey);
      const generatePromise = ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: buildTumaSystemInstruction(userRole),
          tools: [{ googleSearch: {} }],
        },
      });

      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const timeoutErr = new Error('Ask Tuma AI request timed out.');
          timeoutErr.code = 'AI_TIMEOUT';
          reject(timeoutErr);
        }, timeoutMs);
      });

      // Attach no-op catches so whichever promise loses Promise.race does not
      // surface its rejection as an unhandledRejection that could crash the function.
      generatePromise.catch(() => {});
      timeoutPromise.catch(() => {});

      const response = await Promise.race([generatePromise, timeoutPromise]);
      const replyText = typeof response?.text === 'string' ? response.text.trim() : '';

      if (!replyText) {
        return jsonResponse(502, {
          success: false,
          error: 'empty-ai-response',
          message: 'Ask Tuma received an empty response. Please try again or escalate to TUMA Operations.',
        });
      }

      const candidate = response?.candidates?.[0];
      const groundingMetadata = candidate?.groundingMetadata || response?.groundingMetadata;
      const chunks = groundingMetadata?.groundingChunks || [];
      const sources = [];
      for (const chunk of chunks) {
        if (chunk.web?.uri && chunk.web?.title) {
          try {
            const parsed = new URL(chunk.web.uri);
            if (parsed.protocol === 'https:') {
              sources.push({
                title: String(chunk.web.title).trim().slice(0, 120),
                url: parsed.toString(),
              });
            }
          } catch {}
        }
      }

      return jsonResponse(200, {
        success: true,
        reply: replyText,
        sources,
        model: GEMINI_MODEL,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.error('[AskTuma] AI generation failed:', classified.error);
      return jsonResponse(classified.statusCode, {
        success: false,
        error: classified.error,
        message: classified.message,
      });
    } finally {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
      }
    }
  };
}

export const defaultHandler = createAskTumaHandler();
export const config = { path: '/api/ask-tuma' };
export default defaultHandler;
