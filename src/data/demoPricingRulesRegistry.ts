/**
 * TUMA Pricing Rules and Approval Centre Registry - Step 10B
 * Front-end simulation controls for the TUMA prototype.
 *
 * DEPRECATED: This registry is a front-end simulation of the pricing rules.
 * Its seed values are derived from the authoritative
 * functions/pricing-config.js (K5,000 minimum base, 80/20 split); edits made
 * in the simulation persist only to sessionStorage and never change the
 * server-authoritative charge.
 *
 * Safety & UX requirement:
 * Pricing settings shown here are simulation controls for the TUMA prototype.
 * They do not change real customer prices or create a live public rate card.
 * Do not show platform commission percentages or payout percentages.
 * Estimated runner earnings display rule is in MWK only.
 *
 * MIGRATION: All UI components should use PricingEngine from @/services/pricing.service
 * which implements the authoritative pricing per Master Blueprint V1.0.
 */

import { 
  DemoPricingConfig, 
  DemoPricingDraft, 
  PricingVersionHistoryItem, 
  PricingScenarioParams, 
  PricingScenarioResult,
  TransparentFareBreakdown,
  TravelDistanceRange,
  TaskCategory
} from '../types';

const STORAGE_ACTIVE_KEY = 'tuma_demo_pricing_active_v1';
const STORAGE_DRAFT_KEY = 'tuma_demo_pricing_draft_v1';
const STORAGE_HISTORY_KEY = 'tuma_demo_pricing_history_v1';

/**
 * These baselines seed the admin Pricing Rules simulator. They MUST mirror the
 * real fare table in functions/pricing-config.js — the one the server charges
 * from — otherwise an operator tunes the simulator against numbers that have no
 * effect, and the screen contradicts what customers are actually billed.
 *
 * Derived, not typed in. Do not replace these with literals.
 */
import {
  MINIMUM_SERVICE_FEE_MWK,
  DISTANCE_FEES_MWK,
  URGENCY_FEES_MWK,
} from '../../functions/pricing-config.js';

export const INITIAL_BASE_FEES_MWK: Record<string, number> = {
  grocery_market: MINIMUM_SERVICE_FEE_MWK,
  pickup_delivery: MINIMUM_SERVICE_FEE_MWK,
  pharmacy_medical: MINIMUM_SERVICE_FEE_MWK,
  document_courier: MINIMUM_SERVICE_FEE_MWK,
  queue_standing: MINIMUM_SERVICE_FEE_MWK,
  personal_errand: MINIMUM_SERVICE_FEE_MWK,
  custom_errand: MINIMUM_SERVICE_FEE_MWK,
  custom_task: MINIMUM_SERVICE_FEE_MWK,
  hardware_supplies: MINIMUM_SERVICE_FEE_MWK,
};

export const INITIAL_DISTANCE_BANDS_MWK: Record<TravelDistanceRange, number> = {
  same_area: DISTANCE_FEES_MWK.same_area,   // up to 2 km
  short_trip: DISTANCE_FEES_MWK.short_trip, // 3 to 5 km
  medium_trip: DISTANCE_FEES_MWK.medium_trip, // 6 to 10 km
  longer_trip: DISTANCE_FEES_MWK.longer_trip, // 11 to 20 km
  not_sure: DISTANCE_FEES_MWK.not_sure,     // not sure (default)
};

export const INITIAL_URGENCY_FEES_MWK = {
  standardMWK: URGENCY_FEES_MWK.standard,
  sameDayMWK: URGENCY_FEES_MWK.same_day,
  expressMWK: URGENCY_FEES_MWK.express,
};

export const INITIAL_COMPLEXITY_FEES_MWK = {
  queueStandingMWK: 1000,
  bulkyHardwareMWK: 500,
  delicateItemsMWK: 500,
  multiStopMWK: 1200,
};

export const DEFAULT_ACTIVE_CONFIG: DemoPricingConfig = {
  version: 'Demo Pricing v1.0',
  status: 'active_prototype_rules',
  lastUpdated: 'Initial Prototype Session Baseline',
  updatedBy: 'KHOMA Creatives Operations Desk',
  categories: { ...INITIAL_BASE_FEES_MWK },
  distanceBands: { ...INITIAL_DISTANCE_BANDS_MWK },
  urgencyFees: { ...INITIAL_URGENCY_FEES_MWK },
  complexityFees: { ...INITIAL_COMPLEXITY_FEES_MWK },
  maxItemBudgetNote: 'Standard runners: up to K50,000. Verified high-tier runners: up to K100,000 item purchase allowance.',
  runnerEarningsDisplayRule: 'Runner estimated earnings are calculated in MWK based on task scope and travel distance allocation (typically ~80% of total service fee, rounded to the nearest 100 MWK). Platform commission and payout percentages are not displayed.',
  internalReason: 'Default baseline calibrated for early pilot testing in Lilongwe and Blantyre hubs.',
};

export const DEFAULT_INITIAL_HISTORY: PricingVersionHistoryItem[] = [
  {
    id: 'HIST-V1-0',
    version: 'Demo Pricing v1.0',
    approvedAt: '2026-09-01 08:30 (Session Baseline)',
    approvedBy: 'KHOMA Creatives Ops Lead',
    reason: 'Initial baseline pricing calibrated for pilot launch across Lilongwe, Blantyre, Mzuzu, and Zomba.',
    summaryChanges: [
      'Established base service fees: Groceries K3,500, Courier K3,000, Queue Standing K4,500',
      'Distance bands configured: Same area K1,200, Short trip K1,800, Medium trip K3,000, Longer trip K4,800',
      'Urgency fees set: Standard K0, Same Day K1,000, Express K2,000',
      'Queue standing complexity set to K1,000 and Bulky cargo to K500'
    ],
    configSnapshot: DEFAULT_ACTIVE_CONFIG,
  }
];

class PricingRulesRegistryClass {
  private activeConfig: DemoPricingConfig;
  private currentDraft: DemoPricingDraft;
  private versionHistory: PricingVersionHistoryItem[];
  private listeners: (() => void)[] = [];

  constructor() {
    this.activeConfig = this.loadActiveConfig();
    this.currentDraft = this.loadDraft();
    this.versionHistory = this.loadHistory();
  }

  private loadActiveConfig(): DemoPricingConfig {
    if (typeof window === 'undefined') return DEFAULT_ACTIVE_CONFIG;
    try {
      const data = sessionStorage.getItem(STORAGE_ACTIVE_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // Fallback
    }
    return DEFAULT_ACTIVE_CONFIG;
  }

  private loadDraft(): DemoPricingDraft {
    if (typeof window === 'undefined') {
      return this.createDraftFromConfig(DEFAULT_ACTIVE_CONFIG, '1.1');
    }
    try {
      const data = sessionStorage.getItem(STORAGE_DRAFT_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // Fallback
    }
    return this.createDraftFromConfig(this.activeConfig || DEFAULT_ACTIVE_CONFIG, '1.1');
  }

  private loadHistory(): PricingVersionHistoryItem[] {
    if (typeof window === 'undefined') return DEFAULT_INITIAL_HISTORY;
    try {
      const data = sessionStorage.getItem(STORAGE_HISTORY_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch {
      // Fallback
    }
    return DEFAULT_INITIAL_HISTORY;
  }

  private saveToSession() {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(STORAGE_ACTIVE_KEY, JSON.stringify(this.activeConfig));
      sessionStorage.setItem(STORAGE_DRAFT_KEY, JSON.stringify(this.currentDraft));
      sessionStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(this.versionHistory));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  private notify() {
    this.listeners.forEach((fn) => {
      try {
        fn();
      } catch (err) {
        console.error('Error notifying pricing listener', err);
      }
    });
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.push(fn);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== fn);
    };
  }

  public getActiveRules(): DemoPricingConfig {
    return { ...this.activeConfig };
  }

  public getDraftRules(): DemoPricingDraft {
    return { ...this.currentDraft };
  }

  public getVersionHistory(): PricingVersionHistoryItem[] {
    return [...this.versionHistory];
  }

  private createDraftFromConfig(config: DemoPricingConfig, nextSubVersion?: string): DemoPricingDraft {
    let nextVer = 'Demo Pricing v1.1 (Draft)';
    if (nextSubVersion) {
      nextVer = `Demo Pricing v${nextSubVersion} (Draft)`;
    } else {
      const match = config.version.match(/v(\d+)\.(\d+)/);
      if (match) {
        const major = parseInt(match[1], 10);
        const minor = parseInt(match[2], 10) + 1;
        nextVer = `Demo Pricing v${major}.${minor} (Draft)`;
      }
    }

    return {
      version: nextVer,
      lastEdited: 'Just now in current demo session',
      categories: { ...config.categories },
      distanceBands: { ...config.distanceBands },
      urgencyFees: { ...config.urgencyFees },
      complexityFees: { ...config.complexityFees },
      internalReason: config.internalReason || 'Proposed adjustments based on initial pilot observations.',
    };
  }

  public updateDraft(partial: Partial<DemoPricingDraft>): DemoPricingDraft {
    this.currentDraft = {
      ...this.currentDraft,
      ...partial,
      lastEdited: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' (Current Session)',
    };
    this.saveToSession();
    this.notify();
    return { ...this.currentDraft };
  }

  public saveDraft(reason?: string): DemoPricingDraft {
    if (reason !== undefined) {
      this.currentDraft.internalReason = reason;
    }
    this.currentDraft.lastEdited = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' (Saved)';
    this.saveToSession();
    this.notify();
    return { ...this.currentDraft };
  }

  public resetDraftToActive(): DemoPricingDraft {
    this.currentDraft = this.createDraftFromConfig(this.activeConfig);
    this.saveToSession();
    this.notify();
    return { ...this.currentDraft };
  }

  /**
   * Approve a draft pricing version.
   * Promotes draft into active rules, stores history snapshot, and prepares next draft.
   */
  public approveDraft(reason: string, approvedBy: string = 'KHOMA Creatives Ops Desk'): {
    activeConfig: DemoPricingConfig;
    previousVersion: string;
    newVersion: string;
  } {
    const previousVersion = this.activeConfig.version;
    // Strip "(Draft)" from version string if present
    const cleanVersion = this.currentDraft.version.replace(/\s*\(Draft\)\s*/i, '').trim();

    // Generate change summary between previous active and new draft
    const summaryChanges: string[] = [];
    
    // Check categories
    Object.keys(this.currentDraft.categories).forEach((cat) => {
      const prev = this.activeConfig.categories[cat];
      const cur = this.currentDraft.categories[cat];
      if (prev !== undefined && prev !== cur) {
        summaryChanges.push(`${cat.replace(/_/g, ' ')}: K${prev.toLocaleString()} → K${cur.toLocaleString()}`);
      }
    });

    // Check distance bands
    (['same_area', 'short_trip', 'medium_trip', 'longer_trip', 'not_sure'] as TravelDistanceRange[]).forEach((band) => {
      const prev = this.activeConfig.distanceBands[band];
      const cur = this.currentDraft.distanceBands[band];
      if (prev !== undefined && prev !== cur) {
        summaryChanges.push(`Distance ${band.replace(/_/g, ' ')}: K${prev.toLocaleString()} → K${cur.toLocaleString()}`);
      }
    });

    // Check urgency
    if (this.activeConfig.urgencyFees.sameDayMWK !== this.currentDraft.urgencyFees.sameDayMWK) {
      summaryChanges.push(`Same-day urgency: K${this.activeConfig.urgencyFees.sameDayMWK.toLocaleString()} → K${this.currentDraft.urgencyFees.sameDayMWK.toLocaleString()}`);
    }
    if (this.activeConfig.urgencyFees.expressMWK !== this.currentDraft.urgencyFees.expressMWK) {
      summaryChanges.push(`Express urgency: K${this.activeConfig.urgencyFees.expressMWK.toLocaleString()} → K${this.currentDraft.urgencyFees.expressMWK.toLocaleString()}`);
    }

    // Check complexity
    if (this.activeConfig.complexityFees.queueStandingMWK !== this.currentDraft.complexityFees.queueStandingMWK) {
      summaryChanges.push(`Queue complexity: K${this.activeConfig.complexityFees.queueStandingMWK.toLocaleString()} → K${this.currentDraft.complexityFees.queueStandingMWK.toLocaleString()}`);
    }
    if (this.activeConfig.complexityFees.bulkyHardwareMWK !== this.currentDraft.complexityFees.bulkyHardwareMWK) {
      summaryChanges.push(`Bulky cargo: K${this.activeConfig.complexityFees.bulkyHardwareMWK.toLocaleString()} → K${this.currentDraft.complexityFees.bulkyHardwareMWK.toLocaleString()}`);
    }

    if (summaryChanges.length === 0) {
      summaryChanges.push('Validated baseline rates without adjustments');
    }

    const nowStr = new Date().toLocaleDateString('en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const newActiveConfig: DemoPricingConfig = {
      version: cleanVersion,
      status: 'active_prototype_rules',
      lastUpdated: `${nowStr} (Current Session)`,
      updatedBy: approvedBy,
      categories: { ...this.currentDraft.categories },
      distanceBands: { ...this.currentDraft.distanceBands },
      urgencyFees: { ...this.currentDraft.urgencyFees },
      complexityFees: { ...this.currentDraft.complexityFees },
      maxItemBudgetNote: this.activeConfig.maxItemBudgetNote,
      runnerEarningsDisplayRule: this.activeConfig.runnerEarningsDisplayRule,
      internalReason: reason || this.currentDraft.internalReason || 'Approved operational pricing update.',
    };

    const historyItem: PricingVersionHistoryItem = {
      id: `HIST-${cleanVersion.replace(/[^a-zA-Z0-9]/g, '-')}-${Date.now()}`,
      version: cleanVersion,
      approvedAt: nowStr,
      approvedBy,
      reason: reason || this.currentDraft.internalReason || 'Operational pilot approval',
      summaryChanges,
      configSnapshot: newActiveConfig,
    };

    this.activeConfig = newActiveConfig;
    this.versionHistory = [historyItem, ...this.versionHistory];

    // Compute next draft version number (e.g. v1.1 -> v1.2)
    const match = cleanVersion.match(/v(\d+)\.(\d+)/);
    let nextMinor = '1.2';
    if (match) {
      nextMinor = `${match[1]}.${parseInt(match[2], 10) + 1}`;
    }
    this.currentDraft = this.createDraftFromConfig(newActiveConfig, nextMinor);

    this.saveToSession();
    this.notify();

    return {
      activeConfig: this.activeConfig,
      previousVersion,
      newVersion: cleanVersion,
    };
  }

  /**
   * Generic fare calculator using any given config or draft.
   * Keeps Item Budget strictly separated from the TUMA service fee!
   */
  public calculateFareWithConfig(
    config: DemoPricingConfig | DemoPricingDraft,
    params: PricingScenarioParams
  ): PricingScenarioResult {
    // 1. Base category fee
    const categoryKey = params.category;
    const baseServiceFee = config.categories[categoryKey] ?? MINIMUM_SERVICE_FEE_MWK;

    // 2. Distance band fee
    const travelDistanceFee = config.distanceBands[params.travelDistanceRange]
      ?? DISTANCE_FEES_MWK[params.travelDistanceRange]
      ?? DISTANCE_FEES_MWK.not_sure;

    // 3. Urgency fee
    let urgencyFee = 0;
    if (params.urgency === 'express') {
      urgencyFee = config.urgencyFees.expressMWK ?? URGENCY_FEES_MWK.express;
    } else if (params.urgency === 'same_day') {
      urgencyFee = config.urgencyFees.sameDayMWK ?? URGENCY_FEES_MWK.same_day;
    }

    // 4. Complexity fee
    let complexityFee = 0;
    if (params.complexityOption === 'queue_standing' || params.category === 'queue_standing') {
      complexityFee = config.complexityFees.queueStandingMWK ?? 1000;
    } else if (params.complexityOption === 'bulky_items' || params.category === 'hardware_supplies') {
      complexityFee = config.complexityFees.bulkyHardwareMWK ?? 500;
    } else if (params.complexityOption === 'delicate_items') {
      complexityFee = config.complexityFees.delicateItemsMWK ?? 500;
    } else if (params.complexityOption === 'multi_stop') {
      complexityFee = config.complexityFees.multiStopMWK ?? 1200;
    }

    // TUMA Service Fee Total
    const serviceFeeTotal = baseServiceFee + travelDistanceFee + urgencyFee + complexityFee;

    // Item budget is kept strictly separate
    const itemBudgetMWK = Math.max(0, params.itemBudgetMWK || 0);

    // Total Customer Outlay = Service Fee + Item Budget
    const totalCustomerOutlayMWK = serviceFeeTotal + itemBudgetMWK;

    // Runner estimated earnings display rule (MWK only, rounded to nearest 100 MWK)
    const runnerEstimatedEarningsMWK = Math.round((serviceFeeTotal * 0.8) / 100) * 100;

    return {
      baseServiceFee,
      travelDistanceFee,
      urgencyFee,
      complexityFee,
      serviceFeeTotal,
      itemBudgetMWK,
      totalCustomerOutlayMWK,
      runnerEstimatedEarningsMWK,
    };
  }

  /**
   * Transparent fare calculation for customer quotes and runner portal
   * Uses the currently active approved rules!
   */
  public calculateTransparentDemoFare({
    category = 'grocery_market',
    city = 'Lilongwe',
    travelDistance = 'short_trip',
    urgency = 'standard',
    categoryBasePriceMWK,
    complexityType,
  }: {
    category?: TaskCategory | string;
    city?: string;
    travelDistance?: TravelDistanceRange;
    urgency?: string;
    categoryBasePriceMWK?: number;
    complexityType?: 'none' | 'queue_standing' | 'bulky_items' | 'multi_stop' | 'delicate_items';
  }): TransparentFareBreakdown {
    const active = this.getActiveRules();

    // 1. Base Service Fee (from active rules or explicit prop)
    const baseServiceFee = categoryBasePriceMWK || active.categories[category] || MINIMUM_SERVICE_FEE_MWK;

    // 2. Travel Distance Fee (from active rules)
    const travelDistanceFee = active.distanceBands[travelDistance]
      ?? DISTANCE_FEES_MWK[travelDistance]
      ?? DISTANCE_FEES_MWK.not_sure;

    // 3. Urgency Fee
    let urgencyFee = 0;
    if (urgency === 'express') {
      urgencyFee = active.urgencyFees.expressMWK;
    } else if (urgency === 'same_day') {
      urgencyFee = active.urgencyFees.sameDayMWK;
    }

    // 4. Complexity Adjustment Fee
    let complexityAdjustmentFee = 0;
    if (complexityType === 'queue_standing' || category === 'queue_standing') {
      complexityAdjustmentFee = active.complexityFees.queueStandingMWK;
    } else if (complexityType === 'bulky_items' || category === 'hardware_supplies') {
      complexityAdjustmentFee = active.complexityFees.bulkyHardwareMWK;
    } else if (complexityType === 'delicate_items') {
      complexityAdjustmentFee = active.complexityFees.delicateItemsMWK;
    } else if (complexityType === 'multi_stop') {
      complexityAdjustmentFee = active.complexityFees.multiStopMWK;
    }

    const serviceFeeTotal = baseServiceFee + travelDistanceFee + urgencyFee + complexityAdjustmentFee;
    const runnerEstimatedEarningsMWK = Math.round((serviceFeeTotal * 0.8) / 100) * 100;

    return {
      baseServiceFee,
      travelDistanceFee,
      urgencyFee,
      complexityAdjustmentFee,
      serviceFeeTotal,
      runnerEstimatedEarningsMWK,
      currency: 'MWK',
      isEstimate: true,
      city,
      travelDistance,
    };
  }
}

export const PricingRulesRegistry = new PricingRulesRegistryClass();
