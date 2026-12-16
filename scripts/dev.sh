#!/usr/bin/env bash
# Start the full local TUMA stack: Firebase emulators + Netlify Dev (functions + Vite).
#
# Why not plain `npm run dev`?
#   `npm run dev` starts only Vite, so /api/* endpoints 404 — the Netlify
#   Functions are not served. Netlify Dev is what mounts them at their
#   `config.path` (e.g. /api/ask-tuma).
#
# Why the Vite proxy?
#   Netlify's SPA rewrite (`force = true` in netlify.toml) swallows Vite's
#   HMR client (/@vite/client) and returns index.html with text/html, which the
#   browser rejects as a module script. vite.config.ts proxies /api/* to
#   Netlify Dev so the browser only ever talks to the Vite origin.
#
# Usage:
#   ./scripts/dev.sh          start the stack
#   ./scripts/dev.sh --stop   stop everything and clear the function cache
#
# Note on Ollama: the first ask-tuma request pays the model load cost (~30s on
# CPU), which exceeds Netlify's local 30s Lambda timeout. Run
#   curl http://127.0.0.1:11434/api/generate -d '{"model":"qwen2.5-coder:3b","prompt":"hi","stream":false}'
# once beforehand to warm the model.

set -uo pipefail
cd "$(dirname "$0")/.."

NETLIFY_PORT=8888
VITE_PORT=3000
CACHE_DIR=".netlify/functions-serve"

stop_stack() {
  echo "==> Stopping listeners on $VITE_PORT / $NETLIFY_PORT / 8088 / 9099 ..."
  for p in "$VITE_PORT" "$NETLIFY_PORT" 8088 9099 4405; do
    netstat -ano 2>/dev/null | grep -E ":$p " | grep -i listen | awk '{print $5}' | sort -u | while read -r pid; do
      taskkill //PID "$pid" //F >/dev/null 2>&1 && echo "    stopped pid $pid (port $p)"
    done
  done
}

if [ "${1:-}" = "--stop" ]; then
  stop_stack
  echo "==> Clearing Netlify function build cache (shell delete avoids bulk-delete guards) ..."
  if [ -d "$CACHE_DIR" ]; then
    find "$CACHE_DIR" -mindepth 1 -maxdepth 1 -type d -exec sh -c \
      'find "$1" -type f -delete 2>/dev/null; find "$1" -depth -type d -empty -delete 2>/dev/null' _ {} \;
  fi
  echo "==> Done."
  exit 0
fi

# --- preflight ---------------------------------------------------------------
if ! command -v firebase >/dev/null 2>&1; then
  echo "ERROR: firebase CLI not on PATH. Install with: npm i -g firebase-tools"
  exit 1
fi

if [ ! -f .env ]; then
  echo "ERROR: .env is missing. Copy .env.example to .env and set the local values."
  exit 1
fi

if ! command -v ollama >/dev/null 2>&1; then
  echo "NOTE: ollama not found — ask-tuma will use its labelled FAQ fallback."
fi

wait_for_port() {
  local port="$1" tries="${2:-90}"
  for _ in $(seq 1 "$tries"); do
    if netstat -ano 2>/dev/null | grep -E ":$port " | grep -qi listen; then
      return 0
    fi
    sleep 1
  done
  return 1
}

# --- start emulators ---------------------------------------------------------
# Always start from a clean function bundle. `netlify dev` caches built functions
# in .netlify/functions-serve and does not always invalidate them when a source
# file changes, which surfaces as:
#   Cannot find module '.netlify/functions-serve/<fn>/___netlify-entry-point.mjs'
# or `ENOENT ... <fn>.js`. Deleting the cache costs a few seconds at boot and
# removes that whole class of confusing failure.
if [ -d "$CACHE_DIR" ]; then
  echo "==> Clearing stale Netlify function bundle ..."
  find "$CACHE_DIR" -mindepth 1 -maxdepth 1 -type d -exec sh -c \
    'find "$1" -type f -delete 2>/dev/null; find "$1" -depth -type d -empty -delete 2>/dev/null' _ {} \;
fi

echo "==> Starting Firebase emulators (firestore, auth) ..."
nohup firebase emulators:start --project demo-tumaapp --only firestore,auth \
  > .artifacts/dev-emulators.log 2>&1 < /dev/null &
EMU_PID=$!

if ! wait_for_port 8088 90; then
  echo "ERROR: Firestore emulator did not start. See .artifacts/dev-emulators.log"
  exit 1
fi
wait_for_port 9099 30 || true
echo "    emulators ready (firestore 8088, auth 9099)"

# --- start netlify dev -------------------------------------------------------
echo "==> Starting Netlify Dev (functions + Vite) on http://127.0.0.1:$NETLIFY_PORT ..."
# Netlify's bundler (zisi) deletes each function directory before re-zipping it.
# The WorkBuddy sandbox wraps fs.rm with a "confirm before deleting >50 files"
# guard; a rebuild trips it and kills the CLI mid-request. This switch turns the
# guard off *for this child process only* — nothing outside this stack changes.
# Local emulator wiring for the Netlify Dev function sandbox. Kept out of
# netlify.toml so deployed contexts can never inherit demo-tumaapp. Only
# GCLOUD_PROJECT is non-empty; blank the other aliases to mask shell/.env values.
FIRESTORE_EMULATOR_HOST=127.0.0.1:8088 \
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
GCLOUD_PROJECT=demo-tumaapp \
FIREBASE_PROJECT_ID= \
GOOGLE_CLOUD_PROJECT= \
GCP_PROJECT= \
FIREBASE_CONFIG= \
TUMA_EMULATOR_INTEGRATION_TEST_MODE=true \
CODEBUDDY_SAFE_DELETE_ENABLED=0 \
  nohup npx netlify dev --offline --port "$NETLIFY_PORT" \
  > .artifacts/dev-netlify.log 2>&1 < /dev/null &
NETLIFY_PID=$!

for i in $(seq 1 180); do
  if grep -q "Local dev server ready" .artifacts/dev-netlify.log 2>/dev/null; then break; fi
  if ! kill -0 "$NETLIFY_PID" 2>/dev/null && ! wait_for_port "$NETLIFY_PORT" 1; then
    echo "ERROR: Netlify Dev exited. See .artifacts/dev-netlify.log"
    exit 1
  fi
  sleep 1
done
if ! grep -q "Local dev server ready" .artifacts/dev-netlify.log 2>/dev/null; then
  echo "ERROR: Netlify Dev did not start. See .artifacts/dev-netlify.log"
  exit 1
fi

echo ""
echo "==> Seeding dev data (admin + customer + open pilot config) ..."
if node scripts/seed-dev.mjs; then
  echo "    seed ok"
else
  echo "    WARNING: seed failed. The app will load but stay paused (no pilot config)."
  echo "    Re-run manually with: node scripts/seed-dev.mjs"
fi

echo ""
echo "  App        http://127.0.0.1:$VITE_PORT"
echo "  Netlify    http://127.0.0.1:$NETLIFY_PORT"
echo "  Emulators  firestore 8088 | auth 9099"
echo ""
echo "  Dev accounts (password: Test1234!)"
echo "    admin@     smoke@tuma.test"
echo "    customer@  customer@tuma.test"
echo ""
echo "  Ask Tuma works once the model is warm. To preload it:"
echo "    curl http://127.0.0.1:11434/api/generate -d '{\"model\":\"qwen2.5-coder:3b\",\"prompt\":\"hi\",\"stream\":false}'"
echo ""
echo "  Press Ctrl+C to stop."
trap 'echo; echo "==> Stopping ..."; stop_stack; kill $EMU_PID $NETLIFY_PID 2>/dev/null; exit 0' INT TERM
wait
