import React from 'react';
import { 
  ShieldCheck, 
  Banknote, 
  KeyRound, 
  PhoneCall, 
  Building2, 
  CheckCircle2, 
  XCircle,
  Zap
} from 'lucide-react';
import { TRUST_PILLARS } from '../../data/tumaData';

export function WhyTumaSection() {
  const comparisonRows = [
    {
      feature: 'Runner Identity & Background',
      informal: 'Unknown individual / informal roadside courier',
      tuma: 'National ID (NRB) & police clearance protocols',
    },
    {
      feature: 'Pricing Transparency',
      informal: 'Unpredictable bargaining, hidden fuel hikes',
      tuma: 'Fixed, transparent MWK calculator based on km & urgency',
    },
    {
      feature: 'Delivery Security & Handover',
      informal: 'No proof of delivery; risk of lost packages',
      tuma: '4-Digit one-time PIN required to complete handover',
    },
    {
      feature: 'Communication & Updates',
      informal: 'Delayed answers, untracked progress',
      tuma: 'Simulated updates in prototype (Planned: SMS updates, photo receipts & direct call)',
    },
    {
      feature: 'Physical Accountability',
      informal: 'No office or recourse if goods go missing',
      tuma: 'Physical hub support in Lilongwe & Blantyre',
    },
  ];

  return (
    <section id="why-tuma" className="py-20 bg-slate-900 text-white border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="max-w-3xl mx-auto text-center space-y-3">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold border border-emerald-500/30">
            <span>Built for Trust in Malawi</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight font-heading">
            Why choose TUMA over informal runners?
          </h2>

          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            Hiring someone off the street or sending unverified drivers carries real risks. TUMA provides a structured, technology-driven layer of security, dignity, and trust.
          </p>
        </div>

        {/* Pillars Grid */}
        <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {TRUST_PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              className="bg-slate-800/80 border border-slate-700 rounded-3xl p-6 space-y-3 hover:border-emerald-500/50 transition-colors"
            >
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                {pillar.icon === 'ShieldCheck' && <ShieldCheck className="w-5 h-5" />}
                {pillar.icon === 'Banknote' && <Banknote className="w-5 h-5" />}
                {pillar.icon === 'KeyRound' && <KeyRound className="w-5 h-5" />}
                {pillar.icon === 'PhoneCall' && <PhoneCall className="w-5 h-5" />}
              </div>

              <h3 className="text-base font-bold text-white font-heading">
                {pillar.title}
              </h3>

              <p className="text-xs text-slate-300 leading-relaxed">
                {pillar.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Comparison Table */}
        <div className="mt-16 bg-slate-950/80 border border-slate-800 rounded-3xl p-6 sm:p-8">
          <div className="text-center mb-6">
            <h3 className="text-lg font-bold text-white font-heading">
              Informal Errands vs. The TUMA Standard
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              How our platform protects your time, money, and valuable items.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-3 px-4 font-bold uppercase tracking-wider">Criteria</th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-rose-400">Informal / Unverified</th>
                  <th className="py-3 px-4 font-bold uppercase tracking-wider text-emerald-400 bg-emerald-950/40 rounded-t-xl">
                    TUMA Platform
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {comparisonRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/50 transition-colors">
                    <td className="py-3 px-4 font-semibold text-slate-200">
                      {row.feature}
                    </td>
                    <td className="py-3 px-4 text-slate-400 flex items-center space-x-1.5">
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>{row.informal}</span>
                    </td>
                    <td className="py-3 px-4 text-emerald-200 font-medium bg-emerald-950/20">
                      <div className="flex items-center space-x-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{row.tuma}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
