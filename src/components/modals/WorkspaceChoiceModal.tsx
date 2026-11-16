import React from 'react';
import { 
  X, 
  User, 
  Bike, 
  ArrowRight, 
  ShieldCheck, 
  Info, 
  Sparkles,
  MapPin,
  Clock,
  Banknote,
  CheckCircle2,
  LogIn
} from 'lucide-react';
import { BRAND } from '../../data/tumaData';
import { useAuth } from '../../context/AuthContext';

interface WorkspaceChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer: () => void;
  onSelectRunner: () => void;
  onOpenHireModal?: () => void;
  onOpenApplyModal?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register') => void;
}

export function WorkspaceChoiceModal({
  isOpen,
  onClose,
  onSelectCustomer,
  onSelectRunner,
  onOpenHireModal,
  onOpenApplyModal,
  onOpenAuthModal,
}: WorkspaceChoiceModalProps) {
  const { user, profile, isAuthenticated } = useAuth();

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-choice-title"
    >
      <div className="bg-white rounded-3xl max-w-xl w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
              <Sparkles className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                My TUMA • Account Experience Preview
              </div>
              <h3 id="workspace-choice-title" className="text-lg font-extrabold text-slate-900 font-heading">
                Choose your TUMA workspace
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close choice modal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Prototype / Auth Status Notice */}
        <div className={`px-6 py-2.5 border-b text-xs flex items-center justify-between ${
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
                <span>Signed in as <strong>{user?.email}</strong> ({profile?.role || 'user'}). Workspace selections are bound to your account.</span>
              ) : (
                <span>Profile information is simulated for the prototype session. Sign in to link your real TUMA account.</span>
              )}
            </span>
          </div>
          {!isAuthenticated && onOpenAuthModal && (
            <button
              onClick={() => {
                onClose();
                onOpenAuthModal('login');
              }}
              className="text-emerald-700 font-bold hover:underline shrink-0 text-xs flex items-center space-x-1"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In</span>
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5">
          <div className="p-3.5 bg-emerald-50/80 border border-emerald-100 rounded-2xl text-xs text-emerald-900 leading-relaxed">
            <p className="font-semibold text-emerald-950">
              This is a preview of future account features. Use the existing Hire a Runner and Become a Runner flows to explore the current prototype.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Option 1: Customer Workspace */}
            <button
              onClick={() => {
                onClose();
                onSelectCustomer();
              }}
              className="group text-left p-5 rounded-2xl border-2 border-slate-200 hover:border-emerald-600 bg-white hover:bg-emerald-50/40 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col justify-between cursor-pointer space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 group-hover:bg-emerald-600 group-hover:text-white text-emerald-800 flex items-center justify-center transition-colors">
                    <User className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 group-hover:bg-emerald-100 group-hover:text-emerald-800">
                    Customer
                  </span>
                </div>

                <div>
                  <h4 className="text-base font-extrabold text-slate-900 group-hover:text-emerald-950">
                    Customer workspace
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    Explore errand requests, simulated task tracking in this prototype session, saved location preferences, and feedback history.
                  </p>
                </div>

                <div className="space-y-1.5 pt-1 text-[11px] text-slate-600">
                  <div className="flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Greeting: Thandiwe</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Lilongwe & Blantyre hubs</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <Banknote className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Mobile Money preferences</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-emerald-700 group-hover:text-emerald-800">
                <span>Enter Customer Workspace</span>
                <ArrowRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
              </div>
            </button>

            {/* Option 2: Runner Workspace */}
            <button
              onClick={() => {
                onClose();
                onSelectRunner();
              }}
              className="group text-left p-5 rounded-2xl border-2 border-slate-200 hover:border-slate-800 bg-white hover:bg-slate-50 transition-all duration-200 shadow-xs hover:shadow-md flex flex-col justify-between cursor-pointer space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="w-11 h-11 rounded-2xl bg-slate-900 group-hover:bg-emerald-600 text-emerald-400 group-hover:text-white flex items-center justify-center transition-colors">
                    <Bike className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 group-hover:bg-slate-900 group-hover:text-emerald-300">
                    Runner
                  </span>
                </div>

                <div>
                  <h4 className="text-base font-extrabold text-slate-900 group-hover:text-slate-950">
                    Runner workspace
                  </h4>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                    View runner availability status, accepted tasks, completed errands, and estimated demo earnings.
                  </p>
                </div>

                <div className="space-y-1.5 pt-1 text-[11px] text-slate-600">
                  <div className="flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Greeting: Kondwani</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Available / On break / Offline</span>
                  </div>
                  <div className="flex items-center space-x-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Estimated MWK earnings</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs font-bold text-slate-800 group-hover:text-emerald-700">
                <span>Enter Runner Workspace</span>
                <ArrowRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          </div>

          {/* Direct Actions Footer Note */}
          <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span>Looking for immediate task flows?</span>
            <div className="flex items-center space-x-2">
              {onOpenHireModal && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenHireModal();
                  }}
                  className="font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                >
                  Hire a Runner
                </button>
              )}
              {onOpenHireModal && onOpenApplyModal && <span>•</span>}
              {onOpenApplyModal && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenApplyModal();
                  }}
                  className="font-bold text-slate-700 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  Become a Runner
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
