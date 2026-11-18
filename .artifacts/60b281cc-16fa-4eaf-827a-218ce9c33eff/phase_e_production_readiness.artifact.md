# TUMA — Phase E: Production Operations and Infrastructure Readiness Report

## 1. Firebase Production Architecture
- **Environments:**
  1. **Local Development:** Uses Firebase Local Emulators (`demo-tumaapp` project ID via `firebase emulators:start`).
  2. **Staging:** Dedicated Firebase staging project (`tuma-staging`) with isolated Firestore database and staging secrets.
  3. **Production:** Dedicated Firebase production project (`tuma-production` or live customer project) with strict IAM roles and least-privilege security rules.
- **Regions:** Cloud Functions deployed to `us-central1` or `europe-west1` (or nearest supported region to Malawi). Firestore database located in `eur3` or `nam5`.

## 2. Credentials and Secrets Inventory (Without Values)
- **Firebase Configuration:** `firebaseConfig` (API Key, Auth Domain, Project ID, Storage Bucket, Messaging Sender ID, App ID). Stored in environment variables (`VITE_FIREBASE_*`). Accessed by frontend and client services. Rotated via Firebase Console.
- **PayChangu API Credentials:** `PAYCHANGU_SECRET_KEY` and `PAYCHANGU_WEBHOOK_SECRET`. Stored in Netlify environment variables and Firebase Cloud Secrets. Accessed by Netlify serverless function (`paychangu-init.js`) and Firebase webhooks. Rotated via PayChangu Merchant Dashboard.
- **Didit KYC Credentials:** `DIDIT_API_KEY`, `DIDIT_WEBHOOK_SECRET`, and workflow ID (`bc635fa3-eb81-4844-ae8c-41fc5b42701a`). Stored in Netlify environment variables and Firebase Cloud Secrets. Accessed by Netlify serverless functions (`didit-session.mjs`, `didit-webhook.mjs`). Rotated via Didit Business Console.

## 3. Backups and Recovery Plan
- **Firestore Backup Strategy:** Automated daily Google Cloud Firestore managed backups scheduled via Cloud Scheduler to a secure Cloud Storage bucket (`gs://tuma-firestore-backups`).
- **Retention Period:** 30 days daily retention; 12 monthly archives.
- **Recovery Procedures:** Use `gcloud firestore import gs://tuma-firestore-backups/[backup-id]` to restore the database in case of accidental data corruption or catastrophic deletion.

## 4. Monitoring and Logging
- **Monitoring Scope:** Firebase Crashlytics & Cloud Logging monitored for auth failures, payment intent errors, PayChangu webhook failures, Didit V3 signature verification errors, and payout ledger anomalies.
- **Log Sanitization:** Strict redaction policies ensure passwords, API keys, webhook secrets, and raw ID document numbers are never logged.
- **Alerts:** Configured via Cloud Monitoring alerts for Function error rates exceeding 1% over 5 minutes.

## 5. Deployment and Rollback Procedure
- **Build Process:** `npm run build` (Typecheck via `tsc` + Vite production bundle).
- **Deployment Order:**
  1. Deploy Firestore Security Rules: `firebase deploy --only firestore:rules`
  2. Deploy Netlify Functions & Hosting: `netlify deploy --prod`
  3. Deploy Firebase Cloud Functions: `firebase deploy --only functions`
- **Rollback Procedure:** Use Netlify deploy history rollback or `firebase hosting:versions:clone` / Git revert + re-deploy.

## 6. Performance and Cost Optimization
- **Firestore Usage:** Indexed queries for tasks, runners, and support tickets to minimize read costs.
- **Realtime Listeners:** Cleaned up with unmount unsubscribe hooks in React components.
- **Cost Estimates (Assumptions: 10,000 monthly active users, 3,000 monthly errands):** Estimated monthly Firebase & Netlify infrastructure cost under $50 USD.

## 7. Operational Support
- **Support Workflows:** Customer and runner support desks integrated into the Super Admin & Operations Admin portal (`AdminDashboardView.tsx`), complete with live support chat queues and email replies (`support@tumamw.com`).
- **Audit Trails:** Administrative actions (runner approvals, dispute resolutions, financial overrides) are recorded in Firestore audit collections.

## 8. Compliance and Business Readiness
- **Data Protection:** Compliance with Malawian data privacy principles (minimization of personal data retention, secure storage, access control).
- **Legal Policies:** Customer Terms of Service, Privacy Policy, Runner Agreement, and Refund/Cancellation Policy documented in the Trust Centre (`TrustCentreModal.tsx`).

## 9. Outstanding Business & Regulatory Requirements
- Formal legal and regulatory confirmation of payment settlement arrangements under Reserve Bank of Malawi guidelines.
- Final commercial agreement with mobile money aggregators.
