import React from 'react';
import { 
  ShieldCheck, 
  CheckCircle2,
  HelpCircle,
  FileCheck2,
  Mail,
  MapPin
} from 'lucide-react';
import { TumaLogo } from '../brand/TumaLogo';
import { BRAND } from '../../data/tumaData';
import { TrustCentreTab } from '../modals/TrustCentreModal';

interface FooterProps {
  onOpenHireModal: () => void;
  onOpenApplyModal: () => void;
  onOpenEstimatorModal?: () => void;
  onOpenPortalModal: (portal: 'customer' | 'runner' | 'admin') => void;
  onOpenTrackModal?: () => void;
  onOpenTrustCentre: (tab?: TrustCentreTab) => void;
  onOpenKhomaModal?: () => void;
}

export function Footer({
  onOpenHireModal,
  onOpenApplyModal,
  onOpenEstimatorModal,
  onOpenTrustCentre,
  onOpenKhomaModal,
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
    <footer className="bg-slate-950 text-slate-300 pt-16 pb-12 border-t border-slate-800 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main Footer Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-10 pb-12 border-b border-slate-800/80">
          {/* Brand & Purpose Column (Spans 2 on lg) */}
          <div className="lg:col-span-2 space-y-4">
            <TumaLogo size="lg" theme="dark" showTagline={true} showParent={true} />
            
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm">
              <strong className="text-white">TUMA</strong> ("Send" in Chichewa) connects busy individuals, households, and businesses in Malawi with vetted local runners for errands, shopping, and everyday deliveries.
            </p>

            <div className="space-y-2 text-xs text-slate-400 pt-1">
              <div className="flex items-center space-x-2">
                <Mail className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>General Inquiries: <strong className="text-white">info@tumamw.com</strong></span>
              </div>
              <div className="flex items-center space-x-2">
                <Mail className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Support & Disputes: <strong className="text-white">support@tumamw.com</strong></span>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap gap-2 text-xs">
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Malawi National ID Vetted</span>
              </span>
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-900 text-slate-300 border border-slate-800 font-medium">
                <span>MWK Native Currency</span>
              </span>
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
                  Custom Errands
                </button>
              </li>
            </ul>
          </div>

          {/* Trust Centre & Service Rules */}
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
            </ul>
          </div>

          {/* Quick Platform Links */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
              Platform & Runners
            </h4>
            <ul className="space-y-2 text-xs text-slate-400">
              <li>
                <button onClick={onOpenHireModal} className="hover:text-emerald-400 transition-colors text-left font-semibold text-emerald-400 cursor-pointer">
                  Hire a Runner Now
                </button>
              </li>
              <li>
                <button onClick={onOpenApplyModal} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  Apply to Become a Runner
                </button>
              </li>
              <li>
                <button onClick={onOpenEstimatorModal} className="hover:text-emerald-400 transition-colors text-left cursor-pointer">
                  MWK Fare Calculator
                </button>
              </li>
              <li className="pt-3 border-t border-slate-800 text-[11px]">
                <a href="/login_admin" className="text-emerald-400 hover:text-emerald-300 font-bold underline cursor-pointer flex items-center gap-1">
                  <span>🔒 Admin Login Portal</span>
                </a>
                <div className="text-[10px] text-slate-500 mt-1">
                  Restricted access for authorized Operations & Finance administrators.
                </div>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar with Brand Foundation Statement */}
        <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
            <span>© {BRAND.year} TUMA Platform. All rights reserved.</span>
            <span>•</span>
            <span className="text-slate-400">
              A service of {onOpenKhomaModal ? <button type="button" onClick={onOpenKhomaModal} className="text-slate-200 underline hover:text-white cursor-pointer font-bold"><strong>{BRAND.parentCompany}</strong></button> : <strong className="text-slate-200">{BRAND.parentCompany}</strong>}.
            </span>
          </div>

          <div className="flex items-center space-x-4">
            <span className="text-slate-500 text-[11px] flex items-center gap-1">
              <MapPin className="w-3 h-3 text-emerald-500" />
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
