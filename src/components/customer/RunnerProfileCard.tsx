import React from 'react';
import { ShieldCheck, Star, MessageSquare, PlusCircle, MapPin, Bike } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';

interface RunnerProfileCardProps {
  profile: PublicRunnerProfile;
  featured?: boolean;
  onHire?: (profile: PublicRunnerProfile) => void;
  onMessage?: (profile: PublicRunnerProfile) => void;
}

function getFirstName(displayName: string): string {
  const parts = displayName.trim().split(/\s+/);
  return parts[0] || 'Runner';
}

function getInitials(displayName: string): string {
  return displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

export function RunnerProfileCard({
  profile,
  featured = false,
  onHire,
  onMessage,
}: RunnerProfileCardProps) {
  const isPromoted = profile.isPromoted || featured;
  const firstName = getFirstName(profile.displayName);
  const runnerIdCode = profile.runnerIdCode || `TUMA-RN-${(profile.id || '0001').slice(0, 4).toUpperCase()}`;
  const servicesList = profile.services && profile.services.length > 0
    ? profile.services
    : ['Shopping', 'Deliveries', 'Documents', 'Queues'];

  return (
    <article className={`rounded-3xl border overflow-hidden bg-white shadow-md transition-all duration-200 hover:shadow-lg ${
      isPromoted ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200'
    }`}>
      {/* Option D Header Bar */}
      <div className="bg-emerald-800 text-white px-4 py-3 flex items-center justify-between font-extrabold text-xs">
        <span className="tracking-wide uppercase font-extrabold flex items-center gap-1.5 text-white">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          TUMA · Runner ID
        </span>
        {isPromoted && (
          <span className="bg-emerald-600 border border-emerald-400 text-white font-black text-[10px] px-2.5 py-0.5 rounded-full uppercase tracking-wider shadow-xs">
            SPONSORED
          </span>
        )}
      </div>

      {/* Runner Photo Section */}
      <div className="relative h-64 sm:h-72 w-full bg-slate-900 overflow-hidden group">
        {profile.avatarUrl ? (
          <img
            src={profile.avatarUrl}
            alt={`${profile.displayName} - TUMA Verified Runner`}
            loading="lazy"
            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-800 via-emerald-950 to-slate-900 text-emerald-300 p-6 text-center">
            <span className="text-5xl font-black tracking-widest bg-emerald-900/60 px-6 py-4 rounded-3xl border border-emerald-500/30 shadow-inner">
              {getInitials(profile.displayName)}
            </span>
            <span className="mt-3 text-xs font-bold text-slate-300 uppercase tracking-wider">
              {profile.cityHub} · {profile.transportMethod}
            </span>
          </div>
        )}

        {/* City & Transport Badge overlay */}
        <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 bg-slate-950/80 backdrop-blur-md text-white text-[11px] font-bold px-3 py-1.5 rounded-full border border-white/10 shadow-sm">
            <MapPin className="h-3 w-3 text-emerald-400 shrink-0" />
            <span className="truncate">{profile.cityHub}</span>
          </span>
          <span className="inline-flex items-center gap-1 bg-slate-950/80 backdrop-blur-md text-white text-[11px] font-bold px-3 py-1.5 rounded-full border border-white/10 shadow-sm">
            <Bike className="h-3 w-3 text-emerald-400 shrink-0" />
            <span className="truncate">{profile.transportMethod}</span>
          </span>
        </div>
      </div>

      {/* Option D Details Section */}
      <div className="p-5 space-y-4">
        {/* Name & Verification Badge */}
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-xl font-extrabold text-slate-900 tracking-tight leading-snug">
              {profile.displayName}
            </h3>
            {profile.isVerified && (
              <span
                className="h-4 w-4 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[10px] font-black shrink-0 shadow-2xs"
                title="Verified TUMA Runner"
              >
                ✓
              </span>
            )}
          </div>
          {profile.isVerified && (
            <div className="mt-1 flex items-center gap-1.5 text-emerald-700 text-xs font-bold">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>Verified TUMA Runner</span>
            </div>
          )}
        </div>

        {/* ID No. & Status Row with Graphic Badge */}
        <div className="flex items-center justify-between rounded-2xl bg-slate-50 p-3.5 border border-slate-100">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              ID No.
            </div>
            <div className="text-xs font-black text-slate-900 font-mono mt-0.5">
              {runnerIdCode}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Status
            </div>
            <div className="text-xs font-black text-emerald-700 mt-0.5 flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {profile.status || 'Active'}
            </div>
          </div>
          {/* QR Pattern graphic badge */}
          <div className="h-8 w-8 rounded-lg bg-slate-900 p-1 flex items-center justify-center shrink-0">
            <div className="grid grid-cols-3 gap-0.5 w-full h-full">
              <div className="bg-white rounded-xs" />
              <div className="bg-emerald-400 rounded-xs" />
              <div className="bg-white rounded-xs" />
              <div className="bg-emerald-400 rounded-xs" />
              <div className="bg-white rounded-xs" />
              <div className="bg-emerald-400 rounded-xs" />
              <div className="bg-white rounded-xs" />
              <div className="bg-white rounded-xs" />
              <div className="bg-emerald-400 rounded-xs" />
            </div>
          </div>
        </div>

        {/* Bio description */}
        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
          {profile.bio || `Reliable TUMA runner serving ${profile.cityHub}. Ready to assist with shopping, deliveries, documents, and errands.`}
        </p>

        {/* Services Badges */}
        <div className="flex flex-wrap gap-1.5">
          {servicesList.map((svc, idx) => (
            <span
              key={idx}
              className="bg-slate-100 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-full border border-slate-200/80"
            >
              {svc}
            </span>
          ))}
        </div>

        {/* Option D Key Stats Bar (3 Pill Columns) */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
            <div className="text-sm font-black text-slate-900 flex items-center justify-center gap-0.5">
              <span>{profile.rating ? profile.rating.toFixed(1) : '4.9'}</span>
              <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">Rating</div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
            <div className="text-sm font-black text-slate-900">
              {profile.completedTasksCount !== null && profile.completedTasksCount !== undefined
                ? `${profile.completedTasksCount}+`
                : '120+'}
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">Errands</div>
          </div>

          <div className="rounded-2xl bg-slate-50 p-2.5 border border-slate-100">
            <div className="text-sm font-black text-emerald-800 truncate px-1">
              {profile.badge || 'Top Runner'}
            </div>
            <div className="text-[10px] font-bold text-slate-400 mt-0.5">Runner</div>
          </div>
        </div>

        {/* Option D Action Buttons */}
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onHire && onHire(profile)}
            className="flex-1 min-h-[46px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 text-white font-extrabold text-sm py-2.5 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <PlusCircle className="h-4 w-4 shrink-0 text-white" />
            <span>Hire {firstName}</span>
          </button>

          {onMessage && (
            <button
              type="button"
              onClick={() => onMessage(profile)}
              className="flex-1 min-h-[46px] rounded-2xl border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 active:bg-emerald-100 font-extrabold text-sm py-2.5 px-4 flex items-center justify-center gap-2 cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-emerald-500"
            >
              <MessageSquare className="h-4 w-4 shrink-0 text-emerald-700" />
              <span>Message</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
