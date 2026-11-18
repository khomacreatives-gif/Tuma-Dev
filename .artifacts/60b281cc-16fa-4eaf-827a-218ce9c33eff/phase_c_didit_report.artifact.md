# TUMA — Phase C: Didit Verification and Runner Approval Report

## 1. Full Onboarding Workflow
1. **User Registration & Account Creation:** User creates a Firebase Auth account.
2. **Runner Application:** Runner submits details (city hub, vehicle type, verification consent) via `submitRunnerApplication`.
3. **Didit Session Creation:** Backend (`netlify/functions/didit-session.mjs` / `createDiditSession`) calls `https://verification.didit.me/v3/session/` using workflow ID `bc635fa3-eb81-4844-ae8c-41fc5b42701a` and stable `vendor_data` (runner UID).
4. **Hosted Verification:** Frontend launches `DiditSdk.shared.startVerification({ url })`.
5. **Webhook Processing:** Didit sends signed webhooks (`x-signature-v2`) to `/api/didit-webhook` / `diditWebhook`.
6. **Webhook Validation:** Backend verifies HMAC-SHA256 signature, 300s freshness, and atomic `event_id` deduplication in Firestore.
7. **Identity Approval vs Operational Approval:** Didit approval (`Approved`) sets identity status to `approved`, but requires independent TUMA operational approval (`operationalApprovalStatus: 'approved'`) by an authorized admin before task claiming is permitted.
8. **Task Claim Eligibility:** Backend and Firestore rules strictly verify that a runner is authenticated, active, contact-verified, identity-approved by Didit, and operationally approved by TUMA.

## 2. Current Implementation Status
- Complete end-to-end integration across Netlify serverless functions, Firebase Auth, Firestore security rules, and React frontend verification button (`VerifyButton.tsx`).

## 3. Security Issues Found and Fixed
- **Self-Approval Prevention:** Enforced that runners cannot approve themselves or update their own profile verification/operational status.
- **Didit Bypass Prevention:** Ensured that Didit identity approval alone cannot authorize task claims without independent administrative operational sign-off.
- **Privacy Enforcement:** Ensured raw document scans, biometrics, and sensitive PII are not retained beyond compliance requirements.

## 4. Files Changed
- `netlify/functions/didit-session.mjs` — Netlify serverless session creator.
- `netlify/functions/didit-webhook.mjs` — V2 HMAC verified Netlify webhook handler.
- `src/components/verification/VerifyButton.tsx` — Web SDK client integration.
- `functions/index.js` — Cloud functions backup session and webhook handlers.

## 5. Sandbox Test Results
- **Functions Tests (`npm --prefix functions test`):** 14 / 14 passed successfully (including Didit V3 signature verification and session creation tests).
- **Firestore Security Rules & Vitest Suite (`npm test`):** 28 / 28 passed successfully.
- **Production Build (`npm run build`):** Built successfully.

## 6. Remaining Didit Configuration
- Production webhook destination registration and signing secret configuration (`DIDIT_WEBHOOK_SECRET`).

## 7. Remaining Admin Tasks
- Review runner applications in the Admin Command Center dashboard and perform independent operational approvals.

## 8. Any Limitations Preventing Real-World Use
- Requires live production API keys and registered production webhook endpoints on Didit Business Console.
