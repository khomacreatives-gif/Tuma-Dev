/**
 * TUMA Real Firebase Authentication Service
 * Manages Firebase Auth & Firestore User Profiles
 */
import { 
  createUserWithEmailAndPassword, 
  signInWithEmailAndPassword, 
  signOut as fbSignOut, 
  sendPasswordResetEmail, 
  sendEmailVerification as fbSendEmailVerification, 
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { isDemoModeAllowed } from '../lib/workspaceAccess';
import { UserRole, AccountStatus, UserProfile } from '../types';

export interface StoredAuthSession {
  uid: string;
  email: string;
  displayName: string;
  profile: UserProfile;
}

const STORAGE_KEY = 'tuma_auth_session';

export class AuthService {
  /**
   * Register a new Customer via Firebase Auth & Firestore
   */
  public static async registerCustomer(data: {
    email: string;
    password: string;
    fullName: string;
    phoneNumber?: string;
    cityHub?: string;
    preferredArea?: string;
  }): Promise<UserProfile> {
    const cred = await createUserWithEmailAndPassword(auth, data.email, data.password);
    const user = cred.user;

    // Send email verification if available
    try {
      await fbSendEmailVerification(user);
    } catch {
      // ignore if unconfigured or rate-limited
    }

    const profile: UserProfile = {
      uid: user.uid,
      role: 'customer',
      fullName: data.fullName,
      email: data.email,
      phoneNumber: data.phoneNumber || '',
      accountStatus: 'active',
      emailVerified: user.emailVerified,
      cityHub: data.cityHub || 'Lilongwe',
      preferredArea: data.preferredArea || '',
      language: 'English',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, profile);

    return profile;
  }

  /**
   * Register a new Runner (Pending approval)
   */
  public static async registerRunner(data: {
    email: string;
    password: string;
    fullName: string;
    phoneNumber?: string;
  }): Promise<UserProfile> {
    const cred = await createUserWithEmailAndPassword(auth, data.email, data.password);
    const user = cred.user;

    try {
      await fbSendEmailVerification(user);
    } catch {
      // ignore
    }

    const profile: UserProfile = {
      uid: user.uid,
      role: 'runner',
      fullName: data.fullName,
      email: data.email,
      phoneNumber: data.phoneNumber || '',
      accountStatus: 'pending', // Runner requires approval
      contactVerificationStatus: 'pending',
      identityVerificationStatus: 'not_started',
      operationalApprovalStatus: 'pending',
      emailVerified: user.emailVerified,
      cityHub: 'Lilongwe',
      preferredArea: '',
      language: 'English',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const userRef = doc(db, 'users', user.uid);
    await setDoc(userRef, profile);

    return profile;
  }

  /**
   * Sign In with Email & Password
   */
  public static async signIn(email: string, password: string): Promise<UserProfile> {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    const user = cred.user;

    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      // If auth exists but Firestore doc doesn't, create default customer profile
      const defaultProfile: UserProfile = {
        uid: user.uid,
        role: 'customer',
        fullName: user.displayName || email.split('@')[0],
        email: user.email || email,
        phoneNumber: '',
        accountStatus: 'active',
        emailVerified: user.emailVerified,
        cityHub: 'Lilongwe',
        preferredArea: '',
        language: 'English',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, defaultProfile);
      return defaultProfile;
    }

    return snap.data() as UserProfile;
  }

  /**
   * Sign In with Google
   */
  public static async signInWithGoogle(intendedRole: 'customer' | 'runner' = 'customer'): Promise<UserProfile> {
    const safeRole: 'customer' | 'runner' = intendedRole === 'runner' ? 'runner' : 'customer';
    const { signInWithPopup } = await import('firebase/auth');
    const { googleProvider } = await import('../lib/firebase');
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;

    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const newProfile: UserProfile = {
        uid: user.uid,
        role: safeRole,
        fullName: user.displayName || user.email?.split('@')[0] || 'TUMA User',
        email: user.email || '',
        phoneNumber: user.phoneNumber || '',
        accountStatus: safeRole === 'runner' ? 'pending' : 'active',
        ...(safeRole === 'runner' ? {
          contactVerificationStatus: 'pending' as const,
          identityVerificationStatus: 'not_started' as const,
          operationalApprovalStatus: 'pending' as const,
        } : {}),
        emailVerified: user.emailVerified,
        cityHub: 'Lilongwe',
        preferredArea: '',
        language: 'English',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, newProfile);
      return newProfile;
    }

    return snap.data() as UserProfile;
  }

  /**
   * Prototype / Demo Instant Session Sign-In (Customer / Runner preview only)
   * Strictly prohibited from granting administrator, operations_admin, or super_admin access.
   */
  public static signInDemo(
    role: UserRole = 'customer',
    fullName?: string,
    email?: string
  ): { user: any; profile: UserProfile } {
    if (['admin', 'operations_admin', 'super_admin'].includes(role)) {
      throw new Error('Demo sessions cannot grant administrator access. Sign in with a verified Firebase administrator account.');
    }
    if (!isDemoModeAllowed()) {
      throw new Error('Demo sessions are disabled in production. Please sign in with a TUMA account.');
    }
    const safeRole: 'customer' | 'runner' = role === 'runner' ? 'runner' : 'customer';
    const defaultName = safeRole === 'runner' ? 'Runner Preview' : 'Customer Preview';
    const finalName = fullName?.trim() || defaultName;
    const finalEmail = email?.trim() || `${safeRole}@tuma.mw`;
    const uid = `demo-${safeRole}-${Date.now().toString(36)}`;

    const profile: UserProfile = {
      uid,
      role: safeRole,
      fullName: finalName,
      email: finalEmail,
      phoneNumber: '',
      accountStatus: 'active',
      ...(safeRole === 'runner' ? {
        contactVerificationStatus: 'pending' as const,
        identityVerificationStatus: 'not_started' as const,
        operationalApprovalStatus: 'pending' as const,
      } : {}),
      emailVerified: true,
      cityHub: 'Lilongwe',
      preferredArea: '',
      language: 'English',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const session: StoredAuthSession = {
      uid,
      email: finalEmail,
      displayName: finalName,
      profile,
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      window.dispatchEvent(new CustomEvent('tuma_auth_changed'));
    } catch (e) {
      console.warn('[AuthService] Could not store demo session in localStorage:', e);
    }

    return {
      user: {
        uid,
        email: finalEmail,
        displayName: finalName,
        emailVerified: true,
      },
      profile,
    };
  }

  /**
   * Get Stored Preview Session (Disabled in production; rejects tampered admin demo sessions)
   */
  public static getStoredDemoSession(): StoredAuthSession | null {
    if (!isDemoModeAllowed()) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      return null;
    }
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored) as StoredAuthSession;
      if (
        !parsed?.profile?.role ||
        ['admin', 'operations_admin', 'super_admin'].includes(parsed.profile.role)
      ) {
        localStorage.removeItem(STORAGE_KEY);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Clear Stored Prototype Session
   */
  public static clearDemoSession(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('tuma_auth_changed'));
    } catch (e) {
      console.warn('[AuthService] Could not clear demo session:', e);
    }
  }

  /**
   * Sign Out from both Firebase and Prototype session
   */
  public static async signOut(): Promise<void> {
    try {
      await fbSignOut(auth);
    } catch {
      // ignore if not connected
    }
    this.clearDemoSession();
  }

  /**
   * Password Reset
   */
  public static async requestPasswordReset(email: string): Promise<void> {
    await sendPasswordResetEmail(auth, email);
  }

  /**
   * Resend Email Verification
   */
  public static async verifyEmail(user?: FirebaseUser): Promise<void> {
    const target = user || auth.currentUser;
    if (target) {
      await fbSendEmailVerification(target);
    }
  }

  /**
   * Get User Profile from Firestore or Stored Session
   */
  public static async getUserProfile(uid: string): Promise<UserProfile | null> {
    // Check if demo session
    if (uid.startsWith('demo-')) {
      const demo = this.getStoredDemoSession();
      if (demo && demo.uid === uid) {
        return demo.profile;
      }
    }

    try {
      const userRef = doc(db, 'users', uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        return snap.data() as UserProfile;
      }
    } catch (err) {
      console.warn('[AuthService] Firestore read failed or unauthenticated:', err);
    }

    // Check stored session fallback
    const stored = this.getStoredDemoSession();
    if (stored && stored.uid === uid) {
      return stored.profile;
    }

    return null;
  }

  /**
   * Update User Profile (Firestore + Stored Demo Session sync)
   * Strictly strips privileged fields (role, accountStatus, verification/approval statuses).
   */
  public static async updateUserProfile(uid: string, updates: Partial<UserProfile>): Promise<void> {
    const allowedUpdates: Partial<UserProfile> = {};
    const editableFields = [
      'fullName',
      'phoneNumber',
      'cityHub',
      'preferredArea',
      'language',
      'publicDisplayName',
      'publicBio',
      'avatarUrl',
      'transportMethod',
    ] as const;

    for (const key of editableFields) {
      if (updates[key] !== undefined) {
        (allowedUpdates as Record<string, unknown>)[key] = updates[key];
      }
    }

    // If demo session, update in localStorage
    if (uid.startsWith('demo-') || !auth.currentUser) {
      const stored = this.getStoredDemoSession();
      if (stored && stored.uid === uid) {
        const updatedProfile = { ...stored.profile, ...allowedUpdates };
        stored.profile = updatedProfile;
        if (allowedUpdates.fullName) stored.displayName = allowedUpdates.fullName;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        window.dispatchEvent(new CustomEvent('tuma_auth_changed'));
        return;
      }
    }

    try {
      const userRef = doc(db, 'users', uid);
      await updateDoc(userRef, {
        ...allowedUpdates,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('[AuthService] Firestore profile update failed:', err);
      throw err;
    }
  }

  /**
   * Phone OTP is not enabled on the client without Firebase Phone Auth reCAPTCHA configuration.
   */
  public static async requestPhoneOtp(_phone: string): Promise<{ success: boolean; message: string }> {
    return {
      success: false,
      message: 'SMS OTP verification is not enabled in this environment. Use Firebase email verification.',
    };
  }

  public static getCurrentSession() {
    const user = auth.currentUser;
    if (user) {
      return {
        userId: user.uid,
        phone: user.phoneNumber || '',
        role: 'customer' as UserRole,
      };
    }
    const demo = this.getStoredDemoSession();
    if (demo) {
      return {
        userId: demo.uid,
        phone: demo.profile.phoneNumber || '',
        role: demo.profile.role,
      };
    }
    return null;
  }
}
