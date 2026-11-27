process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8088';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.GCLOUD_PROJECT = 'demo-tumaapp';
process.env.TUMA_EMULATOR_INTEGRATION_TEST_MODE = 'true';

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

const app = initializeApp({ projectId: 'demo-tumaapp' });
const db = getFirestore(app);
const auth = getAuth(app);

async function verify() {
  const users = await auth.listUsers(10);
  console.log('Total Auth users found:', users.users.length);
  for (const u of users.users) {
    console.log('Auth user:', u.uid, u.email, u.emailVerified);
  }

  const profiles = await db.collection('users').get();
  console.log('Total Firestore user profiles found:', profiles.size);
  profiles.forEach(doc => {
    console.log('Profile doc ID:', doc.id, 'data:', doc.data());
  });

  const pilotSnap = await db.collection('pilotConfigurations').doc('current').get();
  console.log('Pilot config exists:', pilotSnap.exists, pilotSnap.data());
}

verify().catch(err => {
  console.error('Error verifying test fixture:', err);
  process.exit(1);
});
