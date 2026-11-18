/**
 * TUMA Restricted Access Security Modal
 * Directs unauthorized visitors attempting to access Operations Consoles or Runner Workspaces to sign in or use /login_admin.
 */

import React from 'react';
import { X, ShieldAlert, Lock, ArrowRight, UserCheck } from 'lucide-react';

interface RestrictedAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetPortal: 'admin' | 'runner';
  onOpenAuthModal?: (mode: 'login', role: 'customer' | 'runner') => void;
}

export function RestrictedAccessModal({
  isOpen,
  onClose,
  targetPortal,
  onOpenAuthModal,
}: RestrictedAccessModalProps) {
  if (!isOpen) return null;

  const isAdmin = targetPortal === 'admin';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="restricted-access-title"
    >
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 text-slate-900">
        {/* Header */}
        <div className={`p-6 text-white ${isAdmin ? 'bg-slate-900' : 'bg-emerald-900'} relative`}>
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-full hover:bg-white/10 text-white transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="inline-flex h-12 w-12 rounded-2xl bg-white/10 items-center justify-center mb-3">
            <Lock className="h-6 w-6 text-white" />
          </div>

          <h3 id="restricted-access-title" className="text-xl font-black font-heading tracking-tight">
            {isAdmin ? 'Operations Console Locked' : 'Runner Workspace Restricted'}
          </h3>
          <p className="mt-1 text-xs text-slate-300">
            {isAdmin
              ? 'Authorized administrative credentials are required to access the TUMA Operations Command Center.'
              : 'You must be signed in with an approved TUMA Runner account to access the Runner Workspace.'}
          </p>
        </div>

        {/* Content */}
        <div className="p-6 space-y-5">
          <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3 text-xs text-amber-900">
            <ShieldAlert className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block mb-0.5">Security Access Control</span>
              {isAdmin
                ? 'Public users cannot view operations dashboards. Please sign in via the secure admin login portal at /login_admin.'
                : 'Please sign in or apply to become a runner before accessing runner management tools.'}
            </div>
          </div>

          <div className="space-y-2.5 pt-2">
            {isAdmin ? (
              <a
                href="/login_admin"
                className="w-full min-h-[48px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs py-3.5 px-4 shadow-md flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>Go to Secure Admin Login (/login_admin)</span>
                <ArrowRight className="h-4 w-4" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (onOpenAuthModal) onOpenAuthModal('login', 'runner');
                }}
                className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs py-3.5 px-4 shadow-md flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <UserCheck className="h-4 w-4" />
                <span>Sign In as a Runner</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs py-3 px-4 cursor-pointer transition-colors"
            >
              Cancel & Return Home
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
