import React, { useState, useEffect } from 'react';
import { 
  X, 
  Bike, 
  User, 
  MapPin, 
  Clock, 
  CheckCircle2, 
  ShieldCheck, 
  ChevronRight, 
  Info, 
  Sparkles, 
  Banknote, 
  SlidersHorizontal, 
  Coffee, 
  Moon, 
  Zap, 
  Check, 
  RotateCcw, 
  AlertCircle,
  Tag,
  Package,
  FileText,
  ShoppingBag,
  HeartPulse,
  TrendingUp,
  ArrowRight
} from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import { 
  RunnerPreferences, 
  RunnerWorkingStatus, 
  RunnerTravelRangePreference, 
  RunnerTransportOption,
  MalawiCity,
  RunnerDashboardTask
} from '../../types';
import { 
  RunnerPreferencesRegistry, 
  RUNNER_TASK_TYPE_OPTIONS,
  RUNNER_TRAVEL_RANGE_OPTIONS,
  RUNNER_TRANSPORT_OPTIONS 
} from '../../data/demoRunnerPreferences';
import { AccountRegistry, RunnerDemoProfile } from '../../data/demoAccountRegistry';
import { BRAND } from '../../data/tumaData';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { RunnerVerificationStatusCard } from '../runner/RunnerVerificationStatusCard';

function getDefaultPublicDisplayName(fullName?: string): string {
  const [firstName, ...remainingNames] = fullName?.trim().split(/\s+/).filter(Boolean) || [];
  const lastName = remainingNames[remainingNames.length - 1];
  return firstName ? (lastName ? `${firstName} ${lastName[0]}.` : firstName) : 'TUMA Runner';
}

function normalizeAvatarUrl(value: string): string {
  const trimmedValue = value.trim();
  if (!trimmedValue) return '';

  let url: URL;
  try {
    url = new URL(trimmedValue);
  } catch {
    throw new Error('Enter a valid HTTPS image URL.');
  }
  if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) {
    throw new Error('Avatar images must use a secure HTTPS URL.');
  }
  return url.toString();
}

export interface RunnerWorkspaceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenRunnerDemo: (initialTab?: 'available' | 'my_tasks' | 'earnings' | 'updates') => void;
  onOpenPreferencesModal: () => void;
  onSwitchToCustomerWorkspace?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register', role?: 'customer' | 'runner') => void;
}

export function RunnerWorkspaceModal({
  isOpen,
  onClose,
  onOpenRunnerDemo,
  onOpenPreferencesModal,
  onSwitchToCustomerWorkspace,
  onOpenAuthModal,
}: RunnerWorkspaceModalProps) {
  const { user, profile: authProfile, isAuthenticated, isPrototypeSession, refreshProfile, signOut } = useAuth();

  const [activeSection, setActiveSection] = useState<'overview' | 'tasks' | 'earnings' | 'preferences'>('overview');

  // Runner profile state (session name, language)
  const [profile, setProfile] = useState<RunnerDemoProfile>(() => {
    const demo = AccountRegistry.getRunnerProfile();
    return {
      ...demo,
      firstName: authProfile?.fullName?.split(' ')[0] || demo.firstName,
      publicDisplayName: authProfile?.publicDisplayName || (
        authProfile?.fullName ? getDefaultPublicDisplayName(authProfile.fullName) : demo.publicDisplayName || 'TUMA Runner'
      ),
      publicBio: authProfile?.publicBio || demo.publicBio || '',
      avatarUrl: authProfile?.avatarUrl || demo.avatarUrl || '',
      language: authProfile?.language || demo.language,
    };
  });
  const [draftProfile, setDraftProfile] = useState<RunnerDemoProfile>(() => profile);

  // Runner operational preferences (availability status, transport, travel range, task types)
  const [preferences, setPreferences] = useState<RunnerPreferences>(() => 
    RunnerPreferencesRegistry.getPreferences()
  );

  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [saveMessageIsError, setSaveMessageIsError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Sync with registries and authProfile
  useEffect(() => {
    const sync = () => {
      const demo = AccountRegistry.getRunnerProfile();
      if (isAuthenticated && authProfile) {
        setProfile({
          ...demo,
          firstName: authProfile.fullName?.split(' ')[0] || demo.firstName,
          publicDisplayName: authProfile.publicDisplayName || (
            authProfile.fullName ? getDefaultPublicDisplayName(authProfile.fullName) : demo.publicDisplayName
          ) || 'TUMA Runner',
          publicBio: authProfile.publicBio || '',
          avatarUrl: authProfile.avatarUrl || '',
          language: authProfile.language || demo.language,
        });
      } else {
        setProfile(demo);
      }
      setPreferences(RunnerPreferencesRegistry.getPreferences());
    };

    const unsubProfile = AccountRegistry.subscribe(sync);
    const unsubPrefs = RunnerPreferencesRegistry.subscribe((p) => setPreferences(p));
    window.addEventListener('storage', sync);
    window.addEventListener('tuma_account_profile_updated', sync);
    window.addEventListener('tuma_runner_preferences_updated', sync);

    return () => {
      unsubProfile();
      unsubPrefs();
      window.removeEventListener('storage', sync);
      window.removeEventListener('tuma_account_profile_updated', sync);
      window.removeEventListener('tuma_runner_preferences_updated', sync);
    };
  }, [isAuthenticated, authProfile]);

  useEffect(() => {
    if (isOpen) {
      const demo = AccountRegistry.getRunnerProfile();
      const currentProf: RunnerDemoProfile = (isAuthenticated && authProfile) ? {
        ...demo,
        firstName: authProfile.fullName?.split(' ')[0] || demo.firstName,
        publicDisplayName: authProfile.publicDisplayName || (
          authProfile.fullName ? getDefaultPublicDisplayName(authProfile.fullName) : demo.publicDisplayName
        ) || 'TUMA Runner',
        publicBio: authProfile.publicBio || '',
        avatarUrl: authProfile.avatarUrl || '',
        language: authProfile.language || demo.language,
      } : demo;

      setProfile(currentProf);
      setDraftProfile(currentProf);
      setPreferences(RunnerPreferencesRegistry.getPreferences());
      setSaveSuccessMessage(null);
      setSaveMessageIsError(false);
    }
  }, [isOpen, isAuthenticated, authProfile]);

  if (!isOpen) return null;

  const handleWorkingStatusChange = (status: RunnerWorkingStatus) => {
    const updated = RunnerPreferencesRegistry.setWorkingStatus(status);
    setPreferences(updated);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const publicDisplayName = draftProfile.publicDisplayName?.trim() || '';
      if (!publicDisplayName) {
        throw new Error('Enter the display name customers should see.');
      }
      const publicBio = draftProfile.publicBio?.trim() || '';
      if (publicBio.length > 280) {
        throw new Error('Your public bio must be 280 characters or fewer.');
      }
      const avatarUrl = normalizeAvatarUrl(draftProfile.avatarUrl || '');

      if (isAuthenticated && user) {
        await AuthService.updateUserProfile(user.uid, {
          publicDisplayName,
          publicBio,
          avatarUrl,
          cityHub: preferences.cityHub,
          transportMethod: preferences.transportType,
          language: draftProfile.language,
        });
        await refreshProfile();
        setSaveSuccessMessage(
          isPrototypeSession
            ? 'Your runner profile was saved for this prototype session.'
            : 'Your runner profile was saved to your TUMA account.'
        );
        setSaveMessageIsError(false);
      } else {
        const updated = AccountRegistry.saveRunnerProfile({
          publicDisplayName,
          publicBio,
          avatarUrl,
          language: draftProfile.language,
        });
        setProfile(updated);
        setSaveSuccessMessage('Your preferences were saved for this prototype session only.');
        setSaveMessageIsError(false);
      }
    } catch (err: unknown) {
      console.error('Failed to save runner profile:', err);
      setSaveSuccessMessage(err instanceof Error ? err.message : 'Could not save profile changes. Please try again.');
      setSaveMessageIsError(true);
    } finally {
      setIsSaving(false);
      setTimeout(() => {
        setSaveSuccessMessage(null);
      }, 4000);
    }
  };

  // Mock Active Task for the runner in demo
  const activeRunnerTask: RunnerDashboardTask = {
    id: 'TASK-LL-001',
    title: 'Grocery shopping & fresh market produce delivery',
    category: 'Shopping & Groceries',
    cityHub: preferences.cityHub,
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickup: 'Area 3 Market, Lilongwe',
    destination: 'Area 47 Sector 3, Lilongwe',
    distanceKm: 4.5,
    earningsMWK: 4000,
    transparentFareBreakdown: {
      baseServiceFee: 3000,
      travelDistanceFee: 1500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 5000,
      runnerEstimatedEarningsMWK: 4000,
    },
    time: 'Today, 10:30 AM',
    urgency: 'Standard',
    description: 'Purchase fresh market tomatoes, onions, spinach, and Irish potatoes from Area 3 market vendors.',
    customerNote: 'Produce list attached in chat. Please request vendor receipts.',
    hasItemBudget: true,
    itemBudgetMWK: 15000,
    progressStatus: 'accepted',
  };

  // Mock completed runner tasks
  const completedDemoTasks = [
    {
      id: 'TASK-LL-005',
      title: 'Immigration passport queue standing ticket counter',
      category: 'Queue Standing',
      date: 'Today, 08:30 AM',
      city: 'Lilongwe',
      distanceLabel: 'Same area (2 km)',
      earningsMWK: 5500,
      status: 'Completed',
    },
    {
      id: 'TASK-BT-006',
      title: 'Hardware materials & electrical fittings transfer',
      category: 'Personal Errands',
      date: 'Yesterday, 02:15 PM',
      city: 'Blantyre',
      distanceLabel: 'Medium trip (7 km)',
      earningsMWK: 5200,
      status: 'Completed',
    },
    {
      id: 'TASK-BT-007',
      title: 'Surprise celebration cake & flowers delivery',
      category: 'Pickups & Deliveries',
      date: 'Yesterday, 11:30 AM',
      city: 'Blantyre',
      distanceLabel: 'Short trip (4 km)',
      earningsMWK: 4500,
      status: 'Completed',
    },
  ];

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="runner-workspace-title"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Top Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold shadow-xs">
              <Bike className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider flex items-center space-x-1.5">
                <span>My TUMA • Runner Workspace</span>
                <span className="w-1 h-1 rounded-full bg-emerald-400" />
                <span className={`font-mono text-[9px] px-1.5 py-0.5 rounded-sm ${isAuthenticated ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40' : 'text-slate-400'}`}>
                  {isAuthenticated ? 'FIREBASE AUTHENTICATED' : 'DEMO PREVIEW'}
                </span>
              </div>
              <h3 id="runner-workspace-title" className="text-lg sm:text-xl font-extrabold text-white font-heading">
                Welcome, {isAuthenticated ? (authProfile?.fullName || user?.displayName || profile.firstName) : (profile.firstName || 'Kondwani')}
              </h3>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {!isAuthenticated && onOpenAuthModal && (
              <button
                onClick={() => onOpenAuthModal('login', 'runner')}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <span>Runner Sign In</span>
              </button>
            )}
            {isAuthenticated && (
              <button
                onClick={async () => {
                  try {
                    await signOut();
                  } catch (e) {
                    console.error('Sign out error:', e);
                  }
                }}
                className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-rose-900/60 hover:text-rose-200 text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                title="Sign out of TUMA"
              >
                <span>Sign Out</span>
              </button>
            )}
            {onSwitchToCustomerWorkspace && (
              <button
                onClick={onSwitchToCustomerWorkspace}
                className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Switch to Customer Workspace preview"
              >
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span>Customer Workspace</span>
              </button>
            )}
            <button
              onClick={onClose}
              aria-label="Close Runner Workspace"
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Notice Banner */}
        <div className={`px-5 sm:px-6 py-2.5 border-b text-xs flex items-center justify-between ${
          isAuthenticated && !isPrototypeSession
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
            : 'bg-amber-500/10 border-amber-500/20 text-amber-900'
        }`}>
          <div className="flex items-center space-x-2">
            {isAuthenticated && !isPrototypeSession ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span className="font-medium">
              {isAuthenticated && !isPrototypeSession ? (
                <span>Signed in as Runner (<strong>{user?.email}</strong>). Public profile and operational preference updates persist to Firestore.</span>
              ) : isPrototypeSession ? (
                <strong>Prototype runner profile. Changes are saved for this prototype session only.</strong>
              ) : (
                <strong>Profile and account information shown here is simulated for the TUMA prototype. Sign in to save across sessions.</strong>
              )}
            </span>
          </div>
          <span className="text-[11px] font-mono hidden md:inline shrink-0">
            {isAuthenticated && !isPrototypeSession ? 'Cloud Synced' : 'Session Only'}
          </span>
        </div>

        <RunnerVerificationStatusCard
          profile={authProfile}
          isPrototypeSession={isPrototypeSession}
        />

        {/* Runner Status Control Bar */}
        <div className="px-5 sm:px-6 py-3 bg-slate-950 border-b border-slate-800 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2">
            <span className="text-xs text-slate-400 font-medium">Runner Status:</span>
            <span className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold ${
              preferences.workingStatus === 'available'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : preferences.workingStatus === 'taking_break'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
            }`}>
              <span className={`w-2 h-2 rounded-full ${
                preferences.workingStatus === 'available'
                  ? 'bg-emerald-400 animate-pulse'
                  : preferences.workingStatus === 'taking_break'
                    ? 'bg-amber-400'
                    : 'bg-slate-500'
              }`} />
              <span>
                {preferences.workingStatus === 'available' 
                  ? 'Available for Errands' 
                  : preferences.workingStatus === 'taking_break' 
                    ? 'Taking a Break' 
                    : 'Offline'}
              </span>
            </span>
          </div>

          <div className="flex items-center space-x-1.5 w-full sm:w-auto">
            <button
              onClick={() => handleWorkingStatusChange('available')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1 ${
                preferences.workingStatus === 'available'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Available</span>
            </button>
            <button
              onClick={() => handleWorkingStatusChange('taking_break')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1 ${
                preferences.workingStatus === 'taking_break'
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              <Coffee className="w-3.5 h-3.5" />
              <span>Break</span>
            </button>
            <button
              onClick={() => handleWorkingStatusChange('offline')}
              className={`flex-1 sm:flex-initial px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center space-x-1 ${
                preferences.workingStatus === 'offline'
                  ? 'bg-slate-700 text-white shadow-xs'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Offline</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 px-5 sm:px-6 bg-slate-50/50 text-xs font-semibold overflow-x-auto">
          <button
            onClick={() => setActiveSection('overview')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeSection === 'overview'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>Workspace Overview</span>
          </button>
          <button
            onClick={() => setActiveSection('tasks')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeSection === 'tasks'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5 text-emerald-600" />
            <span>Active & Completed Tasks</span>
          </button>
          <button
            onClick={() => setActiveSection('earnings')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeSection === 'earnings'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 text-emerald-600" />
            <span>Estimated MWK Earnings</span>
          </button>
          <button
            onClick={() => setActiveSection('preferences')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeSection === 'preferences'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-600" />
            <span>Preferences & Profile</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Quick Actions Bar */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-slate-800">
            <div>
              <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest font-mono">
                Runner Quick Actions
              </span>
              <h4 className="text-base sm:text-lg font-bold text-white mt-0.5 font-heading">
                Explore simulated runner flows or adjust your settings
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                Connected to {preferences.cityHub} runner dispatch hub • {preferences.transportType}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <button
                onClick={() => {
                  onClose();
                  onOpenRunnerDemo('available');
                }}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <Package className="w-4 h-4" />
                <span>View Tasks</span>
              </button>
              <button
                onClick={onOpenPreferencesModal}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
                <span>Update Availability</span>
              </button>
              <button
                onClick={() => {
                  onClose();
                  onOpenRunnerDemo('earnings');
                }}
                className="px-3.5 py-2.5 min-h-[42px] bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1 cursor-pointer"
              >
                <Banknote className="w-4 h-4" />
                <span>View Earnings</span>
              </button>
            </div>
          </div>

          {/* Section 1: Overview */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              {/* Top Highlights Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Today's Demo Earnings
                  </span>
                  <div className="text-xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(14800)}
                  </div>
                  <span className="text-[11px] text-emerald-700 font-medium block">
                    3 errands completed today
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    This Week (Simulation)
                  </span>
                  <div className="text-xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(52400)}
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    8 total verified deliveries
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Assigned Hub & Travel
                  </span>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {preferences.cityHub} • {preferences.transportType}
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    Range: Up to 10 km
                  </span>
                </div>
              </div>

              {/* Active Task Summary Card */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-emerald-600" />
                    <span>Active Task Summary</span>
                  </h4>
                  <button
                    onClick={() => {
                      onClose();
                      onOpenRunnerDemo('my_tasks');
                    }}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer flex items-center space-x-1"
                  >
                    <span>Manage in Runner Demo</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-5 rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/20 space-y-3 shadow-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                        {activeRunnerTask.id}
                      </span>
                      <span className="text-xs text-slate-700 font-bold">
                        {activeRunnerTask.title}
                      </span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white w-fit">
                      Accepted • In Progress
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
                    <div className="space-y-1">
                      <div><strong>Pickup:</strong> {activeRunnerTask.pickup}</div>
                      <div><strong>Destination:</strong> {activeRunnerTask.destination}</div>
                      <div><strong>Category:</strong> {activeRunnerTask.category} ({activeRunnerTask.travelDistanceLabel})</div>
                    </div>
                    <div className="p-3 bg-white rounded-xl border border-slate-200 flex flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Estimated Runner Earnings:</span>
                        <span className="text-sm font-extrabold text-emerald-800 font-heading">
                          {formatMWK(activeRunnerTask.earningsMWK)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        MWK net estimate — no payout % deducted
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => {
                        onClose();
                        onOpenRunnerDemo('my_tasks');
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer shadow-xs"
                    >
                      <span>Open Task Progress Steps</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Preferences Summary */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                    <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
                    <span>Preferences Summary</span>
                  </h4>
                  <button
                    onClick={onOpenPreferencesModal}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Edit all preferences
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">City Hub</div>
                    <div className="font-bold text-slate-900 mt-0.5">{preferences.cityHub}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Transport Type</div>
                    <div className="font-bold text-slate-900 mt-0.5">{preferences.transportType}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Max Travel Range</div>
                    <div className="font-bold text-slate-900 mt-0.5">Up to 10 km</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Accepted Types</div>
                    <div className="font-bold text-slate-900 mt-0.5">{preferences.taskTypes.length} categories</div>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
                  <div className="text-xs text-slate-600">
                    Fine-tune your working times, preferred zones (e.g. Capital Hill, Sunnyside), and task types.
                  </div>
                  <button
                    onClick={onOpenPreferencesModal}
                    className="px-3.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-bold transition-colors cursor-pointer shrink-0 ml-2"
                  >
                    Open Availability Controls
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Section 2: Tasks (Active and Recent Completed) */}
          {activeSection === 'tasks' && (
            <div className="space-y-6">
              {/* Active Task */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Current Active Errand
                  </h4>
                  <button
                    onClick={() => {
                      onClose();
                      onOpenRunnerDemo('available');
                    }}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Browse available errands feed
                  </button>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-md">
                      {activeRunnerTask.id}
                    </span>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                      Accepted • In progress
                    </span>
                  </div>

                  <h5 className="text-sm font-bold text-slate-900">{activeRunnerTask.title}</h5>
                  <p className="text-xs text-slate-500">{activeRunnerTask.description}</p>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Estimated Earnings:</span>
                      <span className="text-base font-extrabold text-slate-900 font-heading">
                        {formatMWK(activeRunnerTask.earningsMWK)}
                      </span>
                    </div>

                    <button
                      onClick={() => {
                        onClose();
                        onOpenRunnerDemo('my_tasks');
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                    >
                      <span>Advance Task in Runner Demo</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Recent Completed Tasks */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Recent Completed Demo Deliveries
                </h4>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {completedDemoTasks.map((task) => (
                    <div key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-slate-500">{task.id}</span>
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                            {task.status}
                          </span>
                          <span className="text-xs text-slate-400">• {task.category}</span>
                        </div>
                        <div className="text-xs font-bold text-slate-900">{task.title}</div>
                        <div className="text-[11px] text-slate-400">
                          {task.date} • {task.city} • {task.distanceLabel}
                        </div>
                      </div>

                      <div className="sm:text-right">
                        <span className="text-xs text-slate-400 block">Runner Earned:</span>
                        <span className="text-sm font-extrabold text-slate-900 font-heading">
                          {formatMWK(task.earningsMWK)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Earnings */}
          {activeSection === 'earnings' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1 text-xs text-slate-600">
                <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span>Transparent Runner Earnings (MWK)</span>
                </div>
                <p>
                  TUMA displays transparent earnings in Malawi Kwacha. No platform commission percentages, cuts, or payout deductions are shown on the runner display.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Today’s Estimated Earnings
                  </span>
                  <div className="text-2xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(14800)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Based on 3 completed errands in {preferences.cityHub}.
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Weekly Total (Demo)
                  </span>
                  <div className="text-2xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(52400)}
                  </div>
                  <div className="text-xs text-slate-500">
                    8 total verified errand handovers completed.
                  </div>
                </div>
              </div>

              {/* Safety & Earnings Safeguard Disclaimer */}
              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 space-y-1.5">
                <div className="font-bold flex items-center space-x-1.5 text-amber-950">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Important Prototype Notice</span>
                </div>
                <p className="leading-relaxed">
                  Estimated demo earnings are simulation figures for the TUMA prototype. TUMA does not promise specific earnings or guarantee errand volume. Real runner payouts will be disbursed directly in MWK through verified mobile money or bank transfers upon commercial launch.
                </p>
              </div>

              <div className="flex justify-end">
                <button
                  onClick={() => {
                    onClose();
                    onOpenRunnerDemo('earnings');
                  }}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-emerald-400 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                >
                  <span>Open Detailed Earnings in Runner Demo</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Section 4: Preferences & Profile Editing */}
          {activeSection === 'preferences' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                  <Info className="w-4 h-4 text-emerald-600" />
                  <span>Runner Public Profile</span>
                </div>
                <p>
                  Choose what customers can see about you. Your phone, email, home address, and ID details remain private.
                </p>
              </div>

              {saveSuccessMessage && (
                <div
                  role={saveMessageIsError ? 'alert' : 'status'}
                  className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center space-x-2 animate-in fade-in ${
                    saveMessageIsError
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {saveMessageIsError
                    ? <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    : <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                  <span>{saveSuccessMessage}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Legal Full Name (Locked) */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Legal Full Name (Locked for ID Verification)
                    </label>
                    <input
                      type="text"
                      disabled
                      value={authProfile?.fullName || 'Verified Runner'}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-500 bg-slate-100 cursor-not-allowed font-medium"
                    />
                    <span className="text-[10px] text-amber-700 font-bold block">
                      Legal full name cannot be changed in your dashboard. Admin approval strictly requires name matching your National ID / Didit verification.
                    </span>
                  </div>

                  {/* Public display name */}
                  <div className="space-y-1.5">
                    <label htmlFor="runner-public-display-name" className="text-xs font-bold text-slate-700">
                      Public Display Name
                    </label>
                    <input
                      id="runner-public-display-name"
                      type="text"
                      value={draftProfile.publicDisplayName || ''}
                      onChange={(e) => setDraftProfile({ ...draftProfile, publicDisplayName: e.target.value })}
                      placeholder="e.g. Kondwani K."
                      maxLength={50}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                      required
                    />
                    <span className="text-[10px] text-slate-400">
                      This name appears in runner directories and task profiles.
                    </span>
                  </div>

                  {/* Public bio */}
                  <div className="space-y-1.5">
                    <label htmlFor="runner-public-bio" className="text-xs font-bold text-slate-700">
                      Short Bio
                    </label>
                    <textarea
                      id="runner-public-bio"
                      value={draftProfile.publicBio || ''}
                      onChange={(e) => setDraftProfile({ ...draftProfile, publicBio: e.target.value })}
                      placeholder="Tell customers a little about your experience."
                      maxLength={280}
                      rows={3}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white resize-y"
                    />
                    <span className="text-[10px] text-slate-400">
                      {(draftProfile.publicBio || '').length}/280 characters.
                    </span>
                  </div>

                  {/* Optional avatar URL */}
                  <div className="space-y-1.5">
                    <label htmlFor="runner-avatar-url" className="text-xs font-bold text-slate-700">
                      Profile Photo URL (Optional)
                    </label>
                    <input
                      id="runner-avatar-url"
                      type="url"
                      value={draftProfile.avatarUrl || ''}
                      onChange={(e) => setDraftProfile({ ...draftProfile, avatarUrl: e.target.value })}
                      placeholder="https://example.com/photo.jpg"
                      maxLength={2048}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                    <span className="text-[10px] text-slate-400">
                      Secure HTTPS links only. Initials are shown when no photo is set.
                    </span>
                  </div>

                  {/* Language */}
                  <div className="space-y-1.5">
                    <label htmlFor="runner-language" className="text-xs font-bold text-slate-700">
                      Language Preference
                    </label>
                    <select
                      id="runner-language"
                      value={draftProfile.language}
                      onChange={(e) => setDraftProfile({ ...draftProfile, language: e.target.value as 'English' | 'Chichewa' })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    >
                      <option value="English">English</option>
                      <option value="Chichewa">Chichewa</option>
                    </select>
                    <span className="text-[10px] text-slate-400">
                      Interface and task brief language.
                    </span>
                  </div>

                  {/* Current Transport */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Transport Mode
                    </label>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium flex items-center justify-between">
                      <span>{preferences.transportType}</span>
                      <button
                        type="button"
                        onClick={onOpenPreferencesModal}
                        className="text-emerald-700 font-bold hover:underline"
                      >
                        Change
                      </button>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      Configured in Availability & Preferences.
                    </span>
                  </div>

                  {/* Current City Hub */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Assigned City Hub
                    </label>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium flex items-center justify-between">
                      <span>{preferences.cityHub}</span>
                      <button
                        type="button"
                        onClick={onOpenPreferencesModal}
                        className="text-emerald-700 font-bold hover:underline"
                      >
                        Change
                      </button>
                    </div>
                    <span className="text-[10px] text-slate-400">
                      Configured in Availability & Preferences.
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={onOpenPreferencesModal}
                    className="text-xs font-bold text-slate-700 hover:text-emerald-700 flex items-center space-x-1 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Open Full Availability & Preferences Controls</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center space-x-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSaving ? 'Saving...' : isAuthenticated ? 'Save Account Profile' : 'Save demo profile'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-5 sm:px-6 py-3 border-t border-slate-100 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>TUMA V0.1 — Runner Account Experience Prototype</span>
          </div>

          <div className="flex items-center space-x-3">
            {onSwitchToCustomerWorkspace && (
              <button
                onClick={onSwitchToCustomerWorkspace}
                className="text-xs font-bold text-slate-700 hover:text-emerald-700 cursor-pointer flex items-center space-x-1"
              >
                <span>Switch to Customer Workspace</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-bold transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
