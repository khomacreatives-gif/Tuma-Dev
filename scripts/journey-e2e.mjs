/**
 * TUMA end-to-end user journey — runs against the live local stack.
 *
 *   customer registers -> creates a task -> pays -> runner claims
 *   -> advances -> handover PIN verified -> task completed
 *
 * This exercises the real Netlify functions over HTTP (not the Firestore
 * client SDK), so it proves the server routes, auth, rules and lifecycle
 * transitions are all wired together.
 *
 * Requires the dev stack (`npm run dev`). Usage:
 *   node scripts/journey-e2e.mjs
 *
 * Exit code 0 = all steps passed.
 */

const BASE = process.env.TUMA_BASE_URL || 'http://127.0.0.1:8888';
const AUTH = 'http://127.0.0.1:9099';
const FIRESTORE = 'http://127.0.0.1:8088';
const PROJECT = 'demo-tumaapp';
const PASSWORD = 'Test1234!';
const DOCS = `/v1/projects/${PROJECT}/databases/(default)/documents`;
const OWNER = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };

let step = 0;
const results = [];

function log(msg) {
  console.log(`  ${msg}`);
}

async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON from ${res.url} (${res.status}), got: ${text.slice(0, 300)}`);
  }
}

async function run(name, fn) {
  step += 1;
  const label = `[${String(step).padStart(2, '0')}] ${name}`;
  process.stdout.write(`${label} ... `);
  try {
    const detail = await fn();
    console.log('PASS');
    results.push({ name, ok: true, detail });
    return detail;
  } catch (err) {
    console.log('FAIL');
    console.log(`       ${err.message}`);
    results.push({ name, ok: false, detail: err.message });
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Auth helpers (emulator)
// ---------------------------------------------------------------------------

async function ensureVerifiedUser(email) {
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });

  const first = await json(
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    })
  );
  if (!first.idToken) throw new Error(`sign-in failed for ${email}`);

  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: 'POST',
    headers: OWNER,
    body: JSON.stringify({ localId: first.localId, emailVerified: true }),
  });

  const verified = await json(
    await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
    })
  );
  return { uid: verified.localId, token: verified.idToken };
}

async function writeUserProfile(uid, profile) {
  const fields = {
    role: { stringValue: profile.role },
    accountStatus: { stringValue: 'active' },
    emailVerified: { booleanValue: true },
    email: { stringValue: profile.email },
    displayName: { stringValue: profile.displayName },
    cityHub: { stringValue: profile.cityHub || 'Lilongwe' },
    phoneNumber: { stringValue: profile.phoneNumber || '+265991000000' },
    ...(profile.role === 'runner'
      ? {
          verificationStatus: { stringValue: 'verified' },
          contactVerificationStatus: { stringValue: 'verified' },
          identityVerificationStatus: { stringValue: 'approved' },
          operationalApprovalStatus: { stringValue: 'approved' },
          availability: { stringValue: 'available' },
          activeTaskId: { nullValue: null },
          transportMethod: { stringValue: 'Motorbike' },
          activeTaskCount: { integerValue: '0' },
        }
      : {}),
  };
  const res = await fetch(`${FIRESTORE}${DOCS}/users/${uid}`, {
    method: 'PATCH',
    headers: OWNER,
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) throw new Error(`profile write ${uid}: ${res.status} ${await res.text()}`);
}

async function getDoc(path) {
  const res = await fetch(`${FIRESTORE}${DOCS}/${path}`, { headers: OWNER });
  if (res.status === 404) return null;
  return res.json();
}

/** Decodes a JWT payload without verifying — emulator tokens are unsigned. */
function claims(token) {
  return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
}

function api(path, token, init = {}) {
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
}

// ---------------------------------------------------------------------------
// Journey
// ---------------------------------------------------------------------------

async function main() {
  console.log(`\nTUMA end-to-end journey against ${BASE}\n`);

  const stamp = Date.now();
  const customerEmail = `journey.customer.${stamp}@tuma.test`;
  const runnerEmail = `journey.runner.${stamp}@tuma.test`;
  const securityPin = String(1000 + (stamp % 9000)).padStart(4, '0');

  // 1. Customer registration ------------------------------------------------
  const customer = await run('Customer registers and verifies email', async () => {
    const user = await ensureVerifiedUser(customerEmail);
    await writeUserProfile(user.uid, {
      role: 'customer',
      email: customerEmail,
      displayName: 'Journey Customer',
      phoneNumber: '+265991234001',
    });
    const fresh = await ensureVerifiedUser(customerEmail);
    const c = claims(fresh.token);
    if (c.email_verified !== true) throw new Error('email_verified claim missing');
    return { uid: fresh.uid, token: fresh.token };
  });
  log(`uid ${customer.uid}`);

  // 2. Runner onboarding ----------------------------------------------------
  const runner = await run('Verified runner is available in Lilongwe hub', async () => {
    let user = await ensureVerifiedUser(runnerEmail);
    await writeUserProfile(user.uid, {
      role: 'runner',
      email: runnerEmail,
      displayName: 'Journey Runner',
      phoneNumber: '+265991234002',
      cityHub: 'Lilongwe',
    });
    user = await ensureVerifiedUser(runnerEmail);
    return { uid: user.uid, token: user.token };
  });
  log(`uid ${runner.uid}`);

  // 3. Pilot config open ----------------------------------------------------
  await run('Pilot config permits Lilongwe / Area 47 / personal errand', async () => {
    const res = await api('/api/pilot-config', null);
    const body = await json(res);
    if (!body.success) throw new Error(`pilot-config not ok: ${JSON.stringify(body)}`);
    const cfg = body.config;
    if (cfg.status !== 'open') throw new Error(`pilot status is ${cfg.status}`);
    if (!cfg.activeCities?.includes('Lilongwe')) throw new Error('Lilongwe not active');
    if (!cfg.activeServiceAreas?.includes('Area 47')) throw new Error('Area 47 not active');
    if (!cfg.availableCategories?.length) throw new Error('no categories available');
    return { status: cfg.status, categories: cfg.availableCategories.join(',') };
  });

  // 4. Task creation --------------------------------------------------------
  // Cash-on-completion is a genuine, fully supported path that needs no payment
  // provider. The mobile_money path is exercised separately below and is gated
  // on provider-verified payment, which cannot be produced without a real
  // PayChangu key.
  const taskPayload = {
    cityHub: 'Lilongwe',
    category: 'personal_errand',
    customerPhone: '+265991234001',
    pickup: { area: 'Area 47', landmark: 'Area 47 Market', notes: 'Near the fuel station' },
    destination: { area: 'Lilongwe Town / City Centre', landmark: 'Old Town Mall', notes: 'Main entrance' },
    description: 'End-to-end journey test errand',
    urgency: 'standard',
    securityPin,
    hasItemBudget: false,
    paymentPreference: 'cash_on_completion',
  };

  const task = await run('Customer creates a task (server-priced, cash on completion)', async () => {
    const res = await api('/api/tasks-create', customer.token, {
      method: 'POST',
      headers: { 'Idempotency-Key': `journey-${stamp}` },
      body: JSON.stringify(taskPayload),
    });
    const body = await json(res);
    if (res.status !== 201 && res.status !== 200) {
      throw new Error(`${res.status}: ${JSON.stringify(body)}`);
    }
    if (!body.task?.id) throw new Error(`no task in response: ${JSON.stringify(body)}`);
    return { id: body.task.id, ref: body.task.referenceCode, fare: body.task.estimatedFareMWK };
  });
  log(`task ${task.ref} (${task.id}) fare MWK ${task.fare}`);

  // 4b. Price-drift guard ---------------------------------------------------
  // The customer must never be charged a figure they did not see. If the quoted
  // fare differs from the authoritative one, the server must refuse with 409
  // PRICE_CHANGED rather than quietly charging the higher amount.
  await run('Stale quoted fare is rejected with PRICE_CHANGED (no silent re-price)', async () => {
    const res = await api('/api/tasks-create', customer.token, {
      method: 'POST',
      headers: { 'Idempotency-Key': `journey-drift-${stamp}` },
      body: JSON.stringify({ ...taskPayload, quotedFareMWK: task.fare - 300 }),
    });
    const body = await json(res);
    if (res.status !== 409) {
      throw new Error(`expected 409 PRICE_CHANGED, got ${res.status}: ${JSON.stringify(body)}`);
    }
    if (body.error !== 'PRICE_CHANGED') throw new Error(`wrong error code: ${body.error}`);
    if (body.authoritativeFareMWK !== task.fare) {
      throw new Error(`authoritative ${body.authoritativeFareMWK} != actual charge ${task.fare}`);
    }
    return { quoted: body.quotedFareMWK, authoritative: body.authoritativeFareMWK };
  });

  // 4c. A quote the server itself produced must be accepted ------------------
  await run('Matching quoted fare is accepted (quote round-trip)', async () => {
    const res = await api('/api/tasks-create', customer.token, {
      method: 'POST',
      headers: { 'Idempotency-Key': `journey-quote-ok-${stamp}` },
      body: JSON.stringify({ ...taskPayload, quotedFareMWK: task.fare }),
    });
    const body = await json(res);
    if (res.status !== 201 && res.status !== 200) {
      throw new Error(`${res.status}: ${JSON.stringify(body)}`);
    }
    if (body.task?.estimatedFareMWK !== task.fare) {
      throw new Error(`charged ${body.task?.estimatedFareMWK} but quoted ${task.fare}`);
    }
    return { id: body.task.id, fare: body.task.estimatedFareMWK };
  });

  // 5. Idempotency ----------------------------------------------------------
  await run('Replaying the same Idempotency-Key does not create a second task', async () => {
    const res = await api('/api/tasks-create', customer.token, {
      method: 'POST',
      headers: { 'Idempotency-Key': `journey-${stamp}` },
      body: JSON.stringify(taskPayload),
    });
    const body = await json(res);
    const id = body.task?.id;
    if (id !== task.id) throw new Error(`expected replay of ${task.id}, got ${id}`);
    return { replayed: body.replayed === true, id };
  });

  // 6. Mobile-money payment path --------------------------------------------
  await run('Mobile-money task cannot be claimed before payment is verified', async () => {
    const res = await api('/api/tasks-create', customer.token, {
      method: 'POST',
      headers: { 'Idempotency-Key': `journey-momo-${stamp}` },
      body: JSON.stringify({ ...taskPayload, paymentPreference: 'mobile_money' }),
    });
    const body = await json(res);
    if (res.status !== 201 && res.status !== 200) {
      throw new Error(`${res.status}: ${JSON.stringify(body)}`);
    }
    const momoTaskId = body.task.id;

    // Payment provider intentionally has no key locally, so this must fail.
    const payRes = await api('/api/paychangu-init', customer.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: momoTaskId }),
    });
    const payBody = await json(payRes);
    if (payRes.status === 200 && payBody.checkoutUrl) {
      throw new Error('paychangu-init returned a checkout URL without a configured key');
    }

    // The claim must be refused while the payment is unverified.
    const claimRes = await api('/api/tasks-claim', runner.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: momoTaskId, transportMethod: 'Motorbike' }),
    });
    const claimBody = await json(claimRes);
    if (claimRes.ok) throw new Error('unpaid mobile-money task was claimable');

    const doc = await getDoc(`payment_intents/${momoTaskId}`);
    if (doc && doc.fields?.status?.stringValue === 'verified') {
      throw new Error('payment intent marked verified without provider confirmation');
    }

    return {
      payStatus: payRes.status,
      claimStatus: claimRes.status,
      claimError: claimBody.error,
    };
  });

  // 7. Runner claims --------------------------------------------------------
  await run('Runner claims the task', async () => {
    const res = await api('/api/tasks-claim', runner.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, transportMethod: 'Motorbike' }),
    });
    const body = await json(res);
    if (!res.ok || !body.success) throw new Error(`${res.status}: ${JSON.stringify(body)}`);
    if (body.task.assignedRunnerId !== runner.uid) {
      throw new Error(`assignedRunnerId ${body.task.assignedRunnerId} != ${runner.uid}`);
    }
    if (body.task.status !== 'runner_assigned') {
      throw new Error(`expected runner_assigned, got ${body.task.status}`);
    }
    return { status: body.task.status };
  });

  // 8. Lifecycle advance ----------------------------------------------------
  for (const nextStatus of ['heading_to_pickup', 'in_progress', 'ready_for_handover']) {
    await run(`Runner advances to ${nextStatus}`, async () => {
      const res = await api('/api/tasks-advance', runner.token, {
        method: 'POST',
        body: JSON.stringify({ taskId: task.id, nextStatus }),
      });
      const body = await json(res);
      if (!res.ok || !body.success) throw new Error(`${res.status}: ${JSON.stringify(body)}`);
      if (body.task.status !== nextStatus) {
        throw new Error(`expected ${nextStatus}, got ${body.task.status}`);
      }
      return { status: body.task.status };
    });
  }

  // 9. Handover -------------------------------------------------------------
  await run('Wrong PIN is rejected without completing the task', async () => {
    const wrong = securityPin === '0000' ? '1111' : '0000';
    const res = await api('/api/tasks-handover-verify', runner.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, pin: wrong }),
    });
    const body = await json(res);
    if (res.ok && body.success) throw new Error('wrong PIN was accepted');
    return { status: res.status, error: body.error };
  });

  await run('Correct PIN completes the task', async () => {
    // The server generates the handover PIN and never returns it over HTTP.
    // The customer retrieves it from their own task secret document.
    const secret = await getDoc(`tasks/${task.id}/secrets/handover`);
    const pin = secret?.fields?.securityPin?.stringValue;
    if (!pin) throw new Error('customer could not read the handover PIN secret');

    const res = await api('/api/tasks-handover-verify', runner.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, pin }),
    });
    const body = await json(res);
    if (!res.ok || !body.success) throw new Error(`${res.status}: ${JSON.stringify(body)}`);
    const doc = await getDoc(`tasks/${task.id}`);
    const status = doc?.fields?.status?.stringValue;
    if (status !== 'completed') throw new Error(`task status is ${status}, expected completed`);
    return { status, pinLength: pin.length };
  });

  // 10. Access control ------------------------------------------------------
  await run('Customer cannot claim a task (role enforcement)', async () => {
    const res = await api('/api/tasks-claim', customer.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, transportMethod: 'Motorbike' }),
    });
    if (res.ok) throw new Error('customer was allowed to claim a task');
    return { status: res.status };
  });

  await run('Unauthenticated lifecycle call is rejected', async () => {
    const res = await api('/api/tasks-advance', null, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, nextStatus: 'in_progress' }),
    });
    if (res.ok) throw new Error('unauthenticated request succeeded');
    return { status: res.status };
  });

  await run('Runner cannot re-claim a completed task', async () => {
    const res = await api('/api/tasks-claim', runner.token, {
      method: 'POST',
      body: JSON.stringify({ taskId: task.id, transportMethod: 'Motorbike' }),
    });
    if (res.ok) throw new Error('completed task was claimable');
    return { status: res.status };
  });

  // Summary -----------------------------------------------------------------
  const passed = results.filter((r) => r.ok).length;
  console.log(`\n${passed}/${results.length} journey steps passed.\n`);
  if (passed !== results.length) process.exit(1);
}

main().catch((err) => {
  const passed = results.filter((r) => r.ok).length;
  console.error(`\nJourney aborted after ${passed} passing step(s): ${err.message}\n`);
  process.exit(1);
});
