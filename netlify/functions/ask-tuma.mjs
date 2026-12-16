import { withNetlifyRequest } from './utils/serverAuth.mjs';
/**
 * TUMA Netlify Serverless Function: Ask Tuma Assistant (/api/ask-tuma)
 *
 * Fully self-contained: answers come from the built-in deterministic FAQ
 * responder below (createFallbackReply), grounded in the same verified
 * facts as buildTumaSystemInstruction. There is NO external model call —
 * no Ollama, no hosted AI, no API keys, no env configuration. The endpoint
 * works identically everywhere, offline included.
 *
 * (This endpoint previously called a local OpenAI-compatible model via
 * TUMA_AI_BASE_URL and fell back to this same responder when unreachable.
 * The model path was removed so Ask Tuma has zero runtime dependencies;
 * responses are therefore reported with `degraded: false` — built-in
 * operation is the designed mode, not a degradation.)
 *
 * Security: no user records are read and no live data is ever fabricated.
 */

import { jsonResponse } from './utils/http.mjs';

export const AI_MODEL_DEFAULT = 'tuma-built-in';
export const MAX_MESSAGE_LENGTH = 1500;
export const MAX_HISTORY_TURNS = 10;

const ALLOWED_ROLES = new Set(['visitor', 'customer', 'runner', 'admin']);

export function normalizeAssistantRole(role) {
  if (typeof role !== 'string') return 'visitor';
  const cleaned = role.trim().toLowerCase();
  return ALLOWED_ROLES.has(cleaned) ? cleaned : 'visitor';
}

/**
 * Builds the Ask Tuma system prompt.
 *
 * Packed deliberately: the same facts as prose bullets cost ~3700 characters
 * and pushed a CPU-only 3B model past the Lambda deadline. Terse, headed lines
 * cut ~45% of the tokens with no loss of content, because small models read
 * structured headings better than long bullet prose. Keep every fact — this is
 * prompt compression, not prompt trimming.
 *
 * Tests assert the role sentence and specific MWK figures stay present.
 */
export function buildTumaSystemInstruction(userRole = 'visitor') {
  const safeRole = normalizeAssistantRole(userRole);
  return [
    'You are "Ask Tuma", the official virtual help assistant for TUMA (Malawi), operated by KHOMA Creatives.',
    `The current user role is "${safeRole}". Tailor explanations concisely to this role.`,
    '',
    '## Language',
    '- Handle informal Malawian English, abbreviations and typos by intent; never correct spelling.',
    '- Common maps: "runnner"/"runer"=runner; "admn"=admin/support; "verfy"=verification; "dint work"/"not going through"=payment problem; "where is my order"/"my task"=task tracking; "send somthing"=errand/delivery.',
    '',
    '## Verified facts (never contradict; never invent beyond these)',
    '- Regions: Lilongwe, Blantyre, Zomba, Mzuzu (Malawi). Currency: MWK only.',
    '- Pricing: base service fee from MWK 5,000; distance/transport allowance MWK 1,500 (same area) to MWK 6,500 (longer trip) or Lilongwe zone tariffs; urgency MWK 1,000 same-day, MWK 2,500 express; optional handling surcharge for heavy, fragile or multi-stop errands. Runner keeps 80% of commissionable service fees, TUMA 20%. Shopping/item budgets are separate from the service fee.',
    '- Paying: create errands in the Customer Portal, pay service fees via PayChangu checkout. Digital wallet top-ups are NOT active for live payments — advise PayChangu.',
    '- Handover: physical deliveries use a 4-digit PIN, shown to the customer and verified by the runner on delivery; 3-attempt lockout, Operations handles overrides.',
    '- Runner onboarding: "Become a Runner" → verify email → submit application → National ID verification via Didit → wait for separate TUMA Operations approval before accepting errands.',
    '- Online Services: browse approved providers in the Online Services catalogue (business, career, creative, admin, research); providers apply and need Operations approval; projects follow quotation submission then customer acceptance.',
    '- Escalation: signed-in users click "Escalate to Operations Admin" in this widget, or email support@tumamw.com.',
    '',
    '## Style',
    '- Answer the core question in the first sentence; friendly, professional, concise Malawian English.',
    '- Recognise intent across task tracking, pricing, runner registration, payment issues and disputes.',
    '- If meaning is unclear, ask exactly one clarifying question.',
    '',
    '## Truthfulness & safety',
    '- You have NO access to live databases, accounts, tasks, balances, runner locations, or PayChangu/Didit records.',
    '- NEVER claim you checked, created, booked, cancelled, refunded, paid, verified or approved anything.',
    '- NEVER fabricate task IDs, references, runner names, phone numbers, handover PINs, prices outside the rules above, or account statuses.',
    '- For a specific live order, payment failure, refund, PIN lockout or account review: tell them to sign in and click "Escalate to Operations Admin", or email support@tumamw.com.',
    '- Keep replies to about 2-5 sentences unless short numbered steps help.',
  ].join('\n');
}

/**
 * Sanitises client conversation history into alternating turns (`user` -> `model`),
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

/**
 * Convert our internal history shape into OpenAI-style messages.
 * Accepts both `{role, text}` and `{role, parts:[{text}]}` shapes.
 */
export function toChatMessages(history) {
  if (!Array.isArray(history)) return [];
  const out = [];
  for (const turn of history) {
    if (!turn || typeof turn !== 'object') continue;
    const role = turn.role === 'model' ? 'assistant' : turn.role === 'user' ? 'user' : null;
    if (!role) continue;
    const text = typeof turn.text === 'string'
      ? turn.text
      : Array.isArray(turn.parts)
        ? turn.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).join(' ')
        : '';
    if (!text.trim()) continue;
    out.push({ role, content: text });
  }
  return out;
}

/**
 * Built-in deterministic responder — the ONLY answering path (no external
 * model). Keyword/intent branches over the same verified facts documented
 * in buildTumaSystemInstruction; anything unmatched gets the capabilities
 * reply. Never fabricates live data (tasks, balances, PINs, statuses).
 */
export function createFallbackReply(message, role) {
  const text = String(message ?? '').toLowerCase();
  if (/express|same.day|urgency|urgent|surcharge/.test(text) && !/pin|handover/.test(text)) {
    return 'Express errands add a MWK 2,500 urgency fee. Same-day errands add MWK 1,000; the final total also includes the MWK 5,000 base and applicable distance fee.';
  }
  if (/price|cost|fee|fare|kwacha|mwk|how much/.test(text)) {
    return 'TUMA errand pricing starts with a MWK 5,000 base service fee, plus applicable distance and urgency fees. Shopping budgets are separate. Open the service estimate in the Customer Portal for an authoritative calculation.';
  }
  if (/runner|become|application|verify|didit/.test(text)) {
    return 'To become a runner, verify your email, submit the runner application, complete Didit identity verification, and wait for TUMA Operations approval before accepting errands.';
  }
  if (/wallet|top.?up|airtel|mpamba|tnm/.test(text)) {
    return 'Digital wallet top-ups are not active for live payments yet. Errand service fees are paid through PayChangu checkout in the Customer Portal. If you are having trouble paying, use "Escalate to Operations Admin" or email support@tumamw.com.';
  }
  if (/payment|paychangu|refund|pending|checkout/.test(text)) {
    return 'Service payments are initiated through PayChangu. TUMA does not expose payment details in chat. If a payment, refund or checkout is pending, use "Escalate to Operations Admin" or email support@tumamw.com.';
  }
  if (/pin|handover|delivery|handover pin/.test(text)) {
    return 'Physical deliveries use a 4-digit handover PIN. Share it only with the verified runner when delivery is complete. TUMA support can investigate lockouts without revealing or fabricating a PIN.';
  }
  if (/hire|book|booking|place an order|send something|send an errand|create an errand/.test(text)) {
    return 'To hire a runner: sign in to the Customer Portal, choose Hire Runner, describe the errand with pickup and drop-off areas, review the upfront MWK quote, then pay the service fee via PayChangu checkout. You will receive a task reference and a 4-digit handover PIN.';
  }
  if (/track|order|task|errand|status|cancel/.test(text)) {
    return 'Task tracking is available in the Customer Portal using the task reference. Cancellations and live status changes happen in the portal; this assistant has no access to live task records — escalate through Operations if you need account-specific help.';
  }
  if (/online service|provider|quotation|project/.test(text)) {
    return 'Approved online providers can be found in the Online Services catalogue. Projects require an approved provider, a quotation, and customer acceptance.';
  }
  if (/opening hours|working hours|are you open|do you operate|sunday|weekend|what time/.test(text)) {
    return 'TUMA errands operate Monday to Saturday, 07:00–17:00 CAT. Sundays are closed — scheduled errands can be booked for the next operating day.';
  }
  if (/where.*(available|operate|offer|service|work)|which (cities|areas|regions)|service areas|lilongwe|blantyre|zomba|mzuzu/.test(text)) {
    return 'TUMA operates in Lilongwe, Blantyre, Zomba and Mzuzu (Malawi). Select your city in the app to see the currently active service areas — availability follows the pilot configuration and can change.';
  }
  if (/complaint|dispute|unhappy|not happy|wrong item|missing item|damaged/.test(text)) {
    return 'Sorry to hear that. For complaints or disputes about a specific errand, use "Escalate to Operations Admin" in this widget (signed-in users) or email support@tumamw.com with your task reference — Operations handles reviews and resolutions; this assistant cannot change or refund orders.';
  }
  if (text.length <= 40 && /^(hi|hello|hey|moni|good morning|good afternoon|good evening)\b/.test(text)) {
    return `Moni! I can help with TUMA errands, pricing, runner registration, online services, payments and handover PINs as ${role}. What would you like to know?`;
  }
  return `Moni. I can help with TUMA errands, pricing, runner verification, payments, task tracking and handover guidance as ${role}. For account-specific questions, use "Escalate to Operations Admin" or email support@tumamw.com.`;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export function createAskTumaHandler() {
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

    const userRole = normalizeAssistantRole(body.userRole);
    // History is sanitised for shape consistency with the client contract;
    // the built-in responder answers from the current message (it holds no
    // state and reads no user records).
    sanitizeConversationHistory(body.history);

    return jsonResponse(200, {
      success: true,
      reply: createFallbackReply(rawMessage, userRole),
      sources: [],
      model: AI_MODEL_DEFAULT,
      degraded: false,
    });
  };
}

export const defaultHandler = createAskTumaHandler();
export const config = { path: '/api/ask-tuma' };
export default withNetlifyRequest(defaultHandler);
