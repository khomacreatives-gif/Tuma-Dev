import React, { useState } from 'react';
import {
  Star,
  MapPin,
  Bike,
  Award,
  MessageCircle,
  Clock,
  Zap,
  CheckCircle2,
  Code,
  BookOpen,
  FileText,
  DollarSign,
  ChevronRight,
  Share2,
  Heart,
} from 'lucide-react';
import { RunnerPublicProfile, OnlineServiceType } from '../../types';
import { formatMWK } from '../../lib/utils';

interface RunnerProfileCardProps {
  profile: RunnerPublicProfile;
  onMessage?: () => void;
  onHire?: () => void;
  onViewOnlineServices?: () => void;
  className?: string;
}

const ONLINE_SERVICE_ICONS: Record<OnlineServiceType, React.ReactNode> = {
  proposal_writing: <FileText className="w-4 h-4" />,
  bid_documents: <BookOpen className="w-4 h-4" />,
  letters_cv: <FileText className="w-4 h-4" />,
  school_work: <Code className="w-4 h-4" />,
  document_editing: <FileText className="w-4 h-4" />,
  research: <BookOpen className="w-4 h-4" />,
  data_entry: <Code className="w-4 h-4" />,
  other_online: <Zap className="w-4 h-4" />,
};

const ONLINE_SERVICE_NAMES: Record<OnlineServiceType, string> = {
  proposal_writing: 'Proposals',
  bid_documents: 'Bid Docs',
  letters_cv: 'Letters & CVs',
  school_work: 'School Work',
  document_editing: 'Editing',
  research: 'Research',
  data_entry: 'Data Entry',
  other_online: 'Other Online',
};

export function RunnerProfileCard({
  profile,
  onMessage,
  onHire,
  onViewOnlineServices,
  className = '',
}: RunnerProfileCardProps) {
  const [liked, setLiked] = useState(false);
  const [showFullBio, setShowFullBio] = useState(false);

  const avgRating = (
    (profile.ratings.communication +
      profile.ratings.reliability +
      profile.ratings.quality +
      profile.ratings.speed) /
    4
  ).toFixed(1);

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Hero Section with Profile Photo */}
      <div className="relative bg-gradient-to-br from-emerald-500/20 to-teal-500/20 border border-emerald-500/30 rounded-3xl overflow-hidden">
        {/* Background decorative elements */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-400/10 rounded-full blur-2xl" />
        <div className="absolute bottom-0 left-0 w-40 h-40 bg-teal-400/10 rounded-full blur-3xl" />

        <div className="relative p-6 sm:p-8">
          <div className="flex flex-col sm:flex-row gap-6 items-start">
            {/* Profile Photo */}
            <div className="relative shrink-0">
              <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 overflow-hidden shadow-xl ring-4 ring-white/10">
                {profile.profilePhotoUrl ? (
                  <img
                    src={profile.profilePhotoUrl}
                    alt={profile.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-600 to-slate-800">
                    <span className="text-5xl font-bold text-white">
                      {profile.fullName[0]}
                    </span>
                  </div>
                )}
              </div>

              {/* ID Verified Badge */}
              {profile.isVerified && (
                <div className="absolute -bottom-2 -right-2 bg-emerald-500 rounded-full p-2 shadow-lg ring-4 ring-white">
                  <CheckCircle2 className="w-6 h-6 text-white" />
                </div>
              )}

              {/* Like Button */}
              <button
                onClick={() => setLiked(!liked)}
                className={`absolute top-2 right-2 p-2 rounded-full transition-all ${
                  liked
                    ? 'bg-red-500 text-white'
                    : 'bg-white/20 hover:bg-white/30 text-white'
                }`}
              >
                <Heart className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
              </button>
            </div>

            {/* Profile Info */}
            <div className="flex-1 space-y-4">
              {/* Name & Verification */}
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
                    {profile.publicDisplayName || profile.fullName}
                  </h2>
                  {profile.isVerified && (
                    <div className="flex items-center gap-1 px-3 py-1 bg-emerald-100 rounded-full text-xs font-bold text-emerald-700">
                      <Award className="w-3 h-3" />
                      ID Verified
                    </div>
                  )}
                </div>
              </div>

              {/* Rating Section */}
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        className={`w-5 h-5 ${
                          i < Math.floor(parseFloat(avgRating))
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-300'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-lg font-bold text-slate-900">
                    {avgRating}
                  </span>
                </div>
                <div className="text-sm text-slate-600">
                  {profile.reviewsCount} reviews •{' '}
                  {profile.completedTasksCount} tasks
                </div>
              </div>

              {/* Location & Transport */}
              <div className="flex flex-wrap gap-3">
                <div className="flex items-center gap-2 text-sm text-slate-700 bg-white/60 px-3 py-1.5 rounded-full">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>
                    {profile.location.area}, {profile.location.city}
                  </span>
                </div>

                {profile.transportMethods.map((method) => (
                  <div
                    key={method}
                    className="flex items-center gap-2 text-sm text-slate-700 bg-white/60 px-3 py-1.5 rounded-full"
                  >
                    <Bike className="w-4 h-4 text-teal-600" />
                    <span>{method}</span>
                  </div>
                ))}
              </div>

              {/* Response Time */}
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Clock className="w-4 h-4 text-slate-400" />
                <span>Avg response: {profile.responseTimeMinutes} min</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Rating Breakdown Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Communication', value: profile.ratings.communication },
          { label: 'Reliability', value: profile.ratings.reliability },
          { label: 'Quality', value: profile.ratings.quality },
          { label: 'Speed', value: profile.ratings.speed },
        ].map((rating) => (
          <div
            key={rating.label}
            className="bg-gradient-to-br from-slate-50 to-slate-100 border border-slate-200 rounded-xl p-3 text-center"
          >
            <div className="text-2xl font-bold text-emerald-600">
              {rating.value.toFixed(1)}
            </div>
            <div className="text-xs text-slate-600 font-medium">
              {rating.label}
            </div>
          </div>
        ))}
      </div>

      {/* Bio Section */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4">
        <h3 className="text-sm font-bold text-slate-700 mb-2 uppercase tracking-wide">
          About
        </h3>
        <p
          className={`text-sm text-slate-700 leading-relaxed ${
            !showFullBio && profile.publicBio.length > 150 ? 'line-clamp-2' : ''
          }`}
        >
          {profile.publicBio}
        </p>
        {profile.publicBio.length > 150 && (
          <button
            onClick={() => setShowFullBio(!showFullBio)}
            className="text-xs font-bold text-emerald-600 hover:text-emerald-700 mt-2"
          >
            {showFullBio ? 'Show less' : 'Read more'} →
          </button>
        )}
      </div>

      {/* Specialities */}
      {profile.specialities && profile.specialities.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <h3 className="text-sm font-bold text-slate-700 mb-3 uppercase tracking-wide">
            Specialities
          </h3>
          <div className="flex flex-wrap gap-2">
            {profile.specialities.map((spec) => (
              <div
                key={spec}
                className="px-3 py-1.5 bg-emerald-100 text-emerald-700 text-xs font-bold rounded-full"
              >
                {spec}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Online Services Section */}
      {profile.offersOnlineServices && (
        <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-300 rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-500 flex items-center justify-center">
                <Zap className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-purple-900 uppercase tracking-wide">
                  Online Services Available
                </h3>
                <p className="text-xs text-purple-700">
                  Remote work from anywhere
                </p>
              </div>
            </div>
          </div>

          {/* Rate Display */}
          <div className="bg-white/80 rounded-xl p-3 mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-purple-600" />
              <span className="text-sm font-bold text-slate-900">
                {formatMWK(profile.onlineServiceHourlyRate || 0)}/hour
              </span>
            </div>
            <span className="text-xs text-purple-600 font-bold">
              Hourly Rate
            </span>
          </div>

          {/* Services List */}
          <div className="space-y-2">
            {profile.onlineServiceCategories &&
              profile.onlineServiceCategories.map((service: OnlineServiceType) => (
                <div
                  key={`service-${service}`}
                  className="flex items-center gap-2 text-sm text-purple-900"
                >
                  <div className="text-purple-600">
                    {ONLINE_SERVICE_ICONS[service]}
                  </div>
                  <span className="font-medium">
                    {ONLINE_SERVICE_NAMES[service]}
                  </span>
                </div>
              ))}
          </div>

          {/* CTA Button */}
          <button
            onClick={onViewOnlineServices}
            className="w-full mt-4 px-4 py-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 group"
          >
            <span>View Online Services</span>
            <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </button>
        </div>
      )}

      {/* Action Buttons */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* Message Button */}
        <button
          onClick={onMessage}
          className="px-4 py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 group shadow-md hover:shadow-lg"
        >
          <MessageCircle className="w-5 h-5" />
          <span>Message</span>
        </button>

        {/* Share Button */}
        <button className="px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold rounded-xl transition-all flex items-center justify-center gap-2">
          <Share2 className="w-5 h-5" />
          <span>Share</span>
        </button>

        {/* Hire Button */}
        <button
          onClick={onHire}
          className="px-4 py-3 bg-teal-500 hover:bg-teal-600 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 group shadow-md hover:shadow-lg"
        >
          <Zap className="w-5 h-5" />
          <span>Hire Now</span>
        </button>
      </div>

      {/* Trust Indicators Footer */}
      <div className="text-center text-xs text-slate-500 space-y-1">
        <p>✓ ID Verified • ✓ Insured • ✓ Background Checked</p>
        <p>Member since 2024 • Active on TUMA Platform</p>
      </div>
    </div>
  );
}
