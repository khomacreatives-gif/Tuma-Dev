# TUMA — Operations Runbook

> **Audience:** whoever is on call when the pilot is running. Written so that a
> person who did not build the system can execute it under pressure.
> **Scope:** backups, restore, monitoring, alerting, logging, incident response,
> and the pre-launch verification gate.
> **Companion documents:** `docs/tuma-runner-pilot-operations-playbook.md`
> (human operations), `docs/paychangu-integration.md` (payments),
> `docs/self-hosting-migration.md` (architecture direction).

---

## 0. The one-page version

| When | Do this | Command |
| --- | --- | --- |
| Every morning before the 07:00 CAT window | Confirm the platform is serving | `npm run health` |
| Nightly, 02:00 CAT | Take a backup | `node scripts/firestore-backup.mjs export` |
| Weekly, Sunday | Prove the backup restores | `node scripts/firestore-backup.mjs verify <file>` |
| Something looks broken | Establish scope | `npm run health -- --url https://<site>/api` |
| Suspected data loss | Stop writes, restore, verify | §4 in this document |
| Before touching production config | Run the pilot gate | §7 in this document |

**Alert thresholds (memorise these):**

| Signal | GREEN | AMBER — investigate now | RED — act immediately |
| --- | --- | --- | --- |
| `GET /api/health` status code | `200` | one `503` in 5 min | 3 consecutive `503` |
| `check.pilot.status` | `up` | — | `down` for > 5 min |
| Payment webhook failures | 0 | 1 | ≥ 2 in 15 min |
| Handover PIN lockouts per hour | 0–1 | 2–3 | > 3 |
| `level:"error"` log lines per 5 min | 0–2 | 3–10 | > 10 or any `config_error` |
| Backup age | < 26 h | 26–48 h | > 48 h |

---

## 1. What runs where

```
Browser ──► Vite SPA (dist/) ──► Netlify Functions (/api/*) ──► Firestore REST API
                                     │
                                     ├─► PayChangu  (payments, webhooks)
                                     └─► Didit      (identity, webhooks)
```

- **Functions:** 19 handlers in `netlify/functions`, all Netlify **v2**
  (default export + `export const config = { path }`). Adding a named `handler`
  export silently downgrades a function to v1 and breaks its response shape —
  see the comment block in `utils/normalizeRequest.mjs` before touching this.
- **Data store:** Firestore, reached over its REST API by
  `utils/firestoreRest.mjs`. Locally this is the emulator on `127.0.0.1:8088`;
  in production it is the real project authenticated with
  `FIREBASE_SERVICE_ACCOUNT_JSON`.
- **Auth:** Firebase Auth. The server verifies ID tokens; it never mints them.
- **State that matters:** `pilotConfigurations/current` (the front door),
  `tasks/*` (every errand), `tasks/*/secrets/handover` (PIN hashes),
  `users/*` (roles, verification status).

> **Failure mode to internalise:** the server is *fail-closed by design*. If
> configuration is wrong, `resolveProjectId()` refuses to start and every
> function returns `503`. This is correct behaviour, not an outage to work
> around — see §6.1.

### 1.1 Pricing — where the numbers live

**Every fare number is in `functions/pricing-config.js`. Nowhere else.**

That file is the single source of truth for the browser bundle
(`src/services/pricing.service.ts` re-exports it) and the server engine
(`functions/payment-pricing.js` requires it). It is ESM with named exports so
Rollup can analyse it for the client build while Node 22 `require()`s it
synchronously for the server.

Do not add a fare constant anywhere else. Before this file existed there were
three independent tables, and the customer was quoted 300–2,200 MWK **less**
than the server charged on every booking.

Two invariants protect this:

1. **`src/__tests__/pricingSingleSourceOfTruth.test.ts`** runs the real client
   engine and the real server engine over all 180 category × distance × urgency
   combinations and asserts identical totals, breakdowns and runner earnings.
   If you change a price, run `npm test`. If the two sides drift, it fails.
2. **The price-drift guard.** The client sends `quotedFareMWK` — the figure on
   the review screen. If it differs from the server's authoritative fare the
   booking is rejected with `409 PRICE_CHANGED` and nothing is committed. The
   customer sees the old and new figure and must confirm. A customer is never
   charged an amount they did not see.

The base service fee is a **single platform minimum**
(`MINIMUM_SERVICE_FEE_MWK`, currently K5,000). It is not category-dependent.
`ServiceCategoryDefinition` no longer has a `basePriceMWK` field; do not
reintroduce one.

---

## 2. Health checks

Two checks exist because they answer different questions.

### 2.1 Operator check — `npm run health`

Runs in a terminal, reads `.env`, and is the only check that validates
**provider credentials**. Use it when a human is looking.

```bash
npm run health                                    # local / emulator
npm run health -- --url https://<site>/api        # deployed functions
npm run health -- --json                          # machine-readable
```

Exit code `0` = pass (warnings allowed), `1` = at least one FAIL.

Interpreting the output:

| Line | Meaning | Action if FAIL |
| --- | --- | --- |
| `Configuration` | Project id resolved and mode sane | Fix env; nothing else works until this passes |
| `Credential: *` | Present, or `WARN` locally / `FAIL` in prod | Set the key in Netlify UI (§3.4) |
| `Firestore read` | Store reachable | §6.2 |
| `Pilot config` | `pilotConfigurations/current` exists **and** `status === 'open'` | §6.3 |
| `API /tasks-create rejects anonymous` | Access control is closed | **Treat as a security incident — §6.5** |

The credential lines are deliberately `WARN` when `FIRESTORE_EMULATOR_HOST` is
set: a developer machine without PayChangu keys is a normal state, and a health
check that cries wolf gets ignored.

### 2.2 Monitor check — `GET /api/health`

Unauthenticated, read-only, no side effects, 3 s timeout per dependency. This is
the endpoint an external uptime service polls.

```bash
curl -s https://<site>/api/health | jq
```

```json
{
  "status": "ok",
  "checks": [
    { "name": "firestore", "status": "up", "ms": 41, "detail": "readable" },
    { "name": "pilot",     "status": "up", "ms": 38, "detail": "open" }
  ],
  "checkedAt": "2026-12-02T14:03:11.204Z"
}
```

- `200` → `status: "ok"`.
- `503` → `status: "degraded"`, and the failing check's `error` says whether
  Firestore is unreachable or the pilot is closed. **The status code is 503 for
  both on purpose** — a monitor that only watches 5xx must not stay silent while
  the front door is shut.
- The response never contains the project id, a user id, a document id, or a
  secret. Do not add one.

---

## 3. Monitoring and alerting

TUMA does not run its own monitoring server. It relies on the platform's log
drain plus one external uptime pinger. Both are configured once, at deploy time.

### 3.1 Uptime monitor

| Setting | Value |
| --- | --- |
| URL | `https://<site>/api/health` |
| Method | `GET` |
| Interval | 60 s |
| Timeout | 10 s |
| Expected status | `200` |
| Expected body contains | `"status":"ok"` |
| Alert after | 3 consecutive failures |
| Re-alert | every 30 min while failing |
| Alert to | on-call phone (SMS/WhatsApp) **and** ops email |

Poll from two regions if the provider allows it — a single failure is usually a
network blip between the monitor and the site; two regions failing together is
real.

### 3.2 Log-based alerts

Netlify forwards function logs to a drain. Point the drain at any collector that
speaks NDJSON (Better Stack, Datadog, Grafana Loki, or a plain HTTP endpoint).
Every line is a complete JSON object; there is no multi-line joining needed.

Alert on these **message** values. They are stable identifiers — the surrounding
context fields are free to change, the `msg` is not.

| `msg` | Severity | Means | First action |
| --- | --- | --- | --- |
| `config_error` | **RED** | Invalid/absent server config; functions 503 | §6.1 |
| `Could not proxy request` (not JSON) | **RED** | Function failed to bundle/start | §6.1b |
| `payment_verification_failed` | **RED** | Server-side PayChangu re-verification disagreed with the webhook | §6.4 |
| `webhook_signature_invalid` | **RED** | Signature check rejected a webhook | §6.4 |
| `kyc_signature_invalid` | AMBER | Didit signature rejected (may be rotation) | §6.6 |
| `task_lifecycle_forbidden` | AMBER | Authorization rejected a lifecycle action | §6.5 |
| `handover_pin_lockout` | AMBER | 3 bad PIN attempts on a task | §6.7 |
| `health_degraded` | AMBER | `/api/health` saw a failing dependency | Read `failing[]` |

Every line carries `ts`, `level`, `scope`, `requestId`. **The `requestId` is the
join key** — Netlify sets `x-nf-request-id`, and every log line from one request
carries it. When a customer reports a failure, get the request id (or the time
and the endpoint) and filter on it.

### 3.3 What is never in the logs

`utils/logger.mjs` redacts by key before serialising: any field named `token`,
`secret`, `securityPin`, `password`, `apiKey`, `privateKey`, `cvv`, `pin`, and
similar goes out as `[redacted]`. PII fields (`email`, `phoneNumber`,
`customerName`, `displayName`) are masked to `+2…01` style — enough to identify a
record with the customer on the phone, not enough to be a data leak if the drain
is breached.

**Rule:** if you add a field that identifies a person or authenticates
something, add its key to `REDACTED_KEYS` or `MASKED_KEYS` in the same commit.
There is a test asserting both behaviours (`src/__tests__/logger.test.ts`).

### 3.4 Credential inventory

Set these in **Netlify UI → Site settings → Environment variables**, scoped to
Functions only. Never prefix with `VITE_` — that ships them to the browser.

| Key | Used by | If missing |
| --- | --- | --- |
| `FIREBASE_PROJECT_ID` | all | Cannot resolve project — everything 503 |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | all (production only) | Cannot authenticate to Firestore |
| `PAYCHANGU_SECRET_KEY` | init, callback, webhook | Payments refuse, **fail-closed** |
| `PAYCHANGU_WEBHOOK_SECRET` | webhook | Webhook refuses with 500 |
| `DIDIT_API_KEY` | didit-session | Identity sessions refuse |
| `DIDIT_WEBHOOK_SECRET` | didit-webhook | Webhook refuses |
| `DIDIT_WEBHOOK_SECRET_PREVIOUS` | didit-webhook | Only needed during rotation |
| `GEMINI_API_KEY` | ask-tuma | Assistant returns 503 `ai-not-configured` |
| `GEMINI_MODEL` | ask-tuma (optional) | Defaults to `gemini-3.6-flash` |

Rotating a webhook secret: set the new value in `*_WEBHOOK_SECRET`, move the old
one to `*_WEBHOOK_SECRET_PREVIOUS`, deploy, wait until the provider's dashboard
shows the new secret active, then remove the `PREVIOUS` value.

---

## 4. Backups and restore

### 4.1 What a backup contains

`scripts/firestore-backup.mjs` walks **every collection and every
sub-collection recursively** and writes one NDJSON-ready JSON file plus a
SHA-256 checksum sidecar. Sub-collections matter: `tasks/{id}/secrets/handover`
holds the PIN hashes, and a backup that only walks top-level collections
silently loses them.

```bash
node scripts/firestore-backup.mjs export                 # -> backups/<ts>/…
node scripts/firestore-backup.mjs export --out /path/dir
node scripts/firestore-backup.mjs verify <file>          # re-read and diff counts
node scripts/firestore-backup.mjs restore <file> --yes   # DESTRUCTIVE
```

`restore` refuses to run without `--yes`. That is not a formality — it
overwrites documents.

### 4.2 Schedule and retention

| Item | Policy |
| --- | --- |
| Frequency | Nightly at 02:00 CAT (outside the 07:00–17:00 service window) |
| Also take one | Immediately before any schema/config change, and before every deploy that touches `netlify/functions` |
| Retention | 7 daily, 4 weekly, 6 monthly |
| Storage | Object storage outside the Firestore project — a backup that lives in the same failing system is not a backup |
| Encryption | Provider-side encryption at minimum; encrypt before upload if the bucket is shared |
| Verification | `verify` on the newest backup every Sunday; **`restore` into a scratch project once a month** |

An unverified backup is a hypothesis. The monthly restore drill is what converts
it into a recovery plan.

### 4.3 Restore procedure

> **⚠️ This overwrites data. Read all five steps before starting the first.**

1. **Stop the bleeding.** Set the pilot closed so no new writes arrive:
   `PATCH /api/pilot-config` with `{"status": "paused"}` as an admin. Confirm
   `GET /api/health` now returns `503` with `pilot status is "paused"` — that
   proves the front door is actually shut.
2. **Capture the present state.** Export what is live *now* to a separate
   directory. You need it to explain to customers what was lost, and it is your
   only path back if the restore target is wrong.
   ```bash
   node scripts/firestore-backup.mjs export --out backups/pre-restore-$(date +%Y%m%dT%H%M)
   ```
3. **Pick the target.** Confirm which backup you are restoring and that it
   verified clean:
   ```bash
   node scripts/firestore-backup.mjs verify backups/2026-12-01T020000/backup.json
   ```
   A `0 differing, 0 missing` on the *source* checksum means the file is intact.
   It does not mean the data in it is the data you wanted — check the timestamp.
4. **Restore.**
   ```bash
   node scripts/firestore-backup.mjs restore backups/2026-12-01T020000/backup.json --yes
   ```
   Restore writes in chunks of 400 documents. It is not transactional across the
   whole dataset; a crash mid-restore leaves a partially restored dataset. If
   that happens, re-run the same command — it is idempotent per document.
5. **Verify, then reopen.**
   ```bash
   node scripts/firestore-backup.mjs verify backups/2026-12-01T020000/backup.json
   npm run health -- --url https://<site>/api
   ```
   Expect `N identical, 0 differing, 0 missing`, then re-open the pilot
   (`{"status": "open"}`) and re-run health. Reconcile any payment that landed
   during the window against the PayChangu dashboard (§6.4) before telling
   customers the platform is back.

### 4.4 Recovery objectives

| Metric | Target | How it is met |
| --- | --- | --- |
| RPO (max data loss) | ≤ 24 h | Nightly backups; ≤ 1 h if the pre-change backup was taken |
| RTO (time to restore) | ≤ 2 h | Backup is one file; restore is one command |
| RTO from wrong config | ≤ 15 min | Config is env-only — revert in Netlify UI, redeploy |

---

## 5. Logging contract

One JSON object per line, on stdout (`info`, `debug`) or stderr (`warn`,
`error`). `LOG_LEVEL` filters (`debug` | `info` | `warn` | `error`, default
`info`). Stack traces are included only when `NODE_ENV !== 'production'`.

```json
{"ts":"2026-12-02T14:02:55.881Z","level":"info","scope":"tasks-claim",
 "msg":"task_claimed","requestId":"01JC…","taskId":"T-1042","runnerId":"u_88"}
```

Field conventions:

| Field | Always present | Notes |
| --- | --- | --- |
| `ts` | yes | ISO-8601 UTC |
| `level` | yes | `debug`/`info`/`warn`/`error` |
| `scope` | yes | Function name, e.g. `paychangu-webhook` |
| `msg` | yes | **Stable** snake_case event id — alert on this |
| `requestId` | when a request exists | Correlation key |
| `err` | on errors | `{name, message, code, statusCode}` |

Do not log whole request bodies. Log the identifiers you would need to
reconstruct the request (`taskId`, `txRef`, `userId`), not the payload.

---

## 6. Incident procedures

### 6.1 Everything returns 503 / `config_error`

Most likely cause: server configuration, not code.

1. `npm run health -- --url https://<site>/api` — read the `Configuration` line.
2. If it names a missing key, set it in Netlify UI and redeploy.
3. If `FIREBASE_SERVICE_ACCOUNT_JSON` is malformed, the error says
   `is not valid JSON`. Re-paste the service account file as a single line.
4. **Do not** "fix" this by setting `TUMA_EMULATOR_INTEGRATION_TEST_MODE=true`
   in production. That flag unlocks the `demo-` project id path and is asserted
   against emulator hosts in every function; setting it in prod does not make
   the app work, it makes the guard refuse louder.

### 6.1b Every function returns `500 Could not proxy request`

This is a **bundling** failure, not a configuration one. The function never
started, so nothing reached your code.

1. Open the deploy log and search for `ERROR:` — the bundler names the file and
   the byte offset, e.g.
   `netlify/functions/utils/serverAuth.mjs:67:49: ERROR: Expected ")" but found ":"`.
2. That specific message means TypeScript syntax in a `.mjs` file. The Netlify
   bundler parses `.mjs` with a plain JavaScript loader and rejects type
   annotations, while Vitest accepts them — so **the test suite can be green
   while production is entirely down.**
3. Fix the syntax, then run `npx vitest run src/__tests__/serverModulesParse.test.ts`.
   That test parses every server file with the bundler's own loader and is the
   only local check that catches this class of failure.
4. Roll back the deploy if you cannot fix it within 10 minutes.

### 6.2 Firestore unreachable

1. Check the provider's status page before touching anything.
2. If the store is up but TUMA is not, the service account may have lost
   permission. Look for `PERMISSION_DENIED` in the logs.
3. If writes fail but reads work, suspect quota or rules, not connectivity.

### 6.3 Pilot config missing or closed

`/api/health` returns `503` with `pilotConfigurations/current does not exist` or
`pilot status is "paused"`.

- **Missing:** an admin must initialise it. `PUT /api/pilot-config` with a valid
  configuration body as an `admin` / `operations_admin` / `super_admin`.
- **Closed:** this may be deliberate. Check with the ops lead before reopening.
  Reopening is `PATCH /api/pilot-config` with `{"status":"open"}`.

### 6.4 Payment stuck, failed, or double-charged

The payment path is fail-closed: the webhook verifies the HMAC-SHA256 signature
in the `Signature` header, then **re-verifies the transaction server-side**
against PayChangu before crediting anything. A webhook that cannot be verified
changes nothing.

1. Find the `txRef` in the customer report or in the logs (`msg` contains
   `payment_…`). Locate every line with that `txRef`.
2. Compare against the PayChangu dashboard: amount, currency (MWK), status,
   `event_type`.
3. `payment_verification_failed` means the webhook's claim and the provider's
   record disagree — **believe the provider's record**, and do not hand-edit
   Firestore to force the state; replay the webhook from the PayChangu dashboard
   after fixing the cause.
4. `webhook_signature_invalid` means `PAYCHANGU_WEBHOOK_SECRET` does not match
   the provider's. If the secret was just rotated, that is expected for the
   in-flight window; if not, treat it as an attack and rotate immediately.
5. A customer charged twice with one credited task is a refund, not a code fix.
   Record it in the incident log and settle manually.

### 6.5 Access control looks open

If `npm run health` reports `API /tasks-create rejects anonymous` as **FAIL**,
an endpoint answered an anonymous POST with something other than 401/403.

This is a security incident, not a bug ticket.

1. Close the pilot (§4.3 step 1) to stop the data leak.
2. `curl -i -X POST https://<site>/api/tasks-create -H 'Content-Type: application/json' -d '{}'`
   and record the exact status and body.
3. Check whether an `Authorization` fallback was widened, or whether a function
   lost its `withNetlifyRequest` wrapper.
4. Do not reopen until the probe passes.

**The opposite failure — a false pass — has also happened.** The probe once
accepted `HTTP 200` because `--url` was passed without `/api`, so
`/tasks-create` hit the SPA and returned `index.html` with a 200. The probe now
normalises to `API_BASE` (always ending in `/api`) and additionally requires the
body to be a structured `{success:false, error}` JSON object. If you see
"possible SPA fallback" in the detail, the request is not reaching the function
at all — check the URL, not the auth logic.

### 6.6 Didit / identity verification rejected

`kyc_signature_invalid` on a single call is usually rotation: the provider is
signing with the new secret before `DIDIT_WEBHOOK_SECRET` has been updated. Set
the new value, move the old to `DIDIT_WEBHOOK_SECRET_PREVIOUS`, deploy. Persistent
failures mean the secrets genuinely disagree.

The Didit V2 signature is over **canonicalised** JSON (sorted keys, whole-valued
floats as ints, compact separators), and `X-Timestamp` must be within ±300 s.
A burst of rejections right after a deployment is almost always a clock skew on
the host, not a secret problem.

### 6.7 Handover PIN lockout

`handover_pin_lockout` means three wrong attempts on one task. The runner must
call the operations desk, who verify the customer's identity out-of-band and
reset via `POST /api/tasks-lockout-resolve` as an authorised role. **The PIN is
never read to anyone over the phone** — the server stores only
`securityPinHash` and cannot return the plaintext.

---

## 7. Pre-launch verification gate

Run all of this in order. Do not open the pilot until every line passes.

### 7.1 Configuration

- [ ] `npm run lint` → 0 errors
- [ ] `npm test` → all files pass, 0 failures
- [ ] `npm run build` → succeeds
- [ ] Every key in §3.4 is set in Netlify UI (Functions scope)
- [ ] `FIRESTORE_EMULATOR_HOST`, `FIREBASE_AUTH_EMULATOR_HOST`,
      `TUMA_EMULATOR_INTEGRATION_TEST_MODE` are **absent** from the production
      environment
- [ ] `GET /api/health` on production returns `200` with both checks `up`

### 7.2 Access control

- [ ] `npm run health -- --url https://<site>/api` → the anonymous-rejection
      probe passes
- [ ] A customer account cannot reach `/api/admin-management`
- [ ] A runner account cannot claim a task without `operationalApprovalStatus:
      'approved'` and `availability: 'available'`
- [ ] A non-owner cannot read another customer's task
- [ ] `tasks/{id}/secrets/handover` is unreadable by anyone but the customer

### 7.3 Payments and identity

- [ ] PayChangu sandbox keys in place; one real sandbox transaction completes
      end to end and the task reaches `completed`
- [ ] The PayChangu webhook URL in the provider dashboard points at
      `/api/paychangu-webhook` and a test delivery returns `200`
- [ ] Webhook replay of the same event does not double-credit
      (idempotency on `txRef`)
- [ ] Didit webhook URL points at `/api/didit-webhook`; a sandbox verification
      moves `identityVerificationStatus` to `approved`
- [ ] An unsigned webhook is rejected (not silently accepted)

### 7.4 Operational readiness

- [ ] Pilot configuration names Lilongwe / City Centre, 07:00–17:00 CAT,
      Mon–Sat, and only the three approved categories
- [ ] At least one runner is fully approved and visible in the roster
- [ ] A backup was taken **after** the final config change and verified
- [ ] The uptime monitor in §3.1 is live and has fired a test alert to the
      on-call phone
- [ ] The log drain receives lines and one test alert on `config_error` fires
- [ ] On-call phone numbers and the escalation path in
      `docs/tuma-runner-pilot-operations-playbook.md` §6 are current

### 7.5 Rehearsal

- [ ] `npm run journey:e2e` against a staging stack → 15/15 steps
- [ ] Restore drill completed this month, into a scratch project

---

## 8. Known gaps

Honest list of what this runbook does **not** cover yet. Close these before
scaling beyond the controlled pilot.

| Gap | Risk | Mitigation until closed |
| --- | --- | --- |
| No automated scheduler for backups | A missed manual backup is invisible | Add the backup age line to the uptime dashboard; alarm at > 26 h |
| Uptime monitor is a single external pinger | Silence if the pinger itself dies | Second pinger in another region; weekly manual `npm run health` |
| No centralised alerting UI | Two places to look (pinger + drain) | Route both to the same on-call channel |
| Log retention set by the drain provider | Incident forensics capped by plan limits | Confirm retention ≥ 30 days before launch |
| Restore is per-document, not transactional | Partial restore on crash | Re-run restore (idempotent); verify before reopening |
| No automated restore drill | The RTO is theoretical | Monthly manual drill, logged in the incident register |
| Single-region deployment | Regional outage = downtime | Accepted for the pilot; revisit before expansion |
| **Staging Firebase configuration** | **Staging requires explicit `VITE_FIREBASE_PROJECT_ID=tumaapp-staging` and `FIREBASE_PROJECT_ID=tumaapp-staging` in Netlify UI.** | **Staging must not use `demo-tumaapp`; `TUMA_EMULATOR_INTEGRATION_TEST_MODE` must be absent.** |
| **Admin SDK credential isolation** | **Staging requires a service-account credential project‑matched to `tumaapp-staging`. Production credentials must not be used in staging.** | **Credential project ID must match the selected Firebase project; missing credentials cause 503 in deployed mode.** |
| **PayChangu/Didit environment separation** | **Staging sandbox keys must not be mixed with production keys.** | **Set separate Netlify UI environment variables for staging (sandbox) and production.** |

*End of runbook. Update it in the same commit as any change to the tooling it
describes — a runbook that lies is worse than no runbook.*

## 9. Staging Credential Checklist

The owner can use this checklist to prepare a safe staging deployment.
Do **not** complete any item that requires dashboard access or real credentials;
those are marked **NOT COMPLETED** and will be addressed in a later stage.

### Firebase

- [ ] Staging Firebase project: `tumaapp-staging`.
- [ ] Staging service‑account credential, **if required** by the implemented authentication strategy.
  - The credential belongs to the `tumaapp-staging` project.
  - The credential is stored securely as a Netlify Function environment variable (`FIREBASE_SERVICE_ACCOUNT_JSON`).
  - **Never** place it in a frontend `VITE_*` variable.
  - **Never** commit it to Git.
- [ ] Frontend: `VITE_FIREBASE_PROJECT_ID=tumaapp-staging` set in Netlify UI.
- [ ] No silent `demo-tumaapp` fallback in deployment builds (the frontend now throws if the variable is absent in non‑dev mode).

### Backend

- [ ] `FIREBASE_PROJECT_ID=tumaapp-staging` in Netlify UI.
- [ ] `TUMA_EMULATOR_INTEGRATION_TEST_MODE` **absent** from the staging Netlify environment.
- [ ] `FIRESTORE_EMULATOR_HOST` **absent** from the staging Netlify environment.
- [ ] `FIREBASE_AUTH_EMULATOR_HOST` **absent** from the staging Netlify environment.
- [ ] No production credentials (service‑account JSON, Google Application Default Credentials) in staging.

### PayChangu

- [ ] Sandbox API key in Netlify UI (`PAYCHANGU_SECRET_KEY`).
- [ ] Sandbox webhook secret in Netlify UI (`PAYCHANGU_WEBHOOK_SECRET`).
- [ ] Staging browser callback URL (`PAYCHANGU_CALLBACK_URL`).
- [ ] Staging return URL (`PAYCHANGU_RETURN_URL`).
- [ ] Staging webhook URL configured separately in the PayChangu dashboard.

### Didit

- [ ] Sandbox API key in Netlify UI (`DIDIT_API_KEY`).
- [ ] Staging workflow ID (`DIDIT_WORKFLOW_ID`).
- [ ] Sandbox webhook secret in Netlify UI (`DIDIT_WEBHOOK_SECRET`).
- [ ] Browser callback to `/verify/done` (or a staging‑appropriate URL).
- [ ] Separate staging webhook URL to `/api/didit-webhook` (configured in the Didit dashboard).

**NOT COMPLETED** by this stage:
- Provider dashboard setup (PayChangu and Didit).
- Creation of actual service‑account keys or API keys.
- Deployment to a staging Netlify site.

---

*End of runbook. Update it in the same commit as any change to the tooling it
describes — a runbook that lies is worse than no runbook.*
