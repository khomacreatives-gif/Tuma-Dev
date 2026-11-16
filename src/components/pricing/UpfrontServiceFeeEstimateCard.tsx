import React from 'react';
import { Tag, Info, ArrowRight, ShieldCheck, Check } from 'lucide-react';
import { TransparentFareBreakdown } from '../../types';
import { formatMWK } from '../../lib/utils';

interface UpfrontServiceFeeEstimateCardProps {
  categoryTitle?: string;
  city?: string;
  transparentFare: TransparentFareBreakdown;
  distanceLabel?: string;
  urgency?: string;
  effectiveItemBudget?: number;
  itemBudgetMWK?: number;
  className?: string;
  onProceed?: () => void;
  proceedLabel?: string;
}

export function UpfrontServiceFeeEstimateCard({
  categoryTitle = 'Errand Service',
  city = 'Malawi',
  transparentFare,
  distanceLabel = 'City Trip',
  urgency = 'standard',
  effectiveItemBudget,
  itemBudgetMWK,
  className = '',
  onProceed,
  proceedLabel = 'Continue with this estimate',
}: UpfrontServiceFeeEstimateCardProps) {
  const budget = effectiveItemBudget ?? itemBudgetMWK ?? 0;
  const urgencyLabel = urgency === 'express' ? 'Express (< 45 Mins)' : urgency === 'same_day' ? 'Urgent Same-Day' : 'Standard';

  return (
    <div className={`p-4 sm:p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-md space-y-4 ${className}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 font-heading">
              Upfront Transparent Pricing
            </h4>
            <div className="text-base font-bold text-white">
              Your estimated TUMA service fee
            </div>
          </div>
        </div>

        <div className="text-left sm:text-right">
          <span className="text-2xl sm:text-3xl font-extrabold text-emerald-400 font-heading tracking-tight block">
            {formatMWK(transparentFare.serviceFeeTotal)}
          </span>
          <span className="text-[10px] text-slate-400 block">
            TUMA Service Fee Estimate (MWK)
          </span>
        </div>
      </div>

      {/* Simple Breakdown */}
      <div className="space-y-2 text-xs">
        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          Simple Fee Breakdown:
        </div>

        <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 space-y-2">
          <div className="flex justify-between text-slate-300">
            <span className="flex items-center space-x-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              <span>Base Service Fee ({categoryTitle} • {city}):</span>
            </span>
            <span className="font-mono font-bold text-white">
              {formatMWK(transparentFare.baseServiceFee)}
            </span>
          </div>

          <div className="flex justify-between text-slate-300">
            <span className="flex items-center space-x-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              <span>Travel Distance ({distanceLabel}):</span>
            </span>
            <span className="font-mono font-bold text-white">
              +{formatMWK(transparentFare.travelDistanceFee)}
            </span>
          </div>

          {transparentFare.urgencyFee > 0 ? (
            <div className="flex justify-between text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                <span>Urgency Surcharge ({urgencyLabel}):</span>
              </span>
              <span className="font-mono font-bold text-amber-300">
                +{formatMWK(transparentFare.urgencyFee)}
              </span>
            </div>
          ) : (
            <div className="flex justify-between text-slate-400 text-[11px]">
              <span className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                <span>Urgency ({urgencyLabel}):</span>
              </span>
              <span className="font-mono font-semibold text-slate-400">+K0</span>
            </div>
          )}

          {transparentFare.complexityAdjustmentFee > 0 && (
            <div className="flex justify-between text-slate-300">
              <span className="flex items-center space-x-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                <span>Task Complexity Adjustment:</span>
              </span>
              <span className="font-mono font-bold text-white">
                +{formatMWK(transparentFare.complexityAdjustmentFee)}
              </span>
            </div>
          )}

          {/* Separate Item Budget if applicable */}
          {budget > 0 && (
            <div className="pt-2 border-t border-slate-800 flex justify-between items-center text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-emerald-300 flex items-center space-x-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Separate Item Budget:</span>
                </div>
                <div className="text-[10px] text-slate-400">
                  Approved for purchases only — kept separate from service fee. No payment or reimbursement is processed in this TUMA prototype.
                </div>
              </div>
              <span className="font-mono font-extrabold text-emerald-300 text-sm">
                {formatMWK(budget)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Clear Note */}
      <div className="p-3 bg-slate-800/80 rounded-xl border border-slate-700/60 flex items-start space-x-2 text-[11px] text-slate-300 leading-relaxed">
        <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          <strong>Note:</strong> This is a prototype estimate. It updates only if you change your task details. No payment or reimbursement is processed in this TUMA prototype.
        </span>
      </div>

      {onProceed && (
        <button
          type="button"
          onClick={onProceed}
          className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-colors flex items-center justify-center space-x-2 cursor-pointer shadow-xs"
        >
          <span>{proceedLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
