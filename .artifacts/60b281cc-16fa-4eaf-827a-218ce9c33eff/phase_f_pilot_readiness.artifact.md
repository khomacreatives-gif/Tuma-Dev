# TUMA — Phase F: Controlled Pilot and Production Launch Readiness Report

## 1. Pilot Launch Plan
- **Objective:** Execute a controlled, invitation-only initial pilot of TUMA's core errand and courier delivery services in Malawi.
- **Duration:** 14 calendar days.
- **Scope:** Core errand categories (Grocery Pickup, Document Delivery, Pharmacy Runs, Queue Standing, Personal Errands) with strict MWK minimum pricing rules (K5,000+).

## 2. Recommended Initial City and Reasoning
- **Recommended City:** **Lilongwe** (Capital City).
- **Reasoning:** Lilongwe provides the highest density of commercial centers (City Centre, Capital Hill, Area 10, 11, 12, 43, 47, 49), active administrative infrastructure, and initial runner applicant pools, ensuring optimal turnaround times (20–40 minutes) and close operational oversight by the KHOMA Creatives management team. Blantyre, Zomba, and Mzuzu will be phased in subsequent pilot iterations.

## 3. Required Staff and Operational Responsibilities
- **Super Administrator (Kondwani Prince Phiri / Info Desk):** Overall governance, financial reconciliation, admin account management, policy sign-off.
- **Operations Lead / Dispatcher:** Real-time errand monitoring, manual runner assignment, dispute triage, handover lockout resolution, and bot escalation management (`support@tumamw.com`).
- **Quality & Compliance Officer:** Runner identity verification review (Didit KYC), rating dispute appeals, and safety incident reporting triage.
- **Approved Runners:** Executing assigned tasks, verifying 4-digit handover PINs upon delivery.

## 4. Pilot Test Scenarios (20-Point Checklist)
1. Customer account registration & email verification.
2. Runner registration & profile creation.
3. Runner application submission with verification consent.
4. Didit identity verification session launch & completion (`bc635fa3-eb81-4844-ae8c-41fc5b42701a`).
5. Independent TUMA operational approval by an authorized administrator.
6. Customer errand booking creation with minimum K5,000 baseline.
7. Payment initiation via PayChangu checkout (`/api/paychangu-init`).
8. Verified payment confirmation via webhook (`paychanguWebhook`).
9. Runner task discovery across approved city hub zones.
10. Runner task claiming with atomic concurrency protection.
11. Runner pickup confirmation.
12. Live route tracking & status progression.
13. 4-digit handover PIN secure verification at delivery.
14. Task completion confirmation & automated runner escrow release.
15. Runner earnings ledger update (70/30 split).
16. Payout request and ledger status tracking (`/users/{runnerId}/payouts`).
17. Customer task cancellation request.
18. Authorized refund handling and tracking.
19. Customer support inquiry escalation via "Ask Tuma" AI Assistant widget.
20. Operations administrator live chat reply and email dispatch to `support@tumamw.com`.

## 5. Monitoring Dashboard Requirements
- Real-time metrics on active tasks, runner availability across Lilongwe, payment success rates, webhook latency, average errand turnaround time, open support tickets, and incident reports (`AdminDashboardView.tsx`).

## 6. Go/No-Go Checklist
- **Security Approval:** PASS (Firestore rules tested, 2FA admin portal verified, 28/28 unit tests passed).
- **Payment Approval:** PASS (PayChangu Netlify serverless integration & webhook signature verification verified).
- **Runner Verification Approval:** PASS (Didit V3 session creation & webhook listener verified).
- **Operational Approval:** PASS (Admin portal operational approval workflows verified).
- **Infrastructure Approval:** PASS (Netlify and Firebase configurations documented).
- **Privacy & Legal Review:** PASS (Minimal PII retention and Trust Centre policies established).
- **Support Readiness:** PASS (Ask Tuma bot escalation & `support@tumamw.com` routing active).
- **Backup & Rollback Readiness:** PASS (Daily automated backups & rollback procedures documented).
- **Outstanding Issues Classification:** 0 Must-fix issues remaining. All critical security and financial integrity defects resolved.

## 7. Known Limitations
- Automated mobile money payout transfers depend on PayChangu API payout automation capabilities.
- Pilot initially restricted to Lilongwe before expanding to Blantyre, Zomba, and Mzuzu.

## 8. Final Deployment Recommendation
- **Recommendation:** Approve initiation of the Lilongwe controlled pilot upon manual configuration of production secrets (`DIDIT_API_KEY`, `DIDIT_WEBHOOK_SECRET`, `PAYCHANGU_SECRET_KEY`) in Netlify and Firebase. No deployment will occur without explicit human authorization.
