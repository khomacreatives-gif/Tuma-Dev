import React, { useState } from 'react';
import { X, Sparkles, CheckCircle2, Zap, CreditCard, AlertCircle } from 'lucide-react';
import { PaymentService } from '../../services/payment.service';
import { useAuth } from '../../context/AuthContext';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface RunnerPromoteModalProps {
  isOpen: boolean;
  onClose: () => void;
  runnerName: string;
  runnerEmail?: string;
  runnerPhone?: string;
}

export function RunnerPromoteModal({
  isOpen,
  onClose,
  runnerName,
  runnerEmail,
}: RunnerPromoteModalProps) {
  const { isAuthenticated, isPrototypeSession, emailVerified } = useAuth();
  const [selectedPlan, setSelectedPlan] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  if (!isOpen) return null;

  const canStartCheckout = isAuthenticated && !isPrototypeSession && emailVerified;

  const planPricing = {
    daily: { label: '1 Day Boost', amountMWK: 1500, savings: null },
    weekly: { label: '7 Days Weekly', amountMWK: 7500, savings: 'Save 28%' },
    monthly: { label: '30 Days Monthly Pro', amountMWK: 25000, savings: 'Save 44% (Best Value)' },
  };

  const currentPlan = planPricing[selectedPlan];

  const handleStartPayChanguPromotion = async () => {
    if (!canStartCheckout) {
      setErrorMessage('Please verify your runner account email address before purchasing a promotion via PayChangu.');
      return;
    }

    setIsProcessing(true);
    setErrorMessage('');

    try {
      await PaymentService.startRunnerPromotionCheckout({
        planKey: selectedPlan,
        runnerName,
        runnerEmail,
      });

      onClose();
    } catch (error: unknown) {
      console.error('[RunnerPromoteModal] Promotion checkout error:', error);
      setErrorMessage(error instanceof Error ? error.message : 'Could not start PayChangu checkout.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="runner-promote-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 via-emerald-800 to-slate-900 text-white p-6 relative">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-5 right-5 p-2 rounded-full hover:bg-white/10 text-white transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold mb-3">
            <Sparkles className="h-3.5 w-3.5" />
            <span>TUMA PROMOTE</span>
          </div>

          <h3 id="runner-promote-modal-title" className="text-xl font-black text-white tracking-tight">
            Promote Your Runner Profile
          </h3>
          <p className="mt-1 text-xs text-emerald-200 font-medium leading-relaxed">
            Get more errand requests in Lilongwe, Blantyre, Zomba, & Mzuzu with SPONSORED placement.
          </p>
        </div>

        {/* Modal Content */}
        <div className="p-6 space-y-5">
          {/* Features list */}
          <div className="space-y-2 rounded-2xl bg-emerald-50/60 p-4 border border-emerald-100 text-xs text-slate-700">
            <div className="flex items-center gap-2 font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>SPONSORED badge on your TUMA Runner Directory profile</span>
            </div>
            <div className="flex items-center gap-2 font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Featured placement in Customer Runner Search &amp; Directory</span>
            </div>
            <div className="flex items-center gap-2 font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Priority visibility for local errands in your verified city hub</span>
            </div>
          </div>

          {/* Select Plan */}
          <div className="space-y-2">
            <label className="block text-xs font-extrabold text-slate-900">
              Select Promotion Duration
            </label>
            <div className="space-y-2">
              {(['daily', 'weekly', 'monthly'] as const).map((planKey) => {
                const plan = planPricing[planKey];
                const isSelected = selectedPlan === planKey;
                return (
                  <button
                    key={planKey}
                    type="button"
                    onClick={() => setSelectedPlan(planKey)}
                    className={`w-full flex items-center justify-between p-4 rounded-2xl border text-left cursor-pointer transition-all ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-600/20'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-black text-slate-900">{plan.label}</span>
                        {plan.savings && (
                          <span className="bg-emerald-600 text-white font-black text-[10px] px-2 py-0.5 rounded-full uppercase">
                            {plan.savings}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-medium mt-0.5">
                        MWK {plan.amountMWK.toLocaleString()} total
                      </div>
                    </div>

                    <div className={`h-5 w-5 rounded-full border flex items-center justify-center ${
                      isSelected ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300'
                    }`}>
                      {isSelected && <Zap className="h-3 w-3 fill-white" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div role="alert" className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errorMessage}
            </div>
          )}

          {!canStartCheckout && (
            <EmailVerificationRequiredCard
              compact
              title="Verify your email to purchase promotion"
              description="Runners must confirm their email address before initiating PayChangu promotion payments."
              onSignOut={onClose}
            />
          )}

          {/* Checkout CTA */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleStartPayChanguPromotion}
              disabled={isProcessing || !canStartCheckout}
              className="w-full min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 disabled:opacity-50 text-white font-black text-sm py-3.5 px-4 shadow-md flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
            >
              <CreditCard className="h-5 w-5 text-white" />
              <span>
                {isProcessing
                  ? 'Connecting to PayChangu…'
                  : `Pay MWK ${currentPlan.amountMWK.toLocaleString()} with PayChangu`}
              </span>
            </button>
            <p className="text-[10px] text-center text-slate-400 mt-2 font-medium">
              Instant activation upon verified PayChangu payment confirmation.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
