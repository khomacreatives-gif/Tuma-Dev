import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import { User as FirebaseUser, onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { isDemoModeAllowed } from '../lib/workspaceAccess';
import { AuthService, StoredAuthSession } from '../services/auth.service';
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
  refreshProfile: () => Promise<void>;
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
  const demoAllowed = isDemoModeAllowed();

  const isMountedRef = React.useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Sync state between Firebase and local storage preview session (dev/test only)
  const syncSession = async () => {
    if (auth.currentUser) {
      if (isMountedRef.current) setUser(auth.currentUser);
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
      }
    }

    // Subscribe to Firebase Auth state observer
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!isMounted) return;

      if (currentUser) {
        setUser(currentUser);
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
        setProfile(userProfile);
      } catch (error) {
        console.error('[AuthContext] Error refreshing user profile:', error);
      }
    } else if (demoAllowed) {
      const demo = AuthService.getStoredDemoSession();
      if (demo) {
        setProfile(demo.profile);
      } else {
        setProfile(null);
      }
    } else {
      setProfile(null);
    }
  }, [demoAllowed]);

  const handleSignOut = async () => {
    await AuthService.signOut();
    setUser(null);
    setProfile(null);
  };

  const handleSignInDemo = async (
    role: UserRole = 'customer', 
    fullName?: string, 
    email?: string
  ): Promise<UserProfile> => {
    const result = AuthService.signInDemo(role, fullName, email);
    setUser(result.user);
    setProfile(result.profile);
    return result.profile;
  };

  const isPrototype = Boolean(demoAllowed && user && String(user.uid || '').startsWith('demo-'));

  const value: AuthContextType = {
    user,
    profile,
    loading,
    isAuthenticated: !!user,
    isPrototypeSession: isPrototype,
    refreshProfile,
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
