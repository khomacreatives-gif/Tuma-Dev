import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  HelpCircle,
  FileCheck2,
  Info,
  CheckCircle2,
  Ban,
  AlertTriangle,
  Lock,
  UserCheck,
  ShoppingBag,
  Package,
  HeartHandshake,
  Building2,
  Clock,
  ArrowRight,
  ShieldAlert,
  FileText
} from 'lucide-react';
import { TumaLogo } from '../brand/TumaLogo';
import { BRAND } from '../../data/tumaData';

export type TrustCentreTab = 'how_it_works' | 'safety_trust' | 'service_guidelines' | 'prototype_notice';

interface TrustCentreModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: TrustCentreTab;
  onOpenHireModal?: () => void;
  onOpenApplyModal?: () => void;
}

export function TrustCentreModal({
  isOpen,
  onClose,
  initialTab = 'how_it_works',
  onOpenHireModal,
  onOpenApplyModal,
}: TrustCentreModalProps) {
  const [activeTab, setActiveTab] = useState<TrustCentreTab>(initialTab);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/75 backdrop-blur-xs animate-in fade-in overflow-y-auto">
      <div 
        className="bg-white w-full max-w-4xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto max-h-[94vh] flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 sm:p-6 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <TumaLogo size="sm" variant="mark-only" />
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white font-heading tracking-tight">
                  TUMA Trust Centre
                </h2>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800">
                  Service Framework
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                How the TUMA errand service is intended to operate • A service of {BRAND.parentCompany}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer min-h-[44px] min-w-[44px]"
            aria-label="Close Trust Centre"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="bg-slate-100/90 border-b border-slate-200 px-3 sm:px-6 pt-2 shrink-0 overflow-x-auto scrollbar-none">
          <div className="flex space-x-1 sm:space-x-2 min-w-max">
            <button
              onClick={() => setActiveTab('how_it_works')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === 'how_it_works'
                  ? 'bg-white text-emerald-800 border-t-2 border-emerald-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>How TUMA Works</span>
            </button>

            <button
              onClick={() => setActiveTab('safety_trust')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === 'safety_trust'
                  ? 'bg-white text-emerald-800 border-t-2 border-emerald-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Safety & Trust</span>
            </button>

            <button
              onClick={() => setActiveTab('service_guidelines')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === 'service_guidelines'
                  ? 'bg-white text-emerald-800 border-t-2 border-emerald-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Service Guidelines</span>
            </button>

            <button
              onClick={() => setActiveTab('prototype_notice')}
              className={`px-3.5 py-2.5 rounded-t-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer ${
                activeTab === 'prototype_notice'
                  ? 'bg-white text-emerald-800 border-t-2 border-emerald-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Info className="w-3.5 h-3.5" />
              <span>Prototype Notice</span>
            </button>
          </div>
        </div>

        {/* Tab Content Body (Scrollable) */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6 text-slate-700 text-xs sm:text-sm leading-relaxed">
          
          {/* TAB 1: HOW TUMA WORKS */}
          {activeTab === 'how_it_works' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 text-xs text-emerald-900 space-y-1">
                <div className="font-bold flex items-center space-x-1.5 text-emerald-950">
                  <Info className="w-4 h-4 text-emerald-700" />
                  <span>Intended Service Operation</span>
                </div>
                <p className="text-emerald-800/90 leading-relaxed">
                  This page describes the intended TUMA experience in the prototype. Live service processes will be confirmed before launch.
                </p>
              </div>

              {/* 3 Pillars Grid: For Customers, For Runners, For TUMA */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                
                {/* For Customers */}
                <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200/90 space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                        1
                      </div>
                      <h3 className="font-extrabold text-slate-900 text-sm font-heading">
                        For Customers
                      </h3>
                    </div>

                    <ol className="space-y-2.5 text-xs text-slate-600">
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
                        <span><strong>Describe your errand:</strong> Select category, locations, and time window.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
                        <span><strong>Review estimate & budget:</strong> See upfront service fee & separate item budget.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
                        <span><strong>Track with PIN:</strong> Monitor progress using reference code and 4-digit handover PIN.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">4</span>
                        <span><strong>Confirm completion:</strong> Hand over PIN only upon satisfaction and leave feedback.</span>
                      </li>
                    </ol>
                  </div>

                  {onOpenHireModal && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenHireModal();
                      }}
                      className="w-full mt-2 py-2 px-3 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs"
                    >
                      <span>Request an errand</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* For Runners */}
                <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200/90 space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-xl bg-slate-800 text-white flex items-center justify-center font-bold text-xs">
                        2
                      </div>
                      <h3 className="font-extrabold text-slate-900 text-sm font-heading">
                        For Runners
                      </h3>
                    </div>

                    <ol className="space-y-2.5 text-xs text-slate-600">
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
                        <span><strong>Apply to become a runner:</strong> Submit basic details, location, and transport mode.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
                        <span><strong>Complete onboarding:</strong> Provide Malawi National ID and profile details for vetting.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
                        <span><strong>Review opportunities:</strong> Select nearby tasks that fit your route and schedule.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-slate-200 text-slate-800 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">4</span>
                        <span><strong>Complete safely:</strong> Follow clear instructions and collect the customer handover PIN.</span>
                      </li>
                    </ol>
                  </div>

                  {onOpenApplyModal && (
                    <button
                      onClick={() => {
                        onClose();
                        onOpenApplyModal();
                      }}
                      className="w-full mt-2 py-2 px-3 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs"
                    >
                      <span>Become a runner</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* For TUMA Platform */}
                <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200/90 space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-xl bg-emerald-800 text-white flex items-center justify-center font-bold text-xs">
                        3
                      </div>
                      <h3 className="font-extrabold text-slate-900 text-sm font-heading">
                        For TUMA Operations
                      </h3>
                    </div>

                    <ol className="space-y-2.5 text-xs text-slate-600">
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">1</span>
                        <span><strong>Review requests:</strong> Verify that errand requests match service safety rules.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">2</span>
                        <span><strong>Support coordination:</strong> Facilitate smooth matching and progress updates between parties.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">3</span>
                        <span><strong>Manage issues:</strong> Handle cancellations, delays, and dispute resolution in future service.</span>
                      </li>
                      <li className="flex items-start space-x-2">
                        <span className="w-4 h-4 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">4</span>
                        <span><strong>Continuous vetting:</strong> Maintain community trust and safety standards across urban hubs.</span>
                      </li>
                    </ol>
                  </div>

                  <div className="p-2 bg-slate-100 rounded-xl text-[10px] text-slate-500 text-center font-medium">
                    TUMA coordination framework
                  </div>
                </div>

              </div>

              {/* Step Flow Banner */}
              <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-2 text-xs">
                <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                  <Lock className="w-4 h-4" />
                  <span>The 4-Digit Handover PIN System</span>
                </div>
                <p className="text-slate-300 leading-relaxed text-xs">
                  Every TUMA errand generates a unique, private 4-digit Handover PIN for the customer. The runner only asks for this PIN upon delivering goods, documents, or completing the service. Entering the PIN marks the errand as completed.
                </p>
              </div>
            </div>
          )}

          {/* TAB 2: SAFETY & TRUST */}
          {activeTab === 'safety_trust' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-700 space-y-1">
                <h3 className="font-extrabold text-slate-900 text-sm font-heading flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Calm, Multi-Layered Safety Standards</span>
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  TUMA is designed around accountability, mutual respect, and clear expectations for every errand.
                </p>
              </div>

              <div className="space-y-5">
                
                {/* 1. Customer Safety */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-3">
                  <div className="flex items-center space-x-2.5 text-slate-900 font-extrabold text-sm">
                    <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-xs">
                      A
                    </div>
                    <h4>Customer Safety</h4>
                  </div>
                  
                  <ul className="space-y-2.5 text-xs text-slate-600">
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Keep your handover PIN private:</strong> Never share your 4-digit PIN until the runner is present, items have been inspected, and the task is completed to your satisfaction.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Use clear task details and an approved item budget:</strong> Specify exact shopping lists, brand preferences, or pickup instructions, and set a clear spending ceiling.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Do not share unnecessary personal or financial details in task notes:</strong> Never share passwords, bank credentials, mobile money PINs, or confidential personal information.</span>
                    </li>
                  </ul>
                </div>

                {/* 2. Runner Safety */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-3">
                  <div className="flex items-center space-x-2.5 text-slate-900 font-extrabold text-sm">
                    <div className="w-6 h-6 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center font-bold text-xs">
                      B
                    </div>
                    <h4>Runner Safety</h4>
                  </div>
                  
                  <ul className="space-y-2.5 text-xs text-slate-600">
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Only accept tasks you can complete safely and on time:</strong> Review distance, items, weight, and timing before committing to an errand.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Do not exceed the approved item budget:</strong> Obtain explicit customer approval before making substitutions or purchasing items that exceed the agreed amount.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span><strong>Report unclear, unsafe, or problematic tasks through TUMA’s future support process:</strong> Decline requests that violate safety guidelines or present unexpected risks.</span>
                    </li>
                  </ul>
                </div>

                {/* 3. Task Safety & Emergency Notice */}
                <div className="bg-amber-50/70 rounded-2xl p-5 border border-amber-200/80 space-y-3">
                  <div className="flex items-center space-x-2.5 text-amber-950 font-extrabold text-sm">
                    <div className="w-6 h-6 rounded-lg bg-amber-200 text-amber-900 flex items-center justify-center font-bold text-xs">
                      !
                    </div>
                    <h4>Task Safety & Prototype Scope</h4>
                  </div>
                  
                  <ul className="space-y-2.5 text-xs text-amber-900/90">
                    <li className="flex items-start space-x-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span><strong>TUMA is not an emergency service:</strong> We do not handle medical emergencies, crisis dispatch, or security interventions.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span><strong>For urgent safety concerns:</strong> Please use appropriate local emergency, medical, and support channels immediately.</span>
                    </li>
                    <li className="flex items-start space-x-2">
                      <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span><strong>Prototype limitations:</strong> Prototype features do not provide live monitoring, emergency response, real-time verification, or guaranteed support availability.</span>
                    </li>
                  </ul>
                </div>

              </div>
            </div>
          )}

          {/* TAB 3: SERVICE GUIDELINES */}
          {activeTab === 'service_guidelines' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs text-slate-700 space-y-1">
                <h3 className="font-extrabold text-slate-900 text-sm font-heading flex items-center space-x-2">
                  <FileCheck2 className="w-4 h-4 text-emerald-600" />
                  <span>Permitted & Prohibited Errand Guidelines</span>
                </h3>
                <p className="text-slate-600 leading-relaxed">
                  Clear boundaries ensure a dependable, secure, and respectful experience for both customers and runners across Malawi.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                
                {/* What TUMA is Designed For */}
                <div className="bg-emerald-50/50 rounded-2xl p-5 border border-emerald-200/80 space-y-3.5">
                  <div className="flex items-center space-x-2 text-emerald-950 font-extrabold text-sm">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <h4>What TUMA is designed for</h4>
                  </div>
                  
                  <ul className="space-y-2 text-xs text-emerald-900/90">
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Shopping and groceries:</strong> Fresh market vegetables, supermarkets, local butcheries, and everyday household supplies.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Pickups and deliveries:</strong> Sealed parcel transfers, personal items, keys, gifts, and terminal dispatches.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Pharmacy & health runs:</strong> Over-the-counter items and pre-ordered, paid personal prescription pickups.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Documents & office errands:</strong> Tender submissions, contract drops, stationery, and corporate administrative runs.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Queue standing:</strong> Holding your place in administrative, institutional, or utility lines.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-emerald-100">
                      <span className="font-bold text-emerald-800">•</span>
                      <span><strong>Custom everyday tasks:</strong> Other legitimate, safe domestic or business errands, subject to review.</span>
                    </li>
                  </ul>
                </div>

                {/* Tasks TUMA Should Not Handle */}
                <div className="bg-red-50/50 rounded-2xl p-5 border border-red-200/80 space-y-3.5">
                  <div className="flex items-center space-x-2 text-red-950 font-extrabold text-sm">
                    <Ban className="w-5 h-5 text-red-600" />
                    <h4>Tasks TUMA should not handle</h4>
                  </div>
                  
                  <ul className="space-y-2 text-xs text-red-900/90">
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-red-100">
                      <span className="font-bold text-red-700">✕</span>
                      <span><strong>Illegal activities or goods:</strong> Unlicensed substances, prohibited merchandise, contraband, or unlawful actions.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-red-100">
                      <span className="font-bold text-red-700">✕</span>
                      <span><strong>Unsafe, dangerous, or high-risk tasks:</strong> Hazardous materials, large untransported loads, or hazardous environments.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-red-100">
                      <span className="font-bold text-red-700">✕</span>
                      <span><strong>Specialist qualification tasks:</strong> Work requiring certified trades, medical procedures, or licensed legal representation.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-red-100">
                      <span className="font-bold text-red-700">✕</span>
                      <span><strong>Financial & identity access:</strong> Requests involving bank PINs, ATM cards, security codes, or account passwords.</span>
                    </li>
                    <li className="flex items-start space-x-2 p-2 bg-white/80 rounded-xl border border-red-100">
                      <span className="font-bold text-red-700">✕</span>
                      <span><strong>Unsafe runner tasks:</strong> Any task a runner cannot complete safely, respectfully, or within standard urban conditions.</span>
                    </li>
                  </ul>
                </div>

              </div>

              {/* KHOMA Creatives Policy Note */}
              <div className="p-4 bg-slate-100 rounded-2xl border border-slate-200 text-slate-600 text-xs text-center">
                <p className="italic">
                  “Final service rules and prohibited-task policies will be reviewed and confirmed by {BRAND.parentCompany} before TUMA launches.”
                </p>
              </div>
            </div>
          )}

          {/* TAB 4: PROTOTYPE NOTICE */}
          {activeTab === 'prototype_notice' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-5 text-amber-950 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-sm text-amber-900">
                  <Info className="w-5 h-5 text-amber-700" />
                  <span>TUMA V0.1 Working Prototype Notice</span>
                </div>
                <p className="text-xs text-amber-900 leading-relaxed">
                  TUMA V0.1 is an interactive technology prototype created to demonstrate the core user experience, fare structures, tracking mechanics, and coordination workflow for everyday errands in Malawi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                
                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    <span>No Real Payments</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    No real payments, mobile money transfers, or bank cards are processed, collected, or held by this prototype.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    <span>Runner Applications</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    No runner applications are transmitted to a live review team or background check agency at this prototype stage.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    <span>Simulated Activities</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Demo task references, handover PINs, tracking updates, runner activity, earnings, pricing, and support interactions are simulated.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                  <div className="font-bold text-slate-900 flex items-center space-x-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    <span>City Coverage</span>
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Service coverage shown for Lilongwe, Blantyre, Mzuzu, and Zomba represents prototype coverage planning only.
                  </p>
                </div>

              </div>

              <div className="p-4 bg-slate-900 text-white rounded-2xl space-y-2 text-xs">
                <div className="font-bold text-emerald-400 flex items-center space-x-1.5">
                  <Building2 className="w-4 h-4" />
                  <span>Road to Launch by {BRAND.parentCompany}</span>
                </div>
                <p className="text-slate-300 leading-relaxed text-xs">
                  The product will require further operational, legal, safety, and payment preparation before a public launch in Malawi. TUMA is conceptualized and built with pride by {BRAND.parentCompany}.
                </p>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 text-xs">
          <div className="text-slate-500 text-center sm:text-left">
            <span>TUMA is a service of <strong className="text-slate-700">{BRAND.parentCompany}</strong>.</span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold transition-all cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
