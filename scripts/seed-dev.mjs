/**
 * Seeds a local dev environment with a working TUMA state: one verified admin,
 * one verified customer, and an open pilot configuration covering Lilongwe.
 *
 * Only touches the Firebase emulators — never a real project. Re-runnable.
 *
 *   node scripts/seed-dev.mjs
 */

const AUTH = 'http://127.0.0.1:9099';
const FIRESTORE = 'http://127.0.0.1:8088';
const PROJECT = 'demo-tumaapp';
const PASSWORD = 'Test1234!';

const DOCS = `/v1/projects/${PROJECT}/databases/(default)/documents`;
const OWNER = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };

async function json(res) {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Expected JSON, got: ${text.slice(0, 200)}`);
  }
}

/** Creates the user if absent, always (re)sets the password, returns a fresh token. */
async function ensureUser(email) {
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });

  const signIn = await json(
    await fetch(
      `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
      }
    )
  );
  if (!signIn.idToken) throw new Error(`Sign-in failed for ${email}: ${JSON.stringify(signIn)}`);

  // Mark verified via the Admin-style endpoint (requires owner auth on the emulator).
  await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
    method: 'POST',
    headers: OWNER,
    body: JSON.stringify({ localId: signIn.localId, emailVerified: true }),
  });

  // Re-sign-in so the token carries email_verified: true.
  const verified = await json(
    await fetch(
      `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
      }
    )
  );

  return { uid: verified.localId, token: verified.idToken };
}

async function writeProfile(uid, profile) {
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
  if (!res.ok) throw new Error(`Profile write failed for ${uid}: ${res.status} ${await res.text()}`);
}

async function seedPilotConfig(adminToken) {
  const payload = {
    status: 'open',
    cityHub: 'Lilongwe',
    activeCities: ['Lilongwe'],
    activeAreasByCity: {
      Lilongwe: ['Area 47', 'Area 3', 'Lilongwe Town / City Centre'],
      Blantyre: [],
      Zomba: [],
      Mzuzu: [],
    },
    availableCategoryIds: ['personal_errand', 'pickup_delivery', 'grocery_market'],
    serviceHours: ['morning', 'afternoon'],
    capacity: 'normal',
  };

  const res = await fetch('http://127.0.0.1:8888/api/pilot-config', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify(payload),
  });
  const body = await json(res);
  if (!res.ok || !body.success) {
    throw new Error(`Pilot config seed failed: ${res.status} ${JSON.stringify(body)}`);
  }
  return body.config;
}

async function main() {
  const admin = await ensureUser('smoke@tuma.test');
  const customer = await ensureUser('customer@tuma.test');
  const runner = await ensureUser('runner@tuma.test');

  await writeProfile(admin.uid, {
    role: 'admin',
    email: 'smoke@tuma.test',
    displayName: 'Smoke Admin',
  });
  await writeProfile(customer.uid, {
    role: 'customer',
    email: 'customer@tuma.test',
    displayName: 'Smoke Customer',
  });
  await writeProfile(runner.uid, {
    role: 'runner',
    email: 'runner@tuma.test',
    displayName: 'Smoke Runner',
    phoneNumber: '+265991000001',
    cityHub: 'Lilongwe',
  });

  // The admin token must be refreshed AFTER the profile write so the server sees
  // the admin role, and the pilot config is written through the real API.
  const adminFresh = await ensureUser('smoke@tuma.test');
  const config = await seedPilotConfig(adminFresh.token);

  console.log('admin uid:   ', admin.uid);
  console.log('customer uid:', customer.uid);
  console.log('runner uid:  ', runner.uid);
  console.log('pilot status:', config.status, '| cities:', config.activeCities.join(','));
  console.log('areas:       ', config.activeServiceAreas.join(', '));
  console.log('categories:  ', config.availableCategories.join(', '));
}

main().catch((err) => {
  console.error('Seed failed:', err.message);
  process.exit(1);
});
