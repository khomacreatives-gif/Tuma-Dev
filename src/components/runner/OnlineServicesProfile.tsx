import React, { useState } from 'react';
import {
  FileText,
  BookOpen,
  Code,
  Zap,
  Star,
  Clock,
  DollarSign,
  CheckCircle2,
  ArrowRight,
  Briefcase,
  Award,
  TrendingUp,
  ChevronDown,
} from 'lucide-react';
import { OnlineServiceProfile, OnlineServiceType } from '../../types';
import { formatMWK } from '../../lib/utils';

interface OnlineServicesProfileProps {
  profile: OnlineServiceProfile;
  runnerName: string;
  runnerRating: number;
  onBookService?: () => void;
  className?: string;
}

const SERVICE_DETAILS: Record<
  OnlineServiceType,
  {
    icon: React.ReactNode;
    title: string;
    description: string;
    examples: string[];
    emoji: string;
  }
> = {
  proposal_writing: {
    icon: <FileText className="w-8 h-8" />,
    title: 'Proposal Writing',
    description: 'Professional business proposals for projects and tenders',
    examples: [
      'Project proposals',
      'Business tenders',
      'Grant applications',
    ],
    emoji: '📋',
  },
  bid_documents: {
    icon: <Briefcase className="w-8 h-8" />,
    title: 'Bid Documents',
    description: 'Complete bid packages for government and corporate tenders',
    examples: ['Government bids', 'Corporate tenders', 'RFP responses'],
    emoji: '🏆',
  },
  letters_cv: {
    icon: <FileText className="w-8 h-8" />,
    title: 'Letters & CVs',
    description: 'Professional resumes, cover letters, and correspondence',
    examples: [
      'CV writing',
      'Cover letters',
      'Professional letters',
    ],
    emoji: '💼',
  },
  school_work: {
    icon: <BookOpen className="w-8 h-8" />,
    title: 'School Work',
    description: 'Academic assistance including essays and research papers',
    examples: [
      'Essays',
      'Research papers',
      'Study guides',
    ],
    emoji: '🎓',
  },
  document_editing: {
    icon: <FileText className="w-8 h-8" />,
    title: 'Document Editing',
    description: 'Professional editing and proofreading services',
    examples: [
      'Proofreading',
      'Editing',
      'Formatting',
    ],
    emoji: '✏️',
  },
  research: {
    icon: <BookOpen className="w-8 h-8" />,
    title: 'Research',
    description: 'In-depth research and analysis on various topics',
    examples: [
      'Topic research',
      'Data analysis',
      'Literature reviews',
    ],
    emoji: '🔍',
  },
  data_entry: {
    icon: <Code className="w-8 h-8" />,
    title: 'Data Entry',
    description: 'Fast and accurate data entry and management',
    examples: [
      'Spreadsheet entry',
      'Database input',
      'Form filling',
    ],
    emoji: '📊',
  },
  other_online: {
    icon: <Zap className="w-8 h-8" />,
    title: 'Other Online Work',
    description: 'Various other digital services',
    examples: [
      'Custom requests',
      'Special projects',
      'Consultation',
    ],
    emoji: '⚡',
  },
};

export function OnlineServicesProfile({
  profile,
  runnerName,
  runnerRating,
  onBookService,
  className = '',
}: OnlineServicesProfileProps) {
  const [selectedService, setSelectedService] = useState<OnlineServiceType | null>(
    profile.services[0] || null
  );
  const [quantity, setQuantity] = useState(1);

  const selectedServiceDetail = selectedService
    ? SERVICE_DETAILS[selectedService]
    : null;

  const estimatedCost = quantity * profile.hourlyRateMWK * (profile.turnaroundTimeHours || 1);

  return (
    <div className={`space-y-6 ${className}`}>
      {/* Hero Banner */}
      <div className="relative bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 rounded-3xl overflow-hidden">
        {/* Animated background */}
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-0 right-0 w-96 h-96 bg-white rounded-full blur-3xl" />
          <div className="absolute bottom-0 left-0 w-80 h-80 bg-white rounded-full blur-3xl" />
        </div>

        <div className="relative px-6 sm:px-8 py-8 sm:py-12 text-white">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-16 h-16 rounded-2xl bg-white/20 flex items-center justify-center text-3xl">
              💻
            </div>
            <div>
              <h1 className="text-3xl sm:text-4xl font-black">
                Online Services
              </h1>
              <p className="text-white/80">by {runnerName}</p>
            </div>
          </div>

          <p className="text-white/90 max-w-2xl mb-6">
            Get professional digital work done from anywhere. Fast turnaround,
            affordable rates, and guaranteed quality. ✨
          </p>

          {/* Key Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Star className="w-5 h-5 fill-yellow-300 text-yellow-300" />
                <span className="text-sm font-bold">{runnerRating.toFixed(1)}/5</span>
              </div>
              <p className="text-xs text-white/80">Rated by customers</p>
            </div>

            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Clock className="w-5 h-5" />
                <span className="text-sm font-bold">
                  {profile.turnaroundTimeHours}h avg
                </span>
              </div>
              <p className="text-xs text-white/80">Turnaround time</p>
            </div>

            <div className="bg-white/10 backdrop-blur-sm border border-white/20 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <DollarSign className="w-5 h-5" />
                <span className="text-sm font-bold">
                  {formatMWK(profile.hourlyRateMWK)}
                </span>
              </div>
              <p className="text-xs text-white/80">Per hour</p>
            </div>
          </div>
        </div>
      </div>

      {/* Services Grid */}
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">Available Services</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {profile.services.map((service: OnlineServiceType) => {
            const detail = SERVICE_DETAILS[service];
            const isSelected = selectedService === service;

            return (
              <button
                key={`service-${service}`}
                onClick={() => setSelectedService(service)}
                className={`p-4 rounded-2xl border-2 transition-all text-left group ${
                  isSelected
                    ? 'border-purple-500 bg-purple-50'
                    : 'border-slate-200 bg-white hover:border-purple-300'
                }`}
              >
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center mb-3 transition-all ${
                    isSelected
                      ? 'bg-purple-500 text-white'
                      : 'bg-slate-100 text-slate-600 group-hover:bg-purple-100'
                  }`}
                >
                  <span className="text-2xl">{detail.emoji}</span>
                </div>

                <h3 className="font-bold text-slate-900 mb-1 group-hover:text-purple-600 transition-colors">
                  {detail.title}
                </h3>
                <p className="text-sm text-slate-600">{detail.description}</p>

                {isSelected && (
                  <div className="mt-3 pt-3 border-t border-purple-200 flex items-center gap-2 text-xs font-bold text-purple-600">
                    <CheckCircle2 className="w-4 h-4" />
                    Selected
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Service Details */}
      {selectedServiceDetail && (
        <div className="bg-gradient-to-br from-purple-50 to-indigo-50 border-2 border-purple-200 rounded-2xl p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Details */}
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900 mb-2">
                  {selectedServiceDetail.title}
                </h3>
                <p className="text-slate-700">
                  {selectedServiceDetail.description}
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-900 mb-2 text-sm uppercase tracking-wide">
                  What's Included:
                </h4>
                <ul className="space-y-2">
                  {selectedServiceDetail.examples.map((example: string, idx: number) => (
                    <li
                      key={idx}
                      className="flex items-center gap-2 text-sm text-slate-700"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>{example}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {profile.revisonPolicy && (
                <div className="bg-white rounded-xl p-3 border border-purple-200">
                  <p className="text-xs text-slate-600">
                    <span className="font-bold">Revisions:</span>{' '}
                    {profile.revisonPolicy}
                  </p>
                </div>
              )}
            </div>

            {/* Booking Card */}
            <div className="bg-white rounded-2xl border-2 border-purple-300 p-6 flex flex-col justify-between">
              <div className="space-y-4">
                <h4 className="font-bold text-slate-900">Quick Quote</h4>

                {/* Quantity selector */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-2">
                    Number of Tasks
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center font-bold text-slate-600 transition-all"
                    >
                      −
                    </button>
                    <input
                      type="number"
                      value={quantity}
                      onChange={(e) =>
                        setQuantity(Math.max(1, parseInt(e.target.value) || 1))
                      }
                      className="w-16 px-3 py-2 text-center border border-slate-300 rounded-lg font-bold"
                    />
                    <button
                      onClick={() => setQuantity(quantity + 1)}
                      className="w-10 h-10 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center font-bold text-slate-600 transition-all"
                    >
                      +
                    </button>
                  </div>
                </div>

                {/* Price Breakdown */}
                <div className="space-y-2 bg-slate-50 rounded-xl p-3">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">
                      {quantity} × {formatMWK(profile.hourlyRateMWK)}/hr
                    </span>
                    <span className="font-bold text-slate-900">
                      {formatMWK(estimatedCost)}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-bold">
                    <span>Total estimate:</span>
                    <span className="text-lg text-purple-600">
                      {formatMWK(estimatedCost)}
                    </span>
                  </div>
                </div>

                {/* Features */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>Payment upon completion</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span>Money-back guarantee</span>
                  </div>
                </div>
              </div>

              {/* CTA Button */}
              <button
                onClick={onBookService}
                className="w-full mt-4 px-4 py-3 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-600 hover:to-indigo-700 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 group shadow-lg hover:shadow-xl"
              >
                <span>Book Now</span>
                <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Portfolio Section */}
      {profile.portfolio && profile.portfolio.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-slate-900">Portfolio</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {profile.portfolio.map((item, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200 rounded-xl p-4 hover:shadow-md transition-all cursor-pointer group"
              >
                <div className="aspect-video bg-gradient-to-br from-slate-200 to-slate-300 rounded-lg mb-3 flex items-center justify-center overflow-hidden">
                  <img
                    src={item}
                    alt={`Portfolio item ${idx + 1}`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <p className="text-sm font-bold text-slate-700">
                  Sample {idx + 1}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Certifications */}
      {profile.certifications && profile.certifications.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-2xl font-bold text-slate-900">Credentials</h2>
          <div className="space-y-2">
            {profile.certifications.map((cert, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg"
              >
                <Award className="w-5 h-5 text-emerald-600 shrink-0" />
                <span className="font-medium text-slate-900">{cert}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FAQ Section */}
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-slate-900">FAQ</h2>
        <div className="space-y-3">
          {[
            {
              q: 'How long does it take?',
              a: `Usually ${profile.turnaroundTimeHours} hours from acceptance, depending on complexity.`,
            },
            {
              q: 'Can I request revisions?',
              a: `Yes! ${profile.revisonPolicy || '2 free revisions included. Additional revisions at K500 each.'}`,
            },
            {
              q: 'What if I\'m not satisfied?',
              a: 'Full money-back guarantee within 48 hours if not satisfied.',
            },
            {
              q: 'How do we communicate?',
              a: 'Through TUMA in-app messaging with real-time updates on your project status.',
            },
          ].map((item, idx) => (
            <details
              key={idx}
              className="group bg-white border border-slate-200 rounded-lg p-4 cursor-pointer hover:border-slate-300 transition-all"
            >
              <summary className="font-bold text-slate-900 flex items-center justify-between">
                {item.q}
                <ChevronDown className="w-5 h-5 group-open:rotate-180 transition-transform" />
              </summary>
              <p className="text-slate-700 mt-3">{item.a}</p>
            </details>
          ))}
        </div>
      </div>

      {/* Fun Trust Banner */}
      <div className="bg-gradient-to-r from-green-50 to-emerald-50 border-2 border-green-300 rounded-2xl p-6 text-center">
        <h3 className="font-black text-2xl text-slate-900 mb-2">
          ✨ Quality Guaranteed ✨
        </h3>
        <p className="text-slate-700 mb-4">
          Every project includes a satisfaction guarantee. If you\'re not happy,
          you get 100% of your money back. That\'s the TUMA promise!
        </p>
        <div className="flex flex-wrap justify-center gap-3 text-sm font-bold text-slate-700">
          <span className="px-3 py-1 bg-white rounded-full">🛡️ Protected</span>
          <span className="px-3 py-1 bg-white rounded-full">⚡ Fast</span>
          <span className="px-3 py-1 bg-white rounded-full">💯 Quality</span>
          <span className="px-3 py-1 bg-white rounded-full">🚀 Easy</span>
        </div>
      </div>
    </div>
  );
}
