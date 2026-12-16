import React from 'react';
import {
  X,
  Sparkles,
  Check,
  AlertCircle,
  Save,
  Trash2,
} from 'lucide-react';
import type {
  TaskCategory,
  Task,
} from '../../types';
import { useHireRunnerWizard } from './hireRunner/useHireRunnerWizard';
import { StepWhatYouNeed } from './hireRunner/StepWhatYouNeed';
import { StepLocations } from './hireRunner/StepLocations';
import { StepReview } from './hireRunner/StepReview';
import { StepConfirmation } from './hireRunner/StepConfirmation';

interface HireRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: TaskCategory;
  onTaskCreated?: (task: Task) => void;
  onOpenTracking?: (reference: string, pin: string) => void;
  onRequestCustomerSignIn?: (mode?: 'login' | 'register') => void;
}

export function HireRunnerModal({
  isOpen,
  onClose,
  initialCategory = 'grocery_market',
  onTaskCreated,
  onOpenTracking,
  onRequestCustomerSignIn,
}: HireRunnerModalProps) {
  const wizard = useHireRunnerWizard({
    isOpen,
    onClose,
    initialCategory,
    onTaskCreated,
    onOpenTracking,
    onRequestCustomerSignIn,
  });

  const {
    step,
    setStep,
    savedDraft,
    draftMessage,
    setDraftMessage,
    unresolvedSubmission,
    isSubmissionLocked,
    isSubmitting,
    validationError,
    handleResetAndClose,
    handleLoadDraft,
    handleDiscardDraft,
    handleRetryUnresolvedSubmission,
  } = wizard;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">

        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 shrink-0">
          <div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>TUMA Errand Request</span>
            </div>
            <h3 className="text-base sm:text-xl font-bold text-slate-900 font-heading">
              {step === 1 && "What do you need?"}
              {step === 2 && "Where should we go?"}
              {step === 3 && "Review & Confirm"}
              {step === 4 && "Errand Submitted Successfully"}
            </h3>
          </div>
          <button
            onClick={handleResetAndClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean 3-Step Progress Indicator */}
        {step < 4 && (
          <div className="px-4 sm:px-6 py-2.5 bg-slate-100/70 border-b border-slate-200 shrink-0">
            {/* Desktop step labels */}
            <div className="hidden sm:flex items-center justify-between text-xs font-semibold">
              <span className={step === 1 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                1. What you need
              </span>
              <span className="text-slate-300">/</span>
              <span className={step === 2 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                2. Locations & Details
              </span>
              <span className="text-slate-300">/</span>
              <span className={step === 3 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                3. Review & Confirm
              </span>
            </div>

            {/* Mobile step labels & progress bars */}
            <div className="sm:hidden flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700">
                Step {step} of 3: {step === 1 ? 'What you need' : step === 2 ? 'Locations' : 'Review'}
              </span>
              <div className="flex space-x-1.5" aria-hidden="true">
                {[1, 2, 3].map((s) => (
                  <span
                    key={s}
                    className={`h-1.5 rounded-full transition-all ${s === step
                        ? 'w-6 bg-emerald-600'
                        : s < step
                          ? 'w-3 bg-emerald-300'
                          : 'w-3 bg-slate-300'
                      }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">

          {/* Unresolved Submission Lock Banner (DEF-01) */}
          {unresolvedSubmission && step < 4 && (
            <div
              role="alert"
              className="p-4 bg-amber-50 border border-amber-300 text-amber-950 rounded-2xl text-xs space-y-3 animate-in fade-in"
            >
              <div className="flex items-start space-x-2.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-amber-950">Unresolved Errand Submission</p>
                  <p className="leading-relaxed text-amber-900">
                    Your previous request may already have been received. Retry the original submission before making changes or starting another request. This helps prevent duplicate errands.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleRetryUnresolvedSubmission}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 disabled:bg-slate-400 text-white font-bold text-xs transition-all cursor-pointer"
                >
                  {isSubmitting ? 'Retrying Original Submission...' : 'Retry Original Submission'}
                </button>
              </div>
            </div>
          )}

          {/* Draft Notification Banner */}
          {savedDraft && !isSubmissionLocked && step < 4 && (
            <div className="p-3 bg-slate-900 text-white rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-slate-800 shadow-xs animate-in fade-in">
              <div className="flex items-center space-x-2">
                <Save className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-slate-200">
                  Draft saved for <strong>"{savedDraft.title || savedDraft.category}"</strong>
                </span>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadDraft}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
                >
                  Load draft
                </button>
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Discard</span>
                </button>
              </div>
            </div>
          )}

          {draftMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-2xl text-xs flex items-center justify-between animate-in fade-in">
              <div className="flex items-center space-x-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{draftMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setDraftMessage(null)}
                className="text-emerald-700 hover:text-emerald-900 text-xs font-bold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Validation Alert */}
          {validationError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-2xl font-medium flex items-start space-x-2.5 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{validationError}</div>
            </div>
          )}

          {/* STEP 1: WHAT DO YOU NEED? */}
          {step === 1 && <StepWhatYouNeed wizard={wizard} />}

          {/* STEP 2: WHERE SHOULD WE GO? */}
          {step === 2 && <StepLocations wizard={wizard} />}

          {/* STEP 3: REVIEW & CONFIRM */}
          {step === 3 && (
            <StepReview wizard={wizard} onRequestCustomerSignIn={onRequestCustomerSignIn} onClose={onClose} />
          )}

          {/* STEP 4: SUCCESS CONFIRMATION & 4-DIGIT PIN DISPLAY */}
          {step === 4 && (wizard.createdCanonicalTask || wizard.createdTask) && <StepConfirmation wizard={wizard} />}

        </div>
      </div>
    </div>
  );
}
