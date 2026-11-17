import React, { useState, useMemo } from 'react';
import {
  Package,
  AlertCircle,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  Info,
  CheckCircle2,
} from 'lucide-react';
import { CargoDetails, HandlingChargeBreakdown } from '../../types';
import { formatMWK } from '../../lib/utils';

interface HandlingChargeCalculatorProps {
  onChargeCalculated?: (breakdown: HandlingChargeBreakdown) => void;
  initialCargo?: CargoDetails;
  className?: string;
  isReadOnly?: boolean;
}

export function HandlingChargeCalculator({
  onChargeCalculated,
  initialCargo,
  className = '',
  isReadOnly = false,
}: HandlingChargeCalculatorProps) {
  const [expanded, setExpanded] = useState(false);
  const [weightKg, setWeightKg] = useState(initialCargo?.weightKg ?? 0);
  const [isFragile, setIsFragile] = useState(initialCargo?.isFragile ?? false);
  const [additionalStops, setAdditionalStops] = useState(initialCargo?.additionalStopsCount ?? 0);
  const [description, setDescription] = useState(initialCargo?.cargoDescription ?? '');

  // Approved rates (70/30 split)
  const HANDLING_RATES = {
    ordinary_under_5kg: { charge: 0, category: 'ordinary_under_5kg' },
    medium_5_to_15kg: { charge: 2500, category: 'medium_5_to_15kg' },
    heavy_15_to_30kg: { charge: 6250, category: 'heavy_15_to_30kg' },
    fragile_care: { charge: 2500, category: 'fragile_care' },
    additional_stop: { charge: 3750, category: 'additional_stop' },
  };

  const RUNNER_SHARE_PERCENT = 70;
  const TUMA_SHARE_PERCENT = 30;

  // Calculate charges
  const breakdown = useMemo(() => {
    let weightCharge = 0;
    let category = 'ordinary_under_5kg';

    // Determine weight-based charge
    if (weightKg < 5) {
      weightCharge = HANDLING_RATES.ordinary_under_5kg.charge;
      category = 'ordinary_under_5kg' as const;
    } else if (weightKg >= 5 && weightKg <= 15) {
      weightCharge = HANDLING_RATES.medium_5_to_15kg.charge;
      category = 'medium_5_to_15kg' as const;
    } else if (weightKg > 15 && weightKg <= 30) {
      weightCharge = HANDLING_RATES.heavy_15_to_30kg.charge;
      category = 'heavy_15_to_30kg' as const;
    } else {
      // Over 30kg requires individual assessment
      category = 'over_30kg_assessment' as const;
    }

    // Calculate fragile care if applicable
    const fragileCharge = isFragile ? HANDLING_RATES.fragile_care.charge : 0;

    // Calculate additional stops
    const stopsCharge = additionalStops * HANDLING_RATES.additional_stop.charge;

    // Total handling charge
    const totalCharge = weightCharge + fragileCharge + stopsCharge;

    // Split calculations (70/30)
    const runnerShare = Math.round(totalCharge * (RUNNER_SHARE_PERCENT / 100));
    const tumaShare = totalCharge - runnerShare;

    return {
      weightKg,
      category,
      weightCharge,
      fragileCharge,
      stopsCharge,
      totalCharge,
      runnerShare,
      tumaShare,
      requiresAssessment: weightKg > 30,
    };
  }, [weightKg, isFragile, additionalStops]);

  // Notify parent of changes
  React.useEffect(() => {
    if (onChargeCalculated) {
      onChargeCalculated({
        weightBased: {
          weightKg: breakdown.weightKg,
          category: breakdown.category as any,
          chargeAmount: breakdown.weightCharge,
          runnerShare: Math.round(breakdown.weightCharge * (RUNNER_SHARE_PERCENT / 100)),
          tumaShare: breakdown.weightCharge - Math.round(breakdown.weightCharge * (RUNNER_SHARE_PERCENT / 100)),
        },
        fragileCare: isFragile
          ? {
              chargeAmount: breakdown.fragileCharge,
              runnerShare: Math.round(breakdown.fragileCharge * (RUNNER_SHARE_PERCENT / 100)),
              tumaShare: breakdown.fragileCharge - Math.round(breakdown.fragileCharge * (RUNNER_SHARE_PERCENT / 100)),
            }
          : undefined,
        additionalStops:
          additionalStops > 0
            ? {
                stopCount: additionalStops,
                chargePerStop: HANDLING_RATES.additional_stop.charge,
                totalCharge: breakdown.stopsCharge,
                runnerShare: Math.round(breakdown.stopsCharge * (RUNNER_SHARE_PERCENT / 100)),
                tumaShare: breakdown.stopsCharge - Math.round(breakdown.stopsCharge * (RUNNER_SHARE_PERCENT / 100)),
              }
            : undefined,
        totalHandlingChargeMWK: breakdown.totalCharge,
        totalRunnerShare: breakdown.runnerShare,
        totalTumaShare: breakdown.tumaShare,
        calculatedAt: new Date(),
      });
    }
  }, [breakdown, isFragile, additionalStops, onChargeCalculated]);

  const categoryLabel = {
    ordinary_under_5kg: 'Ordinary (<5 kg)',
    medium_5_to_15kg: 'Medium (5-15 kg)',
    heavy_15_to_30kg: 'Heavy (15-30 kg)',
    over_30kg_assessment: 'Requires Assessment (>30 kg)',
  }[breakdown.category];

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header Card */}
      <div className="bg-purple-950/40 border border-purple-500/30 rounded-2xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <Package className="w-5 h-5 text-purple-400" />
              <h3 className="text-sm font-bold text-purple-400 uppercase tracking-wider">
                Handling & Additional Stops
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Optional: Add cargo weight, fragility, and stops to calculate charges
            </p>
          </div>

          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-400 hover:text-purple-400 transition-colors"
          >
            {expanded ? (
              <ChevronUp className="w-5 h-5" />
            ) : (
              <ChevronDown className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Quick Display */}
        {breakdown.totalCharge > 0 && (
          <div className="mt-4 pt-4 border-t border-purple-500/20">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 mb-1">Handling Charge Total</p>
                <p className="text-2xl font-extrabold text-purple-400">
                  {formatMWK(breakdown.totalCharge)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400 mb-1">Your Share (70%)</p>
                <p className="text-lg font-bold text-purple-300">
                  {formatMWK(breakdown.runnerShare)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Expanded Form */}
      {expanded && !isReadOnly && (
        <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4 space-y-4">
          {/* Weight Input */}
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-300">
              Cargo Weight (kg)
            </label>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                max="200"
                step="0.5"
                value={weightKg}
                onChange={(e) => setWeightKg(Math.max(0, parseFloat(e.target.value) || 0))}
                className="flex-1 px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white text-sm font-mono focus:border-purple-500 focus:outline-none"
                placeholder="0"
              />
              <span className="text-xs text-slate-400 w-16">kg</span>
            </div>
            <p className="text-xs text-slate-500">
              Category: <span className="text-purple-300 font-bold">{categoryLabel}</span>
            </p>
            {breakdown.requiresAssessment && (
              <p className="text-xs bg-amber-950/50 border border-amber-500/30 text-amber-200 px-2 py-1 rounded flex items-center gap-2">
                <AlertCircle className="w-3 h-3" />
                Over 30 kg requires individual assessment (no automated charge)
              </p>
            )}
          </div>

          {/* Fragile Care Toggle */}
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-300">
              Fragile Care Required?
            </label>
            <button
              onClick={() => setIsFragile(!isFragile)}
              className={`w-full px-4 py-3 rounded-lg border-2 transition-all font-bold text-sm ${
                isFragile
                  ? 'bg-purple-500/20 border-purple-500 text-purple-300'
                  : 'bg-slate-950 border-slate-700 text-slate-400 hover:border-purple-500/50'
              }`}
            >
              {isFragile ? '✓ Yes, add K2,500 fragile care charge' : 'No fragile items'}
            </button>
            {isFragile && (
              <p className="text-xs text-purple-300">
                +{formatMWK(HANDLING_RATES.fragile_care.charge)} for careful handling
              </p>
            )}
          </div>

          {/* Additional Stops */}
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-300">
              Additional Stops (beyond pickup/dropoff)
            </label>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setAdditionalStops(Math.max(0, additionalStops - 1))}
                className="w-10 h-10 rounded-lg bg-slate-950 border border-slate-700 hover:border-purple-500/50 text-slate-400 hover:text-purple-400 transition-colors flex items-center justify-center"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="flex-1 px-4 py-2 bg-slate-950 border border-slate-700 rounded-lg text-center">
                <p className="text-lg font-bold text-white">{additionalStops}</p>
              </div>

              <button
                onClick={() => setAdditionalStops(Math.min(20, additionalStops + 1))}
                className="w-10 h-10 rounded-lg bg-slate-950 border border-slate-700 hover:border-purple-500/50 text-slate-400 hover:text-purple-400 transition-colors flex items-center justify-center"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {additionalStops > 0 && (
              <p className="text-xs text-purple-300">
                {additionalStops} × {formatMWK(HANDLING_RATES.additional_stop.charge)} = {formatMWK(breakdown.stopsCharge)}
              </p>
            )}
            {additionalStops > 10 && (
              <p className="text-xs bg-amber-950/50 border border-amber-500/30 text-amber-200 px-2 py-1 rounded flex items-center gap-2">
                <AlertCircle className="w-3 h-3" />
                More than 10 stops is unusual; please verify
              </p>
            )}
          </div>

          {/* Description */}
          <div className="space-y-2">
            <label className="text-sm font-bold text-slate-300">
              Cargo Description (optional)
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white text-sm focus:border-purple-500 focus:outline-none resize-none"
              placeholder="E.g., Glass bottles, fragile electronics, etc."
              rows={2}
            />
          </div>
        </div>
      )}

      {/* Charge Breakdown (Read-only or expandable) */}
      {breakdown.totalCharge > 0 && (
        <div className="bg-purple-950/30 border border-purple-500/20 rounded-xl p-4 space-y-3">
          <h4 className="text-sm font-bold text-purple-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            Charge Breakdown (70% Runner / 30% TUMA)
          </h4>

          <div className="space-y-2 text-xs">
            {breakdown.weightCharge > 0 && (
              <div className="flex justify-between text-slate-300">
                <span className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                  <span>Weight-Based ({categoryLabel}):</span>
                </span>
                <span className="font-mono font-bold text-white">{formatMWK(breakdown.weightCharge)}</span>
              </div>
            )}

            {breakdown.fragileCharge > 0 && (
              <div className="flex justify-between text-slate-300">
                <span className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span>Fragile Care:</span>
                </span>
                <span className="font-mono font-bold text-amber-300">+{formatMWK(breakdown.fragileCharge)}</span>
              </div>
            )}

            {breakdown.stopsCharge > 0 && (
              <div className="flex justify-between text-slate-300">
                <span className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>Additional Stops ({additionalStops}×):</span>
                </span>
                <span className="font-mono font-bold text-emerald-300">+{formatMWK(breakdown.stopsCharge)}</span>
              </div>
            )}

            <div className="flex justify-between text-purple-200 pt-2 mt-2 border-t border-purple-500/20 font-bold">
              <span>Total Handling Charge:</span>
              <span className="font-mono">{formatMWK(breakdown.totalCharge)}</span>
            </div>

            <div className="flex justify-between text-purple-300 text-[10px] pt-1">
              <span>Runner (70%):</span>
              <span className="font-mono">{formatMWK(breakdown.runnerShare)}</span>
            </div>
            <div className="flex justify-between text-slate-400 text-[10px]">
              <span>TUMA (30%):</span>
              <span className="font-mono text-slate-300">{formatMWK(breakdown.tumaShare)}</span>
            </div>
          </div>

          <p className="text-[10px] text-slate-500 flex items-center gap-1 pt-2 border-t border-purple-500/20">
            <Info className="w-3 h-3" />
            Handling charges are separate from service fees and use a 70/30 split (not 80/20)
          </p>
        </div>
      )}

      {/* Empty State */}
      {breakdown.totalCharge === 0 && (
        <div className="bg-slate-900/30 border border-slate-800 rounded-xl p-4 text-center">
          <p className="text-sm text-slate-400">
            No handling charges (cargo under 5 kg, not fragile, no additional stops)
          </p>
        </div>
      )}
    </div>
  );
}
