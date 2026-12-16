# PayChangu Integration Architecture

## 1. Overview & Netlify Serverless Architecture
TUMA initiates secure PayChangu Standard Checkout payments through Netlify Serverless Functions:

- **Payment Initiation:** `POST /api/paychangu-init` (`netlify/functions/paychangu-init.js`)
- **Dashboard Webhook (Server-to-Server):** `POST /api/paychangu-webhook` (`netlify/functions/paychangu-webhook.mjs`)
- **Customer Browser Callback:** `GET /api/paychangu-callback` (`netlify/functions/paychangu-callback.js`)

The browser calls `/api/paychangu-init` with an authenticated Firebase ID token and `taskId`. The server-side function validates task ownership, calculates the authoritative service fee from the task category, travel range, and urgency (enforcing minimum K5,000 base fee and 80/20 runner/TUMA split), and creates `payment_intents/{txRef}` and `payment_locks/{taskId}` records in Firestore before calling PayChangu's `/payment` API with the secret key.

The browser loads the jQuery dependency required by PayChangu's popup script and provides its `#wrapper` target for the checkout iframe. It then sends PayChangu's public key and the server-issued `tx_ref` to the popup. It never receives the PayChangu secret.

## 2. Three Distinct URL Responsibilities

### A. Dashboard Webhook URL (Static, PayChangu Merchant Dashboard)
- **Endpoint:** `https://tumamw.com/api/paychangu-webhook`
- **Method:** POST only
- **Purpose:** Receives server-to-server IPN notifications from PayChangu for all payment events (success, failure, reversal, refund, chargeback).
- **Security:** HMAC-SHA256 signature verification + provider-side API re-verification.
- **Authority:** **Authoritative settlement handler** — updates payment intent, task, and lock records atomically.

### B. Transaction-Level Callback URL (Per-Payment, Browser Redirect)
- **Endpoint:** `https://tumamw.com/api/paychangu-callback`
- **Method:** GET (browser redirect after payment)
- **Purpose:** Receives the customer's browser redirect from PayChangu after payment completion, cancellation, or failure.
- **Security:** No signature (browser request). Verifies transaction server-side via PayChangu API before redirecting.
- **Authority:** **Informational only** — does NOT modify payment state. Redirects customer to appropriate workspace with payment status query parameters.

### C. Transaction-Level Return URL (Customer-Facing Fallback)
- **Customer tasks:** `https://tumamw.com/customer?payment=returned`
- **Runner promotions:** `https://tumamw.com/runner?payment=returned`
- **Purpose:** Fallback URL used when `callback_url` is not invoked (e.g., customer closes browser, payment abandoned).
- **Behavior:** Opens the appropriate workspace modal; payment status displayed via real-time Firestore subscription.

## 3. Webhook Verification & Atomicity
The Netlify webhook endpoint (`/api/paychangu-webhook`) treats incoming webhook data as a notification:
1. **Fail-Closed Signature Verification:** Enforces HMAC-SHA256 signature verification using `PAYCHANGU_WEBHOOK_SECRET` and `crypto.timingSafeEqual`.
2. **Server-Side API Re-Verification:** Verifies the transaction with PayChangu's `verify-payment/{tx_ref}` API using `PAYCHANGU_SECRET_KEY`.
3. **Amount & Currency Enforcement:** Checks amount (`paidAmount === expectedAmount` — exact match, overpayment is rejected for review), MWK currency, and reference against the stored intent.
4. **Atomic Firestore Updates:** Updates the task (`paymentStatus: "verified"`), payment intent, and payment lock idempotently inside a Firestore transaction.

Client-side popup success is not payment confirmation; tasks are only marked paid after backend webhook verification succeeds.

## 4. Callback Handler Behavior
The callback handler (`/api/paychangu-callback`):
1. Accepts GET requests with `tx_ref` query parameter.
2. Fetches payment intent from Firestore to determine expected amount and intent type.
3. Calls PayChangu `verify-payment/{tx_ref}` API for server-side verification.
4. **Does not modify any payment records** — authoritative settlement remains with the webhook.
5. Redirects customer to appropriate workspace (`/customer` or `/runner`) with status query parameters:
   - `payment_status=verified|pending|failed|unknown`
   - `tx_ref=<reference>`
   - `payment_duplicate=true` (if already verified)
   - `payment_verification=unavailable` (if provider API fails)

## 5. Concurrency Safety
When the browser callback and dashboard webhook arrive nearly simultaneously for the same transaction:
- Both perform independent server-side verification with PayChangu.
- The webhook applies the authoritative settlement (idempotent via `processedSettlementEventKeys`).
- The callback only redirects; it never writes payment state.
- Result: Payment settled exactly once, no conflicting states.

## 6. Environment Configuration
Set the following environment variables in Netlify:

### Required
- `PAYCHANGU_SECRET_KEY` — Used by both init and webhook/callback for API calls.
- `PAYCHANGU_WEBHOOK_SECRET` — Used by webhook for HMAC signature verification.

### Optional (with safe production defaults)
- `PAYCHANGU_CALLBACK_URL` — Default: `https://tumamw.com/api/paychangu-callback`
- `PAYCHANGU_RETURN_URL` — Default: `https://tumamw.com/customer?payment=returned`
- `PAYCHANGU_RUNNER_RETURN_URL` — Default: `https://tumamw.com/runner?payment=returned`

### Frontend Build-Time (Vite)
- `VITE_PAYCHANGU_PUBLIC_KEY` — PayChangu public key for popup checkout fallback.
- `VITE_PAYCHANGU_CALLBACK_URL` — Optional override for popup `callback_url`.
- `VITE_PAYCHANGU_RETURN_URL` — Optional override for popup `return_url`.

## 7. Firebase Callable Path (`createPaySchanguPaymentIntent`)
The Firebase Callable Cloud Function in `functions/index.js` remains as an alternative initialization path. It now uses the same canonical callback URL:
- `callback_url`: `https://tumamw.com/api/paychangu-callback` (via `PAYCHANGU_CALLBACK_URL` env var)
- `return_url`: `https://www.tumamw.com/customer?payment=returned` (via `PAYCHANGU_RETURN_URL` env var)

Both Netlify and Firebase paths share the same authoritative webhook settlement at `/api/paychangu-webhook`.

## 8. Staging & Local Development
- **Staging:** Requires separate Netlify preview deployment with `PAYCHANGU_CALLBACK_URL` pointing to the preview domain's `/api/paychangu-callback`. PayChangu dashboard webhook cannot target preview URLs directly; use a tunnel or staging-specific webhook configuration.
- **Local/Emulator:** PayChangu callbacks cannot reach `localhost`. Use a tunnel (ngrok, Cloudflare) with `PAYCHANGU_CALLBACK_URL` set to the tunnel URL for local testing.