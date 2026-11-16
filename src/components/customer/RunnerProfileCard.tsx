import React from 'react';
import { Bike, MapPin, ShieldCheck, Star } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';

interface RunnerProfileCardProps {
  profile: PublicRunnerProfile;
  featured?: boolean;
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

export function RunnerProfileCard({ profile, featured = false }: RunnerProfileCardProps) {
  return (
    <article className={`rounded-2xl border bg-white p-4 shadow-sm ${featured ? 'border-emerald-200' : 'border-slate-200'}`}>
      <div className="flex items-start gap-3">
        <div className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-emerald-100 text-lg font-extrabold text-emerald-800">
          <span>{getInitials(profile.displayName)}</span>
          {profile.avatarUrl && (
            <img
              src={profile.avatarUrl}
              alt={`${profile.displayName} profile`}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
              onError={(event) => event.currentTarget.remove()}
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold text-slate-900">{profile.displayName}</h3>
          <span className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${
            profile.isVerified ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'
          }`}>
            <ShieldCheck className="h-3 w-3" />
            {profile.isVerified ? 'TUMA verified' : 'Verification unavailable'}
          </span>
        </div>
      </div>

      <p className="mt-3 min-h-10 text-xs leading-relaxed text-slate-600">
        {profile.bio || 'This runner has not added a bio yet.'}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-slate-700">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span className="truncate">{profile.cityHub}</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-slate-700">
          <Bike className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
          <span className="truncate">{profile.transportMethod}</span>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl bg-slate-50 p-2 text-slate-700">
          <Star className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span>{profile.rating === null ? 'No ratings yet' : `${profile.rating.toFixed(1)} / 5`}</span>
        </div>
        <div className="rounded-xl bg-slate-50 p-2 text-slate-700">
          {profile.completedTasksCount === null
            ? 'New to TUMA'
            : `${profile.completedTasksCount} completed`}
        </div>
      </div>
    </article>
  );
}
