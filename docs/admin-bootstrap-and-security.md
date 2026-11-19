# TUMA Super Administrator Bootstrap & Production Security Guide

This guide covers how TUMA establishes the initial `super_admin` account (`info@tumamw.com`), configures administrator access safely, and manages Firebase Authentication prerequisites for `https://tumamw.com`.

---

## 1. Security Model Overview

- **Single Shared Login Interface:** Customers, Runners, and Administrators sign in through the same Firebase Authentication sign-in form (`/login_admin` and the standard Sign In modal share `SharedAuthPanel`).
- **No Role Selection on Login:** Sign-in never accepts a user-selected role. Access is determined solely from the authenticated user's Firestore `/users/{uid}` document (`role` + `accountStatus === 'active'`).
- **No Hardcoded Credentials or Demo Bypass:** Default passwords and demo OTP bypasses are removed. Demo sessions (`demo-*`) are strictly rejected from administrator endpoints, authorization helpers, and `/login_admin`.
- **Server-Side Admin Management Only:** Promoting existing users to `admin`, `operations_admin`, or `super_admin`, changing admin roles, and deactivating/reactivating administrators execute exclusively server-side through:
  - Firebase Callable Cloud Functions (`listAdminAccounts`, `assignAdminRole`, `updateAdminAccountStatus`)
  - Netlify Function fallback (`/api/admin-management`) verifying the caller's Firebase ID token.

---

## 2. One-Time Initial Super Admin Bootstrap (`info@tumamw.com`)

Before the first administrator signs in, run the idempotent Admin SDK bootstrap script using a privileged operator environment configured with Firebase Admin credentials (`GOOGLE_APPLICATION_CREDENTIALS` or `FIREBASE_SERVICE_ACCOUNT_JSON` — never commit credentials or prefix them with `VITE_`):

1. **Preview state (dry run):**
   ```bash
   npm run bootstrap:super-admin -- --dry-run
   ```
2. **Establish `info@tumamw.com` as active `super_admin`:**
   - If the `info@tumamw.com` Firebase Auth user already exists:
     ```bash
     npm run bootstrap:super-admin
     ```
   - If the `info@tumamw.com` Firebase Auth user does not exist yet (creates the Auth record without setting any hardcoded password):
     ```bash
     npm run bootstrap:super-admin -- --create-if-missing
     ```
3. **Set Private Password:**
   - The owner of `info@tumamw.com` either triggers a password reset email from **Firebase Console -> Authentication -> Users**, or clicks **Forgot password?** on `https://tumamw.com/login_admin` (`sendPasswordResetEmail`).
   - Re-running the bootstrap script is safe and idempotent; existing non-role profile fields (`fullName`, `phoneNumber`, `cityHub`) are preserved.

---

## 3. Firebase Console & Hosting Prerequisites

Verify these settings in Firebase Console for project `tumaapp-2dbae`:

1. **Authentication -> Sign-in method:**
   - Ensure **Email/Password** provider is enabled (required for `sendPasswordResetEmail` and email/password sign-in).
   - Ensure **Google** provider is enabled if staff sign in with Google Workspace / Gmail (`info@tumamw.com`).
2. **Authentication -> Settings -> Authorized domains:**
   - Ensure `tumamw.com` and `www.tumamw.com` (alongside Firebase default domains) are listed.
3. **Authentication -> Templates -> Password reset:**
   - Confirm sender name, reply-to, and action URL work cleanly for `tumamw.com`.
4. **Backend Admin SDK Credentials:**
   - Cloud Functions use Application Default Credentials automatically once deployed (`firebase deploy --only functions,firestore:rules`).
   - For Netlify-hosted `/api/admin-management`, configure `FIREBASE_SERVICE_ACCOUNT_JSON` (or `GOOGLE_APPLICATION_CREDENTIALS`) strictly as a server-side Netlify environment variable (never `VITE_`).

---

## 4. Inviting & Managing Additional Administrators

Once signed in as an active `super_admin` on `/admin` -> **Super Admin: Manage Admins**:

1. Ask the staff member to register an account on TUMA first (using email/password or Google Sign-In).
2. Enter their registered email address, select `admin`, `operations_admin`, or `super_admin`, and submit.
3. The backend verifies their Firebase Auth account exists, updates `/users/{uid}` atomically, logs the action to `/admin_audit_logs`, and optionally dispatches a Firebase password reset email (`sendPasswordResetEmail`).
4. `super_admin` safeguards enforced server-side:
   - Cannot edit your own role or deactivate your own account.
   - Cannot demote or deactivate the last active `super_admin`.
   - Deactivating an administrator revokes Firebase refresh tokens immediately.

---

## 5. Multi-Factor Authentication (2FA / MFA) Status

- TUMA does **not** simulate 2FA or display synthetic 2FA verification badges.
- Real Firebase TOTP / SMS multi-factor enrollment (`multiFactor(user).enroll(...)`) requires upgrading the Firebase project from standard Firebase Authentication to **Google Cloud Identity Platform**.
- Until Identity Platform is enabled on the project, administrator security relies on Firebase Authentication credentials, password reset verification, active `super_admin` server-side governance, `accountStatus === 'active'` checks, and Firestore security rules.
