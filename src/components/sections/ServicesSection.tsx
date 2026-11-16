import React from 'react';
import { 
  ShoppingBag, 
  FileText, 
  Clock, 
  HeartPulse, 
  Wrench, 
  Sparkles, 
  PlusCircle, 
  ArrowRight,
  Check
} from 'lucide-react';
import { SERVICE_CATEGORIES } from '../../data/tumaData';
import { TaskCategory } from '../../types';
import { formatMWK, MINIMUM_SERVICE_FEE_MWK } from '../../lib/utils';

interface ServicesSectionProps {
  onSelectCategory: (category: TaskCategory) => void;
}

export function ServicesSection({ onSelectCategory }: ServicesSectionProps) {
  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'ShoppingBag':
        return <ShoppingBag className="w-5 h-5" />;
      case 'FileText':
        return <FileText className="w-5 h-5" />;
      case 'Clock':
        return <Clock className="w-5 h-5" />;
      case 'HeartPulse':
        return <HeartPulse className="w-5 h-5" />;
      case 'Wrench':
        return <Wrench className="w-5 h-5" />;
      default:
        return <Sparkles className="w-5 h-5" />;
    }
  };

  return (
    <section id="services" className="py-20 bg-white border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-100">
            <span>Everyday Task Marketplace</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-900 tracking-tight font-heading">
            What can a TUMA runner do for you?
          </h2>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            From crowded open markets to corporate document courier runs, our vetted runners are on the ground across Malawi to save your time and fuel.
          </p>
        </div>

        {/* Categories Grid */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-7">
          {SERVICE_CATEGORIES.map((service) => (
            <div
              key={service.id}
              className="bg-slate-50/70 hover:bg-white rounded-3xl p-6 border border-slate-200/90 hover:border-emerald-500/50 shadow-2xs hover:shadow-lg transition-all duration-200 flex flex-col justify-between group"
            >
              <div>
                {/* Header with Icon and Base Fare */}
                <div className="flex items-start justify-between mb-4">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                    {getCategoryIcon(service.iconName)}
                  </div>

                  <div className="text-right">
                    <span className="text-[11px] text-slate-500 block font-medium">Illustrative estimate (Minimum)</span>
                    <span className="text-sm font-extrabold text-emerald-800 font-heading">
                      {formatMWK(MINIMUM_SERVICE_FEE_MWK)}
                    </span>
                  </div>
                </div>

                <h3 className="text-lg font-bold text-slate-900 font-heading mb-1.5">
                  {service.title}
                </h3>

                <p className="text-xs text-slate-600 leading-relaxed mb-4">
                  {service.shortDesc}
                </p>

                {/* Duration & Speed tag */}
                <div className="mb-4 inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-emerald-100/60 text-emerald-900 text-[11px] font-semibold">
                  <Clock className="w-3 h-3 text-emerald-700" />
                  <span>Typical time: {service.typicalDuration}</span>
                </div>

                {/* Popular Examples Checklist */}
                <div className="space-y-1.5 pt-3 border-t border-slate-200/80 mb-5">
                  <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Common tasks:
                  </div>
                  {service.popularExamples.map((example, i) => (
                    <div key={i} className="flex items-start space-x-2 text-xs text-slate-600">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="line-clamp-1">{example}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <button
                id={`btn-service-${service.id}`}
                onClick={() => onSelectCategory(service.id)}
                className="w-full py-2.5 px-4 bg-white group-hover:bg-emerald-600 text-slate-800 group-hover:text-white border border-slate-200 group-hover:border-emerald-600 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-2xs"
              >
                <span>Hire for this Errand</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
