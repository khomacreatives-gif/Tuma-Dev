import React, { useEffect, useState } from 'react';
import {
  MailCheck,
  RefreshCw,
  Send,
  LogOut,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { VerificationEmailOutcome } from '../../services/auth.service';

export interface EmailVerificationRequiredCardProps {
  title?: string;
  description?: string;
  initialVerificationOutcome?: VerificationEmailOutcome | null;
  onVerified?: () => void | Promise<void>;
  onSignOut?: () => void | Promise<void>;
  compact?: boolean;
}

export function EmailVerificationRequiredCard({
  title = 'Verify your email address to continue',
  description = 'Your TUMA account requires a verified email address before you can access protected workspaces, submit errands or applications, start identity verification, or initiate payments.',
  initialVerificationOutcome = null,
  onVerified,
  onSignOut,
  compact = false,
}: EmailVerificationRequiredCardProps) {
  const {
    user,
    profile,
    emailVerified,
    checkingVerification,
    refreshVerificationStatus,
    resendVerificationEmail,
    signOut,
  } = useAuth();

  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<VerificationEmailOutcome | null>(
    initialVerificationOutcome
  );

  useEffect(() => {
    if (initialVerificationOutcome) {
      setFeedback(initialVerificationOutcome);
    }
  }, [initialVerificationOutcome]);

  useEffect(() => {
    if (emailVerified && onVerified) {
      onVerified();
    }
  }, [emailVerified, onVerified]);

  const accountEmail = user?.email || profile?.email || 'your registered email address';

  const handleResend = async () => {
    setSending(true);
    try {
      const outcome = await resendVerificationEmail();
      setFeedback(outcome);
      if (outcome.status === 'already_verified' && onVerified) {
        await onVerified();
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not send verification email right now. Please try again.';
      setFeedback({
        status: 'failed',
        message: msg,
      });
    } finally {
      setSending(false);
    }
  };

  const handleCheckStatus = async () => {
    const verified = await refreshVerificationStatus();
    if (verified) {
      setFeedback({
        status: 'already_verified',
        message: 'Email address verified. Unlocking your TUMA workspace...',
      });
      if (onVerified) {
        await onVerified();
      }
    } else {
      setFeedback({
        status: 'failed',
        code: 'email-not-verified-yet',
        message:
          'Your email is still showing as unverified. Open the link in your verification email (check spam/junk too), then click "I\'ve Verified — Check Status" again.',
      });
    }
  };

  const handleSignOut = async () => {
    await signOut();
    if (onSignOut) {
      await onSignOut();
    }
  };

  return (
    <div
      data-testid="email-verification-required-card"
      className={`${compact ? 'p-4' : 'p-5 sm:p-6'} rounded-2xl border border-amber-200 bg-amber-50/70 space-y-4 text-left`}
    >
      <div className="flex items-start space-x-3">
        <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 border border-amber-200">
          {feedback?.status === 'failed' && feedback.code !== 'email-not-verified-yet' ? (
            <ShieldAlert className="w-5 h-5 text-rose-600" />
          ) : (
            <MailCheck className="w-5 h-5 text-amber-700" />
          )}
        </div>
        <div className="space-y-1 flex-1 min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            Email Verification Required
          </div>
          <h4 className="text-sm sm:text-base font-extrabold text-slate-900">{title}</h4>
          <p className="text-xs text-slate-700 leading-relaxed">{description}</p>
          <p className="text-xs font-bold text-slate-900 pt-1 break-all">
            Registered email: <span className="text-emerald-800">{accountEmail}</span>
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.status === 'failed' ? 'alert' : 'status'}
          className={`p-3 rounded-xl border text-xs flex items-start space-x-2 ${
            feedback.status === 'failed'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
        >
          {feedback.status === 'failed' ? (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleCheckStatus}
          disabled={checkingVerification || sending}
          className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-60"
        >
          {checkingVerification ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <RefreshCw className="w-4 h-4" />
          )}
          <span>{checkingVerification ? 'Checking status...' : "I've Verified — Check Status"}</span>
        </button>

        <button
          type="button"
          onClick={handleResend}
          disabled={sending || checkingVerification}
          className="flex-1 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-bold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-60"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span>{sending ? 'Sending email...' : 'Resend Verification Email'}</span>
        </button>
      </div>

      <div className="pt-2 border-t border-amber-200/80 flex items-center justify-between text-[11px] text-slate-600">
        <span>Did not receive the message? Check spam or promotions folders.</span>
        <button
          type="button"
          onClick={handleSignOut}
          className="font-bold text-rose-700 hover:underline flex items-center space-x-1 shrink-0 ml-2 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
