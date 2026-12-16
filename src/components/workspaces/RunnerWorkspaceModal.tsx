import React, { useState, useEffect } from 'react';
import {
  X,
  Bike,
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
  AlertCircle,
  Package,
  ArrowRight,
  LogOut,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import {
  RunnerPreferences,
  RunnerWorkingStatus,
  RunnerDashboardTask,
} from '../../types';
import { RunnerPreferencesRegistry } from '../../data/demoRunnerPreferences';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { RunnerVerificationStatusCard } from '../runner/RunnerVerificationStatusCard';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { toRunnerDashboardTask } from '../../services/taskAdapters';
import { RunnerPromoteModal } from '../modals/RunnerPromoteModal';
import { getRunnerPromotionDisplayLabel } from '../../lib/runnerPromotion';
import { canAccessRunnerWorkspace, isApprovedActiveRunner } from '../../lib/workspaceAccess';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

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
  onOpenRunnerPortal: (initialTab?: 'available' | 'my_tasks' | 'earnings' | 'updates') => void;
  onOpenPreferencesModal: () => void;
  onOpenApplyModal?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register', role?: 'customer' | 'runner') => void;
}

interface EditableRunnerProfile {
  publicDisplayName: string;
  publicBio: string;
  avatarUrl: string;
  language: 'English' | 'Chichewa';
}

export function RunnerWorkspaceModal({
  isOpen,
  onClose,
  onOpenRunnerPortal,
  onOpenPreferencesModal,
  onOpenApplyModal,
  onOpenAuthModal,
}: RunnerWorkspaceModalProps) {
  const {
    user,
    profile: authProfile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
    refreshProfile,
    signOut,
  } = useAuth();

  const canAccessRunner = canAccessRunnerWorkspace({
    user,
    profile: authProfile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
  });
  const requiresEmailVerification =
    isAuthenticated &&
    !isPrototypeSession &&
    authProfile?.role === 'runner' &&
    !emailVerified;
  const isApprovedRunner = isApprovedActiveRunner(authProfile) && canAccessRunner;

  const [activeSection, setActiveSection] = useState<'overview' | 'tasks' | 'earnings' | 'preferences'>('overview');
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);

  const [draftProfile, setDraftProfile] = useState<EditableRunnerProfile>({
    publicDisplayName: 'TUMA Runner',
    publicBio: '',
    avatarUrl: '',
    language: 'English',
  });

  const [preferences, setPreferences] = useState<RunnerPreferences>(() =>
    RunnerPreferencesRegistry.getPreferences()
  );

  const [activeRunnerTask, setActiveRunnerTask] = useState<RunnerDashboardTask | null>(null);
  const [completedTasks, setCompletedTasks] = useState<RunnerDashboardTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [saveMessageIsError, setSaveMessageIsError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const unsubPrefs = RunnerPreferencesRegistry.subscribe((p) => setPreferences(p));
    return () => {
      unsubPrefs();
    };
  }, []);

  useEffect(() => {
    if (isOpen && authProfile) {
      setDraftProfile({
        publicDisplayName:
          authProfile.publicDisplayName ||
          getDefaultPublicDisplayName(authProfile.fullName || user?.displayName || ''),
        publicBio: authProfile.publicBio || '',
        avatarUrl: authProfile.avatarUrl || '',
        language: authProfile.language === 'Chichewa' ? 'Chichewa' : 'English',
      });
      setPreferences(RunnerPreferencesRegistry.getPreferences());
      setSaveSuccessMessage(null);
      setSaveMessageIsError(false);
    }
  }, [isOpen, authProfile, user?.displayName]);

  useEffect(() => {
    if (!isOpen || !canAccessRunner || !user?.uid) {
      setActiveRunnerTask(null);
      setCompletedTasks([]);
      setTasksLoading(false);
      setTasksError(null);
      return;
    }

    setTasksLoading(true);
    setTasksError(null);
    const unsubscribe = TaskFirestoreService.subscribeToRunnerTasks(
      user.uid,
      (tasks) => {
        const mapped = tasks.map((t) => toRunnerDashboardTask(t));
        const active = mapped.find((t) => t.progressStatus !== 'completed' && t.progressStatus !== 'cancelled') || null;
        const completed = mapped.filter((t) => t.progressStatus === 'completed');
        setActiveRunnerTask(active);
        setCompletedTasks(completed);
        setTasksLoading(false);
        setTasksError(null);
      },
      (error) => {
        console.error('[RunnerWorkspaceModal] Failed to subscribe to runner tasks:', error);
        setTasksError(error.message || 'Unable to load runner tasks from Firestore.');
        setTasksLoading(false);
      }
    );

    return () => unsubscribe();
  }, [isOpen, canAccessRunner, user?.uid]);

  if (!isOpen) return null;

  if (!isAuthenticated || isPrototypeSession) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="runner-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 text-center relative">
          <button
            onClick={onClose}
            aria-label="Close Runner Workspace"
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-12 h-12 rounded-2xl bg-slate-900 text-emerald-400 flex items-center justify-center mx-auto">
            <Bike className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 id="runner-workspace-title" className="text-lg font-extrabold text-slate-900 font-heading">
              Runner Sign In Required
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sign in with your TUMA runner account to check verification status, manage runner preferences, or accept tasks once approved.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            {onOpenAuthModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuthModal('login', 'runner');
                }}
                className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                Runner Sign In
              </button>
            )}
            {onOpenApplyModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenApplyModal();
                }}
                className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
              >
                Apply as Runner
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (requiresEmailVerification) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="runner-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 relative">
          <div className="flex items-center justify-between">
            <h3 id="runner-workspace-title" className="text-base font-extrabold text-slate-900 font-heading">
              Runner Workspace Locked
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Runner Workspace"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <EmailVerificationRequiredCard
            title="Verify your email to open Runner Workspace"
            description="Runners must confirm their email address before submitting an application, starting Didit identity verification, managing availability, or claiming tasks."
            onSignOut={onClose}
          />
        </div>
      </div>
    );
  }

  if (!canAccessRunner) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="runner-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 text-center relative">
          <button
            onClick={onClose}
            aria-label="Close Runner Workspace"
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 id="runner-workspace-title" className="text-lg font-extrabold text-slate-900 font-heading">
              Runner Account Required
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are currently signed in with a <strong className="uppercase">{authProfile?.role || 'non-runner'}</strong> account ({user?.email}). Switch to a verified Runner account to access the Runner Workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              if (onOpenAuthModal) {
                onClose();
                onOpenAuthModal('login', 'runner');
              }
            }}
            className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out &amp; Sign In as Runner</span>
          </button>
        </div>
      </div>
    );
  }

  const totalEarnedMWK = completedTasks.reduce((sum, task) => sum + (task.earningsMWK || 0), 0);
  const effectiveCityHub = authProfile?.cityHub || preferences.cityHub;
  const effectiveTransport = authProfile?.transportMethod || preferences.transportType;

  const handleWorkingStatusChange = (status: RunnerWorkingStatus) => {
    const updated = RunnerPreferencesRegistry.setWorkingStatus(status);
    setPreferences(updated);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    setIsSaving(true);
    setSaveSuccessMessage(null);
    setSaveMessageIsError(false);

    try {
      const publicDisplayName = draftProfile.publicDisplayName.trim();
      if (!publicDisplayName) {
        throw new Error('Enter the display name customers should see.');
      }
      const publicBio = draftProfile.publicBio.trim();
      if (publicBio.length > 280) {
        throw new Error('Your public bio must be 280 characters or fewer.');
      }
      const avatarUrl = normalizeAvatarUrl(draftProfile.avatarUrl);

      await AuthService.updateUserProfile(user.uid, {
        publicDisplayName,
        publicBio,
        avatarUrl,
        cityHub: preferences.cityHub,
        transportMethod: preferences.transportType,
        language: draftProfile.language,
      });
      await refreshProfile();
      setSaveSuccessMessage('Your runner profile was saved to your TUMA account.');
    } catch (err: unknown) {
      console.error('Failed to save runner profile:', err);
      setSaveSuccessMessage(err instanceof Error ? err.message : 'Could not save profile changes. Please try again.');
      setSaveMessageIsError(true);
    } finally {
      setIsSaving(false);
    }
  };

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
                <span className="font-mono text-[9px] px-1.5 py-0.5 rounded-sm bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40">
                  {isApprovedRunner ? 'APPROVED RUNNER' : 'VERIFICATION PENDING'}
                </span>
              </div>
              <h3 id="runner-workspace-title" className="text-lg sm:text-xl font-extrabold text-white font-heading">
                Welcome, {authProfile?.fullName || user?.displayName || 'Runner'}
              </h3>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={async () => {
                try {
                  await signOut();
                  onClose();
                } catch (e) {
                  console.error('Sign out error:', e);
                }
              }}
              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-rose-900/60 hover:text-rose-200 text-slate-300 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              title="Sign out of TUMA"
            >
              <span>Sign Out</span>
            </button>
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
        <div className="px-5 sm:px-6 py-2.5 border-b text-xs flex items-center justify-between bg-emerald-50 border-emerald-200 text-emerald-900">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">
              Signed in as Runner (<strong>{user?.email}</strong>). Profile and task updates sync directly with Firestore.
            </span>
          </div>
          <span className="text-[11px] font-mono hidden md:inline shrink-0">
            Live Account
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
            <span>Active &amp; Completed Tasks</span>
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
            <span>MWK Earnings</span>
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
            <span>Preferences &amp; Profile</span>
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
                {isApprovedRunner
                  ? 'Access live errand dispatch or promote your runner card'
                  : 'Complete your runner verification to unlock live task dispatch'}
              </h4>
              <p className="text-xs text-slate-300 mt-0.5">
                {effectiveCityHub} hub • {effectiveTransport}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              {isApprovedRunner ? (
                <>
                  <button
                    onClick={() => {
                      onClose();
                      onOpenRunnerPortal('available');
                    }}
                    className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
                  >
                    <Package className="w-4 h-4" />
                    <span>Open Runner Dispatch</span>
                  </button>
                  <button
                    onClick={() => setIsPromoteModalOpen(true)}
                    className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Promote Profile</span>
                  </button>
                </>
              ) : (
                onOpenApplyModal && (
                  <button
                    onClick={onOpenApplyModal}
                    className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>Complete Runner Onboarding</span>
                  </button>
                )
              )}
              <button
                onClick={onOpenPreferencesModal}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
                <span>Update Availability</span>
              </button>
            </div>
          </div>

          {!isApprovedRunner && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-3">
              <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">Dispatch Locked Until Full Verification</div>
                <p className="text-amber-900 leading-relaxed">
                  You can review your verification progress and update your profile preferences here. Live customer tasks, errand claiming, and profile promotion unlock once contact verification, Didit National ID verification, and Operations approval are completed.
                </p>
              </div>
            </div>
          )}

          {tasksError && (
            <div role="alert" className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{tasksError}</span>
            </div>
          )}

          {/* Section 1: Overview */}
          {activeSection === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Verified Completed Earnings
                  </span>
                  <div className="text-xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(totalEarnedMWK)}
                  </div>
                  <span className="text-[11px] text-emerald-700 font-medium block">
                    {completedTasks.length} completed {completedTasks.length === 1 ? 'errand' : 'errands'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Current Dispatch Status
                  </span>
                  <div className="text-xl font-extrabold text-slate-900 font-heading">
                    {activeRunnerTask ? '1 Active' : '0 Active'}
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium block">
                    {tasksLoading ? 'Syncing with Firestore…' : 'Live task count'}
                  </span>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Assigned Hub &amp; Travel
                  </span>
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {effectiveCityHub} • {effectiveTransport}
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
                  {isApprovedRunner && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenRunnerPortal('my_tasks');
                      }}
                      className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer flex items-center space-x-1"
                    >
                      <span>Open Dispatch Portal</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {activeRunnerTask ? (
                  <div className="p-5 rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/20 space-y-3 shadow-xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
                      <div className="flex items-center space-x-2">
                        <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                          {activeRunnerTask.referenceCode || activeRunnerTask.id}
                        </span>
                        <span className="text-xs text-slate-700 font-bold">
                          {activeRunnerTask.title}
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-600 text-white w-fit capitalize">
                        {(activeRunnerTask.progressStatus || 'accepted').replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-600">
                      <div className="space-y-1">
                        <div><strong>Pickup:</strong> {activeRunnerTask.pickup}</div>
                        <div><strong>Destination:</strong> {activeRunnerTask.destination}</div>
                        <div><strong>Category:</strong> {activeRunnerTask.category}</div>
                      </div>
                      <div className="p-3 bg-white rounded-xl border border-slate-200 flex flex-col justify-between">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-500">Runner Net Earnings:</span>
                          <span className="text-sm font-extrabold text-emerald-800 font-heading">
                            {formatMWK(activeRunnerTask.earningsMWK)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {isApprovedRunner && (
                      <div className="pt-2 flex justify-end">
                        <button
                          onClick={() => {
                            onClose();
                            onOpenRunnerPortal('my_tasks');
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer shadow-xs"
                        >
                          <span>Manage Active Errand</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-6 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
                    <Package className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-xs font-bold text-slate-700">No active assigned errand</div>
                    <p className="text-[11px] text-slate-500 max-w-md mx-auto">
                      {isApprovedRunner
                        ? 'Open Runner Dispatch to browse available errands in your city hub.'
                        : 'Once your runner onboarding is approved, available customer errands will appear in Dispatch.'}
                    </p>
                  </div>
                )}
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
                    <div className="font-bold text-slate-900 mt-0.5">{effectiveCityHub}</div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-400 font-bold uppercase">Transport Type</div>
                    <div className="font-bold text-slate-900 mt-0.5">{effectiveTransport}</div>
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
              </div>
            </div>
          )}

          {/* Section 2: Tasks (Active and Completed) */}
          {activeSection === 'tasks' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Current Active Errand
                  </h4>
                  {isApprovedRunner && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenRunnerPortal('available');
                      }}
                      className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Browse available errands feed
                    </button>
                  )}
                </div>

                {activeRunnerTask ? (
                  <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-md">
                        {activeRunnerTask.referenceCode || activeRunnerTask.id}
                      </span>
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full capitalize">
                        {(activeRunnerTask.progressStatus || 'accepted').replace(/_/g, ' ')}
                      </span>
                    </div>

                    <h5 className="text-sm font-bold text-slate-900">{activeRunnerTask.title}</h5>
                    <p className="text-xs text-slate-500">{activeRunnerTask.description}</p>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                      <div>
                        <span className="text-slate-400 block text-[10px]">Runner Earnings:</span>
                        <span className="text-base font-extrabold text-slate-900 font-heading">
                          {formatMWK(activeRunnerTask.earningsMWK)}
                        </span>
                      </div>

                      {isApprovedRunner && (
                        <button
                          onClick={() => {
                            onClose();
                            onOpenRunnerPortal('my_tasks');
                          }}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                        >
                          <span>Advance Active Task</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-6 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
                    You do not have an active errand assigned right now.
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Completed Deliveries ({completedTasks.length})
                </h4>

                {completedTasks.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl border border-slate-200 bg-white text-xs text-slate-500">
                    No completed deliveries recorded yet on your runner account.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                    {completedTasks.map((task) => (
                      <div key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors">
                        <div className="space-y-1">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono text-xs font-bold text-slate-500">
                              {task.referenceCode || task.id}
                            </span>
                            <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                              Completed
                            </span>
                            <span className="text-xs text-slate-400">• {task.category}</span>
                          </div>
                          <div className="text-xs font-bold text-slate-900">{task.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {task.completedAt || task.time} • {task.cityHub}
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
                )}
              </div>
            </div>
          )}

          {/* Section 3: Earnings */}
          {activeSection === 'earnings' && (
            <div className="space-y-5">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1 text-xs text-slate-600">
                <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span>Verified Runner Earnings (MWK)</span>
                </div>
                <p>
                  TUMA calculates earnings directly from your verified completed tasks in Firestore.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Total Earned (Completed Tasks)
                  </span>
                  <div className="text-2xl font-extrabold text-slate-900 font-heading">
                    {formatMWK(totalEarnedMWK)}
                  </div>
                  <div className="text-xs text-slate-500">
                    Across {completedTasks.length} completed {completedTasks.length === 1 ? 'errand' : 'errands'} in {effectiveCityHub}.
                  </div>
                </div>

                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-2">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Promotion Status
                  </span>
                  <div className="text-lg font-extrabold text-slate-900 font-heading">
                    {getRunnerPromotionDisplayLabel(authProfile)}
                  </div>
                  {isApprovedRunner ? (
                    <button
                      type="button"
                      onClick={() => setIsPromoteModalOpen(true)}
                      className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Boost your profile visibility →
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500 block">
                      Promotion unlocks after runner approval.
                    </span>
                  )}
                </div>
              </div>

              {isApprovedRunner && (
                <div className="flex justify-end">
                  <button
                    onClick={() => {
                      onClose();
                      onOpenRunnerPortal('earnings');
                    }}
                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-emerald-400 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <span>Open Detailed Earnings Breakdown</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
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
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Legal Full Name (Locked for ID Verification)
                    </label>
                    <input
                      type="text"
                      disabled
                      value={authProfile?.fullName || user?.displayName || 'Runner'}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-500 bg-slate-100 cursor-not-allowed font-medium"
                    />
                    <span className="text-[10px] text-amber-700 font-bold block">
                      Legal full name is matched to your National ID / Didit verification record.
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="runner-public-display-name" className="text-xs font-bold text-slate-700">
                      Public Display Name
                    </label>
                    <input
                      id="runner-public-display-name"
                      type="text"
                      value={draftProfile.publicDisplayName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, publicDisplayName: e.target.value })}
                      placeholder="Display name shown to customers"
                      maxLength={50}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="runner-public-bio" className="text-xs font-bold text-slate-700">
                      Short Bio
                    </label>
                    <textarea
                      id="runner-public-bio"
                      value={draftProfile.publicBio}
                      onChange={(e) => setDraftProfile({ ...draftProfile, publicBio: e.target.value })}
                      placeholder="Tell customers a little about your experience."
                      maxLength={280}
                      rows={3}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white resize-y"
                    />
                    <span className="text-[10px] text-slate-400">
                      {draftProfile.publicBio.length}/280 characters.
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="runner-avatar-url" className="text-xs font-bold text-slate-700">
                      Profile Photo URL (Optional)
                    </label>
                    <input
                      id="runner-avatar-url"
                      type="url"
                      value={draftProfile.avatarUrl}
                      onChange={(e) => setDraftProfile({ ...draftProfile, avatarUrl: e.target.value })}
                      placeholder="https://example.com/photo.jpg"
                      maxLength={2048}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                    <span className="text-[10px] text-slate-400">
                      Secure HTTPS links only. Initials are shown when no photo is set.
                    </span>
                  </div>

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
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Transport Mode &amp; City Hub
                    </label>
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-medium flex items-center justify-between">
                      <span>{effectiveCityHub} • {effectiveTransport}</span>
                      <button
                        type="button"
                        onClick={onOpenPreferencesModal}
                        className="text-emerald-700 font-bold hover:underline cursor-pointer"
                      >
                        Change
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={onOpenPreferencesModal}
                    className="text-xs font-bold text-slate-700 hover:text-emerald-700 flex items-center space-x-1 cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Open Full Availability &amp; Preferences Controls</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer flex items-center space-x-1.5"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSaving ? 'Saving...' : 'Save Account Profile'}</span>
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
            <span>TUMA Runner Workspace</span>
          </div>

          <button
            onClick={onClose}
            className="px-3.5 py-1.5 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      <RunnerPromoteModal
        isOpen={isPromoteModalOpen}
        onClose={() => setIsPromoteModalOpen(false)}
        runnerName={authProfile?.publicDisplayName || authProfile?.fullName || user?.displayName || 'TUMA Runner'}
        runnerEmail={authProfile?.email || user?.email || undefined}
        runnerPhone={authProfile?.phoneNumber}
      />
    </div>
  );
}
