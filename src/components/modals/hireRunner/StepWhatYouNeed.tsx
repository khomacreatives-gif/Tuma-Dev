import React from 'react';
import {
  AlertCircle,
  Check,
  ArrowRight,
  Save,
  ShoppingBag,
  Package,
  HeartPulse,
  FileText,
  Clock,
  UserCheck,
  Sparkles,
} from 'lucide-react';
import { SERVICE_CATEGORIES } from '../../../data/tumaData';
import { PilotRegistry } from '../../../data/demoPilotRegistry';
import { formatMWK, MINIMUM_SERVICE_FEE_MWK } from '../../../lib/utils';
import type { HireRunnerWizard } from './useHireRunnerWizard';

export interface StepWhatYouNeedProps {
  wizard: HireRunnerWizard;
}

export function StepWhatYouNeed({ wizard }: StepWhatYouNeedProps) {
  const {
    pilotStatusMeta,
    pilotSettings,
    unavailableBannerMessage,
    category,
    setCategory,
    setValidationError,
    title,
    setTitle,
    description,
    setDescription,
    itemBudgetAmount,
    setItemBudgetAmount,
    itemBudgetNote,
    setItemBudgetNote,
    noPurchaseNeeded,
    setNoPurchaseNeeded,
    requiresRunnerToPay,
    setRequiresRunnerToPay,
    handleSaveDraft,
    handleProceedToLocations,
  } = wizard;

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'ShoppingBag': return <ShoppingBag className="w-5 h-5 text-emerald-600" />;
      case 'Package': return <Package className="w-5 h-5 text-emerald-600" />;
      case 'HeartPulse': return <HeartPulse className="w-5 h-5 text-emerald-600" />;
      case 'FileText': return <FileText className="w-5 h-5 text-emerald-600" />;
      case 'Clock': return <Clock className="w-5 h-5 text-emerald-600" />;
      case 'UserCheck': return <UserCheck className="w-5 h-5 text-emerald-600" />;
      default: return <Sparkles className="w-5 h-5 text-emerald-600" />;
    }
  };

  return (
    <div className="space-y-5 animate-in fade-in">
      {(pilotStatusMeta.state !== 'loaded' ||
        pilotSettings.status !== 'open' ||
        pilotSettings.capacity === 'paused' ||
        pilotSettings.serviceHours.includes('closed') ||
        pilotSettings.serviceHours.length === 0) && (
          <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-start space-x-2.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold block">Ordering Temporarily Unavailable</strong>
              <span>{unavailableBannerMessage}</span>
            </div>
          </div>
        )}

      <div>
        <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
          1. Choose an Errand Category
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {SERVICE_CATEGORIES.map((cat) => {
            const isSelected = category === cat.id;
            const isCategoryAllowed = pilotSettings.availableCategoryIds.includes(cat.id);

            return (
              <button
                type="button"
                key={cat.id}
                onClick={() => {
                  setCategory(cat.id);
                  if (!isCategoryAllowed) {
                    setValidationError(
                      `Notice: The "${cat.title}" category is currently paused in this operating configuration.`
                    );
                  } else {
                    setValidationError('');
                  }
                }}
                className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start space-x-3 ${isSelected
                    ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20 text-slate-900 shadow-2xs'
                    : isCategoryAllowed
                      ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      : 'border-slate-200 bg-slate-50/60 text-slate-400 hover:border-slate-300'
                  }`}
              >
                <div className={`p-2 rounded-xl shrink-0 ${isSelected ? 'bg-emerald-200/60' : 'bg-slate-100'}`}>
                  {getCategoryIcon(cat.iconName)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900 truncate">{cat.title}</span>
                    {isSelected && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{cat.shortDesc}</p>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-extrabold text-emerald-700">
                      Starts from {formatMWK(MINIMUM_SERVICE_FEE_MWK)}
                    </span>
                    {isCategoryAllowed ? (
                      <span className="text-[10px] text-emerald-800 font-semibold">
                        Available
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-700 font-semibold">
                        Paused
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Task Description Field */}
      <div>
        <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5">
          2. Describe what you need done *
        </label>
        <textarea
          rows={3}
          required
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            if (!title) setTitle(e.target.value.slice(0, 50));
          }}
          placeholder="Tell us what you need the runner to do (e.g. Pick up medication from City Pharmacy or Collect sealed documents from Area 10)..."
          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white transition-all leading-relaxed"
        />
      </div>

      {/* Context-Aware Purchase / Budget Handling */}
      {category === 'grocery_market' ? (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
          <div className="font-bold flex items-center space-x-1.5">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Prepaid Grocery Pickup Notice</span>
          </div>
          <p className="text-[11px] text-amber-800 leading-relaxed">
            Please arrange and pay for items directly with the store before requesting collection. The runner collects your prepaid order and does not carry purchase cash in this pilot.
          </p>
        </div>
      ) : wizard.purchaseCategory ? (
        <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Item Purchase Allowance
            </span>
            <label className="inline-flex items-center space-x-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={noPurchaseNeeded}
                onChange={(e) => setNoPurchaseNeeded(e.target.checked)}
                className="rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
              />
              <span>No purchase required</span>
            </label>
          </div>

          {!noPurchaseNeeded && (
            <div className="space-y-3 pt-1 animate-in fade-in">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Maximum item budget runner may spend (MWK) *
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                    MWK
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={itemBudgetAmount}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, '');
                      setItemBudgetAmount(val);
                    }}
                    placeholder="e.g. 15000"
                    className="w-full pl-14 pr-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                  />
                </div>
              </div>

              {/* Quick Chips */}
              <div className="flex flex-wrap gap-1.5">
                {['5000', '10000', '15000', '25000', '50000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setItemBudgetAmount(amt)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${itemBudgetAmount === amt
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                      }`}
                  >
                    {formatMWK(parseInt(amt))}
                  </button>
                ))}
              </div>

              <div>
                <input
                  type="text"
                  value={itemBudgetNote}
                  onChange={(e) => setItemBudgetNote(e.target.value)}
                  placeholder="Optional shopping note (e.g. brand preference, acceptable substitutes)..."
                  className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:border-emerald-600"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Non-purchase category */
        <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
          <label className="flex items-center space-x-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={requiresRunnerToPay}
              onChange={(e) => setRequiresRunnerToPay(e.target.checked)}
              className="rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
            />
            <span>Does this errand require paying counter fees or stamps?</span>
          </label>

          {requiresRunnerToPay && (
            <div className="mt-3 space-y-2 pt-2 border-t border-slate-200 animate-in fade-in">
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                  MWK
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={itemBudgetAmount}
                  onChange={(e) => {
                    const val = e.target.value.replace(/[^0-9]/g, '');
                    setItemBudgetAmount(val);
                  }}
                  placeholder="e.g. 5000"
                  className="w-full pl-14 pr-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Actions */}
      <div className="pt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={handleSaveDraft}
          className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5 text-slate-500" />
          <span>Save draft</span>
        </button>

        <button
          type="button"
          onClick={handleProceedToLocations}
          className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-xs"
        >
          <span>Continue to Locations</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
