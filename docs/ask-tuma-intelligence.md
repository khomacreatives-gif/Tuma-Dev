# TUMA Ask AI Assistant Intelligence Guide (Priority 6, Phase 4, Stage 2)

## 1. Verified Knowledge Sources & Platform Facts
* **Regions:** Lilongwe, Blantyre, Zomba, and Mzuzu (Malawi).
* **Currency:** Strictly Malawian Kwacha (MWK).
* **Errand Pricing & Commission:** Minimum base service fee MWK 5,000 + distance allowance (MWK 1,500 to MWK 6,500 depending on distance/zone) + optional urgency fees (MWK 1,000 same-day, MWK 2,500 express) + handling surcharges. 80% runner / 20% TUMA commission split. Shopping/item budgets are separate.
* **Payments:** PayChangu standard checkout. Digital wallet top-ups are inactive for live payments.
* **Handover Security:** 4-digit PIN verified upon delivery (3-attempt lockout).
* **Runner Verification:** Email verification -> Didit National ID check -> TUMA Operations approval.
* **Online Services:** Catalog browsing -> project requests -> quotations (min K5,000 service fee or 15%) -> acceptance -> delivery & review.
* **Human Support Escalation:** In-widget escalation to `/support_tickets` or `support@tumamw.com`.

---

## 2. AI Information Retrieval
* **Integration:** `netlify/functions/ask-tuma.mjs` calls Gemini server-side through `@google/genai`. Required server env: `GEMINI_API_KEY`; optional `GEMINI_MODEL` (defaults to `gemini-3.6-flash`). The API key never reaches the browser; the client only calls `/api/ask-tuma`.
* **Grounding:** Answers are guided by `buildTumaSystemInstruction`, which contains the verified TUMA facts below and forbids inventing live order, payment, account or database state.
* **Retrieval Hierarchy:**
  1. **Priority 1 (Official TUMA Information):** TUMA platform facts, pricing rules, and safety protocols take precedence.
  2. **Priority 2 (Human Support):** Account-specific or live-record questions are routed to authenticated Operations support or `support@tumamw.com`.
* **Privacy & Security:** Private TUMA records (task statuses, account balances, runner GPS, payout statuses) are never sent to an external provider.

---

## 3. Hallucination & Privacy Protection
* **Strict Negative Constraints:** The AI has **NO** access to live user databases, accounts, task records, balances, or GPS. It never claims to have checked, created, booked, cancelled, refunded, or paid anything.
* **Escalation Path:** Directs live account-specific issues, payment failures, or disputes to sign in and click "Escalate to Operations Admin" or email `support@tumamw.com`.
