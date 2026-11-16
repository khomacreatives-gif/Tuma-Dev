import React from 'react';
import { 
  ShieldCheck, 
  MapPin, 
  Phone, 
  Mail, 
  MessageCircle, 
  Heart,
  ExternalLink,
  CheckCircle2,
  HelpCircle,
  FileCheck2,
  Info,
  Building2
} from 'lucide-react';
import { TumaLogo } from '../brand/TumaLogo';
import { BRAND, MALAWI_CITIES } from '../../data/tumaData';
import { TrustCentreTab } from '../modals/TrustCentreModal';

interface FooterProps {
  onOpenHireModal: () => void;
  onOpenApplyModal: () => void;
  onOpenEstimatorModal: () => void;
  onOpenPortalModal: (portal: 'customer' | 'runner' | 'admin') => void;
  onOpenRunnerDemo?: () => void;
  onOpenTrackModal?: () => void;
  onOpenTrustCentre: (tab?: TrustCentreTab) => void;
}

export function Footer({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenEstimatorModal,
  onOpenPortalModal,
  onOpenRunnerDemo,
  onOpenTrackModal,
  onOpenTrustCentre,
}: FooterProps) {
  const scrollToSection = (id: string) => {
    const element = document.getElementById(id);
    if (element) {
      const yOffset = -80;
      const y = element.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  return (
    <footer className="bg-slate-950 text-slate-300 pt-16 pb-12 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-slate-800/80">
          {/* Brand & Purpose Column (Spans 2 on lg) */}
          <div className="lg:col-span-2 space-y-4">
            <TumaLogo size="lg" theme="dark" showTagline={true} showParent={true} />
            
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              <strong className="text-white">TUMA</strong> ("Send" in Chichewa) is Malawi's technology prototype connecting busy individuals, households, and businesses with vetted local runners for errands, shopping, and everyday deliveries.
            </p>

            <div className="pt-2 flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Malawi National ID Vetted</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900 text-slate-300 border border-slate-800 font-medium">
                <span>MWK Native Currency</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900 text-amber-300/90 border border-amber-800/50 font-medium">
                <span>Prototype V0.1</span>
              </span>
            </div>

            <div className="pt-2 text-xs text-slate-400 leading-relaxed border-t border-slate-900">
              <p className="font-medium text-slate-300">
                TUMA is a service of <strong className="text-white">{BRAND.parentCompany}</strong>.
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                TUMA V0.1 is an interactive technology prototype demonstrating errand matching workflows. Live payment, transport, and delivery operations will be confirmed before public launch.
              </p>
            </div>
          </div>

          {/* Errand Categories */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
              Errand Services
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Market & Grocery Shopping
                </button>
              </li>
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Document & Urgent Courier
                </button>
              </li>
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Queue Standing (MRA & Passport)
                </button>
              </li>
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Pharmacy & Health Runs
                </button>
              </li>
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Hardware & Spare Parts
                </button>
              </li>
              <li>
                <button onClick={() => scrollToSection('services')} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Custom Errands
                </button>
              </li>
            </ul>
          </div>

          {/* Trust Centre & Service Rules (Step 8A) */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400 font-heading flex items-center space-x-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Trust Centre & Rules</span>
            </h4>
            <ul className="space-y-2.5 text-xs text-slate-400">
              <li>
                <button 
                  onClick={() => onOpenTrustCentre('how_it_works')} 
                  className="hover:text-emerald-300 text-slate-300 transition-colors text-left flex items-center space-x-1.5 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-emerald-500" />
                  <span>How TUMA Works</span>
                </button>
              </li>
              <li>
                <button 
                  onClick={() => onOpenTrustCentre('safety_trust')} 
                  className="hover:text-emerald-300 text-slate-300 transition-colors text-left flex items-center space-x-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Safety & Trust</span>
                </button>
              </li>
              <li>
                <button 
                  onClick={() => onOpenTrustCentre('service_guidelines')} 
                  className="hover:text-emerald-300 text-slate-300 transition-colors text-left flex items-center space-x-1.5 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Service Guidelines</span>
                </button>
              </li>
              <li>
                <button 
                  onClick={() => onOpenTrustCentre('prototype_notice')} 
                  className="hover:text-amber-300 text-slate-300 transition-colors text-left flex items-center space-x-1.5 cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5 text-amber-500" />
                  <span>Prototype Notice</span>
                </button>
              </li>
              <li className="pt-2 border-t border-slate-800 text-[11px] text-slate-500">
                <span>Intended service guidelines by {BRAND.parentCompany}.</span>
              </li>
            </ul>
          </div>

          {/* Quick Platform Links & Architecture */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
              Platform & Demos
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={onOpenHireModal} className="hover:text-emerald-400 transition-colors text-left font-semibold text-emerald-400 cursor-pointer">
                  Hire a Runner Now
                </button>
              </li>
              {onOpenTrackModal && (
                <li>
                  <button onClick={onOpenTrackModal} className="hover:text-emerald-300 text-slate-300 transition-colors text-left flex items-center space-x-1.5 cursor-pointer">
                    <span>Track an Errand (Demo)</span>
                  </button>
                </li>
              )}
              <li>
                <button onClick={onOpenApplyModal} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Apply to Become a Runner
                </button>
              </li>
              {onOpenRunnerDemo && (
                <li>
                  <button onClick={onOpenRunnerDemo} className="hover:text-emerald-300 text-emerald-400 font-medium transition-colors text-left flex items-center space-x-1 cursor-pointer">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>Runner Demo (Task Preview)</span>
                  </button>
                </li>
              )}
              <li>
                <button onClick={onOpenEstimatorModal} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  MWK Fare Calculator
                </button>
              </li>
              <li className="pt-2 border-t border-slate-800 text-[11px]">
                <span className="text-slate-500 block mb-1">Architecture Preview:</span>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => onOpenPortalModal('customer')} className="text-slate-400 hover:text-white underline cursor-pointer">
                    Customer Portal
                  </button>
                  <button onClick={() => onOpenPortalModal('runner')} className="text-slate-400 hover:text-white underline cursor-pointer">
                    Runner Portal
                  </button>
                  <button onClick={() => onOpenPortalModal('admin')} className="text-emerald-400 hover:text-emerald-300 underline font-medium cursor-pointer">
                    TUMA Operations Demo
                  </button>
                </div>
                <div className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">
                  A production Operations Portal would require role-based access and secure authentication.
                </div>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar with Brand Foundation Statement */}
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <span>© {BRAND.year} TUMA Platform.</span>
            <span>•</span>
            <span className="text-slate-400">
              TUMA is a service of <strong className="text-slate-200">{BRAND.parentCompany}</strong>.
            </span>
            <span>•</span>
            <button 
              onClick={() => onOpenTrustCentre('prototype_notice')}
              className="text-emerald-400 hover:underline cursor-pointer font-medium"
            >
              Prototype notice & disclaimer
            </button>
          </div>

          <div className="flex items-center space-x-4">
            <span className="text-slate-500 text-[11px]">
              Lilongwe • Blantyre • Mzuzu • Zomba
            </span>
            <span>•</span>
            <span className="text-emerald-400 font-semibold">
              Proudly Malawian 🇲🇼
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

