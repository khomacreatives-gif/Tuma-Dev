import React, { useState, useEffect, useMemo } from 'react';
import {
  Coins,
  FileCheck2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  ArrowRight,
  RotateCcw,
  Sparkles,
  Save,
  Check,
  HelpCircle,
  Info,
  ShieldAlert,
  Layers,
  TrendingUp,
  MapPin,
  Bike,
  Building2,
  ShoppingBag,
  History,
  Tag,
  ChevronRight,
  Sliders,
  Eye,
  X,
  Compass,
  FileText
} from 'lucide-react';
import { 
  DemoPricingConfig, 
  DemoPricingDraft, 
  PricingVersionHistoryItem, 
  PricingScenarioParams, 
  PricingScenarioResult,
  TravelDistanceRange,
  TaskCategory,
  MalawiCity,
  PilotValidationTask
} from '../../../types';
import { 
  PricingRulesRegistry, 
  INITIAL_BASE_FEES_MWK, 
  INITIAL_DISTANCE_BANDS_MWK 
} from '../../../data/demoPricingRulesRegistry';
import { PilotValidationRegistry } from '../../../data/demoPilotValidationRegistry';
import { SERVICE_CATEGORIES, MALAWI_CITIES } from '../../../data/tumaData';
import { formatMWK } from '../../../lib/utils';

interface PricingRulesViewProps {
  onNavigateToTab?: (tab: string) => void;
}

const CATEGORY_NAMES_MAP: Record<string, string> = {
  grocery_market: 'Shopping & Groceries',
  pickup_delivery: 'Pickups & Deliveries',
  pharmacy_medical: 'Pharmacy',
  document_courier: 'Documents & Office',
  queue_standing: 'Queue Standing',
  personal_errand: 'Personal Errand',
  custom_errand: 'Custom Task',
  hardware_supplies: 'Hardware & Bulky Supplies',
};

export function PricingRulesView({ onNavigateToTab }: PricingRulesViewProps) {
  // Registry state
  const [activeConfig, setActiveConfig] = useState<DemoPricingConfig>(() => PricingRulesRegistry.getActiveRules());
  const [draft, setDraft] = useState<DemoPricingDraft>(() => PricingRulesRegistry.getDraftRules());
  const [history, setHistory] = useState<PricingVersionHistoryItem[]>(() => PricingRulesRegistry.getVersionHistory());

  // UI state
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [approvalReason, setApprovalReason] = useState('');
  const [approvedSuccessMsg, setApprovedSuccessMsg] = useState<string | null>(null);
  const [draftSavedMsg, setDraftSavedMsg] = useState<string | null>(null);

  // Scenario Tester State
  const [scenarioCity, setScenarioCity] = useState<MalawiCity>('Lilongwe');
  const [scenarioCategory, setScenarioCategory] = useState<TaskCategory>('grocery_market');
  const [scenarioDistance, setScenarioDistance] = useState<TravelDistanceRange>('short_trip');
  const [scenarioUrgency, setScenarioUrgency] = useState<'standard' | 'same_day' | 'express'>('standard');
  const [scenarioComplexity, setScenarioComplexity] = useState<'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items'>('none');
  const [scenarioItemBudget, setScenarioItemBudget] = useState<number>(15000);

  // Subscribe to registry changes
  useEffect(() => {
    const unsub = PricingRulesRegistry.subscribe(() => {
      setActiveConfig(PricingRulesRegistry.getActiveRules());
      setDraft(PricingRulesRegistry.getDraftRules());
      setHistory(PricingRulesRegistry.getVersionHistory());
    });
    return unsub;
  }, []);

  // Compute Pilot Insights connection data
  const pilotInsightsSummary = useMemo(() => {
    const tasks: PilotValidationTask[] = PilotValidationRegistry.getAllTasks();
    const flagged = tasks.filter((t: PilotValidationTask) => t.status === 'needs_review' || Math.abs(t.feeVarianceMWK) > 1000);
    
    // Category variance aggregation
    const catMap = new Map<string, { totalVariance: number; count: number }>();
    tasks.forEach((t: PilotValidationTask) => {
      const entry = catMap.get(t.category) || { totalVariance: 0, count: 0 };
      catMap.set(t.category, {
        totalVariance: entry.totalVariance + t.feeVarianceMWK,
        count: entry.count + 1,
      });
    });

    const topVarianceCategories = Array.from(catMap.entries())
      .map(([cat, data]) => ({
        category: cat,
        avgVarianceMWK: Math.round(data.totalVariance / data.count),
        count: data.count,
      }))
      .sort((a, b) => Math.abs(b.avgVarianceMWK) - Math.abs(a.avgVarianceMWK))
      .slice(0, 3);

    // Distance band observations
    const longerTrips = tasks.filter((t: PilotValidationTask) => t.estimatedDistanceRange === 'longer_trip');
    const longerTripHigher = longerTrips.filter((t: PilotValidationTask) => t.distanceVariance === 'higher').length;
    const mediumTrips = tasks.filter((t: PilotValidationTask) => t.estimatedDistanceRange === 'medium_trip');
    const mediumTripHigher = mediumTrips.filter((t: PilotValidationTask) => t.distanceVariance === 'higher').length;

    // Staff operational notes from pilot
    const staffNotes = [
      {
        area: 'Area 10 & 43 / City Centre',
        note: 'Peak hour congestion between Capital Hill and Area 47 adds 15 to 20 mins to courier trips.',
        source: 'Operations Dispatch',
      },
      {
        area: 'Immigration & MRA Lines',
        note: 'Queue standing wait times at Immigration consistently average 2.5 hours; runners recommend adjusting base rate.',
        source: 'Lilongwe Hub Supervisor',
      },
      {
        area: 'Limbe & Blantyre CBD',
        note: 'Market shopping in Limbe requires substantial parking and foot negotiation; item budgets often require price confirmations.',
        source: 'Blantyre Field Runner Lead',
      },
    ];

    return {
      totalPilotTasks: tasks.length,
      flaggedCount: flagged.length,
      flaggedTasks: flagged.slice(0, 3),
      topVarianceCategories,
      distanceReviewNotes: [
        {
          range: 'Medium trip (6 to 10 km)',
          status: `${mediumTripHigher} of ${mediumTrips.length} tasks exceeded estimated road distance by >1.5 km due to detours.`,
        },
        {
          range: 'Longer trip (11 to 20 km)',
          status: `${longerTripHigher} of ${longerTrips.length} tasks incurred higher travel durations during rain or peak traffic.`,
        },
      ],
      staffNotes,
    };
  }, []);

  // Scenario calculations: Active vs Draft
  const scenarioActiveResult: PricingScenarioResult = useMemo(() => {
    return PricingRulesRegistry.calculateFareWithConfig(activeConfig, {
      cityHub: scenarioCity,
      category: scenarioCategory,
      travelDistanceRange: scenarioDistance,
      urgency: scenarioUrgency,
      complexityOption: scenarioComplexity,
      itemBudgetMWK: scenarioItemBudget,
    });
  }, [activeConfig, scenarioCity, scenarioCategory, scenarioDistance, scenarioUrgency, scenarioComplexity, scenarioItemBudget]);

  const scenarioDraftResult: PricingScenarioResult = useMemo(() => {
    return PricingRulesRegistry.calculateFareWithConfig(draft, {
      cityHub: scenarioCity,
      category: scenarioCategory,
      travelDistanceRange: scenarioDistance,
      urgency: scenarioUrgency,
      complexityOption: scenarioComplexity,
      itemBudgetMWK: scenarioItemBudget,
    });
  }, [draft, scenarioCity, scenarioCategory, scenarioDistance, scenarioUrgency, scenarioComplexity, scenarioItemBudget]);

  // Difference in MWK
  const fareDifferenceMWK = scenarioDraftResult.serviceFeeTotal - scenarioActiveResult.serviceFeeTotal;
  const fareDiffPercent = scenarioActiveResult.serviceFeeTotal > 0
    ? ((fareDifferenceMWK / scenarioActiveResult.serviceFeeTotal) * 100).toFixed(1)
    : '0.0';

  // Draft editing handlers
  const handleCategoryFeeChange = (catKey: string, valueStr: string) => {
    const val = Math.max(0, parseInt(valueStr.replace(/[^0-9]/g, '')) || 0);
    PricingRulesRegistry.updateDraft({
      categories: {
        ...draft.categories,
        [catKey]: val,
      },
    });
  };

  const handleDistanceBandChange = (band: TravelDistanceRange, valueStr: string) => {
    const val = Math.max(0, parseInt(valueStr.replace(/[^0-9]/g, '')) || 0);
    PricingRulesRegistry.updateDraft({
      distanceBands: {
        ...draft.distanceBands,
        [band]: val,
      },
    });
  };

  const handleUrgencyChange = (type: 'sameDayMWK' | 'expressMWK', valueStr: string) => {
    const val = Math.max(0, parseInt(valueStr.replace(/[^0-9]/g, '')) || 0);
    PricingRulesRegistry.updateDraft({
      urgencyFees: {
        ...draft.urgencyFees,
        [type]: val,
      },
    });
  };

  const handleComplexityChange = (type: keyof typeof draft.complexityFees, valueStr: string) => {
    const val = Math.max(0, parseInt(valueStr.replace(/[^0-9]/g, '')) || 0);
    PricingRulesRegistry.updateDraft({
      complexityFees: {
        ...draft.complexityFees,
        [type]: val,
      },
    });
  };

  const handleSaveDraft = () => {
    PricingRulesRegistry.saveDraft(draft.internalReason);
    setDraftSavedMsg('Draft changes saved to current prototype session.');
    setTimeout(() => setDraftSavedMsg(null), 3500);
  };

  const handleDiscardDraft = () => {
    PricingRulesRegistry.resetDraftToActive();
    setDraftSavedMsg('Draft discarded. Reset to active prototype rules.');
    setTimeout(() => setDraftSavedMsg(null), 3500);
  };

  const handleConfirmApproval = () => {
    const result = PricingRulesRegistry.approveDraft(
      approvalReason || draft.internalReason || 'Operational pilot approval',
      'KHOMA Creatives Ops Lead'
    );
    setShowApprovalModal(false);
    setApprovalReason('');
    setApprovedSuccessMsg(`Successfully activated ${result.newVersion} for the current prototype session! Future demo quotes will now use these rates.`);
    setTimeout(() => setApprovedSuccessMsg(null), 6000);
  };

  return (
    <div className="space-y-6 text-slate-100">

      {/* Prominent Mandatory Prototype Notice */}
      <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start space-x-3.5">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center shrink-0 mt-0.5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-black text-amber-200 uppercase tracking-wider">
                Simulation Controls Only
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Operations Internal
              </span>
            </div>
            <p className="text-xs text-amber-100/90 mt-1 max-w-3xl leading-relaxed">
              Pricing settings shown here are simulation controls for the TUMA prototype. They do not change real customer prices or create a live public rate card.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => setShowHistoryModal(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-slate-400" />
            <span>Version History ({history.length})</span>
          </button>
        </div>
      </div>

      {/* Success / Alert Toasts */}
      {approvedSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-500/60 rounded-2xl p-4 flex items-center justify-between text-emerald-200 text-xs font-bold animate-in fade-in duration-200 shadow-xl shadow-emerald-950/50">
          <div className="flex items-center space-x-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>{approvedSuccessMsg}</span>
          </div>
          <button
            onClick={() => setApprovedSuccessMsg(null)}
            className="text-emerald-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {draftSavedMsg && (
        <div className="bg-blue-950/80 border border-blue-500/60 rounded-2xl p-4 flex items-center justify-between text-blue-200 text-xs font-bold animate-in fade-in duration-200 shadow-xl">
          <div className="flex items-center space-x-2.5">
            <Check className="w-4 h-4 text-blue-400 shrink-0" />
            <span>{draftSavedMsg}</span>
          </div>
          <button
            onClick={() => setDraftSavedMsg(null)}
            className="text-blue-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Rules Status Bar */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2.5">
              <span className="text-base sm:text-lg font-black text-white">
                {activeConfig.version}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>Active prototype rules</span>
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Last updated in current demo session: <strong className="text-slate-300">{activeConfig.lastUpdated}</strong> • Manager: <strong className="text-slate-300">{activeConfig.updatedBy}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2.5 self-start md:self-auto">
          <span className="text-[11px] text-slate-400 px-3 py-1.5 bg-slate-900 rounded-xl border border-slate-800">
            All prices in <strong className="text-emerald-400 font-black">MWK</strong>
          </span>
          {onNavigateToTab && (
            <button
              onClick={() => onNavigateToTab('insights')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
            >
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              <span>Pilot Insights</span>
            </button>
          )}
        </div>
      </div>

      {/* Grid: Active Rules (Left) and Pilot Insights Summary (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Section 1: Active Demo Pricing Rules (7 cols) */}
        <div className="lg:col-span-7 bg-slate-950 rounded-2xl border border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-extrabold text-white uppercase tracking-wider">
                  Active Demo Pricing Rules
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300">
                  Read-Only Inspection
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Current rate parameters applied across customer quotes and runner portal calculations.
              </p>
            </div>
            <span className="text-xs font-extrabold text-emerald-400 bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-500/30">
              {activeConfig.version}
            </span>
          </div>

          {/* Category Base Fees */}
          <div>
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2.5 flex items-center space-x-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span>Base Service Fee by Category (MWK)</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Object.entries(activeConfig.categories).map(([catKey, fee]) => {
                const label = CATEGORY_NAMES_MAP[catKey] || catKey.replace(/_/g, ' ');
                return (
                  <div key={catKey} className="p-2.5 bg-slate-900 rounded-xl border border-slate-800/80">
                    <span className="text-[11px] text-slate-400 block truncate">{label}</span>
                    <span className="text-sm font-black text-emerald-400 mt-0.5 block">
                      {formatMWK(fee)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Travel Distance Range Fee */}
          <div>
            <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2.5 flex items-center space-x-1.5">
              <MapPin className="w-3.5 h-3.5 text-slate-400" />
              <span>Travel Distance Range Fees (MWK)</span>
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Same Area (0 - 2 km)</span>
                <span className="text-sm font-black text-white mt-0.5 block">{formatMWK(activeConfig.distanceBands.same_area)}</span>
              </div>
              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Short Trip (3 - 5 km)</span>
                <span className="text-sm font-black text-white mt-0.5 block">{formatMWK(activeConfig.distanceBands.short_trip)}</span>
              </div>
              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Medium Trip (6 - 10 km)</span>
                <span className="text-sm font-black text-white mt-0.5 block">{formatMWK(activeConfig.distanceBands.medium_trip)}</span>
              </div>
              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                <span className="text-[11px] text-slate-400 block">Longer Trip (11 - 20 km)</span>
                <span className="text-sm font-black text-white mt-0.5 block">{formatMWK(activeConfig.distanceBands.longer_trip)}</span>
              </div>
              <div className="p-2.5 bg-slate-900 rounded-xl border border-slate-800 col-span-2 sm:col-span-1">
                <span className="text-[11px] text-slate-400 block">Not Sure (~4 km Default)</span>
                <span className="text-sm font-black text-white mt-0.5 block">{formatMWK(activeConfig.distanceBands.not_sure)}</span>
              </div>
            </div>
          </div>

          {/* Urgency & Complexity Side-by-side */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Urgency */}
            <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>Urgency Surcharge (MWK)</span>
              </h4>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Standard / Scheduled:</span>
                  <strong className="text-white">{formatMWK(activeConfig.urgencyFees.standardMWK)}</strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Same-Day / Urgent:</span>
                  <strong className="text-emerald-400">+{formatMWK(activeConfig.urgencyFees.sameDayMWK)}</strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Express (<span className="text-amber-300">Direct</span>):</span>
                  <strong className="text-amber-300">+{formatMWK(activeConfig.urgencyFees.expressMWK)}</strong>
                </div>
              </div>
            </div>

            {/* Complexity */}
            <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                <Sliders className="w-3.5 h-3.5 text-slate-400" />
                <span>Complexity Adjustments (MWK)</span>
              </h4>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Queue Standing Waiting:</span>
                  <strong className="text-emerald-400">+{formatMWK(activeConfig.complexityFees.queueStandingMWK)}</strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Bulky / Heavy Cargo:</span>
                  <strong className="text-emerald-400">+{formatMWK(activeConfig.complexityFees.bulkyHardwareMWK)}</strong>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>Multiple Stoppages:</span>
                  <strong className="text-emerald-400">+{formatMWK(activeConfig.complexityFees.multiStopMWK)}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Maximum Item Budget Note */}
          <div className="p-3.5 bg-slate-900/90 rounded-xl border border-slate-800/90 flex items-start space-x-3 text-xs">
            <ShoppingBag className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-slate-200 block">Maximum Item Budget Policy Note:</span>
              <p className="text-slate-400 mt-0.5 leading-relaxed">
                {activeConfig.maxItemBudgetNote}
              </p>
            </div>
          </div>

          {/* Estimated Runner Earnings Display Rule (MWK ONLY, NO COMMISSION PERCENTAGES) */}
          <div className="p-3.5 bg-emerald-950/30 rounded-xl border border-emerald-500/30 flex items-start space-x-3 text-xs">
            <Coins className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-emerald-300 block">Runner Earnings Display Rule (MWK Only):</span>
              <p className="text-slate-300 mt-0.5 leading-relaxed">
                {activeConfig.runnerEarningsDisplayRule}
              </p>
              <div className="mt-2 text-[11px] text-slate-400 flex items-center space-x-1.5">
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Compliant: No platform commission percentages or payout cuts are exposed to customers or runners.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Pilot Insights Connection (5 cols) */}
        <div className="lg:col-span-5 bg-slate-950 rounded-2xl border border-slate-800 p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
              <div>
                <div className="flex items-center space-x-2">
                  <h3 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center space-x-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    <span>Pilot Insights Connection</span>
                  </h3>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  Real operational observations to inform human pricing decisions.
                </p>
              </div>
              <span className="text-[11px] font-bold text-slate-400 px-2 py-0.5 bg-slate-900 rounded-md border border-slate-800">
                {pilotInsightsSummary.totalPilotTasks} Pilot Tasks
              </span>
            </div>

            {/* Prompt Warning Note (Required) */}
            <div className="p-3 bg-blue-950/40 border border-blue-500/40 rounded-xl flex items-start space-x-2.5 text-xs text-blue-200">
              <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                <strong>Human Decision Rule:</strong> Use pilot observations to inform human pricing decisions. Do not treat prototype insights as final evidence. No price field is automatically modified.
              </div>
            </div>

            {/* Largest Estimated-vs-Actual Variance Categories */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Top Variance Categories
              </h4>
              <div className="space-y-2">
                {pilotInsightsSummary.topVarianceCategories.map((item) => {
                  const isPositive = item.avgVarianceMWK > 0;
                  return (
                    <div
                      key={item.category}
                      className="p-2.5 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-200 block">{item.category}</span>
                        <span className="text-[11px] text-slate-400">{item.count} tasks verified</span>
                      </div>
                      <div className="text-right">
                        <span
                          className={`font-black text-xs px-2 py-0.5 rounded-md ${
                            isPositive
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}
                        >
                          {isPositive ? '+' : ''}{formatMWK(item.avgVarianceMWK)} avg
                        </span>
                        <span className="text-[10px] text-slate-500 block mt-0.5">
                          {isPositive ? 'Higher actual cost' : 'Lower actual cost'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Distance Ranges Needing Review */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Distance Ranges Needing Review
              </h4>
              <div className="space-y-2 text-xs">
                {pilotInsightsSummary.distanceReviewNotes.map((note, idx) => (
                  <div key={idx} className="p-2.5 bg-slate-900 rounded-xl border border-slate-800">
                    <span className="font-bold text-slate-200 block text-xs">{note.range}</span>
                    <p className="text-slate-400 text-[11px] mt-0.5">{note.status}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Flagged Tasks for Recalibration */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Flagged Tasks for Recalibration
                </h4>
                <span className="text-[10px] font-extrabold text-amber-400 bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-500/30">
                  {pilotInsightsSummary.flaggedCount} Flagged
                </span>
              </div>
              <div className="space-y-1.5">
                {pilotInsightsSummary.flaggedTasks.map((task: PilotValidationTask) => (
                  <div key={task.id} className="p-2 bg-slate-900/90 rounded-lg border border-slate-800 text-[11px] flex items-center justify-between">
                    <div>
                      <span className="font-mono text-slate-300 font-bold">{task.id}</span>
                      <span className="text-slate-400 ml-1.5">({task.category})</span>
                    </div>
                    <span className="font-bold text-amber-300">
                      {task.feeVarianceMWK > 0 ? `+${formatMWK(task.feeVarianceMWK)}` : formatMWK(task.feeVarianceMWK)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Staff Operational Notes */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
                Recent Staff Operational Notes
              </h4>
              <div className="space-y-2">
                {pilotInsightsSummary.staffNotes.slice(0, 2).map((sn, idx) => (
                  <div key={idx} className="p-2.5 bg-slate-900/60 rounded-xl border border-slate-800/80 text-xs">
                    <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                      <span className="font-bold text-slate-300">{sn.area}</span>
                      <span>{sn.source}</span>
                    </div>
                    <p className="text-slate-300 text-[11px] leading-relaxed">"{sn.note}"</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {onNavigateToTab && (
            <button
              onClick={() => onNavigateToTab('insights')}
              className="w-full mt-3 py-2.5 px-3 bg-slate-900 hover:bg-slate-800 text-emerald-400 hover:text-emerald-300 rounded-xl border border-slate-800 text-xs font-bold transition-colors flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <span>View Full Pilot Insights Dashboard</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Section 3: Draft Pricing Changes (Interactive Editor) */}
      <div className="bg-slate-950 rounded-2xl border border-emerald-500/40 p-5 sm:p-6 space-y-6 shadow-xl shadow-emerald-950/20">
        
        {/* Draft Header & Required Labels */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-amber-500/20 text-amber-300 border border-amber-500/40 uppercase tracking-wider">
                Draft Only
              </span>
              <h3 className="text-base sm:text-lg font-black text-white">
                {draft.version}
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                Last modified: {draft.lastEdited}
              </span>
            </div>
            
            {/* Required Safety Labels */}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-blue-950/50 text-blue-300 border border-blue-500/30 flex items-center space-x-1.5">
                <Info className="w-3.5 h-3.5 text-blue-400" />
                <strong>No customer price has changed yet</strong>
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-950/50 text-amber-300 border border-amber-500/30 flex items-center space-x-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                <span>Review pilot evidence before approving a pricing version</span>
              </span>
            </div>
          </div>

          {/* Draft Action Buttons */}
          <div className="flex items-center space-x-2.5 self-start md:self-auto shrink-0">
            <button
              onClick={handleDiscardDraft}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-slate-200 border border-slate-800 text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Discard Draft</span>
            </button>
            <button
              onClick={handleSaveDraft}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-700 text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5 text-blue-400" />
              <span>Save Draft</span>
            </button>
            <button
              onClick={() => setShowApprovalModal(true)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950 text-xs font-extrabold transition-all flex items-center space-x-1.5 cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>Approve for Prototype Testing</span>
            </button>
          </div>
        </div>

        {/* Editable Fields Grid */}
        <div className="space-y-6">

          {/* 1. Category Base Service Fees (Editable in MWK) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <Building2 className="w-4 h-4 text-emerald-400" />
                <span>1. Proposed Base Service Fee per Category (MWK)</span>
              </h4>
              <span className="text-[11px] text-slate-400">Editable in MWK</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              {Object.entries(draft.categories).map(([catKey, fee]) => {
                const label = CATEGORY_NAMES_MAP[catKey] || catKey.replace(/_/g, ' ');
                const activeFee = activeConfig.categories[catKey] ?? fee;
                const diff = fee - activeFee;
                return (
                  <div key={catKey} className="p-3 bg-slate-900 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-300 truncate" title={label}>
                        {label}
                      </label>
                      {diff !== 0 && (
                        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                          diff > 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-xs font-black text-slate-400">MWK</span>
                      <input
                        type="text"
                        value={fee.toLocaleString()}
                        onChange={(e) => handleCategoryFeeChange(catKey, e.target.value)}
                        className="w-full pl-13 pr-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-emerald-300 focus:outline-hidden focus:border-emerald-500"
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Active: {formatMWK(activeFee)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Travel Distance Band Amounts (Editable in MWK) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <MapPin className="w-4 h-4 text-emerald-400" />
                <span>2. Proposed Travel Distance Band Surcharges (MWK)</span>
              </h4>
              <span className="text-[11px] text-slate-400">Applied by road range</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
              {(
                [
                  { id: 'same_area', title: 'Same Area', km: '0 - 2 km' },
                  { id: 'short_trip', title: 'Short Trip', km: '3 - 5 km' },
                  { id: 'medium_trip', title: 'Medium Trip', km: '6 - 10 km' },
                  { id: 'longer_trip', title: 'Longer Trip', km: '11 - 20 km' },
                  { id: 'not_sure', title: 'Not Sure', km: 'Default ~4km' },
                ] as const
              ).map((band) => {
                const fee = draft.distanceBands[band.id] ?? 1800;
                const activeFee = activeConfig.distanceBands[band.id] ?? fee;
                const diff = fee - activeFee;
                return (
                  <div key={band.id} className="p-3 bg-slate-900 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-200">{band.title}</span>
                      {diff !== 0 && (
                        <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                          diff > 0 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                        }`}>
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-slate-400 block mb-1.5">{band.km}</span>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                      <input
                        type="text"
                        value={fee.toLocaleString()}
                        onChange={(e) => handleDistanceBandChange(band.id, e.target.value)}
                        className="w-full pl-11 pr-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-white focus:outline-hidden focus:border-emerald-500"
                      />
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 block">Active: {formatMWK(activeFee)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. Urgency & Complexity Adjustments (Editable) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Urgency */}
            <div className="p-4 bg-slate-900 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <Clock className="w-4 h-4 text-emerald-400" />
                <span>3. Urgency Fees (MWK)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Same-Day / Urgent Fee</label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                    <input
                      type="text"
                      value={draft.urgencyFees.sameDayMWK.toLocaleString()}
                      onChange={(e) => handleUrgencyChange('sameDayMWK', e.target.value)}
                      className="w-full pl-11 pr-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-white focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">Active: {formatMWK(activeConfig.urgencyFees.sameDayMWK)}</span>
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1">Express Priority Fee</label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                    <input
                      type="text"
                      value={draft.urgencyFees.expressMWK.toLocaleString()}
                      onChange={(e) => handleUrgencyChange('expressMWK', e.target.value)}
                      className="w-full pl-11 pr-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-amber-300 focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                  <span className="text-[10px] text-slate-500 mt-1 block">Active: {formatMWK(activeConfig.urgencyFees.expressMWK)}</span>
                </div>
              </div>
            </div>

            {/* Complexity */}
            <div className="p-4 bg-slate-900 rounded-xl border border-slate-800 space-y-3">
              <h4 className="text-xs font-extrabold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <span>4. Complexity Adjustments (MWK)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-slate-300 block mb-1 truncate">Queue Wait Fee</label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                    <input
                      type="text"
                      value={draft.complexityFees.queueStandingMWK.toLocaleString()}
                      onChange={(e) => handleComplexityChange('queueStandingMWK', e.target.value)}
                      className="w-full pl-11 pr-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-white focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1 truncate">Bulky Cargo</label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                    <input
                      type="text"
                      value={draft.complexityFees.bulkyHardwareMWK.toLocaleString()}
                      onChange={(e) => handleComplexityChange('bulkyHardwareMWK', e.target.value)}
                      className="w-full pl-11 pr-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-white focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-300 block mb-1 truncate">Multi-Stop</label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-[11px] font-bold text-slate-400">MWK</span>
                    <input
                      type="text"
                      value={draft.complexityFees.multiStopMWK.toLocaleString()}
                      onChange={(e) => handleComplexityChange('multiStopMWK', e.target.value)}
                      className="w-full pl-11 pr-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-xs font-black text-white focus:outline-hidden focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Internal Reason for Change */}
          <div className="p-4 bg-slate-900 rounded-xl border border-slate-800 space-y-2">
            <label className="text-xs font-extrabold text-slate-200 uppercase tracking-wider block">
              Internal Reason for Proposed Changes:
            </label>
            <input
              type="text"
              value={draft.internalReason}
              onChange={(e) => PricingRulesRegistry.updateDraft({ internalReason: e.target.value })}
              placeholder="e.g., Calibrating queue standing wait rates and longer trip distance surcharges based on Area 10/47 pilot data."
              className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
            />
            <span className="text-[11px] text-slate-400 block">
              Documenting reasons ensures transparency across KHOMA Creatives operations reviews.
            </span>
          </div>

        </div>
      </div>

      {/* Section 4: Pricing Scenario Tester */}
      <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center space-x-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <span>Pricing Scenario Tester</span>
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                Side-by-Side Simulation
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Select parameters to compare the current active prototype estimate against your draft pricing version.
            </p>
          </div>

          <div className="p-2 bg-slate-900 rounded-xl border border-slate-800 text-[11px] text-slate-400 max-w-sm leading-tight">
            <strong>Note:</strong> Scenario results are prototype estimates only and do not affect any existing demo tasks.
          </div>
        </div>

        {/* Scenario Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* City Hub */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">City Hub</label>
            <select
              value={scenarioCity}
              onChange={(e) => setScenarioCity(e.target.value as MalawiCity)}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              {MALAWI_CITIES.map((c) => (
                <option key={c.city} value={c.city}>
                  {c.city}
                </option>
              ))}
            </select>
          </div>

          {/* Category */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Task Category</label>
            <select
              value={scenarioCategory}
              onChange={(e) => setScenarioCategory(e.target.value as TaskCategory)}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              {SERVICE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.title}
                </option>
              ))}
            </select>
          </div>

          {/* Distance Band */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Travel Distance</label>
            <select
              value={scenarioDistance}
              onChange={(e) => setScenarioDistance(e.target.value as TravelDistanceRange)}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              <option value="same_area">Same area (0-2 km)</option>
              <option value="short_trip">Short trip (3-5 km)</option>
              <option value="medium_trip">Medium trip (6-10 km)</option>
              <option value="longer_trip">Longer trip (11-20 km)</option>
              <option value="not_sure">Not sure (~4 km)</option>
            </select>
          </div>

          {/* Urgency */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Urgency</label>
            <select
              value={scenarioUrgency}
              onChange={(e) => setScenarioUrgency(e.target.value as any)}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              <option value="standard">Standard</option>
              <option value="same_day">Urgent / Same-Day</option>
              <option value="express">Express Priority</option>
            </select>
          </div>

          {/* Complexity Option */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Complexity Option</label>
            <select
              value={scenarioComplexity}
              onChange={(e) => setScenarioComplexity(e.target.value as any)}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              <option value="none">Standard / None</option>
              <option value="queue_standing">Queue Standing Wait</option>
              <option value="bulky_items">Bulky / Heavy Goods</option>
              <option value="multi_stop">Multiple Stoppages</option>
              <option value="delicate_items">Delicate Handling</option>
            </select>
          </div>

          {/* Optional Item Budget */}
          <div>
            <label className="text-[11px] font-bold text-slate-400 block mb-1">Item Budget (MWK)</label>
            <select
              value={scenarioItemBudget}
              onChange={(e) => setScenarioItemBudget(parseInt(e.target.value, 10))}
              className="w-full px-2.5 py-2 bg-slate-900 border border-slate-800 rounded-xl text-xs font-bold text-white focus:outline-hidden"
            >
              <option value="0">K0 (No Purchase)</option>
              <option value="5000">K5,000</option>
              <option value="15000">K15,000</option>
              <option value="30000">K30,000</option>
              <option value="50000">K50,000</option>
            </select>
          </div>
        </div>

        {/* Side-by-Side Comparison Output */}
        <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-4 sm:p-5 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="pb-3 font-extrabold uppercase tracking-wider">Pricing Component</th>
                <th className="pb-3 font-extrabold uppercase tracking-wider text-slate-200">
                  {activeConfig.version} (Active)
                </th>
                <th className="pb-3 font-extrabold uppercase tracking-wider text-emerald-300">
                  {draft.version}
                </th>
                <th className="pb-3 font-extrabold uppercase tracking-wider text-right">
                  Difference (MWK)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              <tr>
                <td className="py-2.5 text-slate-300">Base Service Fee</td>
                <td className="py-2.5 font-mono text-white">{formatMWK(scenarioActiveResult.baseServiceFee)}</td>
                <td className="py-2.5 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.baseServiceFee)}</td>
                <td className="py-2.5 font-mono text-right">
                  {scenarioDraftResult.baseServiceFee - scenarioActiveResult.baseServiceFee !== 0 ? (
                    <span className={scenarioDraftResult.baseServiceFee > scenarioActiveResult.baseServiceFee ? 'text-emerald-400' : 'text-rose-400'}>
                      {scenarioDraftResult.baseServiceFee > scenarioActiveResult.baseServiceFee ? '+' : ''}
                      {formatMWK(scenarioDraftResult.baseServiceFee - scenarioActiveResult.baseServiceFee)}
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-300">Travel Distance Fee</td>
                <td className="py-2.5 font-mono text-white">{formatMWK(scenarioActiveResult.travelDistanceFee)}</td>
                <td className="py-2.5 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.travelDistanceFee)}</td>
                <td className="py-2.5 font-mono text-right">
                  {scenarioDraftResult.travelDistanceFee - scenarioActiveResult.travelDistanceFee !== 0 ? (
                    <span className={scenarioDraftResult.travelDistanceFee > scenarioActiveResult.travelDistanceFee ? 'text-emerald-400' : 'text-rose-400'}>
                      {scenarioDraftResult.travelDistanceFee > scenarioActiveResult.travelDistanceFee ? '+' : ''}
                      {formatMWK(scenarioDraftResult.travelDistanceFee - scenarioActiveResult.travelDistanceFee)}
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-300">Urgency Surcharge</td>
                <td className="py-2.5 font-mono text-white">{formatMWK(scenarioActiveResult.urgencyFee)}</td>
                <td className="py-2.5 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.urgencyFee)}</td>
                <td className="py-2.5 font-mono text-right">
                  {scenarioDraftResult.urgencyFee - scenarioActiveResult.urgencyFee !== 0 ? (
                    <span className={scenarioDraftResult.urgencyFee > scenarioActiveResult.urgencyFee ? 'text-emerald-400' : 'text-rose-400'}>
                      {scenarioDraftResult.urgencyFee > scenarioActiveResult.urgencyFee ? '+' : ''}
                      {formatMWK(scenarioDraftResult.urgencyFee - scenarioActiveResult.urgencyFee)}
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 text-slate-300">Complexity Adjustment</td>
                <td className="py-2.5 font-mono text-white">{formatMWK(scenarioActiveResult.complexityFee)}</td>
                <td className="py-2.5 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.complexityFee)}</td>
                <td className="py-2.5 font-mono text-right">
                  {scenarioDraftResult.complexityFee - scenarioActiveResult.complexityFee !== 0 ? (
                    <span className={scenarioDraftResult.complexityFee > scenarioActiveResult.complexityFee ? 'text-emerald-400' : 'text-rose-400'}>
                      {scenarioDraftResult.complexityFee > scenarioActiveResult.complexityFee ? '+' : ''}
                      {formatMWK(scenarioDraftResult.complexityFee - scenarioActiveResult.complexityFee)}
                    </span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
              {/* TUMA Service Fee Total */}
              <tr className="bg-slate-950/60 font-black text-sm">
                <td className="py-3 text-white">TUMA Service Fee Subtotal</td>
                <td className="py-3 font-mono text-white">{formatMWK(scenarioActiveResult.serviceFeeTotal)}</td>
                <td className="py-3 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.serviceFeeTotal)}</td>
                <td className="py-3 font-mono text-right">
                  <span className={`px-2 py-0.5 rounded-md ${
                    fareDifferenceMWK > 0
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                      : fareDifferenceMWK < 0
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        : 'text-slate-400'
                  }`}>
                    {fareDifferenceMWK > 0 ? `+${formatMWK(fareDifferenceMWK)} (+${fareDiffPercent}%)` : fareDifferenceMWK < 0 ? `${formatMWK(fareDifferenceMWK)} (${fareDiffPercent}%)` : '0 MWK'}
                  </span>
                </td>
              </tr>
              {/* Item Budget strictly separated */}
              <tr className="text-slate-400">
                <td className="py-2.5">
                  <div className="flex items-center space-x-1.5">
                    <span>Item Budget (Separate Reimbursable Fund)</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">100% to stores</span>
                  </div>
                </td>
                <td className="py-2.5 font-mono">{formatMWK(scenarioActiveResult.itemBudgetMWK)}</td>
                <td className="py-2.5 font-mono">{formatMWK(scenarioDraftResult.itemBudgetMWK)}</td>
                <td className="py-2.5 font-mono text-right text-slate-500">0 MWK (Pass-through)</td>
              </tr>
              {/* Total Customer Outlay */}
              <tr className="bg-emerald-950/20 font-black text-sm">
                <td className="py-3 text-slate-200">Total Customer Outlay (Fee + Items)</td>
                <td className="py-3 font-mono text-slate-200">{formatMWK(scenarioActiveResult.totalCustomerOutlayMWK)}</td>
                <td className="py-3 font-mono text-emerald-300">{formatMWK(scenarioDraftResult.totalCustomerOutlayMWK)}</td>
                <td className="py-3 font-mono text-right text-emerald-400">
                  {fareDifferenceMWK !== 0 ? (
                    <span>{fareDifferenceMWK > 0 ? `+${formatMWK(fareDifferenceMWK)}` : formatMWK(fareDifferenceMWK)}</span>
                  ) : (
                    <span className="text-slate-500">—</span>
                  )}
                </td>
              </tr>
              {/* Estimated Runner Earnings in MWK only */}
              <tr className="text-xs">
                <td className="py-2.5 text-slate-300 flex items-center space-x-1.5">
                  <Bike className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Estimated Runner Earnings (MWK Display Rule)</span>
                </td>
                <td className="py-2.5 font-mono text-white">{formatMWK(scenarioActiveResult.runnerEstimatedEarningsMWK)}</td>
                <td className="py-2.5 font-mono text-emerald-400">{formatMWK(scenarioDraftResult.runnerEstimatedEarningsMWK)}</td>
                <td className="py-2.5 font-mono text-right">
                  <span className="text-slate-400">
                    {scenarioDraftResult.runnerEstimatedEarningsMWK - scenarioActiveResult.runnerEstimatedEarningsMWK !== 0
                      ? `${scenarioDraftResult.runnerEstimatedEarningsMWK > scenarioActiveResult.runnerEstimatedEarningsMWK ? '+' : ''}${formatMWK(scenarioDraftResult.runnerEstimatedEarningsMWK - scenarioActiveResult.runnerEstimatedEarningsMWK)}`
                      : '—'}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal Dialogue (Required in Prompt) */}
      {showApprovalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl animate-in zoom-in-95 duration-150 text-slate-100">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    Approve Pricing Version
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Promoting draft to active prototype pricing
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowApprovalModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Exact Required Confirmation Message */}
            <div className="p-4 bg-amber-950/40 border border-amber-500/40 rounded-2xl text-xs text-amber-100 leading-relaxed space-y-2">
              <div className="flex items-center space-x-2 text-amber-300 font-bold uppercase tracking-wider text-[11px]">
                <ShieldAlert className="w-4 h-4" />
                <span>Confirmation Notice</span>
              </div>
              <p className="font-semibold text-amber-200">
                “You are activating this pricing version for the current TUMA prototype session. This will update future demo quotes only. It does not affect real customers, real payments, or previously created demo tasks.”
              </p>
            </div>

            {/* Target Version & Reason */}
            <div className="space-y-3 text-xs">
              <div className="flex justify-between items-center p-2.5 bg-slate-950 rounded-xl border border-slate-800">
                <span className="text-slate-400">Current Active Version:</span>
                <strong className="text-white font-mono">{activeConfig.version}</strong>
              </div>
              <div className="flex justify-between items-center p-2.5 bg-emerald-950/40 rounded-xl border border-emerald-500/30">
                <span className="text-emerald-300 font-bold">New Active Version to Activate:</span>
                <strong className="text-emerald-400 font-mono font-black text-sm">
                  {draft.version.replace(/\s*\(Draft\)\s*/i, '')}
                </strong>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5">
                  Approval Reason / Operational Justification:
                </label>
                <textarea
                  rows={2}
                  value={approvalReason}
                  onChange={(e) => setApprovalReason(e.target.value)}
                  placeholder={draft.internalReason || 'e.g. Validated against pilot distance variances across Lilongwe and Blantyre.'}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-xl text-xs text-white focus:outline-hidden focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                onClick={() => setShowApprovalModal(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmApproval}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold transition-all shadow-lg shadow-emerald-950 flex items-center space-x-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Confirm & Activate {draft.version.replace(/\s*\(Draft\)\s*/i, '')}</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Version History Drawer / Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col p-6 space-y-5 shadow-2xl text-slate-100">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-slate-800 text-slate-200 border border-slate-700 flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    Pricing Version History (Session)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Audit log of approved demo pricing configurations in this browser session.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
              {history.map((item, idx) => (
                <div
                  key={item.id || idx}
                  className={`p-4 rounded-2xl border transition-colors ${
                    item.version === activeConfig.version
                      ? 'bg-emerald-950/20 border-emerald-500/40'
                      : 'bg-slate-950 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-black text-sm text-white">
                        {item.version}
                      </span>
                      {item.version === activeConfig.version && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                          Current Active
                        </span>
                      )}
                    </div>
                    <span className="text-xs text-slate-400">
                      Approved: {item.approvedAt}
                    </span>
                  </div>

                  <p className="text-xs text-slate-300 mb-2.5">
                    <strong>Reason:</strong> {item.reason}
                  </p>

                  <div className="space-y-1 text-[11px] text-slate-400 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                    <span className="font-bold text-slate-300 block mb-1">Changes from Previous Baseline:</span>
                    {item.summaryChanges.map((sc, scIdx) => (
                      <div key={scIdx} className="flex items-center space-x-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
                        <span>{sc}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 text-[10px] text-slate-500">
                    Approved by: {item.approvedBy}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
