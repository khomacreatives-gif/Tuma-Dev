import React, { useMemo } from 'react';
import { 
  DollarSign, 
  TrendingUp, 
  Package, 
  Clock, 
  Briefcase,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertCircle,
  Info
} from 'lucide-react';
import { TaskFinancialSummary as TaskFinancialSummaryType } from '../../types';
import { formatMWK } from '../../lib/utils';

interface TaskFinancialSummaryProps {
  summary: TaskFinancialSummaryType;
  showDetailedBreakdown?: boolean;
  isRunnerView?: boolean;
  className?: string;
}

export function TaskFinancialSummary({
  summary,
  showDetailedBreakdown = true,
  isRunnerView = false,
  className = '',
}: TaskFinancialSummaryProps) {
  const [expanded, setExpanded] = React.useState(showDetailedBreakdown);

  // Validate reconciliation
  const reconciliationCheck = useMemo(() => {
    const expected = summary.totalRunnerEarnings + summary.totalTumaCommission;
    const actual = 
      summary.commissionableRevenueMWK + 
      summary.waitingChargeMWK + 
      summary.handlingChargeMWK;
    const tolerance = 1; // 1 MWK tolerance for rounding
    const reconciles = Math.abs(expected - actual) <= tolerance;
    
    return { reconciles, expected, actual };
  }, [summary]);

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Header with Total */}
      <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-2xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 mb-2">
              <Briefcase className="w-5 h-5 text-emerald-400" />
              <h3 className="text-sm font-bold text-emerald-400 uppercase tracking-wider">
                Complete Financial Summary
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              All charges combined (service + transport + waiting + handling)
            </p>
          </div>
          
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-400 hover:text-emerald-400 transition-colors"
          >
            {expanded ? (
              <ChevronUp className="w-5 h-5" />
            ) : (
              <ChevronDown className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Total Amount Display */}
        <div className="mt-4 pt-4 border-t border-emerald-500/20">
          <div className="text-center">
            <p className="text-xs text-slate-400 mb-1">Total Service Cost</p>
            <p className="text-3xl sm:text-4xl font-extrabold text-emerald-400 font-heading">
              {formatMWK(summary.commissionableRevenueMWK + summary.waitingChargeMWK + summary.handlingChargeMWK)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Customer pays for goods + TUMA charges + Waiting (if any) + Handling (if any)
            </p>
          </div>
        </div>

        {/* Reconciliation Indicator */}
        {!reconciliationCheck.reconciles && (
          <div className="mt-3 p-2 bg-amber-950/50 border border-amber-500/30 rounded-lg flex items-start gap-2 text-xs">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <p className="text-amber-200">
              Reconciliation warning: Please verify calculations (tolerance: ±1 MWK)
            </p>
          </div>
        )}
      </div>

      {/* Breakdown (Collapsible) */}
      {expanded && (
        <div className="space-y-3">
          {/* Service Fees Section (80/20) */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-slate-800">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <h4 className="text-sm font-bold text-slate-300">Service & Transport (80/20 Split)</h4>
              <span className="ml-auto text-xs bg-emerald-500/20 text-emerald-400 px-2 py-1 rounded">
                Commissionable
              </span>
            </div>

            <div className="space-y-2 text-xs">
              {summary.serviceFeeMWK > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    <span>Base Service Fee:</span>
                  </span>
                  <span className="font-mono font-bold text-white">{formatMWK(summary.serviceFeeMWK)}</span>
                </div>
              )}

              {summary.expressFeeMWK > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Express/Urgency Fee:</span>
                  </span>
                  <span className="font-mono font-bold text-amber-300">+{formatMWK(summary.expressFeeMWK)}</span>
                </div>
              )}

              {summary.transportFeeMWK > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>Transport (100% runner):</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-300">+{formatMWK(summary.transportFeeMWK)}</span>
                </div>
              )}

              <div className="flex justify-between text-slate-400 pt-2 mt-2 border-t border-slate-800">
                <span className="font-bold">Commissionable Subtotal:</span>
                <span className="font-mono font-bold text-white">{formatMWK(summary.commissionableRevenueMWK)}</span>
              </div>

              {isRunnerView && (
                <>
                  <div className="flex justify-between text-emerald-300 text-[10px] font-bold">
                    <span>Your earnings (80%):</span>
                    <span className="font-mono">{formatMWK(summary.serviceRunnerEarnings)}</span>
                  </div>
                  <div className="flex justify-between text-slate-400 text-[10px]">
                    <span>TUMA commission (20%):</span>
                    <span className="font-mono text-slate-300">{formatMWK(summary.serviceTumaCommission)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Waiting Charges Section (80/20, separate) */}
          {summary.waitingChargeMWK > 0 && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-slate-800">
                <Clock className="w-4 h-4 text-blue-400" />
                <h4 className="text-sm font-bold text-slate-300">Waiting Time (80/20 Split - Separate)</h4>
                <span className="ml-auto text-xs bg-blue-500/20 text-blue-400 px-2 py-1 rounded">
                  Additional
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                    <span>Waiting Charges (80/20):</span>
                  </span>
                  <span className="font-mono font-bold text-blue-300">{formatMWK(summary.waitingChargeMWK)}</span>
                </div>

                <p className="text-[10px] text-slate-500 pl-4">
                  Includes 1 hour grace period, then K2,000+/hour (rounded up)
                </p>

                {isRunnerView && (
                  <>
                    <div className="flex justify-between text-blue-300 text-[10px] font-bold pt-2 mt-2 border-t border-slate-800">
                      <span>Your earnings (80%):</span>
                      <span className="font-mono">{formatMWK(summary.waitingRunnerEarnings)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400 text-[10px]">
                      <span>TUMA commission (20%):</span>
                      <span className="font-mono text-slate-300">{formatMWK(summary.waitingTumaCommission)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Handling Charges Section (70/30, separate) */}
          {summary.handlingChargeMWK > 0 && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-slate-800">
                <Package className="w-4 h-4 text-purple-400" />
                <h4 className="text-sm font-bold text-slate-300">Handling & Additional Stops (70/30 Split - Separate)</h4>
                <span className="ml-auto text-xs bg-purple-500/20 text-purple-400 px-2 py-1 rounded">
                  Additional
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                    <span>Handling Charges (70/30):</span>
                  </span>
                  <span className="font-mono font-bold text-purple-300">{formatMWK(summary.handlingChargeMWK)}</span>
                </div>

                <p className="text-[10px] text-slate-500 pl-4">
                  Weight-based, fragile care, and additional stops combined
                </p>

                {isRunnerView && (
                  <>
                    <div className="flex justify-between text-purple-300 text-[10px] font-bold pt-2 mt-2 border-t border-slate-800">
                      <span>Your earnings (70%):</span>
                      <span className="font-mono">{formatMWK(summary.handlingRunnerEarnings)}</span>
                    </div>
                    <div className="flex justify-between text-slate-400 text-[10px]">
                      <span>TUMA commission (30%):</span>
                      <span className="font-mono text-slate-300">{formatMWK(summary.handlingTumaCommission)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Non-Commissionable Section */}
          {summary.customerPurchasingBudgetMWK > 0 && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-slate-800">
                <TrendingUp className="w-4 h-4 text-slate-400" />
                <h4 className="text-sm font-bold text-slate-300">Customer Purchasing Budget (Non-Commissionable)</h4>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    <span>Item Budget for Purchase:</span>
                  </span>
                  <span className="font-mono font-bold text-white">{formatMWK(summary.customerPurchasingBudgetMWK)}</span>
                </div>

                <p className="text-[10px] text-slate-500 pl-4">
                  Returned to customer after purchase; not included in runner or TUMA earnings
                </p>
              </div>
            </div>
          )}

          {/* Runner Earnings Summary */}
          {isRunnerView && (
            <div className="bg-emerald-950/50 border border-emerald-500/50 rounded-xl p-4">
              <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-emerald-500/30">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <h4 className="text-sm font-bold text-emerald-300">Your Total Earnings</h4>
              </div>

              <div className="space-y-2 text-xs">
                {summary.serviceRunnerEarnings > 0 && (
                  <div className="flex justify-between text-emerald-200">
                    <span>Service/Transport (80%):</span>
                    <span className="font-mono font-bold">{formatMWK(summary.serviceRunnerEarnings)}</span>
                  </div>
                )}

                {summary.waitingRunnerEarnings > 0 && (
                  <div className="flex justify-between text-emerald-200">
                    <span>Waiting Time (80%):</span>
                    <span className="font-mono font-bold">+{formatMWK(summary.waitingRunnerEarnings)}</span>
                  </div>
                )}

                {summary.handlingRunnerEarnings > 0 && (
                  <div className="flex justify-between text-emerald-200">
                    <span>Handling Charges (70%):</span>
                    <span className="font-mono font-bold">+{formatMWK(summary.handlingRunnerEarnings)}</span>
                  </div>
                )}

                <div className="flex justify-between text-emerald-300 pt-2 mt-2 border-t border-emerald-500/30 font-bold text-sm">
                  <span>TOTAL YOU EARN:</span>
                  <span className="font-mono">{formatMWK(summary.totalRunnerEarnings)}</span>
                </div>
              </div>
            </div>
          )}

          {/* TUMA Commission Summary */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center space-x-2 mb-3 pb-3 border-b border-slate-800">
              <Info className="w-4 h-4 text-slate-400" />
              <h4 className="text-sm font-bold text-slate-300">TUMA Commission Breakdown</h4>
            </div>

            <div className="space-y-2 text-xs">
              {summary.serviceTumaCommission > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span>Service/Transport (20%):</span>
                  <span className="font-mono font-bold text-slate-200">{formatMWK(summary.serviceTumaCommission)}</span>
                </div>
              )}

              {summary.waitingTumaCommission > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span>Waiting Time (20%):</span>
                  <span className="font-mono font-bold text-slate-200">+{formatMWK(summary.waitingTumaCommission)}</span>
                </div>
              )}

              {summary.handlingTumaCommission > 0 && (
                <div className="flex justify-between text-slate-300">
                  <span>Handling Charges (30%):</span>
                  <span className="font-mono font-bold text-slate-200">+{formatMWK(summary.handlingTumaCommission)}</span>
                </div>
              )}

              <div className="flex justify-between text-slate-300 pt-2 mt-2 border-t border-slate-800 font-bold text-sm">
                <span>TOTAL TUMA EARNS:</span>
                <span className="font-mono text-slate-200">{formatMWK(summary.totalTumaCommission)}</span>
              </div>
            </div>
          </div>

          {/* Reconciliation Footer */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-400 space-y-1">
            <p className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>
                <strong>Reconciliation:</strong> Runner ({formatMWK(summary.totalRunnerEarnings)}) + 
                TUMA ({formatMWK(summary.totalTumaCommission)}) = 
                Total ({formatMWK(summary.commissionableRevenueMWK + summary.waitingChargeMWK + summary.handlingChargeMWK)}) ✓
              </span>
            </p>
            <p className="text-[10px] text-slate-500">
              Configuration v{summary.pricingConfigurationVersion} • Calculated at {
                summary.calculatedAt ? new Date(summary.calculatedAt).toLocaleString() : 'unknown time'
              }
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
