import React, { useState } from 'react';
import { 
  X, 
  ArrowLeft, 
  ArrowRight, 
  PlusCircle, 
  UserCheck, 
  ShoppingBag, 
  Package, 
  FileText, 
  HeartPulse, 
  Clock, 
  Wrench, 
  CheckCircle2, 
  KeyRound, 
  Banknote, 
  ShieldCheck, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  MapPin, 
  HelpCircle,
  AlertCircle
} from 'lucide-react';
import { TumaLogo } from '../brand/TumaLogo';
import { TaskCategory } from '../../types';
import { SERVICE_CATEGORIES, BRAND } from '../../data/tumaData';
import { TRAVEL_DISTANCE_OPTIONS, formatMWK } from '../../lib/utils';

export interface HowItWorksViewProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHireModal: (category?: TaskCategory) => void;
  onOpenApplyModal: () => void;
}

export function HowItWorksView({
  isOpen,
  onClose,
  onOpenHireModal,
  onOpenApplyModal,
}: HowItWorksViewProps) {
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  if (!isOpen) return null;

  const toggleFaq = (index: number) => {
    setOpenFaqIndex(openFaqIndex === index ? null : index);
  };

  const faqs = [
    {
      q: 'How do I request a runner?',
      a: 'Click "Request a Runner" anywhere on TUMA. Select the category of your errand, enter the pickup and delivery areas in your city, add any special instructions or item budgets, and confirm your request.',
    },
    {
      q: 'How is my service fee calculated?',
      a: 'TUMA uses an upfront transparent pricing formula: Base Service Fee (minimum K2,500) + Travel Distance Range fee (based on approximate trip distance in km) + Urgency fee (if Express or Scheduled is selected). Additional charges may apply for waiting time or handling (weight-based, fragile care, additional stops). The total service fee is clearly displayed before you dispatch.',
    },
    {
      q: 'What happens if an item is unavailable or prices differ?',
      a: 'If a runner visits a market or store and finds an item out of stock, size differences, or price variance, they submit an in-app Clarification Request. You will receive an alert on your live tracking view where you can provide instructions or alternate brand choices.',
    },
    {
      q: 'Can I track my errand in real time?',
      a: 'Yes. Once a runner accepts your task, you can follow milestone progress through your tracking view: Runner Assigned → Heading to Pickup → Errand In Progress → Ready for Handover.',
    },
    {
      q: 'How does the handover PIN work?',
      a: 'When your errand is created, TUMA generates a secret 4-digit code. This code is isolated and visible only to you. When the runner arrives with your items, verify your delivery and give them your 4-digit PIN. The runner enters the PIN to complete the errand.',
    },
    {
      q: 'What happens if the runner enters the wrong PIN?',
      a: 'The system allows up to 3 PIN attempts. If an incorrect PIN is entered 3 times, the errand is automatically locked for security, and TUMA Operations investigates to ensure packages are not released to the wrong party.',
    },
    {
      q: 'Can I cancel a request?',
      a: 'You can cancel a request free of charge while it is in the "Order Received" status before a runner has accepted it. If a runner is already assigned and heading to pickup, you can submit a cancellation request through the Help options on your tracking card for Operations review.',
    },
    {
      q: 'How do I become a runner with TUMA?',
      a: 'Click "Become a Runner" to submit an application. You will provide your contact information, residential city hub, transport method (motorbike, bicycle, vehicle, or walking), and National ID details. Our team reviews applications and arranges onboarding.',
    },
  ];

  const categoryIcons: Record<string, React.ReactNode> = {
    grocery_market: <ShoppingBag className="w-5 h-5 text-emerald-600" />,
    pickup_delivery: <Package className="w-5 h-5 text-emerald-600" />,
    pharmacy_medical: <HeartPulse className="w-5 h-5 text-emerald-600" />,
    document_courier: <FileText className="w-5 h-5 text-emerald-600" />,
    queue_standing: <Clock className="w-5 h-5 text-emerald-600" />,
    hardware_supplies: <Wrench className="w-5 h-5 text-emerald-600" />,
    personal_errand: <Sparkles className="w-5 h-5 text-emerald-600" />,
  };

  return (
    <div 
      className="fixed inset-0 z-50 bg-slate-900/80 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="How TUMA Works"
    >
      <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <button
                onClick={onClose}
                className="p-2 -ml-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer flex items-center space-x-1.5"
                aria-label="Back to home"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-xs font-bold hidden sm:inline">Back</span>
              </button>
              <div className="h-6 w-px bg-slate-200 hidden sm:block" />
              <TumaLogo size="sm" variant="horizontal" showParent={false} />
            </div>

            <div className="flex items-center space-x-2.5">
              <button
                onClick={() => {
                  onClose();
                  onOpenHireModal();
                }}
                className="px-4 py-2 min-h-[40px] bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-extrabold transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Request a Runner</span>
              </button>

              <button
                onClick={onClose}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
                aria-label="Close page"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="flex-1 max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 sm:py-16 space-y-16 sm:space-y-20">
          
          {/* SECTION A — About TUMA */}
          <section className="space-y-4 text-center max-w-2xl mx-auto">
            <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-emerald-100/80 text-emerald-900 text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-emerald-700" />
              <span>Simple, Reliable Errands Across Malawi</span>
            </div>
            
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-slate-900 tracking-tight font-heading">
              How TUMA Works
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed font-normal">
              TUMA connects busy individuals, families, and businesses with vetted local runners in Lilongwe, Blantyre, Zomba, and Mzuzu to handle daily errands with safety, speed, and transparent pricing.
            </p>
          </section>

          {/* SECTION B — What You Can Request */}
          <section className="space-y-6">
            <div className="border-b border-slate-200 pb-3">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">
                Services Available
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-heading mt-1">
                What you can request with TUMA
              </h2>
              <p className="text-sm text-slate-500 mt-1">
                Choose from popular errand categories tailored to urban life in Malawi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {SERVICE_CATEGORIES.map((cat) => (
                <div 
                  key={cat.id}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs hover:border-emerald-500/40 hover:shadow-xs transition-all flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center">
                      {categoryIcons[cat.id] || <Sparkles className="w-5 h-5 text-emerald-600" />}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-base">{cat.title}</h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{cat.shortDesc}</p>
                    </div>
                  </div>

                  <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                    <span className="text-slate-400">From {formatMWK(cat.basePriceMWK)}</span>
                    <button
                      onClick={() => {
                        onClose();
                        onOpenHireModal(cat.id as TaskCategory);
                      }}
                      className="font-bold text-emerald-700 hover:text-emerald-800 flex items-center space-x-1 cursor-pointer"
                    >
                      <span>Request</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* SECTION C — How It Works (The 3-Step Journey) */}
          <section className="space-y-6">
            <div className="border-b border-slate-200 pb-3">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">
                The Customer Journey
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-heading mt-1">
                Three simple steps to completed errands
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Step 1 */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-2xs space-y-4 relative">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
                  1
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 font-heading">
                    Tell us what you need
                  </h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    Select your errand category, specify pickup and delivery areas, and set any item budgets. See your transparent service fee upfront in Malawian Kwacha.
                  </p>
                </div>
                <div className="pt-2 text-[11px] font-semibold text-emerald-700 flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Upfront pricing shown</span>
                </div>
              </div>

              {/* Step 2 */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-2xs space-y-4 relative">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
                  2
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 font-heading">
                    Connect with a verified runner
                  </h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    A nearby local runner in your city hub accepts your task. Follow real-time milestone updates and respond to questions if items require clarification.
                  </p>
                </div>
                <div className="pt-2 text-[11px] font-semibold text-emerald-700 flex items-center space-x-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Direct updates & clarification</span>
                </div>
              </div>

              {/* Step 3 */}
              <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-2xs space-y-4 relative">
                <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white font-extrabold flex items-center justify-center text-sm shadow-xs">
                  3
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900 font-heading">
                    Check items & confirm with PIN
                  </h3>
                  <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                    When the runner arrives, inspect your delivery or receipt. Share your secret 4-digit handover PIN to complete the errand safely and release confirmation.
                  </p>
                </div>
                <div className="pt-2 text-[11px] font-semibold text-emerald-700 flex items-center space-x-1">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Protected by 4-digit PIN</span>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION D — Pricing and Payments */}
          <section className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-2xs space-y-6">
            <div className="border-b border-slate-100 pb-4">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">
                Clear & Transparent
              </span>
              <h2 className="text-2xl font-bold text-slate-900 font-heading mt-1">
                How pricing works in Malawi Kwacha
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 mt-1">
                No hidden charges or unexpected bargaining. Every task fee is built from clear factors.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-slate-900">
                  <Banknote className="w-4 h-4 text-emerald-600" />
                  <span>The TUMA Service Fee</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Covers the runner’s time and effort. Calculated from:
                </p>
                <ul className="space-y-1 text-slate-600 pl-4 list-disc">
                  <li><strong>Base Service Fee:</strong> Minimum K2,500, varies by task category.</li>
                  <li><strong>Distance Band:</strong> Trip distance estimate across town (from K1,000 for nearby up to K4,800 for longer routes).</li>
                  <li><strong>Urgency:</strong> Standard rate, or optional Express/Scheduled priority.</li>
                  <li><strong>Additional Charges:</strong> Waiting time (1 hour free, then K2,000+/hour) or handling (weight-based K0-K6,250, fragile care, additional stops).</li>
                </ul>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-slate-900">
                  <ShoppingBag className="w-4 h-4 text-emerald-600" />
                  <span>Item Purchase Budget (If Needed)</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  For shopping or market errands where goods must be bought:
                </p>
                <ul className="space-y-1 text-slate-600 pl-4 list-disc">
                  <li>Set your estimated item budget (e.g. K15,000).</li>
                  <li>The runner purchases items and records the actual receipt spend.</li>
                  <li>You review the item spend and change before releasing your PIN.</li>
                </ul>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-xs text-emerald-950 flex items-start space-x-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <strong>Payment Preferences:</strong>
                <span className="text-emerald-900 ml-1">
                  You can specify your preferred payment method when booking, including Mobile Money (Airtel Money or TNM Mpamba) or cash on handover.
                </span>
              </div>
            </div>
          </section>

          {/* SECTION E — Trust and Safety */}
          <section className="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 space-y-6">
            <div className="border-b border-slate-800 pb-4">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider block">
                Security by Design
              </span>
              <h2 className="text-2xl font-bold font-heading mt-1">
                Trust and safety on every delivery
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                TUMA replaces informal roadside courier risks with structured technical and operational safeguards.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-emerald-400">
                  <KeyRound className="w-4 h-4" />
                  <span>Cryptographic Handover PIN</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Every errand is secured by a unique 4-digit code. The runner cannot complete the task or release confirmation until the recipient enters the matching PIN.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>3-Strike Lockout Protection</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  If an incorrect PIN is entered 3 times, the task is locked immediately. Handover cannot proceed without independent TUMA Operations verification.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-slate-800/80 border border-slate-700 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-emerald-400">
                  <MapPin className="w-4 h-4" />
                  <span>Local Hub Alignment</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Errands are restricted to verified runners registered in the same operational city hub (Lilongwe, Blantyre, Zomba, Mzuzu), ensuring local area familiarity.
                </p>
              </div>
            </div>
          </section>

          {/* SECTION F — Frequently Asked Questions */}
          <section className="space-y-6">
            <div className="border-b border-slate-200 pb-3">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">
                Got Questions?
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 font-heading mt-1">
                Frequently asked questions
              </h2>
            </div>

            <div className="divide-y divide-slate-200 border-y border-slate-200">
              {faqs.map((faq, idx) => (
                <div key={idx} className="py-4">
                  <button
                    onClick={() => toggleFaq(idx)}
                    className="w-full text-left flex items-center justify-between text-sm sm:text-base font-bold text-slate-900 hover:text-emerald-700 transition-colors cursor-pointer"
                    aria-expanded={openFaqIndex === idx}
                  >
                    <span>{faq.q}</span>
                    <span className="p-1 rounded-full bg-slate-100 text-slate-600 shrink-0 ml-3">
                      {openFaqIndex === idx ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </span>
                  </button>

                  {openFaqIndex === idx && (
                    <div className="pt-3 pr-6 text-xs sm:text-sm text-slate-600 leading-relaxed animate-in fade-in duration-100">
                      {faq.a}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Bottom Action Card */}
          <section className="bg-emerald-900 text-white rounded-3xl p-8 text-center space-y-4">
            <h3 className="text-2xl font-bold font-heading">
              Ready to send an errand or earn with TUMA?
            </h3>
            <p className="text-xs sm:text-sm text-emerald-100 max-w-lg mx-auto">
              Get started in under 60 seconds. Our verified runners are ready to assist across Lilongwe, Blantyre, Zomba, and Mzuzu.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => {
                  onClose();
                  onOpenHireModal();
                }}
                className="w-full sm:w-auto px-6 py-3 bg-white text-emerald-950 hover:bg-emerald-50 rounded-xl text-xs sm:text-sm font-extrabold transition-all flex items-center justify-center space-x-2 shadow-xs cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Request a Runner Now</span>
              </button>

              <button
                onClick={() => {
                  onClose();
                  onOpenApplyModal();
                }}
                className="w-full sm:w-auto px-6 py-3 bg-emerald-800 hover:bg-emerald-700 border border-emerald-600 text-white rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                <span>Become a Runner</span>
              </button>
            </div>
          </section>

        </main>

        {/* Footer */}
        <footer className="bg-slate-900 text-slate-400 py-6 text-center text-xs border-t border-slate-800">
          <p>© {BRAND.year} TUMA • {BRAND.parentCompany}. Connecting customers and runners across Malawi.</p>
        </footer>
      </div>
    </div>
  );
}
