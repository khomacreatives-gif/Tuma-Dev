import React, { useState } from 'react';
import { 
  X, 
  Calculator, 
  MapPin, 
  Banknote, 
  ArrowRight, 
  Sparkles,
  Info,
  Clock
} from 'lucide-react';
import { MINIMUM_SERVICE_FEE_MWK } from '../../services/pricing.service';
import { SERVICE_CATEGORIES, MALAWI_CITIES } from '../../data/tumaData';
import { TaskCategory, TaskUrgency, MalawiCity } from '../../types';
import { formatMWK } from '../../lib/utils';
import { PricingEngine } from '../../services/pricing.service';

interface EstimateCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProceedToHire: (category: TaskCategory, urgency: TaskUrgency) => void;
}

export function EstimateCalculatorModal({
  isOpen,
  onClose,
  onProceedToHire,
}: EstimateCalculatorModalProps) {
  const [category, setCategory] = useState<TaskCategory>('grocery_market');
  const [city, setCity] = useState<MalawiCity>('Lilongwe');
  const [distanceKm, setDistanceKm] = useState<number>(5);
  const [urgency, setUrgency] = useState<TaskUrgency>('standard');
  const [itemBudget, setItemBudget] = useState<number>(0);
  const [isPeakHour, setIsPeakHour] = useState(false);

  const pricing = PricingEngine.calculatePricing({
    baseFareMWK: MINIMUM_SERVICE_FEE_MWK,
    distanceKm,
    urgency,
    itemBudgetEstimateMWK: itemBudget,
    isPeakHour,
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              <Calculator className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Transparent Rates (MWK)</span>
            </div>
            <h3 className="text-base sm:text-xl font-bold text-slate-900 font-heading">
              Malawi Errand Fare Estimator
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close estimator modal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Category & City */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Errand Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600"
              >
                {SERVICE_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                City in Malawi
              </label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value as MalawiCity)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600"
              >
                {MALAWI_CITIES.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Distance Slider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-bold text-slate-700 uppercase tracking-wider">
                Estimated Travel Distance
              </label>
              <span className="font-extrabold text-emerald-700 font-mono text-sm">
                {distanceKm} km
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={30}
              step={1}
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-emerald-600"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>1 km (Local)</span>
              <span>15 km</span>
              <span>30 km (Cross-city)</span>
            </div>
          </div>

          {/* Urgency Selector */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              Urgency Tier
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setUrgency('standard')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[44px] ${
                  urgency === 'standard'
                    ? 'border-emerald-600 bg-emerald-50 text-slate-900 font-bold ring-1 ring-emerald-600'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="block font-bold">Standard (1-2 Hrs)</span>
                <span className="text-[10px] text-slate-500 font-normal">Regular speed (1.0x)</span>
              </button>

              <button
                type="button"
                onClick={() => setUrgency('express')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer min-h-[44px] ${
                  urgency === 'express'
                    ? 'border-emerald-600 bg-emerald-50 text-slate-900 font-bold ring-1 ring-emerald-600'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className="block font-bold">Express Priority</span>
                <span className="text-[10px] text-emerald-700 font-normal">&lt; 45 Mins (1.5x)</span>
              </button>
            </div>
          </div>

          {/* Optional Item Budget */}
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Estimated Goods / Item Purchase Budget (Optional)
            </label>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs font-bold">K</span>
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={itemBudget || ''}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^0-9]/g, '');
                  setItemBudget(Number(val) || 0);
                }}
                placeholder="e.g. 15000 (if runner is purchasing items for you)"
                className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 font-mono"
              />
            </div>
            <p className="text-[10px] text-slate-400 mt-1">
              Items are reimbursed at exact store receipt cost upon delivery.
            </p>
          </div>

          {/* Breakdown Card */}
          <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 border border-slate-800">
            <div className="text-xs uppercase tracking-wider text-slate-400 font-bold border-b border-slate-800 pb-2">
              Fare Breakdown in Malawi Kwacha (MWK)
            </div>

            <div className="space-y-1.5 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>Base Service Fee (Minimum):</span>
                <span className="text-white font-mono">{formatMWK(pricing.baseFareMWK)}</span>
              </div>
              <div className="flex justify-between">
                <span>Travel Distance Fee:</span>
                <span className="text-white font-mono">+{formatMWK(pricing.distanceFeeMWK)}</span>
              </div>
              <div className="flex justify-between">
                <span>Urgency Factor:</span>
                <span className="text-emerald-400 font-mono">{pricing.urgencyMultiplier}x</span>
              </div>
              <div className="flex justify-between text-emerald-300 font-medium pt-1">
                <span>Runner Guaranteed Payout:</span>
                <span className="font-mono">{formatMWK(pricing.runnerPayoutMWK)}</span>
              </div>
              {itemBudget > 0 && (
                <div className="flex justify-between text-slate-300 pt-1 border-t border-slate-800">
                  <span>Goods Purchase Budget:</span>
                  <span className="font-mono">{formatMWK(itemBudget)}</span>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white block">Estimated Total Customer Cost:</span>
                <span className="text-[10px] text-emerald-400">Fixed rate • No roadside haggling</span>
              </div>
              <span className="text-lg sm:text-xl font-extrabold text-emerald-300 font-heading">
                {formatMWK(pricing.totalCustomerEstimateMWK)}
              </span>
            </div>
          </div>

          {/* Action to proceed with parameters */}
          <button
            onClick={() => {
              onClose();
              onProceedToHire(category, urgency);
            }}
            className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl font-bold text-sm shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer min-h-[44px]"
          >
            <span>Proceed to Post this Errand</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
