import React from 'react';
import { Clock, Compass, CheckCircle2, AlertCircle, ArrowRight, MapPin, ShieldCheck } from 'lucide-react';
import { CustomerTrackingTask, CustomerTrackingStage } from '../../types';

interface TaskStatusSummaryCardProps {
  task: CustomerTrackingTask;
}

export function TaskStatusSummaryCard({ task }: TaskStatusSummaryCardProps) {
  const runnerName = task.runner?.firstName || 'Your runner';
  const pickupLocation = task.pickupLandmark 
    ? `${task.pickupLandmark} (${task.pickupArea})` 
    : task.pickupArea;
  const destLocation = task.destinationLandmark 
    ? `${task.destinationLandmark} (${task.destinationArea})` 
    : task.destinationArea;

  interface StatusContext {
    badge: string;
    badgeStyle: string;
    happeningNow: string;
    expectNext: string;
  }

  const getStatusContext = (status: CustomerTrackingStage): StatusContext => {
    if (task.clarificationStatus === 'pending' || (task.clarificationStatus as any) === 'awaiting_customer_response') {
      return {
        badge: 'Clarification requested',
        badgeStyle: 'bg-amber-500 text-white border-amber-600 font-bold',
        happeningNow: `Clarification requested — ${runnerName} asked: "${task.clarification?.categoryLabel || 'task details'}".`,
        expectNext: 'Your runner is stopped safely and can proceed once clarification is provided.',
      };
    }

    if ((task.clarificationStatus === 'resolved' && task.clarification?.customerResponse) || (task.clarificationStatus as any) === 'customer_responded') {
      return {
        badge: 'Clarification provided',
        badgeStyle: 'bg-emerald-600 text-white border-emerald-700 font-bold',
        happeningNow: `Clarification provided — customer answered for ${runnerName}.`,
        expectNext: `${runnerName} will continue with your errand route toward ${destLocation}.`,
      };
    }

    switch (status) {
      case 'request_received':
        return {
          badge: 'Request received',
          badgeStyle: 'bg-blue-100 text-blue-800 border-blue-200',
          happeningNow: `Request received — TUMA is reviewing this demo task. Available runners in ${task.cityHub || 'Lilongwe'} are checking route feasibility.`,
          expectNext: 'A vetted local runner will accept your errand and prepare for pickup.',
        };
      case 'runner_assigned':
        return {
          badge: 'Runner assigned',
          badgeStyle: 'bg-indigo-100 text-indigo-800 border-indigo-200',
          happeningNow: `Runner assigned — your runner is preparing for pickup. ${runnerName} has reviewed your pickup landmark at ${pickupLocation}.`,
          expectNext: `The runner will begin heading towards ${task.pickupArea} via ${task.runner?.transportType || 'local transport'}.`,
        };
      case 'heading_to_pickup':
        return {
          badge: 'Runner heading to pickup',
          badgeStyle: 'bg-amber-100 text-amber-800 border-amber-200',
          happeningNow: `${runnerName} is travelling towards your pickup landmark at ${pickupLocation}.`,
          expectNext: 'The runner will arrive at pickup and begin securing your items or deliverables per your instructions.',
        };
      case 'in_progress':
        return {
          badge: 'Task in progress',
          badgeStyle: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          happeningNow: `${runnerName} has reached ${task.pickupArea} and is actively completing your errand${task.hasItemBudget ? ' within your approved budget' : ''}.`,
          expectNext: `When items/errand deliverables are secured, your runner will proceed to ${destLocation} and notify you for handover.`,
        };
      case 'ready_for_handover':
        return {
          badge: 'Ready for handover',
          badgeStyle: 'bg-purple-100 text-purple-800 border-purple-200',
          happeningNow: 'Ready for handover — review the errand before revealing your PIN.',
          expectNext: 'Inspect the delivered items in person. When satisfied, reveal your 4-digit handover PIN to the runner to finalize the errand.',
        };
      case 'completed':
        return {
          badge: 'Completed',
          badgeStyle: 'bg-emerald-100 text-emerald-800 border-emerald-300',
          happeningNow: 'Completed — you can now leave demo feedback.',
          expectNext: 'Thank you for using TUMA. You can review the item spend breakdown below or hire another runner anytime.',
        };
      case 'cancellation_requested':
        return {
          badge: 'Cancellation requested',
          badgeStyle: 'bg-amber-100 text-amber-800 border-amber-300',
          happeningNow: 'You have submitted a request to cancel this errand. TUMA operations is reviewing runner route status.',
          expectNext: 'If the runner has not yet incurred costs or completed tasks, the cancellation will be approved shortly.',
        };
      case 'cancelled':
        return {
          badge: 'Errand cancelled',
          badgeStyle: 'bg-rose-100 text-rose-800 border-rose-300',
          happeningNow: 'This errand has been cancelled.',
          expectNext: 'No further action will be taken by the runner. You may create a new request whenever you are ready.',
        };
      default:
        return {
          badge: task.statusLabel || 'Active',
          badgeStyle: 'bg-slate-100 text-slate-800 border-slate-200',
          happeningNow: 'Your task is being processed by the TUMA network.',
          expectNext: 'Your runner will provide progress updates as each milestone is met.',
        };
    }
  };

  const context = getStatusContext(task.status);

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-3.5">
      {/* Top row: Badge and Last Update */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center space-x-2">
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold border ${context.badgeStyle}`}>
            {context.badge}
          </span>
          <span className="text-xs font-semibold text-slate-600">
            {task.category}
          </span>
        </div>

        <div className="flex items-center space-x-1.5 text-[11px] text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200/80">
          <Clock className="w-3 h-3 text-slate-400" />
          <span>Last update: <strong className="text-slate-700">Current prototype session</strong></span>
        </div>
      </div>

      {/* Main Content: What is happening now & What to expect next */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-slate-800">
            <Compass className="w-3.5 h-3.5 text-emerald-600" />
            <span>What is happening now</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {context.happeningNow}
          </p>
        </div>

        <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-100 space-y-1">
          <div className="flex items-center space-x-1.5 text-xs font-bold text-emerald-950">
            <ArrowRight className="w-3.5 h-3.5 text-emerald-700" />
            <span>What you should expect next</span>
          </div>
          <p className="text-xs text-emerald-900/90 leading-relaxed">
            {context.expectNext}
          </p>
        </div>
      </div>

      {/* Safety & Coordinate Notice */}
      <div className="text-[11px] text-slate-500 flex items-center justify-between pt-1">
        <span className="flex items-center space-x-1">
          <MapPin className="w-3 h-3 text-slate-400" />
          <span>Landmarks: {task.pickupLandmark || task.pickupArea} → {task.destinationLandmark || task.destinationArea}</span>
        </span>
        <span className="text-slate-400 hidden sm:inline">Prototype tracking • No GPS required</span>
      </div>
    </div>
  );
}
