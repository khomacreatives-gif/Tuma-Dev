import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Fingerprint, LoaderCircle, ShieldCheck } from 'lucide-react';
import { UserProfile } from '../../types';
import { RunnerVerificationStatus, VerificationService } from '../../services/verification.service';
import { useAuth } from '../../context/AuthContext';

interface RunnerVerificationStatusCardProps {
  profile: UserProfile | null;
  isPrototypeSession: boolean;
}

const IDENTITY_LABELS: Record<RunnerVerificationStatus['identityStatus'], string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  approved: 'Approved',
  declined: 'Declined',
  in_review: 'Under review',
  awaiting_user: 'Action needed',
  resubmitted: 'Resubmitted',
  expired: 'Expired',
  abandoned: 'Abandoned',
  kyc_expired: 'Expired',
  unknown: 'Status unavailable',
};

function StatusRow({ label, value, approved = false }: { label: string; value: string; approved?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-slate-400">{label}</span>
      <span className={`font-semibold ${approved ? 'text-emerald-300' : 'text-slate-200'}`}>
        {value}
      </span>
    </div>
  );
}

export function RunnerVerificationStatusCard({
  profile,
  isPrototypeSession,
}: RunnerVerificationStatusCardProps) {
  const [status, setStatus] = useState<RunnerVerificationStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { refreshProfile, emailVerified } = useAuth();

  useEffect(() => {
    if (!profile || profile.role !== 'runner' || isPrototypeSession || !emailVerified) return;

    let cancelled = false;
    const loadStatus = () => {
      setLoading(true);
      setError(null);
      VerificationService.getRunnerVerificationStatus()
        .then((result) => {
          if (!cancelled) {
            setStatus(result);
            void refreshProfile();
          }
        })
        .catch((loadError: unknown) => {
          if (!cancelled) {
            setError(loadError instanceof Error
              ? loadError.message
              : 'Could not load your verification status.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    };
    loadStatus();
    window.addEventListener('focus', loadStatus);

    return () => {
      cancelled = true;
      window.removeEventListener('focus', loadStatus);
    };
  }, [profile?.uid, profile?.role, isPrototypeSession, emailVerified, refreshProfile]);

  if (!profile || profile.role !== 'runner') return null;

  const identityStatus = status?.identityStatus || profile.identityVerificationStatus || 'not_started';
  const accountStatus = status?.accountStatus || profile.accountStatus;
  const contactStatus = status?.contactVerificationStatus || profile.contactVerificationStatus || 'pending';
  const operationalStatus = status?.operationalApprovalStatus || profile.operationalApprovalStatus || 'pending';
  const applicationStatus = status?.applicationStatus || null;

  const startVerification = async () => {
    if (!emailVerified) {
      setError('Verify your email address before starting identity verification.');
      return;
    }
    setStarting(true);
    setError(null);
    try {
      const session = await VerificationService.createDiditSession();
      window.location.assign(session.url);
    } catch (startError: unknown) {
      setError(startError instanceof Error
        ? startError.message
        : 'Could not start identity verification. Please try again.');
      setStarting(false);
    }
  };

  return (
    <section className="mx-5 sm:mx-6 my-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 text-white" aria-label="Runner verification progress">
      <div className="mb-3 flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-emerald-400" />
        <h4 className="text-xs font-bold uppercase tracking-wider">Account & approval progress</h4>
        {loading && <LoaderCircle className="ml-auto h-3.5 w-3.5 animate-spin text-slate-400" />}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <StatusRow
          label="Account & email contact"
          value={`${accountStatus} · email ${contactStatus}`}
          approved={accountStatus === 'active' && contactStatus === 'verified'}
        />
        <StatusRow
          label="Didit identity"
          value={IDENTITY_LABELS[identityStatus]}
          approved={identityStatus === 'approved'}
        />
        <StatusRow
          label="TUMA operations"
          value={operationalStatus === 'approved'
            ? 'Approved'
            : operationalStatus === 'rejected'
              ? 'Declined'
              : 'Pending review'}
          approved={operationalStatus === 'approved'}
        />
      </div>

      {!isPrototypeSession &&
        identityStatus !== 'approved' &&
        (applicationStatus === 'pending_review' || applicationStatus === 'approved') && (
        <button
          type="button"
          onClick={startVerification}
          disabled={starting || loading}
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {starting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Fingerprint className="h-3.5 w-3.5" />}
          {starting ? 'Opening secure Didit session…' : 'Start or resume identity verification'}
        </button>
      )}
      {!isPrototypeSession && !applicationStatus && (
        <p className="mt-3 text-[11px] text-slate-400">
          Submit your Runner application before starting identity verification.
        </p>
      )}
      {!isPrototypeSession && applicationStatus === 'needs_follow_up' && (
        <p className="mt-3 text-[11px] text-amber-300">
          Update your application as requested before continuing verification.
        </p>
      )}
      {status?.providerStatus && (
        <p className="mt-2 text-[10px] text-slate-400">
          Didit status: <span className="font-mono">{status.providerStatus}</span>
        </p>
      )}
      {error && (
        <p className="mt-3 flex items-start gap-1.5 text-[11px] text-rose-300" role="alert">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
      {identityStatus === 'approved' &&
        operationalStatus === 'approved' &&
        accountStatus === 'active' &&
        contactStatus === 'verified' && (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          You are approved to accept tasks.
        </p>
      )}
      {(identityStatus !== 'approved' || operationalStatus !== 'approved' || accountStatus !== 'active' || contactStatus !== 'verified') && (
        <p className="mt-3 text-[11px] text-slate-400">
          Verified account/contact, Didit identity approval, and TUMA operational approval are all required before you can accept a task. Didit identity approval does not grant TUMA operational approval.
        </p>
      )}
    </section>
  );
}
