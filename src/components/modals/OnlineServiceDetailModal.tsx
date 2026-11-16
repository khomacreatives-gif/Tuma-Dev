import React from 'react';
import { X, Star, Clock, CheckCircle2, ShieldCheck, Briefcase, Award, ArrowRight } from 'lucide-react';
import { OnlineServiceListing } from '../../types';

interface OnlineServiceDetailModalProps {
  listing: OnlineServiceListing | null;
  isOpen: boolean;
  onClose: () => void;
}

export const OnlineServiceDetailModal: React.FC<OnlineServiceDetailModalProps> = ({
  listing,
  isOpen,
  onClose
}) => {
  if (!isOpen || !listing) return null;

  // Pricing breakdown with TUMA minimum K5,000 service fee rule
  const professionalFee = listing.startingPriceMWK;
  const tumaServiceFee = Math.max(5000, Math.round(professionalFee * 0.15));
  const totalProjectBudget = professionalFee + tumaServiceFee;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-200 my-8">
        {/* Header */}
        <div className="bg-slate-900 text-white p-6 md:p-8 relative">
          <button
            onClick={onClose}
            className="absolute right-6 top-6 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
          
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 bg-emerald-500/20 text-emerald-300 px-3 py-1 rounded-full text-xs font-semibold">
              {listing.categoryTitle}
            </div>
            <h2 className="text-2xl md:text-3xl font-bold font-heading">{listing.title}</h2>
            
            {/* Provider Info Row */}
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

        {/* Content Body */}
        <div className="p-6 md:p-8 space-y-6 max-h-[65vh] overflow-y-auto">
          {/* Description & Scope */}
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

          {/* Turnaround & Revisions */}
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

          {/* Pricing Breakdown */}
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

          {/* Customer Requirements Notice */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-800 space-y-1">
            <span className="font-bold">What the provider needs from you:</span>
            <p>{listing.customerRequirements}</p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-sm hover:bg-slate-100 transition"
          >
            Close
          </button>
          <button
            onClick={() => {
              alert(`Enquiry submitted for "${listing.title}". A TUMA online projects representative will connect you with ${listing.providerName}.`);
              onClose();
            }}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-8 py-3 rounded-xl shadow-lg transition flex items-center gap-2"
          >
            <span>Proceed with Project Request</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
