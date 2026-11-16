import React from 'react';
import { 
  PlusCircle, 
  ArrowRight, 
  ArrowDown,
  ShieldCheck, 
  KeyRound, 
  Clock, 
  MapPin, 
  UserCheck
} from 'lucide-react';
import { TaskCategory } from '../../types';

interface HeroSectionProps {
  onOpenHireModal: (category?: TaskCategory) => void;
  onOpenApplyModal: () => void;
  onOpenEstimatorModal?: () => void;
  onOpenRunnerDemo?: () => void;
  onOpenTrackModal?: () => void;
  onOpenHowItWorks?: () => void;
}

export function HeroSection({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenHowItWorks,
}: HeroSectionProps) {
  const handleHowItWorksClick = () => {
    if (onOpenHowItWorks) {
      onOpenHowItWorks();
    } else {
      const element = document.getElementById('how-it-works');
      if (element) {
        const yOffset = -80;
        const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
        window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }
  };

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-emerald-950 via-slate-950 to-slate-900 text-white pt-14 pb-20 sm:pt-20 sm:pb-28">
      {/* Background glow accents */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10 text-center">
        {/* Malawi Badge */}
        <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold mb-6">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>TUMA — Errand Delivery in Malawi</span>
        </div>

        {/* Main Display Headline */}
        <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight leading-[1.15] font-heading max-w-4xl mx-auto text-white">
          Everyday errands across Malawi, handled with care.
        </h1>

        {/* Supporting text */}
        <p className="mt-5 text-base sm:text-lg md:text-xl text-slate-300 leading-relaxed max-w-2xl mx-auto font-normal">
          Get help with everyday errands, shopping and deliveries through TUMA.
        </p>

        {/* Action CTAs */}
        <div className="mt-8 sm:mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5 max-w-md mx-auto">
          {/* Primary Action: Request a Runner */}
          <button
            id="hero-request-runner-btn"
            onClick={() => onOpenHireModal()}
            className="w-full sm:w-auto min-h-[50px] px-8 py-3.5 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-2xl font-extrabold text-sm sm:text-base shadow-lg shadow-emerald-500/25 transition-all flex items-center justify-center space-x-2.5 cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            <PlusCircle className="w-5 h-5 text-slate-950 shrink-0" />
            <span>Request a Runner</span>
            <ArrowRight className="w-4 h-4 text-slate-950 shrink-0" />
          </button>

          {/* Secondary Action: How It Works */}
          <button
            id="hero-how-it-works-btn"
            onClick={handleHowItWorksClick}
            className="w-full sm:w-auto min-h-[50px] px-6 py-3.5 bg-slate-900/80 hover:bg-slate-800 active:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white rounded-2xl font-bold text-sm transition-all flex items-center justify-center space-x-2 cursor-pointer focus-visible:ring-2 focus-visible:ring-emerald-400"
          >
            <span>How It Works</span>
            <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>

        {/* Discreet Runner Link */}
        <div className="mt-6">
          <button
            onClick={onOpenApplyModal}
            className="inline-flex items-center space-x-1.5 text-xs sm:text-sm text-slate-400 hover:text-emerald-300 transition-colors cursor-pointer py-1"
          >
            <UserCheck className="w-4 h-4 text-emerald-400" />
            <span>Want to earn with TUMA? <strong>Become a Runner.</strong></span>
          </button>
        </div>

        {/* Key Trust Signals (Simple, non-repetitive) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-12 pt-10 border-t border-slate-800/80 text-left">
          <div className="bg-slate-900/50 border border-slate-800/90 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Verified Runners</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Local couriers vetted for reliability
            </p>
          </div>

          <div className="bg-slate-900/50 border border-slate-800/90 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
              <KeyRound className="w-4 h-4 shrink-0" />
              <span>PIN Handover</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Package released only when you confirm
            </p>
          </div>

          <div className="bg-slate-900/50 border border-slate-800/90 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
              <Clock className="w-4 h-4 shrink-0" />
              <span>Clear Pricing</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Upfront fees shown in Malawian Kwacha
            </p>
          </div>

          <div className="bg-slate-900/50 border border-slate-800/90 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center space-x-1.5 text-emerald-400 text-xs font-bold">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>Malawi Hubs</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-tight">
              Lilongwe, Blantyre, Zomba, Mzuzu
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

