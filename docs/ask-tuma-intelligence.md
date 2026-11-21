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

## 2. Controlled Internet Information Retrieval (Google Search Grounding)
* **Integration:** Implemented via Google's native Search Grounding (`tools: [{ googleSearch: {} }]`) using the `@google/genai` SDK on the server-side (`netlify/functions/ask-tuma.mjs`).
* **Retrieval Hierarchy:** 
  1. **Priority 1 (Official TUMA Information):** TUMA platform facts, pricing rules, and safety protocols always take precedence over external search results.
  2. **Priority 2 (Reliable External Sources):** Official government, regulatory, and authoritative public sources (e.g. Reserve Bank of Malawi, Government of Malawi) are preferred when answering public Malawian questions.
* **Source Validation:** All returned URLs are validated server-side. Only valid HTTPS schemes and recognized chunks are passed to the frontend for citation display.
* **Privacy & Security:** Private TUMA records (task statuses, account balances, runner GPS, payout statuses) never trigger external web searches; users are directed to authenticated human support.

---

## 3. Hallucination & Privacy Protection
* **Strict Negative Constraints:** The AI has **NO** access to live user databases, accounts, task records, balances, or GPS. It never claims to have checked, created, booked, cancelled, refunded, or paid anything.
* **Escalation Path:** Directs live account-specific issues, payment failures, or disputes to sign in and click "Escalate to Operations Admin" or email `support@tumamw.com`.
