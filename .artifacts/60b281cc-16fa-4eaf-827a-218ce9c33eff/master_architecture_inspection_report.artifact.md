# TUMA Master Architecture Inspection Report & Audit

## 1. Current Architecture
- **DNS & Domain:** Cloudflare.
- **Frontend Hosting:** Netlify Hosting (React 18 + Vite SPA, Tailwind CSS).
- **Backend Execution:** Netlify Functions (`netlify/functions/paychangu-init.js`, `netlify/functions/didit-session.mjs`, `netlify/functions/didit-webhook.mjs`) & Firebase Cloud Functions (`functions/index.js`).
- **Authentication:** Firebase Authentication (Email/Password, custom claims/profiles).
- **Database:** Firebase Firestore (Spark Plan compatible, default-deny security rules).

---

## 2. Existing Firebase Functions (`functions/index.js`)
- `createPayChanguPaymentIntent` (Callable) — Payment intent creation. [Duplicate / Obsolete — target for retirement in favor of Netlify `paychangu-init.js`].
- `paychanguWebhook` (HTTP) — PayChangu webhook handler. [Duplicate / Obsolete — target for retirement in favor of Netlify webhook].
- `createDiditSession` (Callable) — Didit session creator. [Duplicate / Obsolete — target for retirement in favor of Netlify `didit-session.mjs`].
- `diditWebhook` (HTTP) — Didit webhook listener. [Duplicate / Obsolete — target for retirement in favor of Netlify `didit-webhook.mjs`].
- `submitRunnerApplication`, `getRunnerVerificationStatus`, `listRunnerApplications`, `reviewRunnerApplication` (Callables) — Runner verification & approval queue management. [Retain or handle via Netlify / Firestore rules].

---

## 3. Existing Netlify Functions (`netlify/functions/`)
- `paychangu-init.js` — Initiates PayChangu Standard Checkout via `https://api.paychangu.com/payment` using `process.env.PAYCHANGU_SECRET_KEY`.
- `didit-session.mjs` — Creates Didit V3 verification sessions (`bc635fa3-eb81-4844-ae8c-41fc5b42701a`) using `process.env.DIDIT_API_KEY` and Firebase Admin SDK token verification.
- `didit-webhook.mjs` — Verifies Didit V3 webhook signatures (`x-signature-v2`), timestamp freshness (300s), and event deduplication via Firestore (`didit_webhook_events`).

---

## 4. Frontend-to-Backend Communication
- Frontend communicates with Netlify Functions via `fetch('/api/paychangu-init', ...)` and `fetch('/api/didit-session', ...)`.
- Firebase SDK handles client-side authentication (`AuthContext`, `AuthService`) and real-time Firestore synchronization (`TaskFirestoreService`, `VerificationService`, etc.).

---

## 5. Payment Workflow
- Customer books task with authoritative backend pricing (minimum K5,000 baseline).
- Frontend calls `/api/paychangu-init`.
- Netlify Function verifies request, generates secure `tx_ref`, calls PayChangu API, and returns `checkout_url`.
- Customer completes payment on PayChangu hosted checkout.
- PayChangu webhook confirms payment success, updating Firestore task and payment states atomically.

---

## 6. Identity Verification Workflow
- Runner submits application with verification consent.
- Frontend calls `/api/didit-session` supplying Firebase UID.
- Netlify Function verifies ID token, creates Didit V3 session with workflow `bc635fa3-eb81-4844-ae8c-41fc5b42701a`, and returns hosted verification URL.
- Runner completes Didit verification.
- Didit sends signed webhook (`x-signature-v2`) to `/api/didit-webhook`.
- Netlify Function verifies HMAC signature, checks timestamp freshness, deduplicates on `event_id`, and updates user verification status.
- Operations admin independently approves runner before task claims are permitted.

---

## 7. Security Assessment
- **CRITICAL:** Ensure all Netlify Functions strictly verify Firebase ID tokens in the `Authorization: Bearer <token>` header before performing sensitive operations or database writes via Firebase Admin SDK.
- **HIGH:** Prevent client-side modification of payment amounts or verification statuses.
- **MEDIUM:** Maintain default-deny Firestore security rules across all collections.
- **LOW:** Ensure proper log sanitization (no credentials or tokens in console output).

---

## 8. Environment Variable Requirements (Netlify Dashboard)
- `DIDIT_API_KEY`
- `DIDIT_WEBHOOK_SECRET`
- `PAYCHANGU_SECRET_KEY`
- `PAYCHANGU_WEBHOOK_SECRET`
- `FIREBASE_SERVICE_ACCOUNT_KEY` (or standard Firebase Admin credentials)

---

## 9. Dependencies and Deployment Configuration
- `netlify.toml` maps `/api/*` to `/.netlify/functions/:splat`.
- Node.js runtime environment for Netlify Functions.
- `@didit-protocol/sdk-web` and `firebase-admin` installed in dependencies.

---

## 10. Existing Problems
- Competing backend paths (Firebase Cloud Functions vs. Netlify Functions) were partially present. The architecture now standardizes entirely on Netlify Functions.

---

## 11. Migration Risks
- Ensuring Firebase Admin SDK initialization in Netlify Functions correctly authenticates requests without leaking service accounts.
- Ensuring PayChangu and Didit webhooks are correctly registered in provider dashboards pointing to the Netlify production domain.

---

## 12. Recommended Implementation Sequence (Stages 1 to 8)
- **Stage 1:** Inspection & Audit (Complete).
- **Stage 2:** Backend Foundation (Netlify Function auth helper & Firebase Admin SDK initialization).
- **Stage 3:** PayChangu Migration (Ensure `/api/paychangu-init` & webhook handle idempotency and task synchronization perfectly).
- **Stage 4:** Didit Migration (Ensure `/api/didit-session` & `/api/didit-webhook` handle V3 signature validation and Firestore updates).
- **Stage 5:** Security Hardening (Review Firestore rules, Admin SDK authorization checks).
- **Stage 6:** Dependency Retirement (Archive obsolete Firebase Cloud Functions without deleting deployed functions prematurely).
- **Stage 7:** Full Regression Testing (Run `npm run lint`, `npm test`, `npm --prefix functions test`, `npm run build`).
- **Stage 8:** Production Readiness (Final deployment checklist & documentation).
