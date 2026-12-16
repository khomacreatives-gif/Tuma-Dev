Tuma V1 deployment configuration update.

Authoritative deploy path: **Netlify** (hosting + `netlify/functions/` APIs)
with **Firestore rules/indexes** deployed via the Firebase CLI. Legacy
Firebase Cloud Functions in `functions/` are not deployed (shared-logic
modules there are imported by the Netlify functions). Full steps, required
production env vars, and webhook endpoints: see `README.md` (§ Deployment)
and `docs/operations-runbook.md`.
