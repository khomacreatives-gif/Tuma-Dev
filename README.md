# TUMA (tumaapp)

A website for people who want to hire people to run errands for them
(Lilongwe pilot, Malawi; currency MWK).

## Stack (authoritative)

- **Hosting + API:** Netlify. `netlify.toml` builds `dist/` and deploys
  `netlify/functions/` (v2 functions at `/api/*` paths, see each function's
  `config.path`). The browser bundle is Vite + React (`src/`).
- **Database/auth:** Cloud Firestore + Firebase Auth. The browser uses the
  Firebase client SDK; Netlify functions verify ID tokens and access
  Firestore server-side (REST client in
  `netlify/functions/utils/firestoreRest.mjs`, Admin SDK for genuine
  transactions in a few handlers).
- **Not deployed:** `functions/` (legacy Firebase Cloud Functions) is **not**
  a deploy target — `firebase.json` no longer declares a functions source.
  Some files there (`payment-pricing.js`, `pilot-availability.js`,
  `online-catalogue.js`, `admin-management.js`, `runner-application.js`,
  `public-runner-profile.js`, `pricing-config.js`) are shared logic imported
  by the Netlify functions; keep them, don't `firebase deploy --only functions`.
- **Not wired up:** `server/` + `db/` (self-hosted Postgres auth) and
  `src/services/backend/` are dormant/experimental and not used by the app.

## Pricing (single source)

All fare numbers live in `functions/pricing-config.js` (minimum base
K5,000, distance/urgency/handling tables, 80/20 runner/TUMA split). The
client engine (`src/services/pricing.service.ts`) and the server engine
(`functions/payment-pricing.js`) both derive from it; handling surcharges
(cargo weight / fragile / extra stops) are charged server-side. If a quote
and the authoritative fare disagree, task creation returns `409
PRICE_CHANGED` instead of silently charging a different amount.

## Local development

Prerequisites: Node 22, Firebase CLI (emulators), Java (Firestore emulator).
`npm run dev` runs `scripts/dev.mjs` (cross-platform; `scripts/dev.sh` is the
original bash version kept for reference).

```bash
npm install            # postinstall patches netlify-cli loopback handling
cp .env.example .env   # local-dev emulator values; adjust Firebase + AI keys
npm run dev            # Netlify Dev (8888) + Vite proxy (3000)
```

`npm run dev:vite` starts only the Vite dev server (API calls then fail with
`api-server-unavailable` until Netlify Dev is running). The local launcher
(`scripts/dev.mjs`; bash reference `scripts/dev.sh`) injects the emulator
hosts, `GCLOUD_PROJECT=demo-tumaapp`, and
`TUMA_EMULATOR_INTEGRATION_TEST_MODE=true` into the Netlify Dev process only.
These defaults are not in `netlify.toml`; production/deploy-preview/staging/
branch-deploy contexts clear emulator and test-mode variables, and take their
single project ID (for example `FIREBASE_PROJECT_ID`) from the Netlify UI.

## Tests

```bash
npm test               # Vitest under the Firestore emulator (src/, tests/, netlify/)
npm run test:functions # node:test suites in functions/ (no emulator)
npm run test:rules     # *.rules.test.ts only (PowerShell)
npm run lint           # tsc --noEmit (src + netlify-types)
npm run typecheck:server  # tsc for server/ + scripts/
```

`npm test` needs the Firebase CLI and a Java runtime (Firestore emulator).

## Deployment

1. **Netlify:** connect the repo; build command and publish dir come from
   `netlify.toml`. Set production env vars in the Netlify UI (see
   `.env.example` "Server-side secrets"): `FIREBASE_PROJECT_ID` (real
   project), `FIREBASE_SERVICE_ACCOUNT_JSON`, `PAYCHANGU_SECRET_KEY`,
   `PAYCHANGU_WEBHOOK_SECRET`, `DIDIT_API_KEY`, `DIDIT_WEBHOOK_SECRET`,
   `DIDIT_WORKFLOW_ID`, callback/return URLs, `TUMA_ALLOWED_ORIGINS`.
   Do **not** set emulator hosts or `TUMA_EMULATOR_INTEGRATION_TEST_MODE`
   in production (contexts in `netlify.toml` clear them; `TZ` is pinned to
   `Africa/Blantyre`).
2. **Firestore rules + indexes:** `firebase deploy --only firestore:rules,firestore:indexes`
   against the target project (`.firebaserc` currently maps only
   `staging: tumaapp-staging`; add a `default` mapping for production).
3. **Webhooks:** point PayChangu and Didit dashboards at the Netlify
   endpoints (`/api/paychangu-webhook`, `/api/paychangu-callback`,
   `/api/didit-webhook`). The Firebase-stack webhook copies in `functions/`
   are not deployed and must not be configured.
4. **Health check:** deployment probe is `GET /api/health`; locally
   `npm run health` runs `scripts/health-check.mjs`.

See `docs/operations-runbook.md` for the staging/production checklists.
