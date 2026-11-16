import React from 'react';
import { 
  ShieldCheck, 
  FileCheck, 
  UserCheck2, 
  Bike, 
  KeyRound, 
  Lock, 
  CheckCircle,
  AlertCircle
} from 'lucide-react';
import { VERIFICATION_STEPS } from '../../data/tumaData';

interface SafetyVerificationSectionProps {
  onOpenTrustCentre?: (tab?: 'safety_trust' | 'service_guidelines') => void;
}

export function SafetyVerificationSection({ onOpenTrustCentre }: SafetyVerificationSectionProps = {}) {
  const securityFeatures = [
    {
      title: 'Malawi National Registration Bureau (NRB) Match',
      desc: 'We verify the applicant’s official National Identity Card directly to ensure zero anonymous accounts.',
    },
    {
      title: 'Police Clearance & Character Vetting',
      desc: 'All runners must submit a verified Police Clearance certificate from the Malawi Police Service.',
    },
    {
      title: 'Mandatory Hub Orientation & Code of Conduct',
      desc: 'Runners attend physical onboarding at our city hubs on customer etiquette, confidentiality, and package safety.',
    },
    {
      title: 'One-Time 4-Digit Handover Security PIN',
      desc: 'Runners cannot claim payment or mark errands delivered until the recipient gives them the one-time PIN.',
    },
  ];

  return (
    <section id="safety" className="py-20 bg-white border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>Safety & Verification Protocol</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight font-heading">
            How we verify every TUMA runner
          </h2>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Your trust is our most valuable asset. The TUMA pilot establishes rigorous multi-stage physical and legal vetting protocols for runner onboarding prior to full public service.
          </p>
        </div>

        {/* 4-Step Verification Grid */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {VERIFICATION_STEPS.map((step) => (
            <div
              key={step.step}
              className="bg-slate-50 border border-slate-200 rounded-3xl p-6 relative flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-4">
                  <span className="text-3xl font-extrabold text-emerald-600 font-heading">
                    {step.step}
                  </span>
                  <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs font-bold">
                    ✓
                  </div>
                </div>

                <h3 className="text-base font-bold text-slate-900 font-heading mb-2">
                  {step.title}
                </h3>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {step.desc}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-200/60 text-[11px] text-emerald-700 font-semibold flex items-center space-x-1">
                <CheckCircle className="w-3.5 h-3.5" />
                <span>Pilot Protocol</span>
              </div>
            </div>
          ))}
        </div>

        {/* Security Highlight Box */}
        <div className="mt-14 bg-emerald-950 text-white rounded-3xl p-8 sm:p-10 relative overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-center relative z-10">
            <div className="lg:col-span-2 space-y-4">
              <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                <Lock className="w-3.5 h-3.5" />
                <span>Zero Anonymity Protocol</span>
              </div>

              <h3 className="text-2xl sm:text-3xl font-extrabold font-heading">
                Peace of mind with 4-Digit Handover PINs
              </h3>

              <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
                Whether you are sending high-value tenders across town or ordering medicines, our system issues a unique 4-digit code to the recipient. The runner cannot complete the task or release funds until the recipient validates the package.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {securityFeatures.map((f, i) => (
                  <div key={i} className="flex items-start space-x-2 text-xs text-emerald-200">
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{f.title}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Visual Security Code Demonstration */}
            <div className="bg-emerald-900/80 border border-emerald-700/60 rounded-2xl p-6 text-center space-y-4 shadow-xl">
              <div className="text-xs uppercase tracking-wider text-emerald-300 font-bold">
                Verification Handover Preview
              </div>
              <div className="text-4xl font-extrabold tracking-widest text-white font-mono bg-emerald-950/90 py-3 px-4 rounded-xl border border-emerald-600/50 shadow-inner">
                8 4 2 9
              </div>
              <div className="text-[11px] text-emerald-200">
                Single-use recipient code generated upon errand assignment.
              </div>
              <div className="text-[10px] text-emerald-400 font-semibold flex items-center justify-center space-x-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Secure Handover Protocol</span>
              </div>
              {onOpenTrustCentre && (
                <button
                  onClick={() => onOpenTrustCentre('safety_trust')}
                  className="w-full py-2 px-3 bg-emerald-800/90 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all border border-emerald-600/60 cursor-pointer shadow-2xs"
                >
                  View Safety & Trust Guidelines
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
