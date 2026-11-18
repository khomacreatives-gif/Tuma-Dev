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
  Info, 
  Sparkles, 
  Bike, 
  AlertCircle, 
  MessageSquare, 
  Check, 
  MapPin, 
  Wallet, 
  Globe, 
  RotateCcw,
  Tag,
  ArrowRight
} from 'lucide-react';
import { RunnerDirectory } from '../customer/RunnerDirectory';
import { HeroErrandProBanner } from '../customer/HeroErrandProBanner';
import { RecurringErrandsModal } from '../modals/RecurringErrandsModal';
import { CustomerWalletModal } from '../modals/CustomerWalletModal';
import { Repeat } from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import { MalawiCity, CustomerPaymentPreference, CustomerTrackingTask } from '../../types';
import { CustomerTrackingRegistry } from '../../data/demoTrackingTasks';
import { AccountRegistry, CustomerDemoProfile } from '../../data/demoAccountRegistry';
import { BRAND } from '../../data/tumaData';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { toCustomerTrackingTask } from '../../services/taskAdapters';

export interface CustomerPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHireModal: () => void;
  onOpenTrackModal?: (taskRef?: string) => void;
  onSwitchToRunnerWorkspace?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
}

export function CustomerPortalModal({
  isOpen,
  onClose,
  onOpenHireModal,
  onOpenTrackModal,
  onSwitchToRunnerWorkspace,
  onOpenAuthModal,
}: CustomerPortalModalProps) {
  const { user, profile: authProfile, isAuthenticated, isPrototypeSession, refreshProfile, signOut } = useAuth();
  const isProductionCustomer = Boolean(isAuthenticated && !isPrototypeSession && user?.uid);

  // Navigation tabs within Customer Workspace
  const [activeTab, setActiveTab] = useState<'overview' | 'active_requests' | 'recent_requests' | 'runners' | 'preferences'>('overview');

  // Customer profile state synced with real AuthProfile or AccountRegistry
  const [profile, setProfile] = useState<CustomerDemoProfile>(() => {
    const demo = AccountRegistry.getCustomerProfile();
    return {
      ...demo,
      firstName: authProfile?.fullName?.split(' ')[0] || demo.firstName,
      cityHub: (authProfile?.cityHub as MalawiCity) || demo.cityHub,
      preferredArea: authProfile?.preferredArea || demo.preferredArea,
      language: authProfile?.language || demo.language,
    };
  });
  const [draftProfile, setDraftProfile] = useState<CustomerDemoProfile>(() => profile);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Stored tracking tasks
  const [tasks, setTasks] = useState<CustomerTrackingTask[]>(() => 
    CustomerTrackingRegistry.getAllTasks()
  );
  const [tasksLoading, setTasksLoading] = useState<boolean>(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  // Feedback submissions count
  const [feedbackCount, setFeedbackCount] = useState<number>(() => 
    AccountRegistry.getFeedbackCount()
  );
  const [isRecurringOpen, setIsRecurringOpen] = useState(false);
  const [isWalletOpen, setIsWalletOpen] = useState(false);

  // Real-time Firestore task subscription for authenticated production customers
  useEffect(() => {
    if (!isOpen) return;

    if (isProductionCustomer && user?.uid) {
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
    } else {
      // Prototype session: read demo tasks from registry
      setTasks(CustomerTrackingRegistry.getAllTasks());
      setTasksLoading(false);
      setTasksError(null);
    }
  }, [isOpen, isProductionCustomer, user?.uid]);

  // Subscribe to registry changes and sync real auth profile
  useEffect(() => {
    const syncData = () => {
      const demo = AccountRegistry.getCustomerProfile();
      if (isAuthenticated && authProfile) {
        setProfile({
          ...demo,
          firstName: authProfile.fullName?.split(' ')[0] || demo.firstName,
          cityHub: (authProfile.cityHub as MalawiCity) || demo.cityHub,
          preferredArea: authProfile.preferredArea || demo.preferredArea,
          language: authProfile.language || demo.language,
        });
      } else {
        setProfile(demo);
      }
      if (!isProductionCustomer) {
        setTasks(CustomerTrackingRegistry.getAllTasks());
      }
      setFeedbackCount(AccountRegistry.getFeedbackCount());
    };

    const unsubscribeAccount = AccountRegistry.subscribe(syncData);
    window.addEventListener('storage', syncData);
    window.addEventListener('tuma_account_profile_updated', syncData);

    return () => {
      unsubscribeAccount();
      window.removeEventListener('storage', syncData);
      window.removeEventListener('tuma_account_profile_updated', syncData);
    };
  }, [isAuthenticated, authProfile, isProductionCustomer]);

  // Sync draft when opened or when authProfile changes
  useEffect(() => {
    if (isOpen) {
      const demo = AccountRegistry.getCustomerProfile();
      const current: CustomerDemoProfile = (isAuthenticated && authProfile) ? {
        ...demo,
        firstName: authProfile.fullName?.split(' ')[0] || demo.firstName,
        cityHub: (authProfile.cityHub as MalawiCity) || demo.cityHub,
        preferredArea: authProfile.preferredArea || demo.preferredArea,
        language: authProfile.language || demo.language,
      } : demo;

      setProfile(current);
      setDraftProfile(current);
      if (!isProductionCustomer) {
        setTasks(CustomerTrackingRegistry.getAllTasks());
      }
      setFeedbackCount(AccountRegistry.getFeedbackCount());
      setSaveSuccessMessage(null);
    }
  }, [isOpen, isAuthenticated, authProfile, isProductionCustomer]);

  if (!isOpen) return null;

  // Derive active vs recent requests
  const activeRequests = tasks.filter(t => t.status !== 'completed' && t.status !== 'cancelled');
  const recentRequests = tasks.filter(t => t.status === 'completed' || t.status === 'cancelled');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const trimmedName = draftProfile.firstName.trim() || 'Thandiwe';
      
      // If user is authenticated with Firebase, save directly to their Firestore users/{uid} profile
      if (isAuthenticated && user) {
        await AuthService.updateUserProfile(user.uid, {
          fullName: trimmedName,
          cityHub: draftProfile.cityHub,
          preferredArea: draftProfile.preferredArea.trim(),
          language: draftProfile.language,
        });
        await refreshProfile();
        setSaveSuccessMessage('Your profile and preferences were updated in your TUMA account.');
      } else {
        // Fallback demo registry for unauthenticated exploration
        const updated = AccountRegistry.saveCustomerProfile({
          firstName: trimmedName,
          cityHub: draftProfile.cityHub,
          preferredArea: draftProfile.preferredArea.trim() || 'Area 10',
          preferredPayment: draftProfile.preferredPayment,
          language: draftProfile.language,
        });
        setProfile(updated);
        setSaveSuccessMessage('Your preferences were saved for this prototype session only.');
      }
    } catch (err: any) {
      console.error('Failed to save profile:', err);
      setSaveSuccessMessage('Could not save profile changes. Please try again.');
    } finally {
      setIsSaving(false);
      setTimeout(() => {
        setSaveSuccessMessage(null);
      }, 4000);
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
                <span className={`font-mono text-[9px] px-1.5 py-0.5 rounded-sm ${isAuthenticated ? 'bg-emerald-100 text-emerald-800 font-bold' : 'text-slate-400'}`}>
                  {isAuthenticated ? 'FIREBASE AUTHENTICATED' : 'DEMO PREVIEW'}
                </span>
              </div>
              <h3 id="customer-workspace-title" className="text-lg sm:text-xl font-extrabold text-slate-900 font-heading">
                Welcome back, {isAuthenticated ? (authProfile?.fullName || user?.displayName || profile.firstName) : (profile.firstName || 'Thandiwe')}
              </h3>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {!isAuthenticated && onOpenAuthModal && (
              <button
                onClick={() => onOpenAuthModal('login')}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <span>Sign In to Sync</span>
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
                className="inline-flex items-center space-x-1.5 px-2.5 py-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-700 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                title="Sign out of TUMA"
              >
                <span>Sign Out</span>
              </button>
            )}
            {onSwitchToRunnerWorkspace && (
              <button
                onClick={onSwitchToRunnerWorkspace}
                className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                title="Switch to Runner Workspace preview"
              >
                <Bike className="w-3.5 h-3.5 text-slate-500" />
                <span>Runner Workspace</span>
              </button>
            )}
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
        <div className={`px-5 sm:px-6 py-2.5 border-b text-xs flex items-center justify-between ${
          isAuthenticated 
            ? 'bg-emerald-50 border-emerald-200 text-emerald-900' 
            : 'bg-amber-500/10 border-amber-500/20 text-amber-900'
        }`}>
          <div className="flex items-center space-x-2">
            {isAuthenticated ? (
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <span className="font-medium">
              {isAuthenticated ? (
                <span>Connected as <strong>{user?.email}</strong>. Profile changes sync to your Firestore user account.</span>
              ) : (
                <strong>Profile and account information shown here is simulated for the TUMA prototype. Sign in to save across devices.</strong>
              )}
            </span>
          </div>
          <span className="text-[11px] font-mono hidden md:inline shrink-0">
            {isAuthenticated ? 'Cloud Synced' : 'Session Only'}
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
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>Overview & Quick Actions</span>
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
                Use TUMA’s verified Malawian runner network across {profile.cityHub}.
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

              <button
                onClick={() => setIsWalletOpen(true)}
                className="px-3.5 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer"
              >
                <Wallet className="w-4 h-4 text-emerald-300" />
                <span>Wallet</span>
              </button>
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
                onClick={() => setActiveTab('recent_requests')}
                className="px-3.5 py-2.5 min-h-[42px] bg-emerald-800 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition-all flex items-center justify-center space-x-1 cursor-pointer"
              >
                <span>View Recent</span>
              </button>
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
              {/* Compact Profile Card */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 p-5 rounded-2xl border border-slate-200 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Demo Profile Card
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
                      <div className="text-[10px] text-slate-500 font-medium">First Name:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5">
                        {profile.firstName || 'Thandiwe'}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Fictional profile</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-medium">Selected City Hub:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5 flex items-center space-x-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{profile.cityHub}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Operational hub</div>
                    </div>

                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-[10px] text-slate-500 font-medium">Preferred Area:</div>
                      <div className="font-bold text-slate-900 text-sm mt-0.5 truncate">
                        {profile.preferredArea}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1">Primary neighbourhood</div>
                    </div>
                  </div>

                  {/* Privacy-safe demo notice */}
                  <div className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 text-[11px] text-slate-600 flex items-start space-x-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-800">Privacy Safeguard: </span>
                      Full home addresses, phone numbers, payment PINs, and sensitive credentials are never stored or displayed on this customer profile.
                    </div>
                  </div>
                </div>

                {/* Feedback Summary Card */}
                <div className="p-5 rounded-2xl border border-slate-200 bg-white space-y-3 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center space-x-1.5 text-emerald-700">
                      <MessageSquare className="w-4 h-4" />
                      <span className="text-xs font-bold uppercase tracking-wider">Demo Feedback</span>
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 font-heading">
                      {feedbackCount} {feedbackCount === 1 ? 'Submission' : 'Submissions'}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Feedback submissions recorded during tracking reviews. Feedback is saved for this prototype session only.
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Quality feedback system</span>
                    <span className="font-mono text-emerald-600 font-bold">TUMA 5★</span>
                  </div>
                </div>
              </div>

              {/* Live sync / error banner for production customer */}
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
                          .then(t => {
                            setTasks(t.map(task => toCustomerTrackingTask(task)));
                            setTasksError(null);
                          })
                          .catch(e => setTasksError(e.message))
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
                      {isProductionCustomer
                        ? 'When you request an errand using Hire a Runner, your live errand will appear here with real-time status and runner dispatch updates.'
                        : 'Submit a new errand using Hire a Runner to see simulated progress and runner dispatch in this prototype session.'}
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
                    <span>Recent Completed & Past Tasks</span>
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
            <RunnerDirectory
              isProductionCustomer={isProductionCustomer}
              onOpenAuthModal={onOpenAuthModal}
            />
          )}

          {/* Tab 2: Active Requests Full View */}
          {activeTab === 'active_requests' && (
            <div className="space-y-4">
              <div className="text-xs text-slate-500 flex items-center justify-between">
                <span>{isProductionCustomer ? 'All active errands requested on your account.' : 'All currently active errands linked to this session.'}</span>
                <span className="font-bold text-slate-700">{activeRequests.length} active</span>
              </div>

              {activeRequests.length === 0 ? (
                <div className="p-10 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 space-y-3">
                  <Clock className="w-10 h-10 text-slate-300 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">No active requests in progress</div>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {isProductionCustomer
                      ? 'When you request an errand using Hire a Runner, your live task will appear here with real-time runner updates and status progression.'
                      : 'When you request an errand using Hire a Runner, your task will appear here with simulated progress milestones and runner tracking in this prototype session.'}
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
                <span>{isProductionCustomer ? 'Past and completed errands on your account.' : 'Completed and past demo errands from this session.'}</span>
                <span className="font-bold text-slate-700">{recentRequests.length} recorded</span>
              </div>

              {recentRequests.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 text-xs text-slate-500">
                  {isProductionCustomer ? 'No completed errands yet.' : 'No completed errands yet in this session.'}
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
                          <span className="text-[11px] text-slate-400">
                            {isProductionCustomer ? 'Verified Errand' : 'Prototype demo task'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Tab: Meet Runners & Runner Directory */}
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

          {/* Tab 4: Saved Preferences & Session Profile Editing */}
          {activeTab === 'preferences' && (
            <div className="space-y-6">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                  <Info className="w-4 h-4 text-emerald-600" />
                  <span>Session-Only Customer Profile</span>
                </div>
                <p>
                  Preferences set here will be remembered across the current browser session. No passwords, national identity numbers, or real banking details are requested.
                </p>
              </div>

              {saveSuccessMessage && (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold flex items-center space-x-2 animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{saveSuccessMessage}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* First Name */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      First Name (Fictional Demo Name)
                    </label>
                    <input
                      type="text"
                      value={draftProfile.firstName}
                      onChange={(e) => setDraftProfile({ ...draftProfile, firstName: e.target.value })}
                      placeholder="e.g. Thandiwe"
                      maxLength={30}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                      required
                    />
                    <span className="text-[10px] text-slate-400">
                      Greeting only. No surnames or full legal identity.
                    </span>
                  </div>

                  {/* City Hub */}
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
                      <option value="Zomba">Zomba (University & Heritage Hub)</option>
                      <option value="Mzuzu">Mzuzu (Northern Hub)</option>
                    </select>
                    <span className="text-[10px] text-slate-400">
                      Sets default dispatch and fare estimation radius.
                    </span>
                  </div>

                  {/* Preferred Area */}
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
                      required
                    />
                    <span className="text-[10px] text-slate-400">
                      Neighbourhood or landmark only. No full street address.
                    </span>
                  </div>

                  {/* Preferred Payment Preference */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700">
                      Preferred Payment Method
                    </label>
                    <select
                      value={draftProfile.preferredPayment}
                      onChange={(e) => setDraftProfile({ ...draftProfile, preferredPayment: e.target.value as CustomerPaymentPreference })}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
                    >
                      <option value="mobile_money">Mobile money (e.g. Airtel Money, TNM Mpamba)</option>
                      <option value="cash_on_completion">Cash on completion</option>
                      <option value="payment_link">Payment link in a future version</option>
                    </select>
                    <span className="text-[10px] text-amber-700 font-semibold block">
                      Demo only — TUMA cannot accept mobile-money payments yet.
                    </span>
                  </div>

                  {/* Language Preference */}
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
                      <option value="Chichewa">Chichewa (Chichewa & English)</option>
                    </select>
                    <span className="text-[10px] text-slate-400">
                      Used for interface wording & notification preview.
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                  <div className="text-[11px] text-slate-400">
                    {profile.lastSaved ? `Last saved at ${profile.lastSaved}` : 'Default session profile'}
                  </div>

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
            <span>TUMA V0.1 — Customer Account Experience Prototype</span>
          </div>

          <div className="flex items-center space-x-3">
            {onSwitchToRunnerWorkspace && (
              <button
                onClick={onSwitchToRunnerWorkspace}
                className="text-xs font-bold text-slate-700 hover:text-emerald-700 cursor-pointer flex items-center space-x-1"
              >
                <span>Switch to Runner Workspace</span>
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
