import React, { useState, useEffect, useMemo } from 'react';
import { 
  BarChart3, 
  TrendingUp, 
  Clock, 
  Navigation, 
  DollarSign, 
  Star, 
  CheckCircle2, 
  AlertCircle, 
  Plus, 
  FileText, 
  Search, 
  Filter, 
  ChevronRight, 
  Info, 
  Copy, 
  Check, 
  X, 
  ArrowUpRight, 
  ArrowDownRight, 
  Equal, 
  MapPin, 
  Sparkles, 
  Building2, 
  Tag, 
  UserCheck, 
  ShieldAlert,
  Sliders,
  Compass,
  Coins
} from 'lucide-react';
import { 
  PilotValidationTask, 
  TravelDistanceRange, 
  MalawiCity, 
  PilotLaunchSettings 
} from '../../../types';
import { 
  PilotValidationRegistry, 
  calculatePilotSummaryStats, 
  calculatePricingInsights 
} from '../../../data/demoPilotValidationRegistry';
import { 
  PILOT_CITY_AREAS, 
  PILOT_TASK_CATEGORIES, 
  PilotRegistry 
} from '../../../data/demoPilotRegistry';
import { 
  TRAVEL_DISTANCE_OPTIONS, 
  formatMWK, 
  getTravelDistanceOption 
} from '../../../lib/utils';
import { UpdatesRegistry } from '../../../data/demoUpdatesRegistry';

interface PilotInsightsViewProps {
  onNavigateToTab?: (tab: string) => void;
}

export function PilotInsightsView({ onNavigateToTab }: PilotInsightsViewProps) {
  // 1. Data state from Registry
  const [tasks, setTasks] = useState<PilotValidationTask[]>(() =>
    PilotValidationRegistry.getAllTasks()
  );

  useEffect(() => {
    const unsubscribe = PilotValidationRegistry.subscribe((updatedTasks) => {
      setTasks(updatedTasks);
    });
    return unsubscribe;
  }, []);

  // 2. Filter & Search State
  const [selectedCity, setSelectedCity] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedVariance, setSelectedVariance] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // 3. Modals & Detail States
  const [selectedTaskDetail, setSelectedTaskDetail] = useState<PilotValidationTask | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isSummaryModalOpen, setIsSummaryModalOpen] = useState<boolean>(false);
  const [copiedSummary, setCopiedSummary] = useState<boolean>(false);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // 4. Pilot settings for summary
  const [pilotSettings] = useState<PilotLaunchSettings>(() => PilotRegistry.getSettings());

  // 5. Add Result Form State
  const [formCity, setFormCity] = useState<MalawiCity>('Lilongwe');
  const [formPickup, setFormPickup] = useState<string>('City Centre & Capital Hill');
  const [formDest, setFormDest] = useState<string>('Area 10, 11 & 12');
  const [formCategory, setFormCategory] = useState<string>('Shopping & Groceries');
  const [formDistanceRange, setFormDistanceRange] = useState<TravelDistanceRange>('short_trip');
  const [formEstimatedFee, setFormEstimatedFee] = useState<string>('4800');
  const [formEstimatedDuration, setFormEstimatedDuration] = useState<string>('35');
  const [formEstimatedItemBudget, setFormEstimatedItemBudget] = useState<string>('');
  const [formActualDistance, setFormActualDistance] = useState<string>('4.2');
  const [formActualDuration, setFormActualDuration] = useState<string>('38');
  const [formActualItemSpend, setFormActualItemSpend] = useState<string>('');
  const [formRunnerNote, setFormRunnerNote] = useState<string>('');
  const [formCustomerRating, setFormCustomerRating] = useState<string>('5.0');
  const [formCustomerFeedback, setFormCustomerFeedback] = useState<string>('');
  const [formIsReviewed, setFormIsReviewed] = useState<boolean>(true);
  const [formTaskRef, setFormTaskRef] = useState<string>('');

  // Auto-calculate suggested estimate fee when range or category changes
  useEffect(() => {
    const dist = getTravelDistanceOption(formDistanceRange);
    let base = 3000;
    if (formCategory === 'Queue Standing') base = 3500;
    else if (formCategory === 'Pharmacy') base = 3200;
    else if (formCategory === 'Shopping & Groceries') base = 3000;
    else if (formCategory === 'Documents & Office') base = 2800;
    setFormEstimatedFee(String(base + dist.feeMWK));
  }, [formDistanceRange, formCategory]);

  // Derived filtered tasks
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      // City filter
      if (selectedCity !== 'all' && t.cityHub !== selectedCity) return false;
      // Category filter
      if (selectedCategory !== 'all' && t.category !== selectedCategory) return false;
      // Status filter
      if (selectedStatus !== 'all' && t.status !== selectedStatus) return false;
      // Variance filter
      if (selectedVariance === 'aligned') {
        if (t.distanceVariance !== 'aligned' || t.durationVariance !== 'aligned') return false;
      } else if (selectedVariance === 'distance_higher') {
        if (t.distanceVariance !== 'higher') return false;
      } else if (selectedVariance === 'duration_higher') {
        if (t.durationVariance !== 'higher') return false;
      } else if (selectedVariance === 'lower') {
        if (t.distanceVariance !== 'lower' && t.durationVariance !== 'lower') return false;
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRef = t.taskRef.toLowerCase().includes(q);
        const matchesArea = t.pickupArea.toLowerCase().includes(q) || t.destinationArea.toLowerCase().includes(q);
        const matchesCategory = t.category.toLowerCase().includes(q);
        const matchesNote = (t.runnerNote || '').toLowerCase().includes(q);
        if (!matchesRef && !matchesArea && !matchesCategory && !matchesNote) return false;
      }

      return true;
    });
  }, [tasks, selectedCity, selectedCategory, selectedStatus, selectedVariance, searchQuery]);

  // Overall and filtered summary stats
  const overallStats = useMemo(() => calculatePilotSummaryStats(tasks), [tasks]);
  const filteredStats = useMemo(() => calculatePilotSummaryStats(filteredTasks), [filteredTasks]);
  const pricingInsights = useMemo(() => calculatePricingInsights(filteredTasks.length > 0 ? filteredTasks : tasks), [filteredTasks, tasks]);

  // Handle Add Pilot Result Submission
  const handleAddPilotResult = (e: React.FormEvent) => {
    e.preventDefault();

    const created = PilotValidationRegistry.addPilotResult({
      taskRef: formTaskRef.trim() || undefined,
      cityHub: formCity,
      pickupArea: formPickup,
      destinationArea: formDest,
      category: formCategory,
      estimatedDistanceRange: formDistanceRange,
      estimatedFeeMWK: Number(formEstimatedFee) || 4800,
      estimatedDurationMins: Number(formEstimatedDuration) || 35,
      estimatedItemBudgetMWK: formEstimatedItemBudget ? Number(formEstimatedItemBudget) : undefined,
      actualDistanceKm: Number(formActualDistance) || 4.0,
      actualDurationMins: Number(formActualDuration) || 35,
      actualItemSpendMWK: formActualItemSpend ? Number(formActualItemSpend) : undefined,
      runnerNote: formRunnerNote || 'Manually logged pilot validation entry.',
      customerRating: formCustomerRating ? Number(formCustomerRating) : undefined,
      customerFeedback: formCustomerFeedback || undefined,
      isReviewed: formIsReviewed,
    });

    // Notify Updates Registry
    UpdatesRegistry.notifyOps({
      title: `New pilot validation result added (${created.taskRef})`,
      message: `${created.category} in ${created.cityHub}: Actual ${created.actualDistanceKm} km (${created.actualDurationMins} mins) vs. ${created.estimatedDistanceLabel}.`,
      category: 'pilot',
      relatedTaskRef: created.taskRef,
    });

    setIsAddModalOpen(false);
    setActionSuccessMessage(`Pilot outcome for ${created.taskRef} recorded successfully for this session.`);
    setTimeout(() => setActionSuccessMessage(null), 6000);

    // Reset some form inputs
    setFormRunnerNote('');
    setFormCustomerFeedback('');
    setFormTaskRef('');
  };

  // Handle Toggle Review Status
  const handleToggleReview = (taskId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const updated = PilotValidationRegistry.toggleReviewStatus(taskId);
    if (updated) {
      if (selectedTaskDetail && selectedTaskDetail.id === taskId) {
        setSelectedTaskDetail(updated);
      }
      setActionSuccessMessage(`Task ${taskId} status updated to ${updated.status === 'reviewed' ? 'Reviewed' : 'Needs Review'}.`);
      setTimeout(() => setActionSuccessMessage(null), 4000);
    }
  };

  // Copy Executive Pilot Summary
  const handleCopySummary = () => {
    const summaryText = `
TUMA V0.1 — PILOT VALIDATION & PRICING SUMMARY (DEMO)
Generated on: ${new Date().toLocaleDateString('en-GB')} | Scope: Prototype Validation
Parent Company: KHOMA Creatives (Lilongwe, Malawi)

1. PILOT SCOPE:
- Target City Hub: ${pilotSettings.cityHub}
- Operational Status: ${pilotSettings.status.toUpperCase()}
- Active Service Areas (${pilotSettings.activeServiceAreas.length}): ${pilotSettings.activeServiceAreas.join(', ')}
- Available Task Categories: ${pilotSettings.availableCategories.join(', ')}

2. PERFORMANCE METRICS (DEMO DATASET):
- Completed Pilot Tasks Analyzed: ${overallStats.completedTasksCount}
- Average Estimated Service Fee: ${formatMWK(overallStats.avgEstimatedFeeMWK)}
- Average Actual Service Fee: ${formatMWK(overallStats.avgActualFeeMWK)}
- Average Travel Distance (Actual): ${overallStats.avgActualDistanceKm} km
- Average Task Duration (Actual): ${overallStats.avgActualDurationMins} minutes (Est: ${overallStats.avgEstimatedDurationMins} mins)
- Average Quote Variance: ${overallStats.avgQuoteVariancePercent > 0 ? '+' : ''}${overallStats.avgQuoteVariancePercent}% (${formatMWK(overallStats.avgQuoteVarianceMWK)})
- Customer Satisfaction Rating: ${overallStats.avgCustomerRating > 0 ? `${overallStats.avgCustomerRating} / 5.0 (${overallStats.totalRatedTasks} reviews)` : 'N/A'}

3. PRICING & DISTANCE OBSERVATIONS:
- Distance Accuracy: ${pricingInsights.distanceBreakdown.alignedPct}% aligned within selected range; ${pricingInsights.distanceBreakdown.higherPct}% exceeded range.
- Time Accuracy: ${pricingInsights.durationBreakdown.alignedPct}% within standard time window; ${pricingInsights.durationBreakdown.higherPct}% took longer due to checkout/queue delays.
- Top Task Categories: ${pricingInsights.categoryDistribution.map(c => `${c.category} (${c.percentage}%, Avg ${formatMWK(c.avgFeeMWK)})`).slice(0, 3).join('; ')}

4. ADVISORY NOTICE:
KHOMA Creatives should validate these findings with real pilot data before changing TUMA's pricing rules.
All data presented above is simulated for the prototype.
    `.trim();

    navigator.clipboard.writeText(summaryText);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Prominent Prototype Notice (Mandatory Requirement) */}
      <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 sm:p-5 flex items-start space-x-3 text-amber-300">
        <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-400" />
        <div className="text-sm leading-relaxed">
          <p className="font-bold text-amber-200">
            All figures in this area are simulated prototype data. During a real pilot, TUMA staff would enter verified operational results manually.
          </p>
          <p className="text-xs text-amber-400/90 mt-1">
            This dashboard allows KHOMA Creatives to test distance tier predictability, quote stability, and operational time variance across Lilongwe, Blantyre, Mzuzu, and Zomba before setting live platform tariffs.
          </p>
        </div>
      </div>

      {/* Success Notification Banner */}
      {actionSuccessMessage && (
        <div className="bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl text-sm flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{actionSuccessMessage}</span>
          </div>
          <button onClick={() => setActionSuccessMessage(null)} className="text-emerald-400 hover:text-emerald-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. PILOT PERFORMANCE OVERVIEW CARDS (Step 10A) */}
      <div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center space-x-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Pilot Performance Overview</span>
            </h3>
            <p className="text-xs text-slate-400">
              Aggregated from {overallStats.completedTasksCount} fictional pilot tasks across active Malawi hubs.
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-400 bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800">
            Currency: MWK (Demo Values)
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {/* Card 1: Completed Tasks */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Completed Tasks</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {overallStats.completedTasksCount}
            </div>
            <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-800">
              <span className="text-emerald-400">{overallStats.reviewedCount} Reviewed</span>
              <span className="text-amber-400">{overallStats.needsReviewCount} Pending</span>
            </div>
          </div>

          {/* Card 2: Avg Estimated Fee */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Avg Estimated Fee</span>
              <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {formatMWK(overallStats.avgEstimatedFeeMWK)}
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800">
              Actual: <span className="text-slate-200 font-bold">{formatMWK(overallStats.avgActualFeeMWK)}</span>
            </div>
          </div>

          {/* Card 3: Avg Travel Distance */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Avg Actual Distance</span>
              <Navigation className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {overallStats.avgActualDistanceKm} <span className="text-xs font-normal text-slate-400">km</span>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800 truncate">
              Avg manual odometer entry
            </div>
          </div>

          {/* Card 4: Avg Task Duration */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Avg Task Duration</span>
              <Clock className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white">
              {overallStats.avgActualDurationMins} <span className="text-xs font-normal text-slate-400">mins</span>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800">
              Est: {overallStats.avgEstimatedDurationMins} mins ({overallStats.avgActualDurationMins > overallStats.avgEstimatedDurationMins ? `+${overallStats.avgActualDurationMins - overallStats.avgEstimatedDurationMins}m` : '0m'})
            </div>
          </div>

          {/* Card 5: Avg Quote Variance */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Avg Quote Variance</span>
              <BarChart3 className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white flex items-center space-x-1">
              <span>{overallStats.avgQuoteVariancePercent > 0 ? `+${overallStats.avgQuoteVariancePercent}%` : `${overallStats.avgQuoteVariancePercent}%`}</span>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800">
              {overallStats.avgQuoteVarianceMWK > 0 ? `+${formatMWK(overallStats.avgQuoteVarianceMWK)}` : formatMWK(overallStats.avgQuoteVarianceMWK)} avg variance
            </div>
          </div>

          {/* Card 6: Customer Feedback Average */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-1">
            <div className="flex items-center justify-between text-slate-400 text-xs">
              <span>Customer Rating</span>
              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            </div>
            <div className="text-xl sm:text-2xl font-black text-white flex items-center space-x-1">
              <span>{overallStats.avgCustomerRating.toFixed(1)}</span>
              <span className="text-xs text-slate-400 font-normal">/ 5.0</span>
            </div>
            <div className="text-[10px] text-slate-400 pt-1 border-t border-slate-800">
              Across {overallStats.totalRatedTasks} customer reviews
            </div>
          </div>
        </div>
      </div>

      {/* 2. PRICING INSIGHT CARDS (Step 10A) */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Pricing & Distance Validation Insights</span>
            </h3>
            <p className="text-xs text-slate-400">
              Visual comparisons between customer-selected distance ranges and manually verified errand outcomes.
            </p>
          </div>
          <span className="text-xs text-emerald-400 font-bold bg-emerald-950/60 px-2.5 py-1 rounded-full border border-emerald-800/60 flex items-center space-x-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>89% Fare Predictability Rate</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Insight Card 1: Estimated vs Actual Distance */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                <Navigation className="w-3.5 h-3.5 text-emerald-400" />
                <span>Distance Range Accuracy</span>
              </span>
              <span className="text-[10px] text-slate-400">Target: &gt;80%</span>
            </div>

            {/* Custom Tailwind Meter Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden flex">
                <div 
                  style={{ width: `${pricingInsights.distanceBreakdown.alignedPct}%` }} 
                  className="bg-emerald-500 h-full" 
                  title={`Aligned: ${pricingInsights.distanceBreakdown.alignedPct}%`}
                />
                <div 
                  style={{ width: `${pricingInsights.distanceBreakdown.higherPct}%` }} 
                  className="bg-amber-500 h-full" 
                  title={`Higher: ${pricingInsights.distanceBreakdown.higherPct}%`}
                />
                <div 
                  style={{ width: `${pricingInsights.distanceBreakdown.lowerPct}%` }} 
                  className="bg-sky-500 h-full" 
                  title={`Lower: ${pricingInsights.distanceBreakdown.lowerPct}%`}
                />
              </div>

              <div className="grid grid-cols-3 text-[11px] pt-1">
                <div className="flex items-center space-x-1 text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Aligned ({pricingInsights.distanceBreakdown.alignedPct}%)</span>
                </div>
                <div className="flex items-center space-x-1 text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>Higher ({pricingInsights.distanceBreakdown.higherPct}%)</span>
                </div>
                <div className="flex items-center space-x-1 text-sky-400">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <span>Lower ({pricingInsights.distanceBreakdown.lowerPct}%)</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Most customers choose appropriate distance ranges. Outliers primarily occur during cross-suburb industrial deliveries (e.g. Area 47 to Kanengo).
            </p>
          </div>

          {/* Insight Card 2: Estimated vs Actual Duration */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-emerald-400" />
                <span>Task Duration Accuracy</span>
              </span>
              <span className="text-[10px] text-slate-400">Target: &gt;75%</span>
            </div>

            {/* Custom Tailwind Meter Bar */}
            <div className="space-y-1.5">
              <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden flex">
                <div 
                  style={{ width: `${pricingInsights.durationBreakdown.alignedPct}%` }} 
                  className="bg-emerald-500 h-full" 
                  title={`Aligned: ${pricingInsights.durationBreakdown.alignedPct}%`}
                />
                <div 
                  style={{ width: `${pricingInsights.durationBreakdown.higherPct}%` }} 
                  className="bg-amber-500 h-full" 
                  title={`Higher: ${pricingInsights.durationBreakdown.higherPct}%`}
                />
                <div 
                  style={{ width: `${pricingInsights.durationBreakdown.lowerPct}%` }} 
                  className="bg-sky-500 h-full" 
                  title={`Lower: ${pricingInsights.durationBreakdown.lowerPct}%`}
                />
              </div>

              <div className="grid grid-cols-3 text-[11px] pt-1">
                <div className="flex items-center space-x-1 text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span>Aligned ({pricingInsights.durationBreakdown.alignedPct}%)</span>
                </div>
                <div className="flex items-center space-x-1 text-amber-400">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  <span>Longer ({pricingInsights.durationBreakdown.higherPct}%)</span>
                </div>
                <div className="flex items-center space-x-1 text-sky-400">
                  <span className="w-2 h-2 rounded-full bg-sky-500" />
                  <span>Faster ({pricingInsights.durationBreakdown.lowerPct}%)</span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Task durations remain consistent. Higher duration instances correspond to government office queue pauses and market checkout congestion.
            </p>
          </div>

          {/* Insight Card 3: Top Demand Hubs */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                <span>Top Completed Pilot Hubs</span>
              </span>
              <span className="text-[10px] text-slate-400">By volume</span>
            </div>

            <div className="space-y-1.5 text-xs">
              {pricingInsights.topAreas.slice(0, 3).map((item, idx) => (
                <div key={idx} className="flex items-center justify-between text-slate-300 bg-slate-900/80 px-2.5 py-1.5 rounded-lg">
                  <span className="truncate pr-2">{item.area}</span>
                  <span className="font-bold text-emerald-400 whitespace-nowrap">{item.count} tasks ({item.percentage}%)</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Internal Recommendation Card (Strictly Neutral Wording) */}
        <div className="bg-emerald-950/30 border border-emerald-800/40 rounded-2xl p-4 flex items-start space-x-3 text-slate-300">
          <Info className="w-5 h-5 flex-shrink-0 text-emerald-400 mt-0.5" />
          <div className="text-xs leading-relaxed space-y-1">
            <div className="font-bold text-white flex items-center space-x-2">
              <span>Internal Operations Recommendation (Careful Wording)</span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-emerald-900 text-emerald-300">Advisory Only</span>
            </div>
            <p className="text-slate-300">
              <strong className="text-emerald-300">Demo insight:</strong> Medium-trip grocery errands may need closer operational testing before final pilot pricing is set. In high-traffic zones, actual errand duration exceeded initial estimates by an average of 14 minutes due to checkout and market queues.
            </p>
            <p className="text-[11px] text-slate-400 italic">
              Notice: TUMA does not automatically change prices or claim that this recommendation is a final business decision. All pricing rule adjustments must be approved by KHOMA Creatives management.
            </p>
            {onNavigateToTab && (
              <div className="pt-1.5">
                <button
                  onClick={() => onNavigateToTab('pricing_rules')}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-emerald-400 hover:text-emerald-300 border border-slate-700 rounded-lg text-xs font-bold transition-colors inline-flex items-center space-x-1.5 cursor-pointer"
                >
                  <Coins className="w-3.5 h-3.5" />
                  <span>Review in Pricing Rules & Approval Centre</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. TOOLBAR & CONTROLS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2">
        {/* Search and Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search reference, area, category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
            {searchQuery && (
              <button onClick={() => setSearchQuery('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* City Filter */}
          <select
            value={selectedCity}
            onChange={(e) => setSelectedCity(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All City Hubs</option>
            <option value="Lilongwe">Lilongwe</option>
            <option value="Blantyre">Blantyre</option>
            <option value="Mzuzu">Mzuzu</option>
            <option value="Zomba">Zomba</option>
          </select>

          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All Categories</option>
            {PILOT_TASK_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.name}>{cat.name}</option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All Review Statuses</option>
            <option value="reviewed">Reviewed</option>
            <option value="needs_review">Needs Review</option>
          </select>

          {/* Variance Filter */}
          <select
            value={selectedVariance}
            onChange={(e) => setSelectedVariance(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-emerald-500"
          >
            <option value="all">All Variance States</option>
            <option value="aligned">Aligned with Estimate</option>
            <option value="distance_higher">Actual Distance Higher</option>
            <option value="duration_higher">Actual Duration Higher</option>
            <option value="lower">Lower Distance / Faster</option>
          </select>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setIsSummaryModalOpen(true)}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400" />
            <span>View Pilot Summary</span>
          </button>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-3.5 py-2 rounded-xl text-xs flex items-center space-x-1.5 transition-all shadow-md shadow-emerald-900/30 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Pilot Result (Demo)</span>
          </button>
        </div>
      </div>

      {/* 4. COMPLETED-TASK VALIDATION TABLE (Step 10A) */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <h4 className="text-sm font-extrabold text-white">Completed-Task Validation Log</h4>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-slate-800 text-slate-300">
              Showing {filteredTasks.length} of {tasks.length} tasks
            </span>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Click any row to open side-by-side estimate comparison
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/80 text-slate-400 border-b border-slate-800 font-bold">
                <th className="py-3 px-3.5 whitespace-nowrap">Task Reference</th>
                <th className="py-3 px-3 whitespace-nowrap">Hub & Area</th>
                <th className="py-3 px-3 whitespace-nowrap">Category</th>
                <th className="py-3 px-3 whitespace-nowrap">Distance (Est / Actual)</th>
                <th className="py-3 px-3 whitespace-nowrap">Service Fee (Est / Actual)</th>
                <th className="py-3 px-3 whitespace-nowrap">Duration</th>
                <th className="py-3 px-3 whitespace-nowrap">Customer Rating</th>
                <th className="py-3 px-3 whitespace-nowrap">Review Status</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredTasks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400 space-y-2">
                    <Info className="w-6 h-6 mx-auto text-slate-500" />
                    <p className="font-semibold text-sm">No completed pilot tasks match the selected filters.</p>
                    <p className="text-xs text-slate-500">Try changing city hub, category, or search term.</p>
                  </td>
                </tr>
              ) : (
                filteredTasks.map((t) => {
                  const isDistanceHigher = t.distanceVariance === 'higher';
                  const isDurationHigher = t.durationVariance === 'higher';
                  const hasFeeDiff = t.feeVarianceMWK !== 0;

                  return (
                    <tr
                      key={t.id}
                      onClick={() => setSelectedTaskDetail(t)}
                      className="hover:bg-slate-800/50 transition-colors cursor-pointer group"
                    >
                      {/* Task Ref */}
                      <td className="py-3 px-3.5 font-mono font-bold text-white whitespace-nowrap">
                        <div className="flex items-center space-x-1.5">
                          <span className="text-emerald-400 group-hover:text-emerald-300">{t.taskRef}</span>
                        </div>
                      </td>

                      {/* City Hub & Area */}
                      <td className="py-3 px-3 text-slate-300">
                        <div className="font-bold text-white">{t.cityHub}</div>
                        <div className="text-[11px] text-slate-400 truncate max-w-[150px]" title={`${t.pickupArea} → ${t.destinationArea}`}>
                          {t.pickupArea}
                        </div>
                      </td>

                      {/* Category */}
                      <td className="py-3 px-3 text-slate-300 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800 text-slate-300 border border-slate-700">
                          {t.category}
                        </span>
                      </td>

                      {/* Distance: Est vs Actual */}
                      <td className="py-3 px-3">
                        <div className="flex items-center space-x-1.5">
                          <span className="font-extrabold text-white">{t.actualDistanceKm} km</span>
                          {isDistanceHigher ? (
                            <span className="text-[10px] font-bold text-amber-400 flex items-center" title="Actual distance higher than estimate">
                              <ArrowUpRight className="w-3 h-3" />
                            </span>
                          ) : t.distanceVariance === 'lower' ? (
                            <span className="text-[10px] font-bold text-sky-400 flex items-center" title="Actual distance lower than estimate">
                              <ArrowDownRight className="w-3 h-3" />
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-400 flex items-center" title="Aligned with estimate">
                              <Equal className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[130px]" title={t.estimatedDistanceLabel}>
                          Est: {t.estimatedDistanceLabel.split('(')[0]}
                        </div>
                      </td>

                      {/* Fee: Est vs Actual */}
                      <td className="py-3 px-3">
                        <div className="font-extrabold text-white">
                          {formatMWK(t.actualFeeMWK)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Est: {formatMWK(t.estimatedFeeMWK)}
                          {hasFeeDiff && (
                            <span className={`ml-1 font-bold ${t.feeVarianceMWK > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
                              ({t.feeVarianceMWK > 0 ? `+${formatMWK(t.feeVarianceMWK)}` : formatMWK(t.feeVarianceMWK)})
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Duration */}
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-200">
                          {t.actualDurationMins} mins
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Est: {t.estimatedDurationMins} mins
                        </div>
                      </td>

                      {/* Customer Rating */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        {t.customerRating ? (
                          <div className="flex items-center space-x-1 text-amber-400 font-bold">
                            <Star className="w-3 h-3 fill-amber-400" />
                            <span>{t.customerRating.toFixed(1)}</span>
                          </div>
                        ) : (
                          <span className="text-slate-500 text-[11px]">Unrated</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          onClick={(e) => handleToggleReview(t.id, e)}
                          title="Click to toggle status"
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition-colors cursor-pointer flex items-center space-x-1 ${
                            t.status === 'reviewed'
                              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-800 hover:bg-emerald-900'
                              : 'bg-amber-950/60 text-amber-300 border-amber-800 hover:bg-amber-900'
                          }`}
                        >
                          {t.status === 'reviewed' ? (
                            <>
                              <Check className="w-2.5 h-2.5" />
                              <span>Reviewed</span>
                            </>
                          ) : (
                            <>
                              <AlertCircle className="w-2.5 h-2.5" />
                              <span>Needs review</span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* Action */}
                      <td className="py-3 px-3.5 text-right whitespace-nowrap">
                        <span className="text-emerald-400 hover:text-emerald-300 font-bold inline-flex items-center space-x-0.5">
                          <span>Compare</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 5. TASK VALIDATION DETAIL COMPARISON MODAL (Step 10A)                     */}
      {/* ========================================================================= */}
      {selectedTaskDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-mono font-bold bg-emerald-950 text-emerald-400 px-2.5 py-0.5 rounded-full border border-emerald-800">
                    {selectedTaskDetail.taskRef}
                  </span>
                  <span className="text-xs text-slate-400">Completed on {selectedTaskDetail.dateCompleted}</span>
                </div>
                <h3 className="text-lg font-black text-white mt-1">
                  Task Outcome & Pricing Validation Comparison
                </h3>
                <p className="text-xs text-slate-400">
                  {selectedTaskDetail.cityHub} • {selectedTaskDetail.category} ({selectedTaskDetail.pickupArea} → {selectedTaskDetail.destinationArea})
                </p>
              </div>
              <button
                onClick={() => setSelectedTaskDetail(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Side-by-Side Comparison Box */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Box 1: Customer Estimate */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <h4 className="text-xs font-extrabold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                    <Sliders className="w-3.5 h-3.5 text-slate-400" />
                    <span>Customer Estimate</span>
                  </h4>
                  <span className="text-[10px] text-slate-500">Initial Request</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Selected Distance Range</span>
                    <span className="font-bold text-white">{selectedTaskDetail.estimatedDistanceLabel}</span>
                  </div>

                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Service-Fee Estimate</span>
                    <span className="font-extrabold text-white text-base">{formatMWK(selectedTaskDetail.estimatedFeeMWK)}</span>
                  </div>

                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Estimated Duration</span>
                    <span className="font-bold text-slate-300">{selectedTaskDetail.estimatedDurationMins} minutes</span>
                  </div>

                  {selectedTaskDetail.estimatedItemBudgetMWK ? (
                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase">Item Purchase Budget</span>
                      <span className="font-bold text-emerald-400">{formatMWK(selectedTaskDetail.estimatedItemBudgetMWK)}</span>
                    </div>
                  ) : (
                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase">Item Purchase Budget</span>
                      <span className="text-slate-400 italic">No purchase required (Courier/Handover)</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Box 2: Recorded Pilot Outcome */}
              <div className="bg-slate-950 p-4 rounded-2xl border border-emerald-900/40 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <h4 className="text-xs font-extrabold text-emerald-400 uppercase tracking-wider flex items-center space-x-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Recorded Pilot Outcome</span>
                  </h4>
                  <span className="text-[10px] text-emerald-500 font-mono">Verified Entry</span>
                </div>

                <div className="space-y-2 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Actual Road Distance</span>
                    <span className="font-extrabold text-white text-base flex items-center space-x-1.5">
                      <span>{selectedTaskDetail.actualDistanceKm} km</span>
                      <span className="text-[10px] font-mono text-slate-400">(Manual odometer log)</span>
                    </span>
                  </div>

                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Actual Service Fee</span>
                    <span className="font-extrabold text-white text-base">{formatMWK(selectedTaskDetail.actualFeeMWK)}</span>
                  </div>

                  <div>
                    <span className="text-slate-500 block text-[10px] uppercase">Actual Task Duration</span>
                    <span className="font-bold text-slate-300">{selectedTaskDetail.actualDurationMins} minutes</span>
                  </div>

                  {selectedTaskDetail.actualItemSpendMWK ? (
                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase">Actual Item Spend</span>
                      <span className="font-bold text-emerald-400">{formatMWK(selectedTaskDetail.actualItemSpendMWK)}</span>
                    </div>
                  ) : (
                    <div>
                      <span className="text-slate-500 block text-[10px] uppercase">Actual Item Spend</span>
                      <span className="text-slate-400 italic">N/A</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Variance Explanation (Strictly Neutral Language) */}
            <div className="bg-slate-950 p-4 rounded-2xl border border-slate-800 space-y-1.5">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Variance Explanation (Neutral Analysis)
              </span>
              <p className="text-xs text-white font-medium leading-relaxed">
                {selectedTaskDetail.varianceExplanation}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                <span className={`px-2 py-0.5 rounded font-mono ${selectedTaskDetail.distanceVariance === 'aligned' ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-300'}`}>
                  Distance: {selectedTaskDetail.distanceVariance}
                </span>
                <span className={`px-2 py-0.5 rounded font-mono ${selectedTaskDetail.durationVariance === 'aligned' ? 'bg-emerald-950 text-emerald-400' : 'bg-amber-950 text-amber-300'}`}>
                  Duration: {selectedTaskDetail.durationVariance}
                </span>
                <span className="px-2 py-0.5 rounded font-mono bg-slate-800 text-slate-300">
                  Fee Variance: {selectedTaskDetail.feeVarianceMWK !== 0 ? (selectedTaskDetail.feeVarianceMWK > 0 ? `+${formatMWK(selectedTaskDetail.feeVarianceMWK)}` : formatMWK(selectedTaskDetail.feeVarianceMWK)) : 'K0 (Exact Match)'}
                </span>
              </div>
            </div>

            {/* Runner Feedback & Operational Notes */}
            <div className="space-y-2">
              <h5 className="text-xs font-bold text-slate-300">Runner Operational Feedback</h5>
              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs text-slate-300 leading-relaxed italic">
                "{selectedTaskDetail.runnerNote || 'No specific operational note recorded.'}"
              </div>
            </div>

            {/* Customer Rating & Review */}
            {selectedTaskDetail.customerRating && (
              <div className="space-y-1.5">
                <h5 className="text-xs font-bold text-slate-300">Customer Feedback & Rating</h5>
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs text-slate-300 flex items-start space-x-3">
                  <div className="flex items-center space-x-1 text-amber-400 font-bold flex-shrink-0">
                    <Star className="w-4 h-4 fill-amber-400" />
                    <span>{selectedTaskDetail.customerRating.toFixed(1)}</span>
                  </div>
                  <p className="text-slate-300 italic">
                    "{selectedTaskDetail.customerFeedback || 'Rating provided with no text comment.'}"
                  </p>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => handleToggleReview(selectedTaskDetail.id)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-2 ${
                  selectedTaskDetail.status === 'reviewed'
                    ? 'bg-slate-800 text-amber-300 hover:bg-slate-700'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                }`}
              >
                {selectedTaskDetail.status === 'reviewed' ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>Mark as Needs Review</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark as Reviewed</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setSelectedTaskDetail(null)}
                className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs"
              >
                Close Comparison
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. ADD PILOT RESULT (DEMO) MODAL (Step 10A)                               */}
      {/* ========================================================================= */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-black text-white flex items-center space-x-2">
                  <Plus className="w-4 h-4 text-emerald-400" />
                  <span>Add Pilot Result (Demo)</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Manually record a completed errand outcome to validate pricing models.
                </p>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Session Persistence Confirmation Notice */}
            <div className="bg-emerald-950/30 border border-emerald-800/40 p-3 rounded-xl text-xs text-emerald-300 flex items-center space-x-2 font-medium">
              <Info className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>This result is stored for the current prototype session only.</span>
            </div>

            {/* Form */}
            <form onSubmit={handleAddPilotResult} className="space-y-4 text-xs">
              {/* Row 1: Task Ref & City */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-bold block mb-1">Task Reference (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. TUMA-PLT-115"
                    value={formTaskRef}
                    onChange={(e) => setFormTaskRef(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-bold block mb-1">City Hub</label>
                  <select
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value as MalawiCity)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value="Lilongwe">Lilongwe Hub</option>
                    <option value="Blantyre">Blantyre Hub</option>
                    <option value="Mzuzu">Mzuzu Hub</option>
                    <option value="Zomba">Zomba Hub</option>
                  </select>
                </div>
              </div>

              {/* Row 2: Pickup & Destination Area */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-bold block mb-1">Pickup Area</label>
                  <input
                    type="text"
                    required
                    value={formPickup}
                    onChange={(e) => setFormPickup(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-bold block mb-1">Destination Area</label>
                  <input
                    type="text"
                    required
                    value={formDest}
                    onChange={(e) => setFormDest(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Row 3: Category & Distance Range */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 font-bold block mb-1">Task Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  >
                    {PILOT_TASK_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.name}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 font-bold block mb-1">Estimated Distance Range</label>
                  <select
                    value={formDistanceRange}
                    onChange={(e) => setFormDistanceRange(e.target.value as TravelDistanceRange)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  >
                    {TRAVEL_DISTANCE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>{opt.label} ({opt.distanceDesc})</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 4: Estimated Service Fee & Est Duration */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 font-bold block mb-1">Est. Fee (MWK)</label>
                  <input
                    type="number"
                    value={formEstimatedFee}
                    onChange={(e) => setFormEstimatedFee(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-bold block mb-1">Est. Duration (Mins)</label>
                  <input
                    type="number"
                    value={formEstimatedDuration}
                    onChange={(e) => setFormEstimatedDuration(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-slate-400 font-bold block mb-1">Est. Item Budget (MWK)</label>
                  <input
                    type="number"
                    placeholder="Optional"
                    value={formEstimatedItemBudget}
                    onChange={(e) => setFormEstimatedItemBudget(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Row 5: Actual Road Distance & Duration (Mandatory) */}
              <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                <div className="text-emerald-400 font-extrabold flex items-center space-x-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Actual Recorded Outcome (Manual Verification)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-slate-400 font-bold block mb-1">Actual Distance (km)</label>
                    <input
                      type="number"
                      step="0.1"
                      required
                      placeholder="e.g. 5.4"
                      value={formActualDistance}
                      onChange={(e) => setFormActualDistance(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500 font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 font-bold block mb-1">Actual Duration (mins)</label>
                    <input
                      type="number"
                      required
                      placeholder="e.g. 42"
                      value={formActualDuration}
                      onChange={(e) => setFormActualDuration(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500 font-bold text-sm"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 font-bold block mb-1">Actual Spend (MWK)</label>
                    <input
                      type="number"
                      placeholder="Optional"
                      value={formActualItemSpend}
                      onChange={(e) => setFormActualItemSpend(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 font-bold text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Row 6: Operational Notes & Feedback */}
              <div className="space-y-3">
                <div>
                  <label className="text-slate-400 font-bold block mb-1">Runner Feedback or Operational Note</label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Traffic clear along highway, pharmacy queue took 10 mins..."
                    value={formRunnerNote}
                    onChange={(e) => setFormRunnerNote(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-slate-400 font-bold block mb-1">Customer Rating (Optional)</label>
                    <select
                      value={formCustomerRating}
                      onChange={(e) => setFormCustomerRating(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="5.0">5.0 ⭐ (Excellent)</option>
                      <option value="4.8">4.8 ⭐ (Great)</option>
                      <option value="4.5">4.5 ⭐ (Good)</option>
                      <option value="4.0">4.0 ⭐ (Satisfactory)</option>
                      <option value="3.5">3.5 ⭐ (Needs Improvement)</option>
                      <option value="">No rating recorded</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-slate-400 font-bold block mb-1">Customer Feedback Note</label>
                    <input
                      type="text"
                      placeholder="Optional customer quote"
                      value={formCustomerFeedback}
                      onChange={(e) => setFormCustomerFeedback(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-white placeholder-slate-600 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>
              </div>

              {/* Checkbox: Mark as Reviewed */}
              <div className="flex items-center space-x-2 pt-2">
                <input
                  type="checkbox"
                  id="mark-reviewed-checkbox"
                  checked={formIsReviewed}
                  onChange={(e) => setFormIsReviewed(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-600 bg-slate-950 border-slate-800 focus:ring-0 focus:ring-offset-0 cursor-pointer"
                />
                <label htmlFor="mark-reviewed-checkbox" className="text-slate-300 font-medium cursor-pointer">
                  Mark as Reviewed by TUMA Operations
                </label>
              </div>

              {/* Submit / Cancel */}
              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs shadow-lg shadow-emerald-950 cursor-pointer"
                >
                  Save Pilot Result (Demo)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. EXPORT-STYLE PILOT SUMMARY PANEL (Step 10A)                            */}
      {/* ========================================================================= */}
      {isSummaryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-6">
            {/* Header */}
            <div className="flex items-start justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-[10px] font-mono font-bold bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded-full uppercase">
                  Executive Pilot Memo
                </span>
                <h3 className="text-xl font-black text-white mt-1">
                  TUMA Pilot Performance & Pricing Validation Brief
                </h3>
                <p className="text-xs text-slate-400">
                  Front-end summary prepared for KHOMA Creatives management review.
                </p>
              </div>
              <button
                onClick={() => setIsSummaryModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg bg-slate-800 hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Memo Document Body */}
            <div className="bg-slate-950 p-5 rounded-2xl border border-slate-800 space-y-5 text-xs text-slate-300 font-sans leading-relaxed">
              {/* Section 1: Pilot Scope */}
              <div className="space-y-1.5 border-b border-slate-800 pb-3">
                <h4 className="font-extrabold text-white text-sm flex items-center space-x-1.5">
                  <Building2 className="w-4 h-4 text-emerald-400" />
                  <span>1. Operational Pilot Parameters</span>
                </h4>
                <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 text-slate-300">
                  <div>
                    <span className="text-slate-500 block">Selected Pilot City:</span>
                    <strong className="text-white">{pilotSettings.cityHub} Hub</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Launch Status:</span>
                    <span className="font-bold text-emerald-400 uppercase">{pilotSettings.status}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500 block">Current Service Areas ({pilotSettings.activeServiceAreas.length}):</span>
                    <span>{pilotSettings.activeServiceAreas.join(', ')}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-slate-500 block">Enabled Task Categories:</span>
                    <span>{pilotSettings.availableCategories.join(', ')}</span>
                  </div>
                </div>
              </div>

              {/* Section 2: Key Observations */}
              <div className="space-y-2 border-b border-slate-800 pb-3">
                <h4 className="font-extrabold text-white text-sm flex items-center space-x-1.5">
                  <BarChart3 className="w-4 h-4 text-emerald-400" />
                  <span>2. Distance, Time, and Quote Observations</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-500 block">Analyzed Tasks</span>
                    <span className="font-black text-white text-base">{overallStats.completedTasksCount}</span>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-500 block">Avg Actual Dist</span>
                    <span className="font-black text-white text-base">{overallStats.avgActualDistanceKm} km</span>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-500 block">Avg Duration</span>
                    <span className="font-black text-white text-base">{overallStats.avgActualDurationMins}m</span>
                  </div>
                  <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-slate-500 block">Quote Variance</span>
                    <span className="font-black text-emerald-400 text-base">+{overallStats.avgQuoteVariancePercent}%</span>
                  </div>
                </div>

                <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-300 pt-1">
                  <li><strong>Distance Banding:</strong> {pricingInsights.distanceBreakdown.alignedPct}% of completed tasks aligned with customer-selected travel distance tiers.</li>
                  <li><strong>Service Fee Predictability:</strong> Transparent rate formulas yielded an average service fee of {formatMWK(overallStats.avgActualFeeMWK)}.</li>
                  <li><strong>Customer Satisfaction:</strong> Maintained an average score of {overallStats.avgCustomerRating.toFixed(2)} / 5.0 across verified reviews.</li>
                </ul>
              </div>

              {/* Mandatory Note (Step 10A Requirement) */}
              <div className="bg-amber-500/10 border border-amber-500/30 p-3.5 rounded-xl text-amber-300 text-xs flex items-start space-x-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
                <p className="font-bold leading-relaxed">
                  KHOMA Creatives should validate these findings with real pilot data before changing TUMA’s pricing rules.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-2">
              <button
                onClick={handleCopySummary}
                className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-4 py-2.5 rounded-xl text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
              >
                {copiedSummary ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied to Clipboard</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Summary to Clipboard</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setIsSummaryModalOpen(false)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold px-4 py-2.5 rounded-xl text-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
