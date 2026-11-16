import React from 'react';
import { 
  AlertTriangle, 
  CheckCircle2, 
  MapPin, 
  Navigation, 
  KeyRound, 
  Flag, 
  Bike, 
  Play, 
  ArrowRight,
  ShieldAlert,
  Compass
} from 'lucide-react';
import { RunnerDashboardTask, RunnerTaskProgressStatus } from '../../types';

interface RunnerQuickActionsCardProps {
  task: RunnerDashboardTask;
  onAdvanceStatus: (newStatus: RunnerTaskProgressStatus) => void;
  onOpenIssueReport: () => void;
  onOpenHandoverModal?: () => void;
  disabled?: boolean;
}

export function RunnerQuickActionsCard({
  task,
  onAdvanceStatus,
  onOpenIssueReport,
  onOpenHandoverModal,
  disabled = false,
}: RunnerQuickActionsCardProps) {
  const currentStatus = task.progressStatus || 'accepted';

  // Determine current milestone target
  const isPickupPhase = currentStatus === 'accepted' || currentStatus === 'on_the_way';
  const currentTargetArea = isPickupPhase ? (task.pickupArea || task.pickup) : (task.destinationArea || task.destination);
  const currentTargetLandmark = isPickupPhase ? task.pickupLandmark : task.destinationLandmark;
  const currentTargetNote = isPickupPhase ? task.pickupNote : task.destinationNote;

  return (
    <div className="bg-slate-900 text-white rounded-3xl p-5 border-2 border-emerald-500/40 shadow-xl space-y-4">
      {/* Header & Safety Notice */}
      <div className="space-y-2.5 border-b border-slate-800 pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 font-heading">
              Runner Quick Actions
            </h4>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            Touch-Friendly Mode
          </span>
        </div>

        {/* Mandatory Safety Notice */}
        <div className="p-3 bg-amber-950/70 border border-amber-500/50 rounded-2xl flex items-start space-x-2.5 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 leading-snug">
            <span className="font-bold text-amber-300 block">Runner Safety Notice</span>
            <p className="text-[11px] text-amber-100/90">
              Only update TUMA when you are safely stopped. Do not use the app while driving or riding.
            </p>
          </div>
        </div>
      </div>

      {/* Immediate Landmark Target */}
      <div className="p-3.5 rounded-2xl bg-slate-800/90 border border-slate-700/80 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          <span className="flex items-center space-x-1">
            <Compass className="w-3.5 h-3.5 text-emerald-400" />
            <span>Target Location ({isPickupPhase ? 'Pickup' : 'Destination'}):</span>
          </span>
          <span className="text-emerald-400 font-mono">
            {task.travelDistanceLabel || 'Direct errand'}
          </span>
        </div>

        <div className="text-sm font-bold text-white flex items-center space-x-1.5">
          <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{currentTargetArea}</span>
        </div>

        {currentTargetLandmark && (
          <div className="text-xs text-amber-300 font-medium pl-5 flex items-center space-x-1">
            <span>Landmark:</span>
            <strong className="text-white">{currentTargetLandmark}</strong>
          </div>
        )}

        {currentTargetNote && (
          <div className="text-[11px] text-slate-300 pl-5 italic">
            Note: “{currentTargetNote}”
          </div>
        )}
      </div>

      {/* Large, High-Contrast Touch-Friendly Control Buttons */}
      <div className="space-y-3">
        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          Next Available Action:
        </div>

        {/* State: Accepted -> Move to pickup or arrive */}
        {currentStatus === 'accepted' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={disabled || task.needsAttention}
              onClick={() => onAdvanceStatus('on_the_way')}
              className="min-h-[54px] px-5 py-3.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-2.5 cursor-pointer shadow-lg active:scale-[0.98]"
            >
              <Navigation className="w-5 h-5 text-white shrink-0" />
              <span>I’m on the way to pickup</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              disabled={disabled || task.needsAttention}
              onClick={() => onAdvanceStatus('in_progress')}
              className="min-h-[54px] px-5 py-3.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 border border-slate-600 text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-md active:scale-[0.98]"
            >
              <MapPin className="w-5 h-5 text-amber-400 shrink-0" />
              <span>I have arrived at pickup</span>
            </button>
          </div>
        )}

        {/* State: On the way -> Arrived at pickup & Start task */}
        {currentStatus === 'on_the_way' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={disabled || task.needsAttention}
              onClick={() => onAdvanceStatus('in_progress')}
              className="min-h-[54px] px-5 py-3.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-2.5 cursor-pointer shadow-lg active:scale-[0.98]"
            >
              <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
              <span>I have arrived at pickup</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              disabled={disabled || task.needsAttention}
              onClick={() => onAdvanceStatus('in_progress')}
              className="min-h-[54px] px-5 py-3.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 border border-slate-600 text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-md active:scale-[0.98]"
            >
              <Play className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>Start task</span>
            </button>
          </div>
        )}

        {/* State: In progress -> Ready for handover */}
        {currentStatus === 'in_progress' && (
          <div>
            <button
              type="button"
              disabled={disabled || task.needsAttention}
              onClick={() => onAdvanceStatus('ready_for_handover')}
              className="w-full min-h-[56px] px-5 py-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-3 cursor-pointer shadow-lg active:scale-[0.98]"
            >
              <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
              <span>Ready for handover</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <p className="text-[11px] text-slate-400 text-center mt-2">
              Mark this when you arrive near destination landmark with errand deliverables.
            </p>
          </div>
        )}

        {/* State: Ready for Handover -> Enter Handover PIN */}
        {currentStatus === 'ready_for_handover' && (
          <div>
            <button
              type="button"
              disabled={disabled || task.needsAttention || task.handoverStatus === 'needs_ops_review'}
              onClick={onOpenHandoverModal}
              className="w-full min-h-[56px] px-5 py-4 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-2xl text-sm font-extrabold transition-all flex items-center justify-center space-x-3 cursor-pointer shadow-lg active:scale-[0.98]"
            >
              <KeyRound className="w-5 h-5 text-white shrink-0" />
              <span>Enter Customer Handover PIN</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        )}

        {/* State: Completed */}
        {currentStatus === 'completed' && (
          <div className="p-4 bg-emerald-950/80 border border-emerald-500/60 rounded-2xl text-center space-y-1">
            <div className="text-emerald-400 font-bold text-sm flex items-center justify-center space-x-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>Task Handover Completed</span>
            </div>
            <span className="text-xs text-emerald-200/90">
              4-digit PIN validated. Errand completed successfully.
            </span>
          </div>
        )}

        {/* Always Accessible: Report an issue */}
        <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
          <span className="text-[11px] text-slate-400">
            Encountered delays, price changes, or location issues?
          </span>
          <button
            type="button"
            onClick={onOpenIssueReport}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-rose-950/80 text-rose-300 hover:text-rose-200 border border-rose-800/60 text-xs font-bold transition-colors flex items-center space-x-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>Report an issue</span>
          </button>
        </div>
      </div>
    </div>
  );
}
