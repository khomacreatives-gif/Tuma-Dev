import React from 'react';
import { X, ShieldCheck } from 'lucide-react';
import { SharedAuthPanel } from '../auth/SharedAuthPanel';
import type { UserProfile } from '../../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  defaultRole?: 'customer' | 'runner';
  onSuccess?: (profile?: UserProfile) => void;
}

export function AuthModal({
  isOpen,
  onClose,
  initialMode = 'login',
  defaultRole = 'customer',
  onSuccess,
}: AuthModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
          <div>
            <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">
              TUMA Security &amp; Access
            </div>
            <h3 className="text-lg font-extrabold text-slate-900 font-heading">
              {initialMode === 'register' ? 'Create Your TUMA Account' : 'Sign in to TUMA'}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          <SharedAuthPanel
            initialMode={initialMode}
            defaultRole={defaultRole}
            allowRegistration={true}
            onSuccess={(profile) => {
              if (onSuccess) onSuccess(profile);
              onClose();
            }}
          />
        </div>

        <div className="px-6 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center space-x-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Secure Firebase Authentication</span>
          </div>
          <span className="font-mono text-[10px] text-slate-400">TUMA Account Access</span>
        </div>
      </div>
    </div>
  );
}
