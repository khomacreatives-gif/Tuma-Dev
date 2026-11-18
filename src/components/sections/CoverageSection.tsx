import React, { useState } from 'react';
import { MapPin, Check } from 'lucide-react';
import { MALAWI_CITIES } from '../../data/tumaData';
import { MalawiCity } from '../../types';

export function CoverageSection() {
  const [selectedCity, setSelectedCity] = useState<MalawiCity>('Lilongwe');

  const currentCityData = MALAWI_CITIES.find((c) => c.city === selectedCity) || MALAWI_CITIES[0];

  return (
    <section id="coverage" className="py-20 bg-slate-50 border-b border-slate-200/80 font-sans">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center space-x-1.5 px-3.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-extrabold">
            <MapPin className="w-3.5 h-3.5 text-emerald-700" />
            <span>Malawi City Coverage Hubs</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black text-slate-900 tracking-tight font-heading">
            Active Malawi Coverage Hubs
          </h2>

          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-medium">
            Active city hubs and representative neighborhood zones served by TUMA errand and courier coordination.
          </p>

          {/* City Selector Tabs */}
          <div className="pt-4 flex flex-wrap justify-center gap-2">
            {MALAWI_CITIES.map((c) => (
              <button
                key={c.city}
                onClick={() => setSelectedCity(c.city)}
                className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold transition-all cursor-pointer flex items-center space-x-1.5 ${
                  selectedCity === c.city
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" />
                <span>{c.city}</span>
                <span className={`w-2 h-2 rounded-full ${selectedCity === c.city ? 'bg-white' : 'bg-emerald-500'}`} />
              </button>
            ))}
          </div>
        </div>

        {/* City Details Card */}
        <div className="mt-12 max-w-4xl mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-xl sm:text-2xl font-black text-slate-900 font-heading">
                  {currentCityData.city} Hub
                </h3>
                <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold">
                  Active Coverage Area
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Representative zones and key commercial hubs served by verified runners in {currentCityData.city}.
              </p>
            </div>

            <div className="text-left sm:text-right">
              <span className="text-xs text-slate-400 block font-bold">Estimated Turnaround</span>
              <span className="text-base font-black text-emerald-800 font-heading">
                20 – 40 Minutes
              </span>
            </div>
          </div>

          {/* Hubs Grid */}
          <div className="pt-6">
            <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider mb-3">
              Serviced Neighborhoods & Commercial Centers:
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {currentCityData.hubs.map((hub, idx) => (
                <div
                  key={idx}
                  className="flex items-center space-x-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-800 font-bold hover:bg-emerald-50/60 hover:border-emerald-300 transition-colors"
                >
                  <div className="w-5 h-5 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 text-[10px] font-black">
                    ✓
                  </div>
                  <span className="line-clamp-1">{hub}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
