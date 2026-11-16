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
  public static async signInWithGoogle(intendedRole: UserRole = 'customer'): Promise<UserProfile> {
    const { signInWithPopup } = await import('firebase/auth');
    const { googleProvider } = await import('../lib/firebase');
    const cred = await signInWithPopup(auth, googleProvider);
    const user = cred.user;

    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      const newProfile: UserProfile = {
        uid: user.uid,
        role: intendedRole,
        fullName: user.displayName || user.email?.split('@')[0] || 'TUMA User',
        email: user.email || '',
        phoneNumber: user.phoneNumber || '',
        accountStatus: intendedRole === 'runner' ? 'pending' : 'active',
        ...(intendedRole === 'runner' ? {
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
   * Prototype / Demo Instant Session Sign-In
   * Used when Firebase email/password provider is unconfigured in cloud console
   * or for fast-track testing of customer/runner/admin roles
   */
  public static signInDemo(
    role: UserRole = 'customer', 
    fullName?: string, 
    email?: string
  ): { user: any; profile: UserProfile } {
    const defaultName = role === 'runner' 
      ? 'Kondwani Banda' 
      : role === 'operations_admin' 
        ? 'Chimwemwe Mwase' 
        : 'Thandiwe Phiri';
    const finalName = fullName?.trim() || defaultName;
    const finalEmail = email?.trim() || `${role}@tuma.mw`;
    const uid = `demo-${role}-${Date.now().toString(36)}`;

    const profile: UserProfile = {
      uid,
      role,
      fullName: finalName,
      email: finalEmail,
      phoneNumber: role === 'runner' ? '+265 888 123 456' : '+265 999 876 543',
      accountStatus: 'active',
      ...(role === 'runner' ? {
        contactVerificationStatus: 'pending' as const,
        identityVerificationStatus: 'not_started' as const,
        operationalApprovalStatus: 'pending' as const,
      } : {}),
      emailVerified: true,
      cityHub: role === 'runner' ? 'Blantyre' : 'Lilongwe',
      preferredArea: role === 'runner' ? 'Limbe' : 'Area 10',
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
   * Get Stored Prototype Session
   */
  public static getStoredDemoSession(): StoredAuthSession | null {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return null;
      return JSON.parse(stored);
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
   */
  public static async updateUserProfile(uid: string, updates: Partial<UserProfile>): Promise<void> {
    // If demo session, update in localStorage
    if (uid.startsWith('demo-') || !auth.currentUser) {
      const stored = this.getStoredDemoSession();
      if (stored && stored.uid === uid) {
        const updatedProfile = { ...stored.profile, ...updates };
        stored.profile = updatedProfile;
        if (updates.fullName) stored.displayName = updates.fullName;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        window.dispatchEvent(new CustomEvent('tuma_auth_changed'));
        return;
      }
    }

    try {
      const userRef = doc(db, 'users', uid);
      await updateDoc(userRef, {
        ...updates,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.error('[AuthService] Firestore profile update failed:', err);
      throw err;
    }
  }

  /**
   * Legacy mock wrapper for compatibility
   */
  public static async requestPhoneOtp(phone: string): Promise<{ success: boolean; message: string }> {
    return {
      success: true,
      message: `OTP verification dispatched to ${phone} (Mock mode)`,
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
