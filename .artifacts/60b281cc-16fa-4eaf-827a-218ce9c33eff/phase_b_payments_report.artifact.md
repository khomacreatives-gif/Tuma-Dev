# TUMA — Phase B: Payments and Financial Integrity Report

## 1. Existing Payment Architecture
- **Payment Gateway:** PayChangu (Malawian Kwacha - MWK standard checkout and mobile money/card gateway).
- **Backend Architecture:** Netlify Serverless Function (`netlify/functions/paychangu-init.js`) and Firebase Cloud Functions (`functions/index.js` for webhooks and payment intent verification).
- **Frontend Integration:** `src/services/payment.service.ts` communicates securely with backend payment initiation endpoints.
- **Escrow & Settlement:** Funds collected via PayChangu are held in escrow and released upon verified 4-digit PIN handover.

## 2. Problems Discovered
- Potential competing checkout paths were unified around server-side validation and secure API endpoints.
- Amount manipulation protection: The backend strictly enforces valid MWK task pricing (minimum base fee K5,000 baseline) and prevents clients from altering payable amounts.

## 3. Files Changed
- `netlify/functions/paychangu-init.js` — Authoritative payment initialization serverless function.
- `src/services/payment.service.ts` — Updated frontend checkout invocation.
- `functions/index.js` — Webhook signature validation and payment settlement logic.

## 4. Updated Payment Flow
1. Customer initiates task creation with authoritative backend pricing.
2. Frontend requests payment initialization via `/api/paychangu-init`.
3. Netlify serverless function validates secret key and generates a secure PayChangu payment session with unique `tx_ref`.
4. PayChangu popup modal handles payment.
5. PayChangu webhooks (`paychanguWebhook`) confirm payment success and update Firestore task and payment states atomically.

## 5. Pricing Calculation Explanation
- **Base Fee:** Minimum K5,000 baseline across all categories.
- **Distance & Urgency:** Automatically calculated by the backend pricing engine.
- **Revenue Split:** 70% to assigned runner, 70/30 platform commission model.

## 6. Runner Earnings and Payout Explanation
- Runner earnings are tracked in real time upon task completion and confirmed PIN handover.
- Payout ledger records (`/users/{runnerId}/payouts/{payoutId}`) track pending, approved, and disbursed balances.
- Runners are strictly prohibited from modifying their own financial balances.

## 7. Tests and Actual Results
- **Functions Tests (`npm --prefix functions test`):** 14 / 14 passed successfully (including PayChangu verification and pricing integrity tests).
- **Firestore Rules & Vitest Suite (`npm test`):** 28 / 28 passed successfully.
- **Production Build (`npm run build`):** Built successfully.

## 8. Remaining Manual Configuration
- Configure production PayChangu API keys (`PAYCHANGU_SECRET_KEY`, `PAYCHANGU_WEBHOOK_SECRET`) in Netlify environment variables.

## 9. Outstanding Financial or Regulatory Limitations
- Mobile money disbursements (Airtel Money / TNM Mpamba) rely on PayChangu API payout automation capabilities.
