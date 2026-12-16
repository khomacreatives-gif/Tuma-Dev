import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, LoaderCircle, ShieldCheck, UserRound, Search, RefreshCw } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';
import { RunnerProfileService } from '../../services/runnerProfile.service';
import { RunnerProfileCard } from './RunnerProfileCard';
import { RunnerMessageModal } from '../modals/RunnerMessageModal';
import { isDemoModeAllowed } from '../../lib/workspaceAccess';

interface RunnerDirectoryProps {
  isProductionCustomer: boolean;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
  onOpenHireModal?: (runner?: PublicRunnerProfile) => void;
}

export function RunnerDirectory({
  isProductionCustomer,
  onOpenAuthModal,
  onOpenHireModal,
}: RunnerDirectoryProps) {
  const [profiles, setProfiles] = useState<PublicRunnerProfile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState<string>('All');
  const [messagingRunner, setMessagingRunner] = useState<PublicRunnerProfile | null>(null);

  const loadProfiles = useCallback(async () => {
    if (!isProductionCustomer) {
      setProfiles([]);
      setIsLoading(false);
      setErrorMessage('');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    try {
      const runnerProfiles = await RunnerProfileService.listPublicProfiles();
      setProfiles(runnerProfiles);
    } catch (error: unknown) {
      console.error('[RunnerDirectory] Could not load public runner profiles:', error);
      setProfiles([]);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load verified runner profiles right now. Please retry.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [isProductionCustomer]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  // Filter profiles based on search query and city selection
  const filteredProfiles = profiles.filter((p) => {
    const matchesCity = selectedCity === 'All' || p.cityHub.toLowerCase() === selectedCity.toLowerCase();
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch =
      !query ||
      p.displayName.toLowerCase().includes(query) ||
      p.cityHub.toLowerCase().includes(query) ||
      p.transportMethod.toLowerCase().includes(query) ||
      p.bio.toLowerCase().includes(query) ||
      (p.services && p.services.some((s) => s.toLowerCase().includes(query)));

    return matchesCity && matchesSearch;
  });

  if (!isProductionCustomer) {
    return (
      <div className="rounded-3xl border border-amber-200 bg-amber-50/80 p-6 text-center shadow-sm">
        <UserRound className="mx-auto h-10 w-10 text-amber-700" />
        <h3 className="mt-3 text-base font-extrabold text-slate-900">Sign in to view TUMA Runner Directory</h3>
        <p className="mt-1 text-xs text-slate-600 max-w-md mx-auto">
          Verified runner ID profiles and direct messaging are available to signed-in customer accounts.
        </p>
        {onOpenAuthModal && (
          <button
            type="button"
            onClick={() => onOpenAuthModal('login')}
            className="mt-4 rounded-2xl bg-emerald-700 px-6 py-2.5 text-xs font-extrabold text-white hover:bg-emerald-800 shadow-sm cursor-pointer"
          >
            Sign in to Browse
          </button>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-5" aria-labelledby="runner-directory-title">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <h2 id="runner-directory-title" className="text-base font-extrabold text-slate-900">
              TUMA Runner Directory
            </h2>
            <p className="text-xs text-slate-600">
              Browse verified runner ID cards in Lilongwe, Blantyre, Zomba, & Mzuzu.
            </p>
          </div>
        </div>
      </div>

      {/* Search & City Filter Bar */}
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search verified runners by name, city, or service (e.g. Lilongwe, Motorbike, Shopping)..."
            className="w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none shadow-xs"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
          {['All', 'Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'].map((city) => (
            <button
              key={city}
              type="button"
              onClick={() => setSelectedCity(city)}
              className={`px-3.5 py-2 rounded-2xl text-xs font-extrabold whitespace-nowrap cursor-pointer transition-all ${
                selectedCity === city
                  ? 'bg-emerald-800 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {city}
            </button>
          ))}
        </div>
      </div>

      {isLoading && (
        <div role="status" className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-10 text-xs text-slate-600">
          <LoaderCircle className="h-5 w-5 animate-spin text-emerald-700" />
          <span>Loading verified TUMA runner profiles…</span>
        </div>
      )}

      {!isLoading && errorMessage && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={loadProfiles}
            className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-rose-200 px-3 py-1.5 font-bold text-rose-800 hover:bg-rose-100 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {!isLoading && !errorMessage && filteredProfiles.length === 0 && (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <UserRound className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="text-sm font-extrabold text-slate-900">
            {profiles.length === 0
              ? 'No verified active runners available yet'
              : 'No matching runners found'}
          </h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {profiles.length === 0
              ? 'Verified active runners will appear here as soon as onboarding approvals complete in this city hub.'
              : 'Try adjusting your search query or selecting another city hub.'}
          </p>
        </div>
      )}

      {!isLoading && filteredProfiles.length > 0 && (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredProfiles.map((profile) => (
            <RunnerProfileCard
              key={profile.id}
              profile={profile}
              onHire={onOpenHireModal}
              onMessage={isDemoModeAllowed() ? (p) => setMessagingRunner(p) : undefined}
            />
          ))}
        </div>
      )}

      {/* Runner Direct Message Modal */}
      <RunnerMessageModal
        isOpen={Boolean(messagingRunner)}
        onClose={() => setMessagingRunner(null)}
        runner={messagingRunner}
        onOpenHireModal={onOpenHireModal}
      />
    </section>
  );
}
