import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  PlusCircle,
  Search,
  Clock,
  CheckCircle2,
  ShieldCheck,
  ChevronRight,
  AlertCircle,
  MessageSquare,
  Check,
  MapPin,
  Wallet,
  RotateCcw,
  Repeat,
  LogOut,
  ShieldAlert,
} from 'lucide-react';
import { RunnerDirectory } from '../customer/RunnerDirectory';
import { HeroErrandProBanner } from '../customer/HeroErrandProBanner';
import { RecurringErrandsModal } from '../modals/RecurringErrandsModal';
import { CustomerWalletModal } from '../modals/CustomerWalletModal';
import { formatMWK } from '../../lib/utils';
import { MalawiCity, CustomerPaymentPreference, CustomerTrackingTask } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { toCustomerTrackingTask } from '../../services/taskAdapters';
import { canAccessCustomerWorkspace, isDemoModeAllowed } from '../../lib/workspaceAccess';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

export interface CustomerPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHireModal: () => void;
  onOpenTrackModal?: (taskRef?: string) => void;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
}

interface EditableCustomerProfile {
  fullName: string;
  cityHub: MalawiCity;
  preferredArea: string;
  preferredPayment: CustomerPaymentPreference;
  language: 'English' | 'Chichewa';
}

export function CustomerPortalModal({
  isOpen,
  onClose,
  onOpenHireModal,
  onOpenTrackModal,
  onOpenAuthModal,
}: CustomerPortalModalProps) {
  const {
    user,
    profile: authProfile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
    refreshProfile,
    signOut,
  } = useAuth();
  const isProductionCustomer = canAccessCustomerWorkspace({
    user,
    profile: authProfile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
  });
  const requiresEmailVerification =
    isAuthenticated &&
    !isPrototypeSession &&
    authProfile?.role === 'customer' &&
    !emailVerified;

  const [activeTab, setActiveTab] = useState<'overview' | 'active_requests' | 'recent_requests' | 'runners' | 'preferences'>('overview');

  const [draftProfile, setDraftProfile] = useState<EditableCustomerProfile>({
    fullName: '',
    cityHub: 'Lilongwe',
    preferredArea: '',
    preferredPayment: 'mobile_money',
    language: 'English',
  });
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [saveIsError, setSaveIsError] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [tasks, setTasks] = useState<CustomerTrackingTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState<boolean>(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [isRecurringOpen, setIsRecurringOpen] = useState(false);
  const [isWalletOpen, setIsWalletOpen] = useState(false);

  useEffect(() => {
    if (!isOpen || !isProductionCustomer || !user?.uid) {
      setTasks([]);
      setTasksLoading(false);
      setTasksError(null);
      return;
    }

    setTasksLoading(true);
    setTasksError(null);

    const unsubscribe = TaskFirestoreService.subscribeToCustomerTasks(
      user.uid,
      (firestoreTasks) => {
        const mapped = firestoreTasks.map((t) => toCustomerTrackingTask(t));
        setTasks(mapped);
        setTasksLoading(false);
        setTasksError(null);
      },
      (error) => {
        console.error('[CustomerPortalModal] Failed to subscribe to customer tasks in Firestore:', error);
        setTasksError(error.message || 'Unable to load real-time errand updates.');
        setTasksLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isOpen, isProductionCustomer, user?.uid]);

  useEffect(() => {
    if (isOpen && authProfile) {
      setDraftProfile({
        fullName: authProfile.fullName || user?.displayName || '',
        cityHub: (authProfile.cityHub as MalawiCity) || 'Lilongwe',
        preferredArea: authProfile.preferredArea || '',
        preferredPayment: 'mobile_money',
        language: authProfile.language === 'Chichewa' ? 'Chichewa' : 'English',
      });
      setSaveSuccessMessage(null);
      setSaveIsError(false);
    }
  }, [isOpen, authProfile, user?.displayName]);

  if (!isOpen) return null;

  if (!isAuthenticated || isPrototypeSession) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 text-center relative">
          <button
            onClick={onClose}
            aria-label="Close Customer Workspace"
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <User className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 id="customer-workspace-title" className="text-lg font-extrabold text-slate-900 font-heading">
              Customer Sign In Required
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Sign in with your TUMA customer account to manage errands, track deliveries, and browse verified local runners.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            {onOpenAuthModal && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthModal('login');
                  }}
                  className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Customer Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthModal('register');
                  }}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Create Account
                </button>
              </>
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
        aria-labelledby="customer-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 relative">
          <div className="flex items-center justify-between">
            <h3 id="customer-workspace-title" className="text-base font-extrabold text-slate-900 font-heading">
              Customer Workspace Locked
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Customer Workspace"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <EmailVerificationRequiredCard
            title="Verify your email to open Customer Workspace"
            description="Customers must verify their email address before managing errand requests, browsing verified runners, or paying via PayChangu."
            onSignOut={onClose}
          />
        </div>
      </div>
    );
  }

  if (!isProductionCustomer) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-workspace-title"
      >
        <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 text-center relative">
          <button
            onClick={onClose}
            aria-label="Close Customer Workspace"
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h3 id="customer-workspace-title" className="text-lg font-extrabold text-slate-900 font-heading">
              Customer Account Required
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              You are currently signed in with a <strong className="uppercase">{authProfile?.role || 'non-customer'}</strong> account ({user?.email}). Customer Workspace is strictly separated for Customer accounts.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await signOut();
                if (onOpenAuthModal) {
                  onClose();
                  onOpenAuthModal('login');
                }
              }}
              className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out &amp; Use Customer Account</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeRequests = tasks.filter((t) => t.status !== 'completed' && t.status !== 'cancelled');
  const recentRequests = tasks.filter((t) => t.status === 'completed' || t.status === 'cancelled');
  const ratedSubmissionsCount = tasks.filter((t) => t.feedbackSubmitted || Boolean(t.rating)).length;
  const displayName = authProfile?.fullName || user?.displayName || 'Customer';
  const displayFirstName = displayName.split(' ')[0] || 'Customer';
  const displayCity = (authProfile?.cityHub as MalawiCity) || 'Lilongwe';
  const displayArea = authProfile?.preferredArea || 'Not set yet';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    setIsSaving(true);
    setSaveSuccessMessage(null);
    setSaveIsError(false);

    try {
      const trimmedName = draftProfile.fullName.trim();
      if (!trimmedName) {
        throw new Error('Please enter your name.');
      }
      await AuthService.updateUserProfile(user.uid, {
        fullName: trimmedName,
        cityHub: draftProfile.cityHub,
        preferredArea: draftProfile.preferredArea.trim(),
        language: draftProfile.language,
      });
      await refreshProfile();
      setSaveSuccessMessage('Your profile and preferences were saved to your TUMA account.');
    } catch (err: unknown) {
      console.error('Failed to save customer profile:', err);
      setSaveIsError(true);
      setSaveSuccessMessage(
        err instanceof Error ? err.message : 'Could not save profile changes. Please try again.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const getStatusBadge = (status: string, label: string) => {
    switch (status) {
      case 'completed':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Completed</span>
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
            <span>Cancelled</span>
          </span>
        );
      case 'cancellation_requested':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            <span>Cancellation review</span>
          </span>
        );
      case 'in_progress':
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800 animate-pulse">
            <Clock className="w-3.5 h-3.5 text-blue-600" />
            <span>{label || 'Task in progress'}</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            <span>{label || 'Active request'}</span>
          </span>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-workspace-title"
    >
      <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Top Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs">
              <User className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider flex items-center space-x-1.5">
                <span>My TUMA • Customer Workspace</span>
                <span className="w-1 h-1 rounded-full bg-emerald-400" />
                <span className="font-mono text-[9px] px-1.5 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 font-bold">
                  VERIFIED ACCOUNT
                </span>
              </div>
              <h3 id="customer-workspace-title" className="text-lg sm:text-xl font-extrabold text-slate-900 font-heading">
                Welcome back, {displayFirstName}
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
              className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
              title="Sign out of TUMA"
            >
              <span>Sign Out</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close Customer Workspace"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Notice Banner */}
        <div className="px-5 sm:px-6 py-2.5 border-b text-xs flex items-center justify-between bg-emerald-50 border-emerald-200 text-emerald-900">
          <div className="flex items-center space-x-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">
              Connected as <strong>{user?.email}</strong>. Errands and preferences sync to your TUMA customer account.
            </span>
          </div>
          <span className="text-[11px] font-mono hidden md:inline shrink-0">
            Live Account
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 px-5 sm:px-6 bg-slate-50/50 text-xs font-semibold overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'overview'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            <span>Overview &amp; Quick Actions</span>
          </button>
          <button
            onClick={() => setActiveTab('active_requests')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'active_requests'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            <span>Active Requests</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800 font-bold">
              {activeRequests.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('recent_requests')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'recent_requests'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
            <span>Recent Requests</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-600 font-bold">
              {recentRequests.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('runners')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'runners'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <User className="w-3.5 h-3.5 text-emerald-600" />
            <span>Meet Runners</span>
          </button>
          <button
            onClick={() => setActiveTab('preferences')}
            className={`py-3 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'preferences'
                ? 'border-emerald-600 text-emerald-800 font-bold'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-600" />
            <span>Saved Preferences</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Quick Actions Bar */}
          <div className="bg-emerald-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div>
              <span className="text-[10px] font-bold text-emerald-300 uppercase tracking-widest font-mono">
                Customer Quick Actions
              </span>
              <h4 className="text-base sm:text-lg font-bold text-white mt-0.5 font-heading">
                Ready to dispatch an errand or track a delivery?
              </h4>
              <p className="text-xs text-emerald-100/90 mt-0.5">
                Use TUMA’s verified Malawian runner network across {displayCity}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <button
                onClick={() => {
                  onClose();
                  onOpenHireModal();
                }}
                className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Request an Errand</span>
              </button>

              <button
                onClick={() => setIsRecurringOpen(true)}
                className="px-3.5 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <Repeat className="w-4 h-4 text-emerald-300" />
                <span>Recurring</span>
              </button>

              {isDemoModeAllowed() && (
                <button
                  onClick={() => setIsWalletOpen(true)}
                  className="px-3.5 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
                >
                  <Wallet className="w-4 h-4 text-emerald-300" />
                  <span>Wallet</span>
                </button>
              )}
              {onOpenTrackModal && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenTrackModal();
                  }}
                  className="flex-1 sm:flex-initial px-4 py-2.5 min-h-[42px] bg-slate-900/90 hover:bg-slate-800 text-white border border-emerald-700/60 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                >
                  <Search className="w-4 h-4 text-emerald-400" />
                  <span>Track a Task</span>
                </button>
              )}
              <button
                onClick={() => setActiveTab('runners')}
                className="px-3.5 py-2.5 min-h-[42px] bg-white/10 hover:bg-white/15 border border-white/15 text-white rounded-xl text-xs font-semibold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <User className="w-3.5 h-3.5 text-emerald-300" />
                <span>Meet Runners</span>
              </button>
            </div>
          </div>

          {/* Tab 1: Overview */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 p-5 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Customer Profile
                    </span>
                    <button
                      onClick={() => setActiveTab('preferences')}
                      className="text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                    >
                      Edit preferences
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-medium">Account Name:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5 truncate">
                        {displayName}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Customer account</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-medium">Selected City Hub:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5 flex items-center space-x-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{displayCity}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Operational hub</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-medium">Preferred Area:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5 truncate">
                        {displayArea}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Primary neighbourhood</div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 text-[11px] text-slate-600 flex items-start space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-800">Privacy Safeguard: </span>
                      Your contact details and handover PINs are protected and shared only when required for active errand delivery.
                    </div>
                  </div>
                </div>

                {/* Feedback Summary Card */}
                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-3 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-1.5 text-emerald-700">
                      <MessageSquare className="w-4 h-4" />
                      <span className="text-xs font-bold uppercase tracking-wider">Submitted Ratings</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 font-heading">
                      {ratedSubmissionsCount} {ratedSubmissionsCount === 1 ? 'Review' : 'Reviews'}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Completed runner ratings recorded on your errands.
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Quality feedback</span>
                    <span className="font-mono text-emerald-600 font-bold">TUMA 5★</span>
                  </div>
                </div>
              </div>

              {tasksError && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs text-amber-800">
                  <div className="flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>{tasksError}</span>
                  </div>
                  <button
                    onClick={() => {
                      if (user?.uid) {
                        setTasksLoading(true);
                        TaskFirestoreService.getCustomerTasks(user.uid)
                          .then((t) => {
                            setTasks(t.map((task) => toCustomerTrackingTask(task)));
                            setTasksError(null);
                          })
                          .catch((e) => setTasksError(e.message))
                          .finally(() => setTasksLoading(false));
                      }
                    }}
                    className="font-bold underline hover:text-amber-900 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {/* Active Requests Highlight */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-emerald-600" />
                    <span>Active Requests ({activeRequests.length})</span>
                    {tasksLoading && (
                      <span className="text-[10px] text-slate-400 font-normal lowercase animate-pulse">
                        (syncing...)
                      </span>
                    )}
                  </h4>
                  {activeRequests.length > 0 && (
                    <button
                      onClick={() => setActiveTab('active_requests')}
                      className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      View all active
                    </button>
                  )}
                </div>

                {activeRequests.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 space-y-2">
                    <Clock className="w-8 h-8 text-slate-300 mx-auto" />
                    <div className="text-xs font-bold text-slate-700">No active errand requests</div>
                    <p className="text-[11px] text-slate-400 max-w-sm mx-auto">
                      When you request an errand using Hire a Runner, your live errand will appear here with real-time status and runner dispatch updates.
                    </p>
                    <button
                      onClick={() => {
                        onClose();
                        onOpenHireModal();
                      }}
                      className="mt-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1.5"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Request an errand</span>
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activeRequests.slice(0, 2).map((task) => (
                      <div key={task.id} className="p-4 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 transition-all shadow-xs space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                            {task.referenceCode || task.id}
                          </span>
                          {getStatusBadge(task.status, task.statusLabel)}
                        </div>

                        <div>
                          <h5 className="text-xs font-bold text-slate-900 line-clamp-1">{task.title}</h5>
                          <div className="text-[11px] text-slate-500 mt-1 flex items-center space-x-1.5">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{task.pickupArea} → {task.destinationArea}</span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="font-extrabold text-slate-900 font-heading">
                            {formatMWK(task.estimatedFareMWK)}
                          </span>
                          <button
                            onClick={() => {
                              onClose();
                              if (onOpenTrackModal) onOpenTrackModal(task.referenceCode || task.id);
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center space-x-1 cursor-pointer"
                          >
                            <span>Track task</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Requests Section Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center space-x-1.5">
                    <RotateCcw className="w-4 h-4 text-emerald-600" />
                    <span>Recent Completed &amp; Past Tasks</span>
                  </h4>
                  <button
                    onClick={() => setActiveTab('recent_requests')}
                    className="text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    View history ({recentRequests.length})
                  </button>
                </div>

                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {recentRequests.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No completed errands yet.
                    </div>
                  ) : (
                    recentRequests.slice(0, 2).map((task) => (
                      <div key={task.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors">
                        <div className="space-y-1">
                          <div className="flex items-center space-x-2">
                            <span className="font-mono text-xs font-bold text-slate-500">
                              {task.referenceCode || task.id}
                            </span>
                            {getStatusBadge(task.status, task.statusLabel)}
                          </div>
                          <div className="text-xs font-bold text-slate-900">{task.title}</div>
                          <div className="text-[11px] text-slate-400">
                            {task.submittedAt} • {task.cityHub}
                          </div>
                        </div>

                        <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between">
                          <span className="text-xs font-extrabold text-slate-900 font-heading">
                            {formatMWK(task.estimatedFareMWK)}
                          </span>
                          {task.rating ? (
                            <span className="text-[10px] text-amber-500 font-bold">
                              {'★'.repeat(task.rating)} Rated
                            </span>
                          ) : (
                            <button
                              onClick={() => {
                                onClose();
                                if (onOpenTrackModal) onOpenTrackModal(task.referenceCode || task.id);
                              }}
                              className="text-xs text-emerald-600 hover:underline font-semibold cursor-pointer"
                            >
                              View details
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'runners' && (
            <div className="space-y-6">
              <HeroErrandProBanner
                onHireRunner={() => {
                  onClose();
                  onOpenHireModal();
                }}
                onSelectCategory={() => {
                  onClose();
                  onOpenHireModal();
                }}
              />

              <RunnerDirectory
                isProductionCustomer={isProductionCustomer}
                onOpenAuthModal={onOpenAuthModal}
                onOpenHireModal={() => {
                  onClose();
                  onOpenHireModal();
                }}
              />
            </div>
          )}

          {/* Tab 2: Active Requests Full View */}
          {activeTab === 'active_requests' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-500 flex items-center justify-between">
                <span>All active errands requested on your account.</span>
                <span className="font-bold text-slate-700">{activeRequests.length} active</span>
              </div>

              {activeRequests.length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 space-y-3">
                  <Clock className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">No active requests in progress</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    When you request an errand using Hire a Runner, your live task will appear here with real-time runner updates and status progression.
                  </p>
                  <button
                    onClick={() => {
                      onClose();
                      onOpenHireModal();
                    }}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1.5"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>Request an Errand</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeRequests.map((task) => (
                    <div key={task.id} className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 transition-all shadow-xs space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-100">
                            {task.referenceCode || task.id}
                          </span>
                          <span className="text-xs text-slate-400">• {task.category}</span>
                        </div>
                        {getStatusBadge(task.status, task.statusLabel)}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div className="md:col-span-2 space-y-1">
                          <h5 className="text-sm font-bold text-slate-900">{task.title}</h5>
                          <p className="text-xs text-slate-500 line-clamp-2">{task.description}</p>
                          <div className="text-[11px] text-slate-600 pt-1 flex items-center space-x-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span><strong>Route:</strong> {task.pickupArea} → {task.destinationArea}</span>
                          </div>
                        </div>

                        <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-100 flex flex-col justify-between">
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase font-bold">Estimated Service Fare</div>
                            <div className="text-base font-extrabold text-slate-900 font-heading">
                              {formatMWK(task.estimatedFareMWK)}
                            </div>
                            {task.hasItemBudget && task.itemBudgetMWK && (
                              <div className="text-[11px] text-slate-500">
                                + {formatMWK(task.itemBudgetMWK)} purchase budget
                              </div>
                            )}
                          </div>

                          <button
                            onClick={() => {
                              onClose();
                              if (onOpenTrackModal) onOpenTrackModal(task.referenceCode || task.id);
                            }}
                            className="w-full px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center justify-center space-x-1 cursor-pointer"
                          >
                            <Search className="w-3.5 h-3.5" />
                            <span>Track Task Progress</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Recent Requests Full View */}
          {activeTab === 'recent_requests' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-500 flex items-center justify-between">
                <span>Past and completed errands on your account.</span>
                <span className="font-bold text-slate-700">{recentRequests.length} recorded</span>
              </div>

              {recentRequests.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 text-xs text-slate-500">
                  No completed errands yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                  {recentRequests.map((task) => (
                    <div key={task.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50 transition-colors">
                      <div className="space-y-1.5">
                        <div className="flex items-center space-x-2">
                          <span className="font-mono text-xs font-bold text-slate-500">
                            {task.referenceCode || task.id}
                          </span>
                          {getStatusBadge(task.status, task.statusLabel)}
                          <span className="text-xs text-slate-400">• {task.category}</span>
                        </div>
                        <h5 className="text-xs sm:text-sm font-bold text-slate-900">{task.title}</h5>
                        <div className="text-[11px] text-slate-500">
                          {task.submittedAt} • {task.pickupArea} → {task.destinationArea}
                        </div>
                      </div>

                      <div className="sm:text-right flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                        <div>
                          <div className="text-xs text-slate-400 sm:text-right">Total Fare</div>
                          <span className="text-sm font-extrabold text-slate-900 block font-heading">
                            {formatMWK(task.estimatedFareMWK)}
                          </span>
                        </div>

                        {task.rating ? (
                          <span className="text-[11px] text-amber-500 font-bold">
                            {'★'.repeat(task.rating)} Rated
                          </span>
                        ) : onOpenTrackModal ? (
                          <button
                            onClick={() => {
                              onClose();
                              onOpenTrackModal(task.referenceCode || task.id);
                            }}
                            className="text-xs text-emerald-600 hover:underline font-semibold cursor-pointer"
                          >
                            View details
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Verified Errand</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Saved Preferences & Profile Editing */}
          {activeTab === 'preferences' && (
            <div className="space-y-6">
              {saveSuccessMessage && (
                <div
                  role={saveIsError ? 'alert' : 'status'}
                  className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center space-x-2 animate-in fade-in ${
                    saveIsError
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  {saveIsError ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  )}
                  <span>{saveSuccessMessage}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={draftProfile.fullName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, fullName: e.target.value })}
                      placeholder="Your full name"
                      maxLength={80}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Primary Malawi City Hub
                    </label>
                    <select
                      value={draftProfile.cityHub}
                      onChange={(e) => setDraftProfile({ ...draftProfile, cityHub: e.target.value as MalawiCity })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    >
                      <option value="Lilongwe">Lilongwe (Capital City Hub)</option>
                      <option value="Blantyre">Blantyre (Commercial Hub)</option>
                      <option value="Zomba">Zomba (University &amp; Heritage Hub)</option>
                      <option value="Mzuzu">Mzuzu (Northern Hub)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Preferred Area / Neighbourhood
                    </label>
                    <input
                      type="text"
                      value={draftProfile.preferredArea}
                      onChange={(e) => setDraftProfile({ ...draftProfile, preferredArea: e.target.value })}
                      placeholder="e.g. Area 10, Area 47, Sunnyside, Nyambadwe"
                      maxLength={60}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Preferred Language
                    </label>
                    <select
                      value={draftProfile.language}
                      onChange={(e) => setDraftProfile({ ...draftProfile, language: e.target.value as 'English' | 'Chichewa' })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    >
                      <option value="English">English</option>
                      <option value="Chichewa">Chichewa (Chichewa &amp; English)</option>
                    </select>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-end">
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
            <span>TUMA Customer Account</span>
          </div>

          <button
            onClick={onClose}
            className="px-3.5 py-1.5 bg-white hover:bg-slate-200 border border-slate-200 rounded-lg text-slate-700 font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {/* Recurring Errands Modal */}
      <RecurringErrandsModal
        isOpen={isRecurringOpen}
        onClose={() => setIsRecurringOpen(false)}
        onOpenHireModal={onOpenHireModal}
      />

      {/* Customer Digital Wallet Modal */}
      <CustomerWalletModal
        isOpen={isWalletOpen}
        onClose={() => setIsWalletOpen(false)}
      />
    </div>
  );
}
