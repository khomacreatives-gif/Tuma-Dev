import React from 'react';
import {
  CheckCircle2,
  KeyRound,
  Copy,
  Check,
  Search,
  Wallet,
} from 'lucide-react';
import { formatMWK } from '../../../lib/utils';
import type { CustomerPaymentPreference } from '../../../types';
import type { HireRunnerWizard } from './useHireRunnerWizard';

export interface StepConfirmationProps {
  wizard: HireRunnerWizard;
}

function getPaymentPreferenceLabel(pref: CustomerPaymentPreference): string {
  switch (pref) {
    case 'mobile_money': return 'Mobile Money (Airtel Money / TNM Mpamba)';
    case 'cash_on_completion': return 'Cash on Handover';
    case 'payment_link': return 'Mobile Payment Link';
  }
}

export function StepConfirmation({ wizard }: StepConfirmationProps) {
  const {
    city,
    selectedCategoryDef,
    isProductionTask,
    createdTask,
    createdCanonicalTask,
    createdDisplayPin,
    isOpeningCheckout,
    isCheckoutOpen,
    paymentNotice,
    paymentPreference,
    copiedCode,
    serviceFeeTotal,
    hasEffectiveItemBudget,
    effectiveItemBudget,
    handleTrackCurrentTask,
    handleStartPayChanguCheckout,
    handleCopyCodeAndPin,
    handleResetAndClose,
  } = wizard;

  return (
    <div className="text-center py-4 space-y-4 animate-in fade-in">
      <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-xs">
        <CheckCircle2 className="w-8 h-8" />
      </div>

      <div className="space-y-1">
        <h4 className="text-lg sm:text-xl font-bold text-slate-900 font-heading">
          {isProductionTask ? 'Your errand has been created in Firestore!' : 'Your errand has been submitted!'}
        </h4>
        <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
          {isProductionTask
            ? `Errand ${createdCanonicalTask?.referenceCode} is now in the live ${city} dispatch queue.`
            : `Your errand request was logged in the TUMA ${city} network.`}
        </p>
      </div>

      {/* Reference & Security PIN Box */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 max-w-sm mx-auto space-y-2.5 text-center border border-slate-800 shadow-md">
        <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center justify-center space-x-1">
          <KeyRound className="w-3.5 h-3.5" />
          <span>Task Reference & Handover PIN</span>
        </div>
        <div className="text-2xl font-extrabold font-mono tracking-widest text-emerald-300">
          {createdCanonicalTask?.referenceCode || ''}
        </div>

        <div className="text-xs text-slate-300 pt-2 border-t border-slate-800 flex items-center justify-center space-x-2">
          <span>Handover Security PIN:</span>
          {createdDisplayPin ? (
            <strong className="font-mono text-emerald-400 text-sm">{createdDisplayPin}</strong>
          ) : (
            <span className="text-amber-300 text-[11px] font-medium">
              Check &ldquo;Track this task&rdquo; for your 4-digit handover PIN
            </span>
          )}
        </div>

        {createdDisplayPin && (
          <div className="pt-1">
            <button
              type="button"
              onClick={handleCopyCodeAndPin}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-all cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400 font-bold">Copied Reference & PIN!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                  <span>Copy Reference & PIN</span>
                </>
              )}
            </button>
          </div>
        )}

        <p className="text-[10px] text-slate-400 leading-normal">
          Never share your 4-digit PIN until your runner delivers your errand in person.
        </p>
      </div>

      {/* Plan Summary */}
      <div className="bg-slate-50 rounded-2xl p-3.5 text-left max-w-sm mx-auto border border-slate-200 text-xs space-y-1.5">
        <div className="flex justify-between text-slate-600">
          <span>Category:</span>
          <span className="font-bold text-slate-900">{selectedCategoryDef.title}</span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Estimated service fee:</span>
          <span className="font-bold text-slate-900">
            {formatMWK(createdCanonicalTask?.estimatedFareMWK ?? serviceFeeTotal)}
          </span>
        </div>
        {hasEffectiveItemBudget && (
          <div className="flex justify-between text-slate-600">
            <span>Approved item budget:</span>
            <span className="font-bold text-slate-900">{formatMWK(effectiveItemBudget)}</span>
          </div>
        )}
        <div className="flex justify-between text-slate-600 pt-1 border-t border-slate-200">
          <span>Payment preference:</span>
          <span className="font-bold text-slate-900">{getPaymentPreferenceLabel(paymentPreference)}</span>
        </div>
      </div>

      {isProductionTask && createdCanonicalTask && (
        <div className="max-w-md mx-auto rounded-2xl border border-sky-200 bg-sky-50 p-4 text-left space-y-3">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-bold text-slate-700">Payment status</span>
            <span className="rounded-full bg-white px-2.5 py-1 font-bold capitalize text-slate-800">
              {(createdCanonicalTask.paymentStatus || 'pending').replace(/_/g, ' ')}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-600">
            PayChangu collects the service fee only ({formatMWK(createdCanonicalTask.estimatedFareMWK)}). Any item budget remains separate. Payment is confirmed only by TUMA's server.
          </p>
          {paymentPreference === 'cash_on_completion' ? (
            <p className="text-[11px] font-medium text-slate-600">
              Cash on completion is selected, so PayChangu checkout is not started for this task.
            </p>
          ) : (
            <button
              type="button"
              onClick={handleStartPayChanguCheckout}
              disabled={isOpeningCheckout || isCheckoutOpen || createdCanonicalTask.paymentStatus === 'verified'}
              className="w-full rounded-xl bg-sky-700 px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-400 flex items-center justify-center gap-2"
            >
              {isOpeningCheckout ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Opening secure checkout...</span>
                </>
              ) : isCheckoutOpen ? (
                <span>Secure checkout already open</span>
              ) : (
                <>
                  <Wallet className="w-4 h-4" />
                  <span>Pay service fee with PayChangu</span>
                </>
              )}
            </button>
          )}
          <p role="status" aria-live="polite" className="text-[11px] leading-relaxed text-slate-600">
            {paymentNotice || 'Awaiting server confirmation. A successful popup message alone does not confirm payment.'}
          </p>
        </div>
      )}

      {/* Action Buttons */}
      <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
        <button
          type="button"
          id="track-this-task-btn"
          onClick={handleTrackCurrentTask}
          className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-2 cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>Track this task</span>
        </button>

        <button
          type="button"
          onClick={handleResetAndClose}
          className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
        >
          Back to Home
        </button>
      </div>
    </div>
  );
}

// CreatedTask is referenced in the hook for legacy prototype flows; keep it unused-but-typed
