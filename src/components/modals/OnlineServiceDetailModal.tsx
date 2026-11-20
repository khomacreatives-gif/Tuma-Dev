import React, { useState } from 'react';
import { X, Star, Clock, CheckCircle2, Award, ArrowRight, LogIn, UserPlus } from 'lucide-react';
import { OnlineServiceListing } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { OnlineProjectService } from '../../services/onlineProject.service';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface OnlineServiceDetailModalProps {
  listing: OnlineServiceListing | null;
  isOpen: boolean;
  onClose: () => void;
  onRequestSignIn?: (mode?: 'login' | 'register') => void;
  onProjectSubmitted?: (title: string) => void;
}

export const OnlineServiceDetailModal: React.FC<OnlineServiceDetailModalProps> = ({
  listing,
  isOpen,
  onClose,
  onRequestSignIn,
  onProjectSubmitted,
}) => {
  const { user, profile, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();
  const hasRealSession = Boolean(isAuthenticated && !isPrototypeSession && user?.uid);
  const requiresEmailVerification = Boolean(
    hasRealSession && !emailVerified && !isActiveOpsAdminProfile(profile)
  );

  const [projectBrief, setProjectBrief] = useState('');
  const [preferredDeadline, setPreferredDeadline] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  if (!isOpen || !listing) return null;

  const professionalFee = listing.startingPriceMWK;
  const tumaServiceFee = Math.max(5000, Math.round(professionalFee * 0.15));
  const totalProjectBudget = professionalFee + tumaServiceFee;

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasRealSession || !user?.uid) {
      onRequestSignIn?.('login');
      return;
    }
    if (requiresEmailVerification) {
      setSubmitError('Please verify your email address before submitting an online project request.');
      return;
    }

    if (projectBrief.trim().length < 10) {
      setSubmitError('Please describe your project requirements (at least 10 characters) so the provider can prepare an accurate quotation.');
      return;
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      await OnlineProjectService.submitProjectRequest({
        listingId: listing.id,
        providerId: listing.providerId,
        providerName: listing.providerName,
        customerId: user.uid,
        customerName: profile?.fullName || user.displayName || user.email || 'TUMA Customer',
        customerPhone: profile?.phoneNumber || '',
        title: listing.title,
        description: projectBrief.trim(),
        deliverables: listing.deliverables || [],
        customerRequirements: projectBrief.trim(),
        ...(preferredDeadline.trim() ? { deadline: preferredDeadline.trim() } : {}),
        preferredLanguage: profile?.language || 'English',
        budgetRangeMWK: totalProjectBudget,
      });

      setSubmittedSuccess(true);
      onProjectSubmitted?.(listing.title);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit project request. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        <div className="bg-slate-900 text-white p-6 md:p-8 relative">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close service details"
            className="absolute right-6 top-6 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full text-xs font-semibold">
              {listing.categoryTitle}
            </div>
            <h2 className="text-2xl md:text-3xl font-bold font-heading">{listing.title}</h2>

            <div className="flex items-center gap-3 pt-2">
              {listing.providerAvatarUrl ? (
                <img src={listing.providerAvatarUrl} alt={listing.providerName} className="w-10 h-10 rounded-full object-cover border-2 border-emerald-500" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                  {listing.providerName.charAt(0)}
                </div>
              )}
              <div>
                <div className="font-bold text-sm text-white flex items-center gap-2">
                  <span>{listing.providerName}</span>
                  <span className="bg-emerald-500 text-slate-950 text-[10px] font-extrabold px-1.5 py-0.5 rounded">Verified Expert</span>
                </div>
                <div className="flex items-center gap-1 text-xs text-amber-400">
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                  <span>{listing.providerRating || 5.0} Rating</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {submittedSuccess ? (
          <div className="p-10 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 font-heading">Project Request Submitted</h3>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Your brief for &ldquo;{listing.title}&rdquo; has been saved to TUMA Online Projects. {listing.providerName} will review your requirements and issue a formal quotation.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitRequest}>
            <div className="p-6 md:p-8 space-y-6 max-h-[65vh] overflow-y-auto">
              <div className="space-y-3">
                <h3 className="text-lg font-bold text-slate-900 font-heading">About This Service</h3>
                <p className="text-slate-600 text-sm leading-relaxed">{listing.description}</p>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 space-y-4">
                <h4 className="font-bold text-slate-900 text-sm uppercase tracking-wide">Scope of Work & Deliverables</h4>
                <p className="text-slate-700 text-sm">{listing.scopeOfWork}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2">
                  {listing.deliverables.map((del, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-slate-200">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{del}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                  <div className="text-xs text-emerald-800 font-semibold uppercase">Turnaround Time</div>
                  <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                    <Clock className="w-5 h-5 text-emerald-600" />
                    <span>{listing.turnaroundTime}</span>
                  </div>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
                  <div className="text-xs text-emerald-800 font-semibold uppercase">Revisions Included</div>
                  <div className="text-lg font-extrabold text-slate-900 mt-1 flex items-center gap-2">
                    <Award className="w-5 h-5 text-emerald-600" />
                    <span>{listing.revisionsIncluded} Revisions</span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-2xl p-6 space-y-3">
                <h4 className="font-bold text-slate-900 text-sm uppercase tracking-wide">Transparent Pricing Breakdown</h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Provider Professional Fee:</span>
                    <span className="font-semibold text-slate-900">K{professionalFee.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>TUMA Platform Service Fee (Min. K5,000):</span>
                    <span className="font-semibold text-slate-900">K{tumaServiceFee.toLocaleString()}</span>
                  </div>
                  <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-base font-bold text-slate-900">
                    <span>Total Project Budget:</span>
                    <span className="text-emerald-700 text-xl">K{totalProjectBudget.toLocaleString()}</span>
                  </div>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-800 space-y-1">
                <span className="font-bold">What the provider needs from you:</span>
                <p>{listing.customerRequirements}</p>
              </div>

              {hasRealSession ? (
                requiresEmailVerification ? (
                  <EmailVerificationRequiredCard
                    compact
                    title="Verify your email to submit a project request"
                    description="Customers must verify their email address before submitting online project briefs."
                  />
                ) : (
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Your Project Brief & Requirements *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={projectBrief}
                      onChange={(e) => setProjectBrief(e.target.value)}
                      placeholder="Share your goals, key deliverables needed, and context for this project..."
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                      Preferred Target Date (Optional)
                    </label>
                    <input
                      type="text"
                      value={preferredDeadline}
                      onChange={(e) => setPreferredDeadline(e.target.value)}
                      placeholder="e.g. Within 5 business days"
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-800 text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
                )
              ) : (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600">
                    <strong className="text-slate-900 block">Sign in to request this service</strong>
                    Sign in or create a TUMA customer account to submit your project brief to {listing.providerName}.
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRequestSignIn?.('login')}
                      className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" /> Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestSignIn?.('register')}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" /> Register
                    </button>
                  </div>
                </div>
              )}

              {submitError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl text-xs font-medium">
                  {submitError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-100 transition cursor-pointer"
              >
                Close
              </button>
              {hasRealSession && !requiresEmailVerification && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-8 py-3 rounded-xl shadow-lg transition flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <span>{submitting ? 'Submitting Request...' : 'Submit Project Request'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
