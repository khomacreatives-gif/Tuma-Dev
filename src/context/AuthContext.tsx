import React, { createContext, useCallback, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { isDemoModeAllowed } from '../lib/workspaceAccess';
import {
  AuthService,
  VerificationEmailOutcome,
  mapEmailVerificationError,
} from '../services/auth.service';
import { UserProfile, UserRole } from '../types';

/**
 * A signed-in user is either a real Firebase user or a locally
 * stored dev/test preview session exposed with the same user-shaped fields.
 */
export type DemoSessionUser = Pick<FirebaseUser, 'uid' | 'email' | 'displayName'> & {
  emailVerified: true;
};

export type TumaUser = FirebaseUser | DemoSessionUser;

export interface AuthContextType {
  user: TumaUser | null;
  profile: UserProfile | null;
  loading: boolean;
  isAuthenticated: boolean;
  isPrototypeSession: boolean;
  emailVerified: boolean;
  checkingVerification: boolean;
  refreshProfile: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  resendVerificationEmail: () => Promise<VerificationEmailOutcome>;
  signOut: () => Promise<void>;
  signInDemo: (role?: UserRole, fullName?: string, email?: string) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<TumaUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [emailVerifiedState, setEmailVerifiedState] = useState<boolean>(false);
  const [checkingVerification, setCheckingVerification] = useState<boolean>(false);
  const demoAllowed = isDemoModeAllowed();

  const isMountedRef = useRef(true);
  const refreshInFlightRef = useRef<Promise<boolean> | null>(null);
  const lastAutoCheckAtRef = useRef<number>(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Sync state between Firebase and local storage preview session (dev/test only)
  const syncSession = async () => {
    if (auth.currentUser) {
      if (isMountedRef.current) {
        setUser(auth.currentUser);
        setEmailVerifiedState(Boolean(auth.currentUser.emailVerified));
      }
      try {
        const userProfile = await AuthService.getUserProfile(auth.currentUser.uid);
        if (isMountedRef.current) setProfile(userProfile);
      } catch (err) {
        console.warn('[AuthContext] Could not load Firestore profile:', err);
      }
      if (isMountedRef.current) setLoading(false);
      return;
    }

    const demo = demoAllowed ? AuthService.getStoredDemoSession() : null;
    if (!demoAllowed) {
      AuthService.clearDemoSession();
    }
    if (!isMountedRef.current) return;
    setEmailVerifiedState(false);
    if (demo) {
      setUser({
        uid: demo.uid,
        email: demo.email,
        displayName: demo.displayName,
        emailVerified: true,
      });
      setProfile(demo.profile);
    } else {
      setUser(null);
      setProfile(null);
    }
    setLoading(false);
  };

  useEffect(() => {
    let isMounted = true;

    if (!demoAllowed) {
      AuthService.clearDemoSession();
    } else {
      const initialDemo = AuthService.getStoredDemoSession();
      if (initialDemo) {
        setUser({
          uid: initialDemo.uid,
          email: initialDemo.email,
          displayName: initialDemo.displayName,
          emailVerified: true,
        });
        setProfile(initialDemo.profile);
        setEmailVerifiedState(false);
      }
    }

    // Subscribe to Firebase Auth state observer
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!isMounted) return;

      if (currentUser) {
        setUser(currentUser);
        setEmailVerifiedState(Boolean(currentUser.emailVerified));
        try {
          const userProfile = await AuthService.getUserProfile(currentUser.uid);
          if (isMounted) {
            setProfile(userProfile);
          }
        } catch (error) {
          console.error('[AuthContext] Error loading user profile from Firestore:', error);
          if (isMounted) {
            setProfile(null);
          }
        }
      } else {
        setEmailVerifiedState(false);
        const demo = demoAllowed ? AuthService.getStoredDemoSession() : null;
        if (demo) {
          setUser({
            uid: demo.uid,
            email: demo.email,
            displayName: demo.displayName,
            emailVerified: true,
          });
          setProfile(demo.profile);
        } else {
          setUser(null);
          setProfile(null);
        }
      }

      if (isMounted) {
        setLoading(false);
      }
    });

    const handleStorageChange = () => {
      if (isMounted) {
        syncSession();
      }
    };

    window.addEventListener('tuma_auth_changed', handleStorageChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      isMounted = false;
      unsubscribe();
      window.removeEventListener('tuma_auth_changed', handleStorageChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [demoAllowed]);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      try {
        const userProfile = await AuthService.getUserProfile(auth.currentUser.uid);
        if (isMountedRef.current) {
          setProfile(userProfile);
        }
      } catch (error) {
        console.error('[AuthContext] Error refreshing user profile:', error);
      }
    } else if (demoAllowed) {
      const demo = AuthService.getStoredDemoSession();
      if (isMountedRef.current) {
        setProfile(demo ? demo.profile : null);
      }
    } else if (isMountedRef.current) {
      setProfile(null);
    }
  }, [demoAllowed]);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      if (isMountedRef.current) {
        setEmailVerifiedState(false);
      }
      return false;
    }

    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const run = (async () => {
      if (isMountedRef.current) {
        setCheckingVerification(true);
      }
      try {
        const status = await AuthService.refreshVerificationStatus();
        if (isMountedRef.current) {
          setEmailVerifiedState(status.emailVerified);
          if (auth.currentUser) {
            setUser(auth.currentUser);
          }
        }
        if (status.emailVerified && auth.currentUser) {
          const userProfile = await AuthService.getUserProfile(auth.currentUser.uid);
          if (isMountedRef.current && userProfile) {
            setProfile(userProfile);
          }
        }
        return status.emailVerified;
      } catch (error) {
        console.warn('[AuthContext] Error refreshing email verification status:', error);
        return Boolean(auth.currentUser?.emailVerified);
      } finally {
        if (isMountedRef.current) {
          setCheckingVerification(false);
        }
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = run;
    return run;
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<VerificationEmailOutcome> => {
    try {
      const outcome = await AuthService.verifyEmail();
      if (outcome.status === 'already_verified' && isMountedRef.current) {
        setEmailVerifiedState(true);
        if (auth.currentUser) {
          setUser(auth.currentUser);
        }
        await refreshProfile();
      }
      return outcome;
    } catch (err: unknown) {
      const mapped = mapEmailVerificationError(err);
      return {
        status: 'failed',
        code: mapped.code,
        message: mapped.message,
      };
    }
  }, [refreshProfile]);

  const isPrototype = Boolean(demoAllowed && user && String(user.uid || '').startsWith('demo-'));
  const isRealAuthenticated = Boolean(user && !isPrototype);
  const emailVerified = Boolean(isRealAuthenticated && emailVerifiedState);

  // Throttled re-check when an unverified Firebase user returns to the browser tab after clicking the link
  useEffect(() => {
    if (!isRealAuthenticated || emailVerifiedState) return;

    const maybeRecheck = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastAutoCheckAtRef.current < 5000) return;
      lastAutoCheckAtRef.current = now;
      void refreshVerificationStatus();
    };

    window.addEventListener('focus', maybeRecheck);
    document.addEventListener('visibilitychange', maybeRecheck);
    return () => {
      window.removeEventListener('focus', maybeRecheck);
      document.removeEventListener('visibilitychange', maybeRecheck);
    };
  }, [isRealAuthenticated, emailVerifiedState, refreshVerificationStatus]);

  const handleSignOut = async () => {
    await AuthService.signOut();
    setUser(null);
    setProfile(null);
    setEmailVerifiedState(false);
  };

  const handleSignInDemo = async (
    role: UserRole = 'customer',
    fullName?: string,
    email?: string
  ): Promise<UserProfile> => {
    const result = AuthService.signInDemo(role, fullName, email);
    setUser(result.user);
    setProfile(result.profile);
    setEmailVerifiedState(false);
    return result.profile;
  };

  const value: AuthContextType = {
    user,
    profile,
    loading,
    isAuthenticated: !!user,
    isPrototypeSession: isPrototype,
    emailVerified,
    checkingVerification,
    refreshProfile,
    refreshVerificationStatus,
    resendVerificationEmail,
    signOut: handleSignOut,
    signInDemo: handleSignInDemo,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
