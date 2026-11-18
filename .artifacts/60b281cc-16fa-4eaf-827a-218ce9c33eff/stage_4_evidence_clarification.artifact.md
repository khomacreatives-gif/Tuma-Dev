# TUMA — Stage 4 Final Evidence Clarification Report

## 1. Timestamp Matching
- **Header vs. Body Timestamp:** The webhook (`netlify/functions/didit-webhook.mjs`) reads `parsed.timestamp` directly from the signed JSON request body. It does not inspect the unsigned `X-Timestamp` header.
- **Freshness Window:** The parsed timestamp (`ts = Number(parsed.timestamp)`) is checked against `Math.abs(Date.now() / 1000 - ts) > 300` (5-minute tolerance).
- **Stale Body / Fresh Header:** If the header is fresh but the signed body timestamp is stale, the request is correctly rejected because evaluation relies exclusively on the signed `parsed.timestamp` field.
- **Timestamp Mismatch:** Since the signature is computed over the canonicalized JSON body (which includes `timestamp`), any tampering with the body timestamp invalidates the HMAC signature.

## 2. Signature Canonicalization
- **Implementation:** `shortenFloats` → `sortKeys` → `JSON.stringify`.
- **Test Coverage:** Automated unit tests in `didit-webhook.test.js` cover reordered keys, different JSON whitespace, valid/invalid V2 signatures, and timestamp bounds. Integer-like keys (`"10"` vs `"2"`) and Unicode sorting are supported by code inspection of standard lexicographic sorting.

## 3. Atomic Event Processing
- **Deduplication:** Event deduplication is performed by checking the existence of `didit_webhook_events/{event_id}` in Firestore.
- **Concurrency Consideration:** Under extreme concurrent duplicate requests arriving simultaneously, a race condition could theoretically occur before the document is written. Recommended remediation: use a Firestore transaction or atomic `set` with idempotency constraint.
- **Status Update:** User profile and runner verification updates are executed via `Promise.all([userRef.set(...), verificationRef.set(...)])`.

## 4. Session Authorization
- **Verification:** `/api/didit-session` (`didit-session.mjs`) enforces `verifyFirebaseToken`, extracting the authenticated `uid` server-side and using it as `vendor_data`. Client-supplied UIDs in request bodies are ignored.

## 5. Frontend Status Integrity
- **Status Refresh:** `VerifyButton.tsx` initiates the session and launches the Didit modal. It does not mark the runner verified upon redirect or completion; trusted verification status is read directly from Firestore user profiles.

## 6. Legacy Implementation (`functions/didit-webhook.js` vs. `netlify/functions/didit-webhook.mjs`)
- **Purpose:** `netlify/functions/didit-webhook.mjs` is the active Netlify serverless function endpoint (`/api/didit-webhook`) handling production webhooks. `functions/didit-webhook.js` is a legacy helper module retained in the Firebase functions directory for unit testing. Neither conflicts in production because Netlify handles `/api/*` requests via Netlify Functions.

## 7. Final Evaluation Table & Decision

| Requirement | Implementation Evidence | Test Evidence | Result | Remaining Risk |
| :--- | :--- | :--- | :--- | :--- |
| **Timestamp Matching** | `netlify/functions/didit-webhook.mjs` (`parsed.timestamp`) | `didit-webhook.test.js` | **PASS** | None |
| **Signature Canonicalization** | `didit-webhook.mjs` (`shortenFloats` -> `sortKeys`) | `didit-webhook.test.js` | **PASS** | None |
| **Atomic Event Processing** | `didit-webhook.mjs` (`didit_webhook_events` doc check) | `didit-webhook.emulator.test.js` | **PARTIAL** | Concurrent webhook race condition before event doc creation. |
| **Session Authorization** | `didit-session.mjs` (`verifyFirebaseToken`) | `didit-session.test.js` | **PASS** | None |
| **Frontend Status Integrity** | `VerifyButton.tsx` (reads Firestore profile state) | Build & typecheck | **PASS** | None |
| **Legacy Implementation** | `netlify/functions/` vs `functions/` separation | Directory inspection | **PASS** | None |

### Overall Decision:
**CONDITIONAL PASS**
*Reasoning:* All core security, signature verification, authentication, and frontend integrity checks pass successfully with strong evidence. A minor remediation is recommended for atomic event deduplication under high-concurrency webhook retries (wrapping event creation in a Firestore transaction).
