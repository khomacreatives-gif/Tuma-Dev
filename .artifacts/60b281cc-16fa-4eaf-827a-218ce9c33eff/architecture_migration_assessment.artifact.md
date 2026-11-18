# TUMA — Architecture Alignment Assessment & Migration Plan

## 1. Executive Summary & Architecture Comparison

### Current State vs. Target State
| Component | Current State | Target State (Netlify-Aligned) |
| :--- | :--- | :--- |
| **DNS & Domain** | Cloudflare | Cloudflare |
| **Frontend Hosting** | Netlify Hosting (`dist/`) | Netlify Hosting (`dist/`) |
| **Frontend App** | React + Vite (`src/`) | React + Vite (`src/`) |
| **Payments (PayChangu)** | Firebase Callable (`createPayChanguPaymentIntent`) & Netlify Function (`paychangu-init.js`) | **Netlify Function Only** (`netlify/functions/paychangu-init.js`) + PayChangu Webhook (`netlify/functions/paychangu-webhook.mjs` or existing webhook handler) |
| **Identity Verification (Didit)** | Firebase Callable (`createDiditSession`) & Netlify Function (`didit-session.mjs`) | **Netlify Function Only** (`netlify/functions/didit-session.mjs` & `netlify/functions/didit-webhook.mjs`) |
| **Authentication & Database** | Firebase Auth & Firestore | Firebase Auth & Firestore (accessed securely via Firebase Admin SDK in Netlify Functions) |
| **Firebase Plan** | Spark (Free Plan compatible) | Spark (Free Plan compatible — no Cloud Functions required for third-party APIs) |

---

## 2. Firebase Cloud Functions Classification
1. **Category A (PayChangu functions to move / already mirrored on Netlify):**
   - `createPayChanguPaymentIntent` (Callable) → Migrated to `netlify/functions/paychangu-init.js`.
   - `paychanguWebhook` (HTTP) → Can be mirrored or consolidated in `netlify/functions/paychangu-webhook.mjs`.
2. **Category B (Didit functions to move / already mirrored on Netlify):**
   - `createDiditSession` (Callable) → Migrated to `netlify/functions/didit-session.mjs`.
   - `diditWebhook` (HTTP) → Migrated to `netlify/functions/didit-webhook.mjs`.
3. **Category C (General TUMA application functions to retain or handle client-side/Firestore):**
   - Runner application submission, verification status checks, and admin reviews (`submitRunnerApplication`, `getRunnerVerificationStatus`, `listRunnerApplications`, `reviewRunnerApplication`) can either be handled directly via client Firestore SDK (protected by strict Firestore rules) or via Netlify Functions using Firebase Admin SDK.
4. **Category D (Old or duplicated functions to eventually retire):**
   - Firebase Cloud Functions will be retired from active deployment once Netlify Functions are fully verified and tested, enabling TUMA to remain entirely on the Firebase Spark (free) plan without triggering Cloud Functions invocation costs or requiring a paid Firebase plan.

---

## 3. Required Netlify Functions
1. `netlify/functions/paychangu-init.js` — Payment initialization (Amount validation, `tx_ref` generation, PayChangu API communication).
2. `netlify/functions/paychangu-webhook.mjs` — PayChangu payment confirmation webhook handler (HMAC signature verification, idempotency, Firestore transaction updates).
3. `netlify/functions/didit-session.mjs` — Didit KYC V3 session creator (Firebase token verification, `bc635fa3-eb81-4844-ae8c-41fc5b42701a` workflow ID, `vendor_data` binding).
4. `netlify/functions/didit-webhook.mjs` — Didit V3 webhook listener (`x-signature-v2` HMAC verification, 300s freshness, `event_id` deduplication, Firestore runner verification status updates).

---

## 4. Environment Variables Required in Netlify Dashboard
- `DIDIT_API_KEY` (Server-only secret)
- `DIDIT_WEBHOOK_SECRET` (Server-only secret)
- `PAYCHANGU_SECRET_KEY` (Server-only secret)
- `PAYCHANGU_WEBHOOK_SECRET` (Server-only secret)
- `FIREBASE_SERVICE_ACCOUNT_KEY` (or standard Firebase Admin SDK credentials JSON string for Firestore / Auth verification in Netlify Functions)
