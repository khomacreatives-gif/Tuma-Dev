import React from 'react';
import { ShoppingCart, FileText, Hourglass, CheckCircle2, ArrowRight } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';

interface HeroErrandProBannerProps {
  featuredRunner?: PublicRunnerProfile;
  onHireRunner?: (runner?: PublicRunnerProfile) => void;
  onSelectCategory?: (category: string) => void;
}

export function HeroErrandProBanner({
  featuredRunner,
  onHireRunner,
  onSelectCategory,
}: HeroErrandProBannerProps) {
  const runnerFirstName = featuredRunner?.displayName?.trim().split(' ')[0] || null;
  const bioSummary = featuredRunner?.bio || 'Vetted local runners for shopping, queues, documents, and deliveries across Malawi.';
  const avatarUrl = featuredRunner?.avatarUrl?.trim() || null;

  return (
    <section className="space-y-5" aria-label="Featured Errand Pro">
      {/* Main Hero Card */}
      <div className="relative overflow-hidden rounded-3xl bg-emerald-800 text-white shadow-xl min-h-[260px] sm:min-h-[280px] flex flex-col justify-between p-6 sm:p-8">
        {/* Curved decorative background on right */}
        <div className="absolute top-0 right-0 bottom-0 w-1/2 bg-slate-950/40 rounded-l-full pointer-events-none hidden sm:block" />

        {/* Badge */}
        <div className="relative z-10">
          <span className="inline-block bg-emerald-950/80 border border-emerald-400/40 text-emerald-200 font-extrabold text-[10px] uppercase tracking-widest px-3 py-1 rounded-full shadow-xs">
            {featuredRunner?.isPromoted ? 'PROMOTED RUNNER' : featuredRunner ? 'VERIFIED RUNNER' : 'TUMA DISPATCH'}
          </span>
        </div>

        {/* Content & Visual Flex */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-4 items-center my-2">
          {/* Left Text */}
          <div className="space-y-3">
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight text-white">
              {runnerFirstName ? (
                <>
                  Meet {runnerFirstName},<br />your errand pro
                </>
              ) : (
                <>
                  Send a vetted<br />TUMA runner
                </>
              )}
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100 font-medium leading-relaxed max-w-sm">
              {bioSummary}
            </p>
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onHireRunner && onHireRunner(featuredRunner)}
                className="bg-white hover:bg-emerald-50 text-slate-950 font-black text-sm px-6 py-3 rounded-full shadow-md hover:shadow-lg transition-all cursor-pointer inline-flex items-center gap-2 focus-visible:ring-2 focus-visible:ring-white"
              >
                <span>{runnerFirstName ? `Hire ${runnerFirstName}` : 'Request an Errand'}</span>
                <ArrowRight className="h-4 w-4 text-emerald-800" />
              </button>
            </div>
          </div>

          {/* Right Avatar / Verified Card */}
          <div className="relative h-44 sm:h-52 w-full flex items-center justify-center sm:justify-end">
            <div className="relative h-40 sm:h-48 w-40 sm:w-48 rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-slate-900 flex items-center justify-center">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={runnerFirstName ? `${runnerFirstName}, TUMA Runner` : 'TUMA Runner'}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-center p-4 space-y-2">
                  <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center text-2xl font-black">
                    {runnerFirstName ? runnerFirstName[0].toUpperCase() : 'T'}
                  </div>
                  <span className="text-xs font-extrabold text-emerald-200 tracking-wide">
                    {runnerFirstName || 'NRB Vetted'}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Option C "Our services" Grid Cards */}
      <div className="space-y-3">
        <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">Our services</h3>
        <div className="grid grid-cols-2 gap-3">
          {/* Service 1: Shopping */}
          <button
            type="button"
            onClick={() => onSelectCategory && onSelectCategory('grocery_market')}
            className="flex flex-col items-start p-4 rounded-2xl border border-emerald-100 bg-white hover:bg-emerald-50/50 hover:border-emerald-300 transition-all text-left shadow-xs cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 group-hover:text-emerald-800">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <ShoppingCart className="h-4 w-4" />
              </span>
              <span>Shopping</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 font-medium">We buy it & bring it</p>
          </button>

          {/* Service 2: Documents */}
          <button
            type="button"
            onClick={() => onSelectCategory && onSelectCategory('document_courier')}
            className="flex flex-col items-start p-4 rounded-2xl border border-emerald-100 bg-white hover:bg-emerald-50/50 hover:border-emerald-300 transition-all text-left shadow-xs cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 group-hover:text-emerald-800">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <FileText className="h-4 w-4" />
              </span>
              <span>Documents</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 font-medium">Safe courier</p>
          </button>

          {/* Service 3: Queue standing */}
          <button
            type="button"
            onClick={() => onSelectCategory && onSelectCategory('queue_standing')}
            className="flex flex-col items-start p-4 rounded-2xl border border-emerald-100 bg-white hover:bg-emerald-50/50 hover:border-emerald-300 transition-all text-left shadow-xs cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 group-hover:text-emerald-800">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <Hourglass className="h-4 w-4" />
              </span>
              <span>Queue standing</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 font-medium">We hold your place</p>
          </button>

          {/* Service 4: Everyday errands */}
          <button
            type="button"
            onClick={() => onSelectCategory && onSelectCategory('pickup_delivery')}
            className="flex flex-col items-start p-4 rounded-2xl border border-emerald-100 bg-white hover:bg-emerald-50/50 hover:border-emerald-300 transition-all text-left shadow-xs cursor-pointer group"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 group-hover:text-emerald-800">
              <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <span>Everyday errands</span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500 font-medium">Name it, we do it</p>
          </button>
        </div>
      </div>
    </section>
  );
}
