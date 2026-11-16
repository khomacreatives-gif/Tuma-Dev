import React, { useEffect, useState } from 'react';
import { AlertCircle, LoaderCircle, ShieldCheck, UserRound } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';
import { RunnerProfileService } from '../../services/runnerProfile.service';
import { RunnerProfileCard } from './RunnerProfileCard';

interface RunnerDirectoryProps {
  isProductionCustomer: boolean;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
}

export function RunnerDirectory({ isProductionCustomer, onOpenAuthModal }: RunnerDirectoryProps) {
  const [profiles, setProfiles] = useState<PublicRunnerProfile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!isProductionCustomer) {
      setProfiles([]);
      setIsLoading(false);
      setErrorMessage('');
      return;
    }

    let active = true;
    setIsLoading(true);
    setErrorMessage('');
    RunnerProfileService.listPublicProfiles()
      .then((runnerProfiles) => {
        if (active) setProfiles(runnerProfiles);
      })
      .catch((error: unknown) => {
        console.error('[RunnerDirectory] Could not load public runner profiles:', error);
        if (active) setErrorMessage('Runner profiles could not be loaded. Please try again.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isProductionCustomer]);

  if (!isProductionCustomer) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center">
        <UserRound className="mx-auto h-8 w-8 text-amber-700" />
        <h3 className="mt-2 text-sm font-bold text-slate-900">Sign in to browse runner profiles</h3>
        <p className="mt-1 text-xs text-slate-600">Verified runner profiles are available to active customer accounts.</p>
        {onOpenAuthModal && (
          <button
            type="button"
            onClick={() => onOpenAuthModal('login')}
            className="mt-3 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
          >
            Sign in
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-4" aria-labelledby="runner-directory-title">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-emerald-700" />
        <div>
          <h2 id="runner-directory-title" className="text-sm font-bold text-slate-900">Verified TUMA runners</h2>
          <p className="text-xs text-slate-600">Profiles show public details only. Contact details and identity documents stay private.</p>
        </div>
      </div>

      {isLoading && (
        <div role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          Loading runner profiles…
        </div>
      )}

      {!isLoading && errorMessage && (
        <div role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {errorMessage}
        </div>
      )}

      {!isLoading && !errorMessage && profiles.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <UserRound className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-bold text-slate-900">No active verified runners yet</p>
          <p className="mt-1 text-xs text-slate-600">Profiles will appear here as runners are approved in your city.</p>
        </div>
      )}

      {!isLoading && !errorMessage && profiles.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {profiles.map((profile) => (
            <RunnerProfileCard key={profile.id} profile={profile} />
          ))}
        </div>
      )}
    </section>
  );
}
