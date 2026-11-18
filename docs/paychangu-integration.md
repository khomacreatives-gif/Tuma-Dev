# PayChangu Integration Architecture

## 1. Overview & Netlify Serverless Architecture
TUMA initiates secure PayChangu Standard Checkout payments through Netlify Serverless Functions:
- **Payment Initiation:** `POST /api/paychangu-init` (`netlify/functions/paychangu-init.js`)
- **Webhook Notification:** `POST /api/paychangu-webhook` (`netlify/functions/paychangu-webhook.mjs`)

The browser calls `/api/paychangu-init` with an authenticated Firebase ID token and `taskId`. The server-side function validates task ownership, calculates the authoritative service fee from the task category, travel range, and urgency (enforcing minimum K5,000 base fee and 80/20 runner/TUMA split), and creates `payment_intents/{txRef}` and `payment_locks/{taskId}` records in Firestore before calling PayChangu's `/payment` API with the secret key.

The browser loads the jQuery dependency required by PayChangu's popup script and provides its `#wrapper` target for the checkout iframe. It then sends PayChangu's public key and the server-issued `tx_ref` to the popup. It never receives the PayChangu secret.

## 2. Webhook Verification & Atomicity
The Netlify webhook endpoint (`/api/paychangu-webhook`) treats incoming webhook data as a notification:
1. **Fail-Closed Signature Verification:** Enforces HMAC-SHA256 signature verification using `PAYCHANGU_WEBHOOK_SECRET` and `crypto.timingSafeEqual`.
2. **Server-Side API Re-Verification:** Verifies the transaction with PayChangu's `verify-payment/{tx_ref}` API using `PAYCHANGU_SECRET_KEY`.
3. **Amount & Currency Enforcement:** Checks amount (`paidAmount >= expectedAmount`), MWK currency, and reference against the stored intent.
4. **Atomic Firestore Updates:** Updates the task (`paymentStatus: "verified"`), payment intent, and payment lock idempotently inside a Firestore transaction.

Client-side popup success is not payment confirmation; tasks are only marked paid after backend webhook verification succeeds.

## 3. Environment Configuration
Set the following environment variables in Netlify:
- `PAYCHANGU_SECRET_KEY`
- `PAYCHANGU_WEBHOOK_SECRET`
- `VITE_PAYCHANGU_PUBLIC_KEY`
- `VITE_PAYCHANGU_CALLBACK_URL` (pointing to `https://<domain>/api/paychangu-webhook`)
- `VITE_PAYCHANGU_RETURN_URL`
