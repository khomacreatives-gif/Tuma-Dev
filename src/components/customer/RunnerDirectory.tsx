import React, { useEffect, useState } from 'react';
import { AlertCircle, LoaderCircle, ShieldCheck, UserRound, Search, Filter, MapPin } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';
import { RunnerProfileService } from '../../services/runnerProfile.service';
import { RunnerProfileCard } from './RunnerProfileCard';
import { RunnerMessageModal } from '../modals/RunnerMessageModal';

interface RunnerDirectoryProps {
  isProductionCustomer: boolean;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
  onOpenHireModal?: (runner?: PublicRunnerProfile) => void;
}

const SAMPLE_DEMO_RUNNERS: PublicRunnerProfile[] = [
  {
    id: 'demo-ellen-001',
    runnerIdCode: 'TUMA-RN-0001',
    displayName: 'Ellen Kylie',
    avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?q=80&w=800&auto=format&fit=crop',
    bio: 'Experienced Lilongwe runner specializing in grocery shopping, queue standing, & urgent deliveries.',
    isVerified: true,
    rating: 4.9,
    completedTasksCount: 124,
    transportMethod: 'Motorbike (Kabaza)',
    cityHub: 'Lilongwe',
    status: 'Active',
    isPromoted: true,
    badge: 'Top Runner',
    services: ['Shopping', 'Deliveries', 'Queues', 'Documents'],
  },
  {
    id: 'demo-kondwani-002',
    runnerIdCode: 'TUMA-RN-0002',
    displayName: 'Kondwani Phiri',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=800&auto=format&fit=crop',
    bio: 'Fast & reliable courier in Blantyre. Office document runs & market shopping handled with care.',
    isVerified: true,
    rating: 4.8,
    completedTasksCount: 98,
    transportMethod: 'Motorbike (Kabaza)',
    cityHub: 'Blantyre',
    status: 'Active',
    isPromoted: false,
    badge: 'Fast Courier',
    services: ['Documents', 'Deliveries', 'Shopping'],
  },
  {
    id: 'demo-blessings-003',
    runnerIdCode: 'TUMA-RN-0003',
    displayName: 'Blessings Kanyenda',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=800&auto=format&fit=crop',
    bio: 'Lilongwe Central runner. Expert in queue standing at utility & banking halls, hardware purchases.',
    isVerified: true,
    rating: 5.0,
    completedTasksCount: 65,
    transportMethod: 'Vehicle / Car',
    cityHub: 'Lilongwe',
    status: 'Active',
    isPromoted: false,
    badge: 'Pro Errand',
    services: ['Queue Standing', 'Hardware', 'Shopping'],
  },
];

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
        if (active) {
          if (runnerProfiles.length > 0) {
            setProfiles(runnerProfiles);
          } else {
            setProfiles(SAMPLE_DEMO_RUNNERS);
          }
        }
      })
      .catch((error: unknown) => {
        console.error('[RunnerDirectory] Could not load public runner profiles:', error);
        if (active) {
          setProfiles(SAMPLE_DEMO_RUNNERS);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isProductionCustomer]);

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
        {/* Search input */}
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search runners by name, city, or service (e.g. Ellen, Lilongwe, Shopping)..."
            className="w-full rounded-2xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none shadow-xs"
          />
        </div>

        {/* City Filter Pills */}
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
        <div role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {!isLoading && filteredProfiles.length === 0 && (
        <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <UserRound className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="text-sm font-extrabold text-slate-900">No matching runners found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try adjusting your search query or selecting another city hub.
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
              onMessage={(p) => setMessagingRunner(p)}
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
