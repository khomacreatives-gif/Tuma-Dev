/**
 * TUMA Live Route Map Tracking Simulator
 * Visualizes runner transit along Lilongwe, Blantyre, Zomba, & Mzuzu routes.
 */

import React from 'react';
import { MapPin, Navigation, Bike, CheckCircle2, Clock } from 'lucide-react';

interface LiveRouteTrackerViewProps {
  pickupArea: string;
  destinationArea: string;
  cityHub: string;
  status: string;
  runnerName?: string;
}

export function LiveRouteTrackerView({
  pickupArea,
  destinationArea,
  cityHub,
  status,
  runnerName = 'Ellen Kylie',
}: LiveRouteTrackerViewProps) {
  const isCompleted = status === 'completed';
  const isInProgress = status === 'in_progress' || status === 'heading_to_pickup' || status === 'assigned';

  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-md space-y-5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Navigation className="h-5 w-5 text-emerald-700 animate-pulse" />
          <h3 className="text-sm font-extrabold text-slate-900 font-heading">
            Live Route Tracker ({cityHub})
          </h3>
        </div>
        <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 font-extrabold text-[11px] border border-emerald-200">
          {isCompleted ? 'Delivery Completed' : 'Runner En Route'}
        </span>
      </div>

      {/* Visual Map Simulator Box */}
      <div className="relative h-44 w-full rounded-2xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-950 overflow-hidden flex flex-col items-center justify-center p-6 text-white text-center shadow-inner border border-slate-800">
        <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#34d399_1px,transparent_1px)] [background-size:16px_16px]" />

        <div className="relative z-10 space-y-2">
          <div className="inline-flex items-center gap-2 bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 px-3.5 py-1.5 rounded-full text-xs font-extrabold shadow-sm">
            <Bike className="h-4 w-4 animate-bounce" />
            <span>{runnerName} is actively navigating {cityHub}</span>
          </div>

          <div className="flex items-center justify-center gap-4 text-xs font-bold text-slate-300 pt-2">
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              {pickupArea}
            </span>
            <span className="text-emerald-500 font-mono">━━━━ 🚲 ━━━━</span>
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-amber-400" />
              {destinationArea}
            </span>
          </div>
        </div>
      </div>

      {/* Checkpoint Steps */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="text-[10px] font-extrabold text-slate-400 uppercase">1. Pickup Point</div>
          <div className="font-bold text-slate-900 truncate">{pickupArea}</div>
          <div className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Items Collected</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="text-[10px] font-extrabold text-slate-400 uppercase">2. Transit Route</div>
          <div className="font-bold text-slate-900 truncate">{cityHub} Hub</div>
          <div className="text-[11px] text-blue-700 font-bold flex items-center gap-1 animate-pulse">
            <Clock className="h-3.5 w-3.5" />
            <span>In Transit (~12 mins)</span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
          <div className="text-[10px] font-extrabold text-slate-400 uppercase">3. Destination</div>
          <div className="font-bold text-slate-900 truncate">{destinationArea}</div>
          <div className="text-[11px] text-slate-500 font-bold">
            {isCompleted ? 'Handover Confirmed (PIN Verified)' : 'Awaiting PIN Handover'}
          </div>
        </div>
      </div>
    </div>
  );
}
