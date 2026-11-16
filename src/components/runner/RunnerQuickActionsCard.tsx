import React, { useState } from 'react';
import { 
  Bike, 
  MapPin, 
  Navigation, 
  CheckCircle2, 
  AlertTriangle, 
  ArrowRight, 
  Receipt, 
  ShieldAlert, 
  KeyRound, 
  Clock, 
  Check,
  PackageCheck,
  Flag,
  Sparkles,
  HelpCircle,
  MessageSquareQuote
} from 'lucide-react';
import { RunnerDashboardTask, RunnerTaskProgressStatus } from '../../types';
import { formatMWK } from '../../lib/utils';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';

export interface RunnerQuickActionsCardProps {
  task: RunnerDashboardTask;
  onAdvanceStatus: (nextStatus: RunnerTaskProgressStatus) => void;
  onOpenReportIssue?: () => void;
  onOpenSpendModal?: () => void;
  onFocusHandover?: () => void;
  onOpenClarificationModal?: () => void;
  customerHandoverConfirmed?: boolean;
}

export function RunnerQuickActionsCard({
  task,
  onAdvanceStatus,
  onOpenReportIssue,
  onOpenSpendModal,
  onFocusHandover,
  onOpenClarificationModal,
  customerHandoverConfirmed = false,
}: RunnerQuickActionsCardProps) {
  const [lastActionConfirmation, setLastActionConfirmation] = useState<string | null>(null);

  const triggerAdvance = (nextStatus: RunnerTaskProgressStatus, actionLabel: string) => {
    onAdvanceStatus(nextStatus);
    setLastActionConfirmation(`Status updated: ${actionLabel}`);
    setTimeout(() => {
      setLastActionConfirmation(null);
    }, 4000);
  };

  const status = task.progressStatus || 'accepted';
  const pickupDisplay = task.pickupLandmark ? `${task.pickupLandmark} (${task.pickup || task.pickupArea})` : (task.pickup || task.pickupArea || 'Pickup point');
  const destDisplay = task.destinationLandmark ? `${task.destinationLandmark} (${task.destination || task.destinationArea})` : (task.destination || task.destinationArea || 'Destination point');

  return (
    <div className="bg-slate-900 text-white rounded-3xl p-5 border-2 border-slate-700 shadow-xl space-y-4">
      {/* 1. SAFETY NOTICE BANNER (Strict prototype tester requirement) */}
      <div className="bg-amber-400 text-slate-950 px-3.5 py-2.5 rounded-2xl flex items-center space-x-2.5 shadow-sm">
        <ShieldAlert className="w-5 h-5 text-slate-950 shrink-0" />
        <p className="text-xs font-bold leading-snug">
          Safety Notice: Only update TUMA when you are safely stopped. Do not use the app while driving or riding.
        </p>
      </div>

      {/* 2. HEADER: Current Task & Runner Earnings */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="space-y-0.5">
          <div className="flex items-center space-x-2">
            <span className="text-[10px] font-bold uppercase tracking-widest font-mono text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded-md border border-emerald-800">
              Runner Quick Actions
            </span>
            <span className="text-[11px] font-mono text-slate-400 font-bold">{task.id}</span>
          </div>
          <h4 className="text-base font-bold text-white font-heading truncate max-w-sm">
            {task.title}
          </h4>
        </div>

        <div className="flex items-center sm:text-right space-x-3 sm:space-x-0 sm:flex-col">
          <span className="text-[10px] text-slate-400 uppercase font-semibold">Your Earnings</span>
          <span className="text-base font-extrabold text-emerald-400 font-mono">
            {formatMWK(task.earningsMWK)}
          </span>
        </div>
      </div>

      {/* 3. IMMEDIATE VISUAL CONFIRMATION BANNER */}
      {lastActionConfirmation && (
        <div className="p-3 bg-emerald-900/90 border border-emerald-400 text-emerald-100 rounded-2xl text-xs flex items-center space-x-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
          <span className="font-bold">{lastActionConfirmation}</span>
        </div>
      )}

      {/* 4. CURRENT LOCATION / TARGET HIGHLIGHT */}
      <div className="bg-slate-800/90 rounded-2xl p-3 text-xs space-y-2 border border-slate-700">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Current Target Location & Landmark
            </span>
            {status === 'accepted' || status === 'on_the_way' ? (
              <div className="flex items-center space-x-2 text-slate-100 font-semibold">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Pickup: <strong className="text-white">{pickupDisplay}</strong></span>
              </div>
            ) : (
              <div className="flex items-center space-x-2 text-slate-100 font-semibold">
                <MapPin className="w-4 h-4 text-purple-400 shrink-0" />
                <span>Dropoff: <strong className="text-white">{destDisplay}</strong></span>
              </div>
            )}
          </div>

          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-700 text-slate-200">
            {status === 'accepted' ? 'Step 1 of 4' :
             status === 'on_the_way' ? 'Step 2 of 4' :
             status === 'in_progress' ? 'Step 3 of 4' :
             status === 'ready_for_handover' ? 'Step 4 of 4' : 'Completed'}
          </span>
        </div>

        {/* Note if available */}
        {(task.pickupNote || task.destinationNote || task.customerNote) && (
          <div className="text-[11px] text-slate-300 pt-1 border-t border-slate-700/80">
            <span className="text-amber-300 font-bold">Landmark Note:</span>{' '}
            {status === 'accepted' || status === 'on_the_way'
              ? (task.pickupNote || task.customerNote || 'No specific note')
              : (task.destinationNote || task.customerNote || 'No specific note')}
          </div>
        )}
      </div>

      {/* CLARIFICATION STATUS BANNER (Step 12C) */}
      {(task.clarificationStatus === 'pending' || (task.clarificationStatus as any) === 'awaiting_customer_response') && (
        <div className="p-3.5 bg-amber-500/20 border border-amber-400 text-amber-100 rounded-2xl text-xs space-y-1.5 animate-in fade-in">
          <div className="flex items-center justify-between">
            <span className="font-bold flex items-center space-x-1.5 text-amber-300">
              <HelpCircle className="w-4 h-4 text-amber-400" />
              <span>Clarification requested — awaiting customer response</span>
            </span>
            <span className="text-[10px] bg-amber-400/20 text-amber-300 px-2 py-0.5 rounded font-mono">
              Pending
            </span>
          </div>
          <p className="text-slate-300 text-[11px]">
            <strong>Question:</strong> {task.clarification?.categoryLabel || 'Task clarification'}
            {task.clarification?.runnerNote && ` — Note: "${task.clarification.runnerNote}"`}
          </p>
          <div className="text-[10px] text-amber-300/80 pt-0.5">
            Customer notified on platform.
          </div>
        </div>
      )}

      {((task.clarificationStatus === 'resolved' && task.clarification?.customerResponse) || (task.clarificationStatus as any) === 'customer_responded') && (
        <div className="p-3.5 bg-emerald-950 border-2 border-emerald-500 text-emerald-100 rounded-2xl text-xs space-y-2 animate-in fade-in">
          <div className="flex items-center space-x-1.5 font-bold text-emerald-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Customer replied to your clarification:</span>
          </div>
          <div className="text-white font-medium bg-emerald-900/70 p-2.5 rounded-xl border border-emerald-700 text-xs">
            “{task.clarification?.customerResponse}”
          </div>
          <span className="text-[10px] text-emerald-300 block">
            Customer response recorded. Runner can safely proceed with errand.
          </span>
        </div>
      )}

      {/* 5. LARGE THUMB-FRIENDLY QUICK ACTION BUTTONS */}
      <div className="space-y-2 pt-1">
        <div className="flex items-center justify-between text-xs text-slate-300 font-semibold px-1">
          <span>Tap when safely stopped:</span>
          {task.needsAttention && (
            <span className="text-amber-400 font-bold text-[11px]">Actions paused (Issue flagged)</span>
          )}
        </div>

        {/* STAGE 1: ACCEPTED */}
        {status === 'accepted' && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={task.needsAttention}
              onClick={() => triggerAdvance('on_the_way', 'I am on the way to pickup')}
              className="w-full min-h-[54px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl font-bold text-sm shadow-lg transition-all flex items-center justify-center space-x-3 cursor-pointer border border-emerald-400/40"
            >
              <Navigation className="w-5 h-5 text-emerald-200" />
              <span>I am on the way to pickup</span>
              <ArrowRight className="w-4 h-4 text-emerald-200" />
            </button>
            <p className="text-[11px] text-slate-400 text-center">
              Tap this when you depart for {task.pickupLandmark || task.pickupArea || 'the pickup point'}.
            </p>
          </div>
        )}

        {/* STAGE 2: ON THE WAY */}
        {status === 'on_the_way' && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={task.needsAttention}
              onClick={() => triggerAdvance('in_progress', 'Arrived at pickup & task in progress')}
              className="w-full min-h-[54px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl font-bold text-sm shadow-lg transition-all flex items-center justify-center space-x-3 cursor-pointer border border-emerald-400/40"
            >
              <PackageCheck className="w-5 h-5 text-emerald-200" />
              <span>Arrived at pickup • Task in progress</span>
              <ArrowRight className="w-4 h-4 text-emerald-200" />
            </button>
            <p className="text-[11px] text-slate-400 text-center">
              Tap when you reach the pickup location and start collecting items or services.
            </p>
          </div>
        )}

        {/* STAGE 3: IN PROGRESS */}
        {status === 'in_progress' && (
          <div className="space-y-2">
            <button
              type="button"
              disabled={task.needsAttention}
              onClick={() => triggerAdvance('ready_for_handover', 'Ready for handover with customer')}
              className="w-full min-h-[54px] py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl font-bold text-sm shadow-lg transition-all flex items-center justify-center space-x-3 cursor-pointer border border-emerald-400/40"
            >
              <CheckCircle2 className="w-5 h-5 text-emerald-200" />
              <span>Arrived at dropoff • Ready for handover</span>
              <ArrowRight className="w-4 h-4 text-emerald-200" />
            </button>
            <p className="text-[11px] text-slate-400 text-center">
              Tap when you arrive near {destDisplay} and are meeting the customer.
            </p>
          </div>
        )}

        {/* STAGE 4: READY FOR HANDOVER */}
        {status === 'ready_for_handover' && (
          <div className="space-y-2.5">
            <div className={`p-3.5 rounded-2xl border ${
              customerHandoverConfirmed 
                ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200' 
                : 'bg-amber-950/80 border-amber-600 text-amber-200'
            }`}>
              <div className="flex items-center space-x-2 font-bold text-xs">
                {customerHandoverConfirmed ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-400" />
                )}
                <span>
                  {customerHandoverConfirmed 
                    ? 'Customer confirmed review — Ask for 4-digit PIN' 
                    : 'Customer is reviewing errand in their app'}
                </span>
              </div>
            </div>

            {onFocusHandover && (
              <button
                type="button"
                onClick={onFocusHandover}
                className="w-full min-h-[52px] py-3 px-4 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white rounded-2xl font-bold text-sm shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer border border-purple-400/40"
              >
                <KeyRound className="w-5 h-5 text-purple-200" />
                <span>Enter Customer 4-Digit PIN to Complete</span>
              </button>
            )}
          </div>
        )}

        {/* STAGE 5: COMPLETED */}
        {status === 'completed' && (
          <div className="p-4 bg-emerald-950/80 border border-emerald-500/80 rounded-2xl text-center space-y-1">
            <div className="flex items-center justify-center space-x-2 text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Errand Handover Completed!</span>
            </div>
            <p className="text-xs text-emerald-200/90">
              No payment or reimbursement is processed in this TUMA prototype. (Handover verified in demo session)
            </p>
          </div>
        )}
      </div>

      {/* 6. SECONDARY RUNNER ACTIONS: Clarification, Spend record & Report Issue */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-slate-800">
        {onOpenClarificationModal && status !== 'completed' && (() => {
          const hasUnsentClarifDraft = typeof window !== 'undefined' && Boolean(TumaDraftStorage.getRunnerClarificationDraft(task.id));
          return (
            <button
              type="button"
              onClick={onOpenClarificationModal}
              className={`py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer border ${
                hasUnsentClarifDraft
                  ? 'bg-amber-950/80 hover:bg-amber-900/80 text-amber-300 border-amber-500/70'
                  : 'bg-emerald-950/80 hover:bg-emerald-900/80 text-emerald-300 border-emerald-800/80'
              }`}
            >
              <HelpCircle className={`w-3.5 h-3.5 ${hasUnsentClarifDraft ? 'text-amber-400' : 'text-emerald-400'}`} />
              <span>{hasUnsentClarifDraft ? 'Review unsent draft' : 'Request clarification'}</span>
            </button>
          );
        })()}

        {task.hasItemBudget && onOpenSpendModal ? (
          <button
            type="button"
            onClick={onOpenSpendModal}
            className="py-2.5 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer border border-slate-700"
          >
            <Receipt className="w-3.5 h-3.5 text-emerald-400" />
            <span>{task.itemSpendRecord ? 'Edit Receipt' : 'Record Item Spend'}</span>
          </button>
        ) : (
          <div className="py-2.5 px-3 bg-slate-800/50 text-slate-500 rounded-xl text-xs font-medium flex items-center justify-center space-x-1 border border-slate-800">
            <Bike className="w-3.5 h-3.5" />
            <span>Delivery Task</span>
          </div>
        )}

        {onOpenReportIssue && (
          <button
            type="button"
            onClick={onOpenReportIssue}
            className="py-2.5 px-3 bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 rounded-xl text-xs font-semibold flex items-center justify-center space-x-1.5 transition-colors cursor-pointer border border-amber-800/60"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span>Report an issue</span>
          </button>
        )}
      </div>
    </div>
  );
}
