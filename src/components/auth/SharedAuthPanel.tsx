import React, { useEffect, useRef, useState } from 'react';
import {
  Mail,
  Lock,
  User,
  Phone,
  ArrowRight,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import { AuthService, VerificationEmailOutcome } from '../../services/auth.service';
import type { UserProfile } from '../../types';
import { EmailVerificationRequiredCard } from './EmailVerificationRequiredCard';

export interface SharedAuthPanelProps {
  initialMode?: 'login' | 'register' | 'forgot_password';
  defaultRole?: 'customer' | 'runner';
  allowRegistration?: boolean;
  onSuccess?: (profile: UserProfile) => void;
  submitLabel?: string;
}

interface PendingVerificationState {
  profile: UserProfile;
  emailVerification: VerificationEmailOutcome | null;
}

export function SharedAuthPanel({
  initialMode = 'login',
  defaultRole = 'customer',
  allowRegistration = true,
  onSuccess,
  submitLabel,
}: SharedAuthPanelProps) {
  const { user, profile: contextProfile, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot_password'>(
    !allowRegistration && initialMode === 'register' ? 'login' : initialMode
  );
  const [role, setRole] = useState<'customer' | 'runner'>(
    defaultRole === 'runner' ? 'runner' : 'customer'
  );

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [cityHub, setCityHub] = useState('Lilongwe');
  const [preferredArea, setPreferredArea] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] =
    useState<PendingVerificationState | null>(null);
  const completedCallbackRef = useRef(false);

  // If opened while already signed in as an unverified non-admin customer/runner, show verification gate immediately
  useEffect(() => {
    if (
      allowRegistration &&
      !pendingVerification &&
      isAuthenticated &&
      !isPrototypeSession &&
      user &&
      contextProfile &&
      !emailVerified &&
      !isActiveOpsAdminProfile(contextProfile)
    ) {
      setPendingVerification({
        profile: contextProfile,
        emailVerification: null,
      });
    }
  }, [
    allowRegistration,
    pendingVerification,
    isAuthenticated,
    isPrototypeSession,
    user,
    contextProfile,
    emailVerified,
  ]);

  const completeVerifiedAuth = (verifiedProfile: UserProfile) => {
    if (completedCallbackRef.current) return;
    completedCallbackRef.current = true;
    setPendingVerification(null);
    if (onSuccess) onSuccess(verifiedProfile);
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    completedCallbackRef.current = false;
    try {
      const signedInProfile = await AuthService.signInWithGoogle(role);
      if (isActiveOpsAdminProfile(signedInProfile) || Boolean(auth.currentUser?.emailVerified)) {
        completeVerifiedAuth(signedInProfile);
      } else {
        setPendingVerification({
          profile: signedInProfile,
          emailVerification: null,
        });
      }
    } catch (err: any) {
      console.warn('[SharedAuthPanel] Google Sign-In notice:', err?.code || err?.message);
      if (err?.code === 'auth/popup-blocked') {
        setError('Popup was blocked by your browser. Please allow popups for Google sign-in.');
      } else if (
        err?.code === 'auth/cancelled-popup-request' ||
        err?.code === 'auth/popup-closed-by-user'
      ) {
        setError('Google sign-in window was closed before completion.');
      } else if (err?.code === 'auth/operation-not-allowed') {
        setError('Google Sign-In is not enabled in Firebase Authentication for this project.');
      } else {
        setError(err?.message || 'Google Sign-In failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);
    completedCallbackRef.current = false;

    const cleanEmail = email.trim();
    const cleanFullName =
      fullName.trim() ||
      cleanEmail.split('@')[0] ||
      (role === 'runner' ? 'TUMA Runner' : 'TUMA Customer');

    try {
      if (mode === 'login') {
        const signedInProfile = await AuthService.signIn(cleanEmail, password);
        if (isActiveOpsAdminProfile(signedInProfile) || Boolean(auth.currentUser?.emailVerified)) {
          completeVerifiedAuth(signedInProfile);
        } else {
          setPendingVerification({
            profile: signedInProfile,
            emailVerification: null,
          });
        }
      } else if (mode === 'register' && allowRegistration) {
        const result =
          role === 'runner'
            ? await AuthService.registerRunner({
                email: cleanEmail,
                password,
                fullName: cleanFullName,
                phoneNumber: phoneNumber.trim(),
              })
            : await AuthService.registerCustomer({
                email: cleanEmail,
                password,
                fullName: cleanFullName,
                phoneNumber: phoneNumber.trim(),
                cityHub,
                preferredArea: preferredArea.trim(),
              });

        const alreadyVerified =
          Boolean(auth.currentUser?.emailVerified) ||
          result.emailVerification.status === 'already_verified';

        if (alreadyVerified) {
          completeVerifiedAuth(result.profile);
        } else {
          setPendingVerification({
            profile: result.profile,
            emailVerification: result.emailVerification,
          });
        }
      } else if (mode === 'forgot_password') {
        await AuthService.requestPasswordReset(cleanEmail);
        setSuccessMessage(
          `If an account exists for ${cleanEmail}, a Firebase password reset email has been requested. Check your inbox and spam folder.`
        );
      }
    } catch (err: any) {
      console.warn('[SharedAuthPanel] Auth notice:', err?.code || err?.message);
      if (err?.code === 'auth/operation-not-allowed') {
        setError(
          'Email/Password sign-in is not enabled in Firebase Authentication for this project.'
        );
      } else if (
        err?.code === 'auth/user-not-found' ||
        err?.code === 'auth/wrong-password' ||
        err?.code === 'auth/invalid-credential'
      ) {
        setError('Invalid email or password combination.');
      } else if (err?.code === 'auth/email-already-in-use') {
        setError('An account with this email address already exists. Please sign in.');
      } else if (err?.code === 'auth/weak-password') {
        setError('Password must be at least 6 characters long.');
      } else if (err?.code === 'auth/invalid-email') {
        setError('Please enter a valid email address.');
      } else if (err?.code === 'auth/too-many-requests') {
        setError('Too many authentication attempts. Please wait a few minutes before retrying.');
      } else {
        setError(err?.message || 'An unexpected authentication error occurred.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (pendingVerification) {
    return (
      <EmailVerificationRequiredCard
        title={
          mode === 'register'
            ? 'Account created — verify your email to continue'
            : 'Verify your email to unlock TUMA access'
        }
        description="Customers and runners must confirm their email address before accessing workspaces, submitting errands or applications, starting identity verification, or paying via PayChangu."
        initialVerificationOutcome={pendingVerification.emailVerification}
        onVerified={() => completeVerifiedAuth(pendingVerification.profile)}
        onSignOut={() => {
          setPendingVerification(null);
          setPassword('');
          setError(null);
          setSuccessMessage(null);
          setMode('login');
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      {allowRegistration && mode === 'register' && (
        <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setRole('customer')}
            className={`py-2 rounded-lg transition-all cursor-pointer ${
              role === 'customer'
                ? 'bg-white text-emerald-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Customer Account
          </button>
          <button
            type="button"
            onClick={() => setRole('runner')}
            className={`py-2 rounded-lg transition-all cursor-pointer ${
              role === 'runner'
                ? 'bg-white text-emerald-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Runner Account
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start space-x-2"
        >
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div
          role="status"
          className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex items-start space-x-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{successMessage}</span>
        </div>
      )}

      {mode !== 'forgot_password' && (
        <>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center space-x-2 transition-all shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="flex items-center space-x-2 text-[11px] text-slate-400 font-bold uppercase">
            <div className="flex-1 border-t border-slate-200" />
            <span>Or with email</span>
            <div className="flex-1 border-t border-slate-200" />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} className="space-y-3.5">
        {allowRegistration && mode === 'register' && (
          <>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Full Name</label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-700">Malawi Phone (+265)</label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+265 999 123 456"
                  className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                />
              </div>
            </div>

            {role === 'customer' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">City Hub</label>
                  <select
                    value={cityHub}
                    onChange={(e) => setCityHub(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                  >
                    <option value="Lilongwe">Lilongwe</option>
                    <option value="Blantyre">Blantyre</option>
                    <option value="Zomba">Zomba</option>
                    <option value="Mzuzu">Mzuzu</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-700">Area</label>
                  <input
                    type="text"
                    value={preferredArea}
                    onChange={(e) => setPreferredArea(e.target.value)}
                    placeholder="e.g. Area 10"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                  />
                </div>
              </div>
            )}
          </>
        )}

        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">Email Address</label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>
        </div>

        {mode !== 'forgot_password' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-slate-700">Password</label>
              {mode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMessage(null);
                    setMode('forgot_password');
                  }}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
              />
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-60"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Please wait...</span>
            </>
          ) : (
            <>
              <span>
                {mode === 'login' && (submitLabel || 'Sign In')}
                {mode === 'register' && 'Create Account'}
                {mode === 'forgot_password' && 'Send Reset Link'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </form>

      <div className="pt-3 border-t border-slate-100 text-center text-xs text-slate-600">
        {mode === 'login' && allowRegistration && (
          <p>
            Don&apos;t have an account yet?{' '}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccessMessage(null);
                setMode('register');
              }}
              className="font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Create one now
            </button>
          </p>
        )}
        {mode === 'register' && (
          <p>
            Already have a TUMA account?{' '}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccessMessage(null);
                setMode('login');
              }}
              className="font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Sign in
            </button>
          </p>
        )}
        {mode === 'forgot_password' && (
          <p>
            Remembered your password?{' '}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuccessMessage(null);
                setMode('login');
              }}
              className="font-bold text-emerald-700 hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
