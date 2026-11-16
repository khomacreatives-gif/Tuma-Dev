import React from 'react';
import { PlusCircle, UserCheck, ArrowRight, ShieldCheck, Banknote } from 'lucide-react';

interface CtaSectionProps {
  onOpenHireModal: () => void;
  onOpenApplyModal: () => void;
  onOpenRunnerDemo?: () => void;
}

export function CtaSection({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenRunnerDemo,
}: CtaSectionProps) {
  return (
    <section className="py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Customer CTA Card */}
          <div className="bg-gradient-to-br from-emerald-950 to-slate-900 text-white rounded-3xl p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden shadow-xl border border-emerald-900/50">
            <div className="relative z-10 space-y-4">
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>For Individuals & Businesses</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-extrabold font-heading leading-tight">
                Need an errand handled in Malawi today?
              </h3>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
                Skip traffic, long queues, and wasted fuel. Submit your shopping list, courier package, or office errand and let a verified runner handle it.
              </p>
            </div>

            <div className="pt-8 relative z-10">
              <button
                id="cta-hire-btn"
                onClick={onOpenHireModal}
                className="w-full sm:w-auto px-6 py-3.5 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-2xl font-extrabold text-sm shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 text-slate-950" />
                <span>Post an Errand Now</span>
                <ArrowRight className="w-4 h-4 text-slate-950" />
              </button>
            </div>
          </div>

          {/* Runner CTA Card */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-3xl p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden shadow-xl border border-slate-800">
            <div className="relative z-10 space-y-4">
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
                <Banknote className="w-3.5 h-3.5" />
                <span>For Couriers & Independent Workers</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-extrabold font-heading leading-tight">
                Earn dignified income with your motorbike, bike, or car.
              </h3>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed max-w-md">
                Get paid on your schedule with guaranteed weekly mobile money payouts. Join a respected network of verified Malawian runners.
              </p>
            </div>

            <div className="pt-8 relative z-10 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <button
                id="cta-apply-btn"
                onClick={onOpenApplyModal}
                className="px-6 py-3.5 bg-white hover:bg-slate-100 active:bg-slate-200 text-slate-950 rounded-2xl font-extrabold text-sm shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4 text-emerald-700" />
                <span>Apply to Become a Runner</span>
                <ArrowRight className="w-4 h-4 text-slate-900" />
              </button>

              {onOpenRunnerDemo && (
                <button
                  id="cta-runner-demo-btn"
                  onClick={onOpenRunnerDemo}
                  className="px-4 py-3 bg-slate-850 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500/50 text-slate-300 hover:text-emerald-300 rounded-2xl text-xs font-semibold transition-all flex flex-col items-start sm:items-center justify-center cursor-pointer text-left sm:text-center"
                >
                  <span className="font-bold text-emerald-400">Runner Demo</span>
                  <span className="text-[10px] text-slate-400">Preview the runner task experience.</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
