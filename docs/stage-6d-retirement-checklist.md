# TUMA Stage 6D/6E — Production Retirement Checklist & Monitoring Procedure

**Target Audience:** Project Owner & Systems Administrator  
**Scope:** Controlled migration of PayChangu and Didit webhooks from legacy Firebase Cloud Functions to Netlify Functions.

---

## 1. Overview & Objectives
As part of TUMA's backend consolidation, the four legacy Firebase payment and identity functions have been replaced by robust, production-tested Netlify serverless functions:
- **PayChangu Initiation:** `/api/paychangu-init`
- **PayChangu Webhook:** `/api/paychangu-webhook`
- **Didit Session Creation:** `/api/didit-session`
- **Didit Webhook:** `/api/didit-webhook`

Before safely deleting the legacy functions from `functions/index.js` and Firebase Cloud Functions deployment, the external provider webhook destinations and invocation metrics must be verified.

---

## 2. PayChangu Migration Checklist
- [ ] **Step 1:** Log into the official **PayChangu Merchant Dashboard**.
- [ ] **Step 2:** Navigate to **Settings > Webhooks** or API configuration to identify the currently registered webhook URL.
- [ ] **Step 3:** Confirm the new production Netlify webhook endpoint:
      `https://<your-public-domain.com>/api/paychangu-webhook`
- [ ] **Step 4:** Update the webhook destination URL in the PayChangu dashboard to the Netlify endpoint.
- [ ] **Step 5:** Ensure `PAYCHANGU_SECRET_KEY` and `PAYCHANGU_WEBHOOK_SECRET` are configured correctly in **Netlify Environment Variables**.
- [ ] **Step 6:** Perform a test transaction or trigger a webhook delivery test from the PayChangu dashboard.
- [ ] **Step 7:** Verify in Netlify Function logs that `/api/paychangu-webhook` returns HTTP 200 with signature verification successful.
- [ ] **Step 8:** Record the date and time of the dashboard URL update below:
      - **Date / Time Updated:** `___________________________`
      - **Verified By:** `___________________________`

---

## 3. Didit Migration Checklist
- [ ] **Step 1:** Log into the official **Didit Verification Dashboard**.
- [ ] **Step 2:** Navigate to **Workflows > Webhook Settings** to identify the currently registered webhook URL.
- [ ] **Step 3:** Confirm the new production Netlify webhook endpoint:
      `https://<your-public-domain.com>/api/didit-webhook`
- [ ] **Step 4:** Update the webhook destination URL in the Didit workflow settings to the Netlify endpoint.
- [ ] **Step 5:** Ensure `DIDIT_API_KEY`, `DIDIT_WEBHOOK_SECRET`, and `DIDIT_WORKFLOW_ID` are configured correctly in **Netlify Environment Variables**.
- [ ] **Step 6:** Trigger a test identity verification session or webhook dispatch in the Didit sandbox/dashboard.
- [ ] **Step 7:** Verify in Netlify Function logs that `/api/didit-webhook` successfully processes the `status.updated` payload.
- [ ] **Step 8:** Record the date and time of the dashboard URL update below:
      - **Date / Time Updated:** `___________________________`
      - **Verified By:** `___________________________`

---

## 4. 7–14 Day Production Monitoring Table
*Instructions:* Maintain this monitoring log for at least 7 to 14 consecutive days after updating the provider dashboard webhook URLs. A function is **NOT** classified as safe to delete until invocation traffic on the legacy Firebase function reaches absolute zero while Netlify replacements and provider delivery confirmations are fully verified.

| Legacy Firebase Function | Last Invocation Timestamp | Invocation Count (Monitoring Period) | Netlify Replacement Activity | Provider Delivery Confirmation | Monitoring Start Date | Monitoring End Date | Verification Status (`PENDING` / `VERIFIED`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `createPaySchanguPaymentIntent` | | | `/api/paychangu-init` active | N/A (Callable) | | | `PENDING` |
| `paychanguWebhook` | | | `/api/paychangu-webhook` active | HTTP 200 confirmed in dashboard | | | `PENDING` |
| `createDiditSession` | | | `/api/didit-session` active | N/A (Callable) | | | `PENDING` |
| `diditWebhook` | | | `/api/didit-webhook` active | HTTP 200 confirmed in dashboard | | | `PENDING` |

---

## 5. Retained Firebase Functions (Do Not Retire)
The following 9 Firebase Cloud Functions remain active and critical for TUMA's operations and must **NOT** be deleted or removed:
1. `submitRunnerApplication` — Runner onboarding submissions.
2. `getRunnerVerificationStatus` — Email verification & status sync.
3. `listRunnerApplications` — Admin operations list of runner applicants.
4. `reviewRunnerApplication` — Admin approval/rejection workflow with audit logs.
5. `verifyHandoverPin` — Secure cryptographic handover PIN verification & payout release.
6. `listPublicRunnerProfiles` — Customer-facing verified runner directory by city hub.
7. `getAssignedRunnerProfile` — Assigned runner lookup for active customer tasks.
8. `issueRunnerPayout` — Admin operations financial payout records.
9. `createEmulatorTestRunner` — Local emulator synthetic test runner seeding.
