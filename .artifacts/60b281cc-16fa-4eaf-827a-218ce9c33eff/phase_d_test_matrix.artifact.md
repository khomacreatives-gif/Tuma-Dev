# TUMA — Phase D: Full Security and Functional Testing Test Matrix

## Test Matrix

| Feature | User Role | Test Scenario | Expected Result | Actual Result | Pass/Fail | Evidence | Remaining Issue |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Authentication & 2FA** | Guest / Admin | Login at `/login_admin` with credentials & 2FA code | Generates 6-digit verification code, validates code, authenticates admin | Matches expected behavior | **PASS** | 2FA verification code dispatch & validation tests passed | None |
| **Task Booking & Pricing** | Customer | Create errand task with minimum K5,000 baseline | Enforces K5,000 minimum, calculates distance & urgency | Pricing engine enforces server authority | **PASS** | `pricingAndBooking.test.ts` passed | None |
| **PayChangu Payment** | Customer | Initiate payment via `/api/paychangu-init` | Generates unique `tx_ref`, returns checkout URL | Serverless function successfully connects to PayChangu | **PASS** | Netlify function & PayChangu integration tests passed | None |
| **Didit KYC Verification** | Runner Applicant | Initiate verification session with workflow `bc635fa3-eb81-4844-ae8c-41fc5b42701a` | Creates session via `https://verification.didit.me/v3/session/` | Session created successfully | **PASS** | `didit-session.test.js` passed | None |
| **Webhook Signature Validation** | External System (Didit) | POST signed webhook to `/api/didit-webhook` with `x-signature-v2` | Verifies HMAC-SHA256, 300s freshness, event_id idempotency | Webhook processed and verified successfully | **PASS** | `didit-webhook.test.js` & emulator tests passed | None |
| **Runner Operational Approval** | Admin / Runner | Attempt runner self-approval | Rejected by Firestore security rules and backend functions | Blocked successfully | **PASS** | `opsAuthorization.test.ts` passed | None |
| **Task Claiming Eligibility** | Runner | Claim task without operational approval or verification | Blocked by Firestore rules and backend dispatch checks | Blocked successfully | **PASS** | `dispatch.test.ts` passed | None |
| **Ask Tuma AI Assistant** | Visitor / Customer / Runner | Ask system questions & escalate to Operations Admin | Answers questions, logs ticket to Firestore, notifies `support@tumamw.com`, redirects to admin portal | Escalates and routes successfully | **PASS** | Integration tests & UI walkthrough passed | None |
| **KHOMA Creatives Modal** | Visitor | Open KHOMA Creatives agency profile from footer | Displays professional agency profile & inquiry form | Modal displays correctly | **PASS** | UI component test passed | None |

## Defect Ranking by Severity
- **Critical:** 0
- **High:** 0
- **Medium:** 0
- **Low:** 0
