import React, { useState } from 'react';
import { 
  FileEdit, 
  UserCheck, 
  MapPin, 
  KeyRound, 
  Banknote, 
  ShieldCheck, 
  Smartphone, 
  CheckCircle2, 
  ArrowRight,
  Sparkles
} from 'lucide-react';

interface HowItWorksSectionProps {
  onOpenHireModal: () => void;
  onOpenApplyModal: () => void;
  onOpenRunnerDemo?: () => void;
}

export function HowItWorksSection({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenRunnerDemo,
}: HowItWorksSectionProps) {
  const [activeTab, setActiveTab] = useState<'customer' | 'runner'>('customer');

  const customerSteps = [
    {
      step: '01',
      title: 'Post your task & details',
      desc: 'Describe what you need done—groceries, documents, standing in line, or pickups. Set your pickup and drop-off areas in Malawi and specify your budget.',
      icon: <FileEdit className="w-5 h-5 text-emerald-600" />,
      badge: 'Takes 1 minute',
    },
    {
      step: '02',
      title: 'Match with a verified runner',
      desc: 'Our dispatch system connects you with a nearby runner with an active Malawi National ID and transport (motorbike, bicycle, or vehicle).',
      icon: <UserCheck className="w-5 h-5 text-emerald-600" />,
      badge: 'ID Verified Pilot',
    },
    {
      step: '03',
      title: 'Milestone tracking & direct communication',
      desc: 'Follow simulated runner progress in this prototype. In future releases, receive photo receipts from stores and call or chat directly via phone or WhatsApp.',
      icon: <Smartphone className="w-5 h-5 text-emerald-600" />,
      badge: 'Direct Updates',
    },
    {
      step: '04',
      title: '4-Digit PIN handover & payment',
      desc: 'Review items on delivery and provide your 4-digit security PIN to complete the errand. Pay securely via Mobile Money (Airtel/Mpamba) or cash.',
      icon: <KeyRound className="w-5 h-5 text-emerald-600" />,
      badge: 'Zero Risk Handover',
    },
  ];

  const runnerSteps = [
    {
      step: '01',
      title: 'Apply with Malawi National ID',
      desc: 'Submit your contact info, residential area (Lilongwe, Blantyre, etc.), transport method, and official NRB National ID card.',
      icon: <FileEdit className="w-5 h-5 text-emerald-600" />,
      badge: 'Free Application',
    },
    {
      step: '02',
      title: 'In-person hub orientation',
      desc: 'Attend a brief briefing at our local city hub. We verify your physical documents, inspect your vehicle/gear, and train you on customer standards.',
      icon: <ShieldCheck className="w-5 h-5 text-emerald-600" />,
      badge: 'Physical Vetting',
    },
    {
      step: '03',
      title: 'Accept tasks on your schedule',
      desc: 'View available tasks in your neighborhood. Accept errands that fit your route and schedule with upfront transparent MWK earnings.',
      icon: <MapPin className="w-5 h-5 text-emerald-600" />,
      badge: 'Flexible Hours',
    },
    {
      step: '04',
      title: 'Prompt weekly MWK payouts',
      desc: 'Keep 88% of all task fares plus 100% of customer tips. Receive prompt payouts directly to your Airtel Money or TNM Mpamba account.',
      icon: <Banknote className="w-5 h-5 text-emerald-600" />,
      badge: 'Airtel & Mpamba Payouts',
    },
  ];

  const steps = activeTab === 'customer' ? customerSteps : runnerSteps;

  return (
    <section id="how-it-works" className="py-20 bg-slate-50 border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-2xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-100/80 text-emerald-800 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
            <span>Simple, Transparent Workflow</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight font-heading">
            How TUMA works
          </h2>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            Whether you need a task handled today or you are looking to earn dignified income as a verified courier, TUMA keeps the process fast, safe, and transparent.
          </p>

          {/* Interactive Role Switcher Tabs */}
          <div className="pt-4 flex justify-center">
            <div className="inline-flex p-1 bg-slate-200/80 rounded-2xl">
              <button
                id="tab-how-customer"
                onClick={() => setActiveTab('customer')}
                className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  activeTab === 'customer'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                For Customers & Businesses
              </button>
              <button
                id="tab-how-runner"
                onClick={() => setActiveTab('runner')}
                className={`px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                  activeTab === 'runner'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                For Runners (Earn MWK)
              </button>
            </div>
          </div>
        </div>

        {/* Steps Grid */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {steps.map((item, idx) => (
            <div
              key={item.step}
              className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-2xs hover:border-emerald-500/40 hover:shadow-md transition-all flex flex-col justify-between relative group"
            >
              <div>
                {/* Step number badge & icon */}
                <div className="flex items-center justify-between mb-4">
                  <span className="text-2xl font-extrabold text-emerald-600 font-heading">
                    {item.step}
                  </span>
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center">
                    {item.icon}
                  </div>
                </div>

                <div className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold uppercase tracking-wider mb-2">
                  {item.badge}
                </div>

                <h3 className="text-base font-bold text-slate-900 font-heading mb-2">
                  {item.title}
                </h3>

                <p className="text-xs text-slate-600 leading-relaxed">
                  {item.desc}
                </p>
              </div>

              {idx < steps.length - 1 && (
                <div className="hidden lg:block absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white border border-slate-200 text-slate-400 flex items-center justify-center shadow-2xs text-[10px]">
                  →
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Bottom Context Callout */}
        <div className="mt-12 max-w-2xl mx-auto bg-emerald-900 text-white rounded-3xl p-6 text-center space-y-3">
          <h4 className="text-base sm:text-lg font-bold font-heading">
            {activeTab === 'customer'
              ? 'Ready to get your errand handled today?'
              : 'Want to become your own boss and earn in Malawi?'}
          </h4>
          <p className="text-xs text-emerald-100 max-w-lg mx-auto">
            {activeTab === 'customer'
              ? 'Post your errand in under 60 seconds with transparent pricing and zero upfront hidden charges.'
              : 'Join dozens of verified runners earning fair, consistent income across Lilongwe, Blantyre, Zomba, and Mzuzu.'}
          </p>
          <div className="pt-2">
            {activeTab === 'customer' ? (
              <button
                onClick={onOpenHireModal}
                className="px-6 py-2.5 bg-white text-emerald-950 hover:bg-emerald-50 rounded-xl text-xs font-bold transition-all inline-flex items-center space-x-2 cursor-pointer shadow-sm"
              >
                <span>Post Task Now</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  onClick={onOpenApplyModal}
                  className="px-6 py-2.5 bg-emerald-400 text-slate-950 hover:bg-emerald-300 rounded-xl text-xs font-bold transition-all inline-flex items-center space-x-2 cursor-pointer shadow-sm"
                >
                  <span>Apply as a Runner</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {onOpenRunnerDemo && (
                  <button
                    onClick={onOpenRunnerDemo}
                    className="px-4 py-2.5 bg-emerald-950/80 hover:bg-emerald-950 text-emerald-200 border border-emerald-700/60 rounded-xl text-xs font-semibold transition-all inline-flex items-center space-x-1.5 cursor-pointer"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Runner Demo</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
