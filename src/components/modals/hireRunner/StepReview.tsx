import React from 'react';
import {
  UserCheck,
  AlertCircle,
  Info,
  ArrowLeft,
  ArrowRight,
  Save,
  Receipt,
  ChevronUp,
  ChevronDown,
  CheckCircle2,
} from 'lucide-react';
import { formatMWK } from '../../../lib/utils';
import { EmailVerificationRequiredCard } from '../../auth/EmailVerificationRequiredCard';
import type { HireRunnerWizard } from './useHireRunnerWizard';

export interface StepReviewProps {
  wizard: HireRunnerWizard;
  onRequestCustomerSignIn?: (mode?: 'login' | 'register') => void;
  onClose: () => void;
}

export function StepReview({ wizard, onRequestCustomerSignIn, onClose }: StepReviewProps) {
  const {
    user,
    profile,
    isProductionCustomer,
    requiresEmailVerification,
    isOnline,
    isSubmitting,
    unresolvedSubmission,
    isSubmissionLocked,
    handleSubmitErrand,
    handleRetryUnresolvedSubmission,
    handleSaveDraft,
    city,
    description,
    title,
    pickupArea,
    pickupLandmark,
    pickupNote,
    dropoffArea,
    dropoffLandmark,
    dropoffNote,
    urgency,
    customerPhone,
    currentDistanceOpt,
    selectedCategoryDef,
    transparentFare,
    serviceFeeTotal,
    hasEffectiveItemBudget,
    effectiveItemBudget,
    estimatedMaxTotal,
    paymentPreference,
    setPaymentPreference,
    showPricingExplanation,
    setShowPricingExplanation,
    priceChangeNotice,
    setPriceChangeNotice,
    setStep,
  } = wizard;

  const lockedInput = unresolvedSubmission?.creationInput;
  const displayCity = lockedInput?.cityHub || city;
  const displayDescription = lockedInput?.description || description || title;
  const displayCategoryTitle = lockedInput?.categoryTitle || selectedCategoryDef.title;
  const displayPickupArea = lockedInput?.pickup.area || pickupArea;
  const displayPickupLandmark = lockedInput?.pickup.landmark || pickupLandmark;
  const displayPickupNote = lockedInput ? lockedInput.pickup.note : pickupNote;
  const displayDropoffArea = lockedInput?.destination.area || dropoffArea;
  const displayDropoffLandmark = lockedInput?.destination.landmark || dropoffLandmark;
  const displayDropoffNote = lockedInput ? lockedInput.destination.note : dropoffNote;
  const displayUrgency = lockedInput?.urgency || urgency;
  const displayPhone = lockedInput?.customerPhone || customerPhone;
  const displayPaymentPref = lockedInput?.paymentPreference || paymentPreference;

  return (
    <div className="space-y-5 animate-in fade-in">
      {/* Price changed on the server: the customer must see the new figure
          and consciously accept it before the booking is re-sent. */}
      {priceChangeNotice && (
        <div
          role="alert"
          className="p-3.5 bg-amber-50 border border-amber-300 rounded-2xl text-xs text-amber-900 space-y-1.5"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">The service fee has been updated</p>
              {priceChangeNotice.quotedFareMWK != null && priceChangeNotice.authoritativeFareMWK != null ? (
                <p className="leading-relaxed">
                  You were shown{' '}
                  <span className="font-mono font-bold line-through">
                    {formatMWK(priceChangeNotice.quotedFareMWK)}
                  </span>{' '}
                  but the current fee for this errand is{' '}
                  <span className="font-mono font-bold">{formatMWK(priceChangeNotice.authoritativeFareMWK)}</span>.
                  Nothing has been charged. Confirm the updated fee to continue.
                </p>
              ) : (
                <p className="leading-relaxed">{priceChangeNotice.message}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Context Notice */}
      {isProductionCustomer ? (
        profile?.role === 'customer' ? (
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Signed in as <strong>{profile?.fullName || user?.displayName || user?.email}</strong>
              </span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-200 text-emerald-800 rounded-full">
              Live Dispatch
            </span>
          </div>
        ) : (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Signed in as <strong>{profile?.role || 'non-customer'}</strong>. A Customer account is required to submit errands.
              </span>
            </div>
          </div>
        )
      ) : (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <Info className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Sign in or create a Customer account to submit your errand. Your details are saved automatically.</span>
          </div>
          {onRequestCustomerSignIn && (
            <button
              type="button"
              onClick={() => {
                handleSaveDraft();
                onClose();
                onRequestCustomerSignIn('login');
              }}
              className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] shrink-0 cursor-pointer"
            >
              Sign In / Register
            </button>
          )}
        </div>
      )}

      {/* Errand Summary Card */}
      <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <span className="font-bold text-slate-900 text-sm">{displayCategoryTitle}</span>
          <span className="text-[11px] font-semibold text-emerald-700">{displayCity} Hub</span>
        </div>

        <div className="space-y-1">
          <span className="text-slate-500 block text-[11px]">Errand details:</span>
          <p className="font-medium text-slate-800 leading-relaxed">{displayDescription}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div>
            <span className="text-slate-500 block text-[11px]">Pickup:</span>
            <span className="font-bold text-slate-900 block">{displayPickupArea}</span>
            <span className="text-slate-600 block text-[11px]">Landmark: {displayPickupLandmark}</span>
            {displayPickupNote && <span className="text-slate-500 italic block text-[10px]">Note: {displayPickupNote}</span>}
          </div>

          <div>
            <span className="text-slate-500 block text-[11px]">Destination:</span>
            <span className="font-bold text-slate-900 block">{displayDropoffArea}</span>
            <span className="text-slate-600 block text-[11px]">Landmark: {displayDropoffLandmark}</span>
            {displayDropoffNote && <span className="text-slate-500 italic block text-[10px]">Note: {displayDropoffNote}</span>}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 text-[11px]">
          <div>
            <span className="text-slate-500 block">Distance:</span>
            <span className="font-semibold text-slate-800">{currentDistanceOpt.label}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Urgency:</span>
            <span className="font-semibold text-slate-800 capitalize">{displayUrgency}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Contact:</span>
            <span className="font-semibold text-slate-800">{displayPhone}</span>
          </div>
        </div>
      </div>

      {/* Single Clear Pricing Card */}
      <div className="bg-emerald-950 text-white rounded-2xl p-4 sm:p-5 space-y-3.5 border border-emerald-900 shadow-sm">
        <div className="flex items-center justify-between border-b border-emerald-900 pb-2">
          <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center space-x-1.5">
            <Receipt className="w-3.5 h-3.5 text-emerald-400" />
            <span>Fare Breakdown</span>
          </div>
          <span className="text-[10px] text-emerald-400 font-mono">MWK</span>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex justify-between text-emerald-200">
            <span>Base service fee:</span>
            <span className="font-mono">{formatMWK(transparentFare.baseServiceFee)}</span>
          </div>

          <div className="flex justify-between text-emerald-200">
            <span>Travel distance estimate ({currentDistanceOpt.label}):</span>
            <span className="font-mono">+{formatMWK(transparentFare.travelDistanceFee)}</span>
          </div>

          {transparentFare.urgencyFee > 0 && (
            <div className="flex justify-between text-emerald-200">
              <span>Urgency priority ({urgency}):</span>
              <span className="font-mono">+{formatMWK(transparentFare.urgencyFee)}</span>
            </div>
          )}

          <div className="flex justify-between items-center text-white pt-2 border-t border-emerald-900 font-bold">
            <span>Estimated TUMA service fee:</span>
            <span className="text-base font-heading">{formatMWK(serviceFeeTotal)}</span>
          </div>

          {hasEffectiveItemBudget && (
            <div className="flex justify-between items-center text-emerald-200 pt-1.5 border-t border-emerald-900/60">
              <span>Approved item budget (store receipts):</span>
              <span className="font-bold text-white">{formatMWK(effectiveItemBudget)}</span>
            </div>
          )}

          <div className="pt-2.5 border-t border-emerald-900 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-white block">Total estimated spend:</span>
              <span className="text-[10px] text-emerald-400">
                {hasEffectiveItemBudget ? 'Service fee + Approved item budget' : 'Service fee only'}
              </span>
            </div>
            <span className="text-xl font-extrabold text-emerald-300 font-heading">
              {formatMWK(estimatedMaxTotal)}
            </span>
          </div>
        </div>

        {/* Expandable Explanation */}
        <div className="pt-1 border-t border-emerald-900/80">
          <button
            type="button"
            onClick={() => setShowPricingExplanation(!showPricingExplanation)}
            className="w-full py-1 flex items-center justify-between text-[11px] font-semibold text-emerald-300 hover:text-white transition-colors cursor-pointer"
          >
            <span>How this estimate works</span>
            {showPricingExplanation ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          {showPricingExplanation && (
            <div className="mt-2 p-2.5 bg-emerald-900/60 rounded-xl text-[11px] text-emerald-200 space-y-1 animate-in fade-in leading-relaxed">
              <p>
                The service fee covers your runner’s time and travel across {city}. Item purchases are separate and reimbursed based on actual merchant receipts.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Payment Preference Selector */}
      <div>
        <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
          Payment Preference
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className={`p-3 rounded-xl border text-xs flex items-center space-x-2.5 transition-all ${isSubmissionLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'} ${displayPaymentPref === 'mobile_money'
              ? 'border-emerald-600 bg-emerald-50/60 font-bold text-slate-900 ring-1 ring-emerald-600'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}>
            <input
              type="radio"
              name="paymentPref"
              value="mobile_money"
              disabled={isSubmissionLocked}
              checked={displayPaymentPref === 'mobile_money'}
              onChange={() => setPaymentPreference('mobile_money')}
              className="text-emerald-600 focus:ring-emerald-500"
            />
            <div>
              <span className="block font-bold">Mobile Money</span>
              <span className="text-[10px] text-slate-500 block">Airtel Money or TNM Mpamba</span>
            </div>
          </label>

          <label className={`p-3 rounded-xl border text-xs flex items-center space-x-2.5 transition-all ${isSubmissionLocked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'} ${displayPaymentPref === 'cash_on_completion'
              ? 'border-emerald-600 bg-emerald-50/60 font-bold text-slate-900 ring-1 ring-emerald-600'
              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}>
            <input
              type="radio"
              name="paymentPref"
              value="cash_on_completion"
              disabled={isSubmissionLocked}
              checked={displayPaymentPref === 'cash_on_completion'}
              onChange={() => setPaymentPreference('cash_on_completion')}
              className="text-emerald-600 focus:ring-emerald-500"
            />
            <div>
              <span className="block font-bold">Cash on Handover</span>
              <span className="text-[10px] text-slate-500 block">Pay upon delivery and inspection</span>
            </div>
          </label>
        </div>
      </div>

      {/* Pilot Disclosure Notice */}
      <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl text-[11px] text-emerald-900 flex items-start space-x-2">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Operational validation pilot:</strong> No TUMA service fee is collected during this test. No payment is charged today.
        </p>
      </div>

      {requiresEmailVerification && (
        <EmailVerificationRequiredCard
          compact
          title="Verify your email to submit your errand"
          description="Your errand details are saved. Verify your email address before submitting to live dispatch or paying via PayChangu."
        />
      )}

      {/* Actions */}
      <div className="pt-2 flex items-center justify-between">
        <button
          type="button"
          disabled={isSubmissionLocked}
          onClick={() => {
            // Editing details invalidates the price-change prompt: the fare
            // will be recomputed for the new input and re-quoted.
            setPriceChangeNotice?.(null);
            setStep(2);
          }}
          className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 disabled:text-slate-300 disabled:cursor-not-allowed flex items-center space-x-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Locations</span>
        </button>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            disabled={isSubmissionLocked}
            onClick={handleSaveDraft}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-slate-500" />
            <span>Save draft</span>
          </button>

          <button
            type="button"
            disabled={isSubmitting || requiresEmailVerification}
            onClick={isSubmissionLocked ? handleRetryUnresolvedSubmission : handleSubmitErrand}
            id="submit-errand-btn"
            className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 shadow-xs cursor-pointer ${isSubmitting || requiresEmailVerification
                ? 'bg-slate-400 text-white cursor-not-allowed'
                : isSubmissionLocked
                  ? 'bg-amber-700 hover:bg-amber-800 text-white'
                  : isOnline
                    ? 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white'
                    : 'bg-amber-600 hover:bg-amber-700 text-white'
              }`}
          >
            {isSubmitting ? (
              <>
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>{isSubmissionLocked ? 'Retrying...' : 'Submitting...'}</span>
              </>
            ) : (
              <>
                <span>{isSubmissionLocked ? 'Retry Original Submission' : 'Confirm & Request Runner'}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
