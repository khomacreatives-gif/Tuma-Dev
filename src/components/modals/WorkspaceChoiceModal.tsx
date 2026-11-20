import React from 'react';
import {
  X,
  User,
  Bike,
  ArrowRight,
  ShieldCheck,
  Lock,
  LogIn,
  LogOut,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import { isApprovedActiveRunner } from '../../lib/workspaceAccess';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface WorkspaceChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectCustomer: () => void;
  onSelectRunner: () => void;
  onOpenAdminPortal?: () => void;
  onOpenHireModal?: () => void;
  onOpenApplyModal?: () => void;
  onOpenAuthModal?: (mode?: 'login' | 'register', role?: 'customer' | 'runner') => void;
}

export function WorkspaceChoiceModal({
  isOpen,
  onClose,
  onSelectCustomer,
  onSelectRunner,
  onOpenAdminPortal,
  onOpenHireModal,
  onOpenApplyModal,
  onOpenAuthModal,
}: WorkspaceChoiceModalProps) {
  const { user, profile, isAuthenticated, isPrototypeSession, emailVerified, signOut } = useAuth();

  if (!isOpen) return null;

  const isRealAccount = isAuthenticated && !isPrototypeSession && Boolean(profile);
  const isAdmin = isRealAccount && isActiveOpsAdminProfile(profile);
  const requiresEmailVerification = isRealAccount && !isAdmin && !emailVerified;
  const isCustomer = isRealAccount && emailVerified && profile?.role === 'customer';
  const isRunner = isRealAccount && emailVerified && profile?.role === 'runner';
  const runnerApproved = isRunner && isApprovedActiveRunner(profile);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="workspace-choice-title"
    >
      <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
                My TUMA Account
              </div>
              <h3 id="workspace-choice-title" className="text-lg font-extrabold text-slate-900 font-heading">
                {!isRealAccount
                  ? 'Sign In Required'
                  : requiresEmailVerification
                  ? 'Verify Your Email Address'
                  : 'Your Dedicated TUMA Workspace'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close workspace dialog"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {!isRealAccount ? (
            <div className="space-y-4 text-center py-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-slate-900">
                  Access your Customer or Runner account
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  Workspaces are separated by account role. Sign in to view your tasks, errands, or runner application progress.
                </p>
              </div>
              {onOpenAuthModal && (
                <div className="flex flex-col sm:flex-row gap-2.5 justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthModal('login', 'customer');
                    }}
                    className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center space-x-2 cursor-pointer shadow-xs"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sign In</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuthModal('register', 'customer');
                    }}
                    className="px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Create Customer Account
                  </button>
                </div>
              )}
            </div>
          ) : requiresEmailVerification ? (
            <EmailVerificationRequiredCard
              title="Verify your email to unlock your TUMA workspace"
              description="Customers and runners must verify their email address before accessing workspaces, submitting errands or runner applications, or making payments."
              onSignOut={onClose}
            />
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold">{profile?.fullName || user?.displayName || 'TUMA User'}</div>
                  <div className="text-[11px] text-emerald-800">{profile?.email || user?.email}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white text-emerald-800 font-bold text-[10px] uppercase border border-emerald-200">
                  {profile?.role?.replace(/_/g, ' ')}
                </span>
              </div>

              {isCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectCustomer();
                  }}
                  className="w-full text-left p-5 rounded-2xl border-2 border-emerald-600 bg-emerald-50/40 hover:bg-emerald-50 transition-all flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-start space-x-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-base font-extrabold text-slate-900">Customer Workspace</h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Manage your errand requests, track active deliveries, and browse verified TUMA runners.
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-emerald-700 shrink-0" />
                </button>
              )}

              {isRunner && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectRunner();
                  }}
                  className="w-full text-left p-5 rounded-2xl border-2 border-slate-900 bg-slate-50 hover:bg-slate-100 transition-all flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-start space-x-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-slate-900 text-emerald-400 flex items-center justify-center shrink-0">
                      <Bike className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <h4 className="text-base font-extrabold text-slate-900">Runner Workspace</h4>
                        {runnerApproved && (
                          <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Approved</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {runnerApproved
                          ? 'View assigned tasks, manage availability preferences, and track MWK earnings.'
                          : 'Track your application & Didit identity verification progress.'}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="w-5 h-5 text-slate-800 shrink-0" />
                </button>
              )}

              {isAdmin && onOpenAdminPortal && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAdminPortal();
                  }}
                  className="w-full text-left p-5 rounded-2xl border-2 border-slate-900 bg-slate-900 text-white hover:bg-slate-800 transition-all flex items-center justify-between cursor-pointer"
                >
                  <div>
                    <h4 className="text-base font-extrabold">Operations &amp; Admin Console</h4>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Open TUMA Operations, runner approvals, and online provider review tools.
                    </p>
                  </div>
                  <ArrowRight className="w-5 h-5 text-emerald-400 shrink-0" />
                </button>
              )}

              <div className="pt-2 flex items-center justify-between border-t border-slate-100 text-xs">
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    onClose();
                  }}
                  className="text-rose-700 hover:underline font-bold flex items-center space-x-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
                <div className="flex items-center space-x-3">
                  {isCustomer && onOpenHireModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenHireModal();
                      }}
                      className="font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      New Errand Request
                    </button>
                  )}
                  {isRunner && !runnerApproved && onOpenApplyModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenApplyModal();
                      }}
                      className="font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Open Runner Application
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
