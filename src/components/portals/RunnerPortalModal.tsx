import React, { useState, useEffect } from 'react';
import { 
  X, 
  Bike, 
  MapPin, 
  Banknote, 
  ShieldCheck, 
  KeyRound, 
  CheckCircle2, 
  Clock, 
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  ShoppingBag,
  Package,
  FileText,
  HeartPulse,
  Navigation,
  Check,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Award,
  ChevronRight,
  Info,
  HelpCircle,
  ShieldAlert,
  Wallet,
  Receipt,
  SlidersHorizontal,
  Coffee,
  Moon,
  Zap,
  Tag,
  Bell
} from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import { 
  RunnerDashboardTask, 
  RunnerTaskProgressStatus, 
  OpsSupportItem,
  RunnerPreferences,
  RunnerWorkingStatus,
  DemoUpdate,
  CustomerTrackingTask,
  ItemSpendRecord,
  MalawiCity,
} from '../../types';
import { useAuth } from '../../context/AuthContext';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { toRunnerDashboardTask } from '../../services/taskAdapters';
import { SupportRegistry } from '../../data/demoSupportRegistry';
import { TrackingRegistry } from '../../data/demoTrackingTasks';
import { RunnerPreferencesRegistry, DEFAULT_RUNNER_PREFERENCES } from '../../data/demoRunnerPreferences';
import { RunnerPreferencesModal } from '../modals/RunnerPreferencesModal';
import { UpdatesRegistry } from '../../data/demoUpdatesRegistry';
import { UpdatesCentreView } from '../updates/UpdatesCentreView';
import { RunnerQuickActionsCard } from '../runner/RunnerQuickActionsCard';
import { RunnerClarificationModal } from '../runner/RunnerClarificationModal';
import { RunnerPromoteModal } from '../modals/RunnerPromoteModal';
import { RunnerRatingAppealModal } from '../modals/RunnerRatingAppealModal';
import { RunnerVerificationStatusCard } from '../runner/RunnerVerificationStatusCard';
import { ConnectionStatusBanner } from '../common/ConnectionStatusBanner';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';

interface RunnerPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenApplyModal?: () => void;
  initialTab?: 'available' | 'my_tasks' | 'updates' | 'earnings';
}

const INITIAL_AVAILABLE_TASKS: RunnerDashboardTask[] = [
  {
    id: 'TASK-LL-001',
    title: 'Grocery shopping and market produce delivery',
    category: 'Shopping & Groceries',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickup: 'Area 3 Market',
    pickupLandmark: 'Near Area 3 Market main entrance',
    pickupNote: 'Vendor stall #14, Ask for Amai Kondwani',
    destination: 'Area 47 Sector 3',
    destinationLandmark: 'Next to the blue pharmacy',
    destinationNote: 'Behind the red gate, ring the bell',
    distanceKm: 5,
    earningsMWK: 4000,
    transparentFareBreakdown: {
      baseServiceFee: 3000,
      travelDistanceFee: 1500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 5000,
      runnerEstimatedEarningsMWK: 4000,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'short_trip',
    },
    time: 'Today, 10:30 AM',
    urgency: 'Standard',
    description: 'Purchase fresh vegetables (tomatoes, onions, spinach) and 2kg Irish potatoes from Area 3 market vendors and deliver to Area 47 Sector 3.',
    customerNote: 'Vegetable list is attached in chat. Please request receipt from vendor.',
    hasItemBudget: true,
    itemBudgetMWK: 15000,
    itemBudgetNote: 'Fresh market produce (tomatoes, onions, potatoes)',
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-LL-002',
    title: 'Sealed parcel document delivery',
    category: 'Pickups & Deliveries',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickup: 'City Centre Office Complex',
    pickupLandmark: 'Opposite Gateway Mall',
    pickupNote: 'First floor reception desk',
    destination: 'Area 18 Residential',
    destinationLandmark: 'Near Area 18 filling station',
    destinationNote: 'Security gate #2, announce delivery',
    distanceKm: 3,
    earningsMWK: 4800,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1500,
      urgencyFee: 2000,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 6000,
      runnerEstimatedEarningsMWK: 4800,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'short_trip',
    },
    time: 'Today, 12:00 PM',
    urgency: 'Express',
    description: 'Pick up a sealed parcel envelope from commercial office in City Centre and deliver to Area 18 residence.',
    customerNote: 'Contact security guard upon arrival at gate.',
    hasItemBudget: false,
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-LL-003',
    title: 'Urgent signed contract collection',
    category: 'Documents & Office',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'same_area',
    travelDistanceLabel: 'Same area / nearby (up to 2 km)',
    pickup: 'Capital Hill Ministry HQ',
    pickupLandmark: 'Opposite Capital Hill main gate',
    pickupNote: 'Block 4 Room 12',
    destination: 'Area 12 Legal Chambers',
    destinationLandmark: 'Opposite Gateway Mall branch road',
    destinationNote: 'Ground floor legal dispatch',
    distanceKm: 2,
    earningsMWK: 3200,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1000,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 4000,
      runnerEstimatedEarningsMWK: 3200,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'same_area',
    },
    time: 'Today, 2:00 PM',
    urgency: 'Scheduled',
    description: 'Collect signed tender submission documents from Ministry offices at Capital Hill and deliver to legal office in Area 12.',
    customerNote: 'Please keep documents flat and protected in a waterproof folder.',
    hasItemBudget: false,
    paymentPreference: 'cash_on_completion',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-LL-004',
    title: 'Pharmacy prescription pickup & wellness items',
    category: 'Pharmacy',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickup: 'Old Town Retail Pharmacy',
    pickupLandmark: 'Next to the blue pharmacy sign in Old Town',
    pickupNote: 'Dispensary counter 1',
    destination: 'Area 10',
    destinationLandmark: 'Near Area 10 roundabout',
    destinationNote: 'House #44B, ring outer buzzer',
    distanceKm: 6,
    earningsMWK: 4400,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 5500,
      runnerEstimatedEarningsMWK: 4400,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'medium_trip',
    },
    time: 'Today, 3:30 PM',
    urgency: 'Standard',
    description: 'Pick up paid monthly prescription and wellness package from Old Town Pharmacy and hand over to customer.',
    customerNote: 'Prescription order number is #RX-8842.',
    hasItemBudget: true,
    itemBudgetMWK: 22000,
    itemBudgetNote: 'Monthly prescription #RX-8842 + vitamin supplement',
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-LL-005',
    title: 'Passport collection line standing & verification',
    category: 'Queue Standing',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'same_area',
    travelDistanceLabel: 'Same area / nearby (up to 2 km)',
    pickup: 'Immigration Department (Capital Hill)',
    destination: 'City Centre',
    distanceKm: 2,
    earningsMWK: 5500,
    transparentFareBreakdown: {
      baseServiceFee: 4500,
      travelDistanceFee: 1000,
      urgencyFee: 1000,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 7000,
      runnerEstimatedEarningsMWK: 5500,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'same_area',
    },
    time: 'Today, 08:30 AM',
    urgency: 'Scheduled',
    description: 'Arrive early at Immigration Department ticket counter, take queue number, stand in line, and call customer 15 minutes before ticket is called.',
    customerNote: 'Customer will arrive at counter once runner signals ticket #42 is near.',
    hasItemBudget: false,
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-BT-006',
    title: 'Hardware materials and electrical fittings pickup',
    category: 'Personal Errands',
    cityHub: 'Blantyre',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickup: 'Limbe Commercial District',
    destination: 'Namiwawa',
    distanceKm: 7,
    earningsMWK: 5200,
    transparentFareBreakdown: {
      baseServiceFee: 3000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 1000,
      serviceFeeTotal: 6500,
      runnerEstimatedEarningsMWK: 5200,
      currency: 'MWK',
      isEstimate: true,
      city: 'Blantyre',
      travelDistance: 'medium_trip',
    },
    time: 'Today, 11:15 AM',
    urgency: 'Standard',
    description: 'Collect pre-ordered electrical cables and circuit breakers from Limbe hardware shop and deliver to Namiwawa residential site.',
    customerNote: 'Invoice #HW-901 is pre-settled at the store counter.',
    hasItemBudget: false,
    paymentPreference: 'cash_on_completion',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-BT-007',
    title: 'Surprise celebration cake & flower transfer',
    category: 'Pickups & Deliveries',
    cityHub: 'Blantyre',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickup: 'Chichiri Shopping Mall',
    destination: 'Sunnyside',
    distanceKm: 4,
    earningsMWK: 4500,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1500,
      urgencyFee: 1500,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 6000,
      runnerEstimatedEarningsMWK: 4500,
      currency: 'MWK',
      isEstimate: true,
      city: 'Blantyre',
      travelDistance: 'short_trip',
    },
    time: 'Today, 01:30 PM',
    urgency: 'Express',
    description: 'Pick up a custom birthday cake in insulated packaging and fresh flowers from Chichiri mall bakery and hand over to recipient in Sunnyside.',
    customerNote: 'Handle with delicate care on motorbike rear carrier.',
    hasItemBudget: false,
    paymentPreference: 'payment_link',
    paymentStatus: 'Demo — not collected',
  },
  {
    id: 'TASK-LL-008',
    title: 'Cross-town office printer cartridges & stationery',
    category: 'Documents & Office',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'longer_trip',
    travelDistanceLabel: 'Longer cross-city trip (11 to 20 km)',
    pickup: 'Kanengo Industrial Zone',
    destination: 'Area 9 Residential Office',
    distanceKm: 14,
    earningsMWK: 7200,
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 4500,
      urgencyFee: 1000,
      complexityAdjustmentFee: 1000,
      serviceFeeTotal: 9000,
      runnerEstimatedEarningsMWK: 7200,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'longer_trip',
    },
    time: 'Today, 04:00 PM',
    urgency: 'Standard',
    description: 'Transport packaged toner cartridges and box of stationery supplies from Kanengo warehouse across town to Area 9 office.',
    customerNote: 'Delivery reception closes at 17:00 CAT.',
    hasItemBudget: false,
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
  }
];

export function RunnerPortalModal({
  isOpen,
  onClose,
  onOpenApplyModal,
  initialTab,
}: RunnerPortalModalProps) {
  // Session state for runner dashboard
  const [activeTab, setActiveTab] = useState<'available' | 'my_tasks' | 'updates' | 'earnings'>(
    initialTab || 'available'
  );

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);
  const [availableTasks, setAvailableTasks] = useState<RunnerDashboardTask[]>(INITIAL_AVAILABLE_TASKS);
  const [activeTask, setActiveTask] = useState<RunnerDashboardTask | null>(null);
  const [completedTasks, setCompletedTasks] = useState<RunnerDashboardTask[]>([]);
  const [todayEarnings, setTodayEarnings] = useState<number>(0);
  const [baseWeeklyEarnings] = useState<number>(14500);

  // In-App Updates Centre state (Step 9C)
  const [runnerUpdates, setRunnerUpdates] = useState<DemoUpdate[]>(() =>
    UpdatesRegistry.getUpdatesByRole('runner')
  );

  useEffect(() => {
    const unsubscribe = UpdatesRegistry.subscribe(() => {
      setRunnerUpdates(UpdatesRegistry.getUpdatesByRole('runner'));
    });
    return unsubscribe;
  }, []);

  // Runner Availability & Preferences State (Step 8B)
  const [runnerPrefs, setRunnerPrefs] = useState<RunnerPreferences>(() =>
    RunnerPreferencesRegistry.getPreferences()
  );
  const [isPreferencesModalOpen, setIsPreferencesModalOpen] = useState(false);
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [ratingAppealTask, setRatingAppealTask] = useState<RunnerDashboardTask | null>(null);

  // Subscribe to preferences updates
  useEffect(() => {
    const unsubscribe = RunnerPreferencesRegistry.subscribe((updated) => {
      setRunnerPrefs(updated);
    });
    return unsubscribe;
  }, []);

  // Auth & Mode Detection
  const { user, profile, isAuthenticated, isPrototypeSession } = useAuth();

  const isProductionRunner = Boolean(
    isAuthenticated &&
    !isPrototypeSession &&
    user?.uid &&
    !user.uid.startsWith('demo-') &&
    profile?.role === 'runner'
  );
  const isEligibleProductionRunner = Boolean(
    isProductionRunner &&
    profile?.accountStatus === 'active' &&
    profile.contactVerificationStatus === 'verified' &&
    profile.identityVerificationStatus === 'approved' &&
    profile.operationalApprovalStatus === 'approved'
  );

  const runnerCityHub = (profile?.cityHub as MalawiCity) || null;

  // Real-time task loading & error states
  const [tasksLoading, setTasksLoading] = useState<boolean>(false);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [isClaiming, setIsClaiming] = useState<boolean>(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [isAdvancingStatus, setIsAdvancingStatus] = useState<boolean>(false);
  const [isVerifyingPin, setIsVerifyingPin] = useState<boolean>(false);

  // Modal / sub-views
  const [selectedDetailTask, setSelectedDetailTask] = useState<RunnerDashboardTask | null>(null);
  const [showAcceptConfirmModal, setShowAcceptConfirmModal] = useState(false);
  const [showCompleteConfirmModal, setShowCompleteConfirmModal] = useState(false);
  const [completionSuccessInfo, setCompletionSuccessInfo] = useState<{ task: RunnerDashboardTask; amount: number } | null>(null);

  // Step 11B: Handover State
  const [showReadyForHandoverModal, setShowReadyForHandoverModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);
  const [failedPinAttempts, setFailedPinAttempts] = useState<number>(0);
  const [customerHandoverConfirmed, setCustomerHandoverConfirmed] = useState<boolean>(false);

  // Step 12C: Task Clarification Modal State (Prototype)
  const [showClarificationModal, setShowClarificationModal] = useState<boolean>(false);

  // Real-time Firestore Available Tasks Subscription
  useEffect(() => {
    if (!isOpen) return;

    if (isProductionRunner && !isEligibleProductionRunner) {
      setAvailableTasks([]);
      setTasksLoading(false);
      setTasksError(null);
      return;
    }

    if (isProductionRunner) {
      if (!runnerCityHub) {
        setAvailableTasks([]);
        setTasksLoading(false);
        return;
      }

      setTasksLoading(true);
      setTasksError(null);

      const unsubscribe = TaskFirestoreService.subscribeToAvailableTasks(
        runnerCityHub,
        (tasks) => {
          const mapped = tasks.map((t) => toRunnerDashboardTask(t));
          setAvailableTasks(mapped);
          setTasksLoading(false);
          setTasksError(null);
        },
        (error) => {
          console.error('[RunnerPortalModal] Available tasks listener error:', error);
          setTasksError(error.message || 'Unable to load available tasks from Firestore.');
          setTasksLoading(false);
        }
      );

      return () => unsubscribe();
    } else {
      setAvailableTasks(INITIAL_AVAILABLE_TASKS);
      setTasksLoading(false);
      setTasksError(null);
    }
  }, [isOpen, isProductionRunner, isEligibleProductionRunner, runnerCityHub]);

  // Real-time Firestore Runner Assigned Tasks Subscription
  useEffect(() => {
    if (!isOpen) return;

    if (isProductionRunner && !isEligibleProductionRunner) {
      setActiveTask(null);
      setCompletedTasks([]);
      setTodayEarnings(0);
      return;
    }

    if (isProductionRunner && user?.uid) {
      const unsubscribe = TaskFirestoreService.subscribeToRunnerTasks(
        user.uid,
        (tasks) => {
          const mapped = tasks.map((t) => toRunnerDashboardTask(t));
          const currentActive = mapped.find(
            (t) => t.progressStatus !== 'completed'
          ) || null;
          const completed = mapped.filter((t) => t.progressStatus === 'completed');

          setActiveTask(currentActive);
          setCompletedTasks(completed);

          const totalEarnings = completed.reduce((sum, t) => sum + (t.earningsMWK || 0), 0);
          setTodayEarnings(totalEarnings);

          if (currentActive) {
            setCustomerHandoverConfirmed(Boolean(currentActive.handoverCustomerConfirmed));
            setFailedPinAttempts(currentActive.failedPinAttempts || 0);
          }
        },
        (error) => {
          console.error('[RunnerPortalModal] Runner tasks listener error:', error);
        }
      );

      return () => unsubscribe();
    }
  }, [isOpen, isProductionRunner, isEligibleProductionRunner, user?.uid]);

  // Sync active task handover, reconciliation, and clarification status with TrackingRegistry (Demo Only)
  useEffect(() => {
    if (isProductionRunner) return;
    const handleTrackingUpdated = () => {
      if (!activeTask) return;
      const stored = TrackingRegistry.getStoredTasks().find(
        (t) => t.id.toUpperCase() === activeTask.id.toUpperCase()
      );
      if (stored) {
        setCustomerHandoverConfirmed(Boolean(stored.handoverCustomerConfirmed));
        if (stored.failedPinAttempts !== undefined) {
          setFailedPinAttempts(stored.failedPinAttempts);
        }
        setActiveTask((prev) =>
          prev
            ? {
                ...prev,
                handoverStatus: stored.handoverStatus || prev.handoverStatus,
                failedPinAttempts: stored.failedPinAttempts,
                itemSpendRecord: stored.itemSpendRecord || prev.itemSpendRecord,
                reconciliationStatus: stored.reconciliationStatus || prev.reconciliationStatus,
                budgetIssueReported: stored.budgetIssueReported || prev.budgetIssueReported,
                clarification: stored.clarification || prev.clarification,
                clarificationStatus: stored.clarificationStatus || prev.clarificationStatus,
                needsAttention: stored.budgetIssueReported ? true : prev.needsAttention,
                progressStatus:
                  stored.status === 'completed'
                    ? 'completed'
                    : stored.status === 'ready_for_handover'
                    ? 'ready_for_handover'
                    : prev.progressStatus,
              }
            : null
        );
      }
    };
    window.addEventListener('tuma_tracking_tasks_updated', handleTrackingUpdated);
    return () => window.removeEventListener('tuma_tracking_tasks_updated', handleTrackingUpdated);
  }, [activeTask, isProductionRunner]);

  // Step 12A: Item Spend Recording State (Prototype)
  const [itemSpendAmount, setItemSpendAmount] = useState<string>('');
  const [itemSpendVendor, setItemSpendVendor] = useState<string>('');
  const [itemSpendReceiptRef, setItemSpendReceiptRef] = useState<string>('');
  const [itemSpendError, setItemSpendError] = useState<string | null>(null);
  const [itemSpendSuccess, setItemSpendSuccess] = useState<string | null>(null);
  const [isEditingSpend, setIsEditingSpend] = useState<boolean>(false);
  const [showBudgetIssueModal, setShowBudgetIssueModal] = useState<boolean>(false);
  const [budgetIssueCustomNote, setBudgetIssueCustomNote] = useState<string>('');

  // Sync spend inputs when activeTask changes
  useEffect(() => {
    if (activeTask?.itemSpendRecord) {
      setItemSpendAmount(activeTask.itemSpendRecord.actualSpendMWK.toString());
      setItemSpendVendor(activeTask.itemSpendRecord.storeOrMarketArea || '');
      setItemSpendReceiptRef(activeTask.itemSpendRecord.receiptReferenceNote || '');
      setIsEditingSpend(false);
    } else {
      setItemSpendAmount('');
      setItemSpendVendor('');
      setItemSpendReceiptRef('');
      setIsEditingSpend(true);
    }
    setItemSpendError(null);
    setItemSpendSuccess(null);
  }, [activeTask?.id]);

  // Step 6F: Runner Issue Reporting State
  const [showReportIssueModal, setShowReportIssueModal] = useState(false);
  const [selectedIssueReason, setSelectedIssueReason] = useState<string>('I cannot find the pickup location');
  const [issueDetailsText, setIssueDetailsText] = useState('');
  const [issueSuccessMessage, setIssueSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  // Helper for category icon
  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'Shopping & Groceries':
        return ShoppingBag;
      case 'Pickups & Deliveries':
        return Package;
      case 'Documents & Office':
        return FileText;
      case 'Pharmacy':
        return HeartPulse;
      case 'Queue Standing':
        return Clock;
      case 'Personal Errands':
        return Tag;
      default:
        return Bike;
    }
  };

  // Quick working status switch
  const handleQuickStatusToggle = (newStatus: RunnerWorkingStatus) => {
    const updated = RunnerPreferencesRegistry.setWorkingStatus(newStatus);
    setRunnerPrefs(updated);
  };

  // Accept a task flow
  const handleOpenTaskDetails = (task: RunnerDashboardTask) => {
    setClaimError(null);
    setSelectedDetailTask(task);
  };

  const handleConfirmAcceptTask = async () => {
    if (!selectedDetailTask) return;

    if (isProductionRunner && user?.uid) {
      if (!runnerCityHub) {
        setClaimError('Your profile does not have an operational city hub configured. You cannot claim production errands without a configured city hub.');
        return;
      }
      setIsClaiming(true);
      setClaimError(null);
      try {
        await TaskFirestoreService.claimTask(selectedDetailTask.id, {
          uid: user.uid,
          fullName: profile?.fullName || user.displayName || 'TUMA Runner',
          phoneNumber: profile?.phoneNumber || undefined,
          transport: runnerPrefs.transportType || 'Motorbike (Kabaza)',
          cityHub: runnerCityHub,
        });

        setShowAcceptConfirmModal(false);
        setSelectedDetailTask(null);
        setActiveTab('my_tasks');
      } catch (err: any) {
        console.error('[RunnerPortalModal] Claim task failed:', err);
        setClaimError(err.message || 'Failed to claim errand. It may have already been claimed by another runner.');
      } finally {
        setIsClaiming(false);
      }
      return;
    }

    const accepted: RunnerDashboardTask = {
      ...selectedDetailTask,
      progressStatus: 'accepted',
      acceptedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    // Ensure task is present in TrackingRegistry so customer and runner are in sync
    const existingTracking = TrackingRegistry.getStoredTasks().find(
      (t) => t.id.toUpperCase() === accepted.id.toUpperCase()
    );
    if (!existingTracking) {
      const trackingTask: CustomerTrackingTask = {
        id: accepted.id,
        pin: '4821',
        title: accepted.title,
        description: accepted.description || accepted.title,
        category: accepted.category,
        pickupArea: accepted.pickup,
        destinationArea: accepted.destination,
        preferredTime: accepted.time || 'Today',
        estimatedFareMWK: accepted.earningsMWK,
        status: 'runner_assigned',
        statusLabel: 'Runner assigned',
        handoverStatus: 'awaiting_customer_review',
        submittedAt: 'Today, Just now',
        runner: {
          firstName: 'Blessings',
          transportType: 'Bicycle',
          note: 'Your runner has been assigned to this errand.',
        },
        timeline: [
          { stage: 'request_received', label: 'Request received', time: 'Just now', description: 'Errand requested.', completed: true, current: false },
          { stage: 'runner_assigned', label: 'Runner assigned', time: 'Just now', description: 'Blessings assigned to your errand.', completed: true, current: true },
          { stage: 'heading_to_pickup', label: 'Runner heading to pickup', time: 'Pending', description: 'Runner on the way to pickup location.', completed: false, current: false },
          { stage: 'in_progress', label: 'Task in progress', time: 'Pending', description: 'Task in progress.', completed: false, current: false },
          { stage: 'ready_for_handover', label: 'Ready for handover', time: 'Pending', description: 'Runner arrived with items.', completed: false, current: false },
          { stage: 'completed', label: 'Completed', time: 'Pending', description: 'Handover complete.', completed: false, current: false },
        ],
      };
      TrackingRegistry.addTask(trackingTask);
    }

    // Remove from available tasks
    setAvailableTasks(prev => prev.filter(t => t.id !== selectedDetailTask.id));
    // Set as active task
    setActiveTask(accepted);
    setShowAcceptConfirmModal(false);
    setSelectedDetailTask(null);

    // In-App Updates Dispatching
    UpdatesRegistry.notifyRunner({
      title: 'A task has been assigned to you',
      message: `You accepted "${accepted.title}" (${accepted.id}). Pickup: ${accepted.pickup}.`,
      category: 'tasks',
      relatedTaskRef: accepted.id,
      actionTab: 'my_tasks',
    });

    UpdatesRegistry.notifyCustomer({
      title: 'A TUMA runner has been assigned',
      message: `Runner Blessings K. accepted your errand (${accepted.id}).`,
      category: 'tasks',
      relatedTaskRef: accepted.id,
    });

    UpdatesRegistry.notifyOps({
      title: `Runner assigned to task (${accepted.id})`,
      message: `Runner Blessings K. accepted ${accepted.title} (${accepted.pickup} → ${accepted.destination}).`,
      category: 'tasks',
      relatedTaskRef: accepted.id,
    });

    // Move to My Tasks tab
    setActiveTab('my_tasks');
  };

  // Advance active task status
  const handleAdvanceStatus = async (nextStatus: RunnerTaskProgressStatus) => {
    if (!activeTask) return;
    if (activeTask.needsAttention) return; // Prevent completion or advance while issue active
    if (nextStatus === 'ready_for_handover') {
      if (activeTask.hasItemBudget) {
        if (!activeTask.itemSpendRecord) {
          setItemSpendError('Please record the actual item spend and receipt details before marking ready for handover.');
          setIsEditingSpend(true);
          return;
        }
        if (activeTask.itemSpendRecord.actualSpendMWK > (activeTask.itemBudgetMWK || 0)) {
          setItemSpendError(`Recorded spend of ${formatMWK(activeTask.itemSpendRecord.actualSpendMWK)} exceeds approved budget of ${formatMWK(activeTask.itemBudgetMWK || 0)}. Please report this budget issue to Operations.`);
          return;
        }
      }
      setShowReadyForHandoverModal(true);
      return;
    }

    if (isProductionRunner) {
      setIsAdvancingStatus(true);
      try {
        const canonicalStatus = nextStatus === 'on_the_way'
          ? 'heading_to_pickup'
          : nextStatus === 'in_progress'
          ? 'in_progress'
          : 'runner_assigned';

        await TaskFirestoreService.advanceRunnerStatus(
          activeTask.id,
          canonicalStatus,
          canonicalStatus === 'heading_to_pickup'
            ? 'Runner heading to pickup'
            : 'In progress'
        );
      } catch (err: any) {
        console.error('[RunnerPortalModal] Failed to advance status in Firestore:', err);
      } finally {
        setIsAdvancingStatus(false);
      }
      return;
    }

    setActiveTask({
      ...activeTask,
      progressStatus: nextStatus,
    });

    if (nextStatus === 'on_the_way') {
      UpdatesRegistry.notifyRunner({
        title: 'Your task status was updated',
        message: `Task ${activeTask.id}: Heading to pickup (${activeTask.pickup}).`,
        category: 'tasks',
        relatedTaskRef: activeTask.id,
        actionTab: 'my_tasks',
      });
      UpdatesRegistry.notifyCustomer({
        title: 'Your runner is heading to the pickup location',
        message: `Your runner is en route to ${activeTask.pickup} for errand ${activeTask.id}.`,
        category: 'tasks',
        relatedTaskRef: activeTask.id,
      });
    } else if (nextStatus === 'in_progress') {
      UpdatesRegistry.notifyRunner({
        title: 'Your task status was updated',
        message: `Task ${activeTask.id}: In progress at ${activeTask.pickup}.`,
        category: 'tasks',
        relatedTaskRef: activeTask.id,
        actionTab: 'my_tasks',
      });
      UpdatesRegistry.notifyCustomer({
        title: 'Your task is now in progress',
        message: `Your errand ${activeTask.id} is actively in progress at ${activeTask.pickup}.`,
        category: 'tasks',
        relatedTaskRef: activeTask.id,
      });
    }
  };

  // Step 11B: Confirm Ready for Handover
  const handleConfirmReadyForHandover = async () => {
    if (!activeTask) return;

    if (isProductionRunner) {
      setIsAdvancingStatus(true);
      try {
        await TaskFirestoreService.advanceRunnerStatus(
          activeTask.id,
          'ready_for_handover',
          'Ready for handover'
        );
        setShowReadyForHandoverModal(false);
        setPinInput('');
        setPinError(null);
        setPinSuccess(null);
      } catch (err: any) {
        console.error('[RunnerPortalModal] Failed to mark ready for handover in Firestore:', err);
      } finally {
        setIsAdvancingStatus(false);
      }
      return;
    }

    TrackingRegistry.markReadyForHandover(activeTask.id);

    setActiveTask((prev) =>
      prev
        ? {
            ...prev,
            progressStatus: 'ready_for_handover',
            handoverStatus: 'awaiting_customer_review',
          }
        : null
    );

    setShowReadyForHandoverModal(false);
    setPinInput('');
    setPinError(null);
    setPinSuccess(null);

    UpdatesRegistry.notifyRunner({
      title: 'Ready for handover',
      message: `Task ${activeTask.id}: Arrived with customer. Awaiting customer review and handover PIN.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
      actionTab: 'my_tasks',
    });
    UpdatesRegistry.notifyCustomer({
      title: 'Your runner has arrived with your errand',
      message: `Your runner is ready for handover for errand ${activeTask.id}. Please review items and share your PIN in person.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });
    UpdatesRegistry.notifyOps({
      title: `Task ready for handover (${activeTask.id})`,
      message: `Runner Blessings K. marked ready for handover on ${activeTask.id}.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });
  };

  // Step 11B: Verify Customer PIN
  const handleVerifyHandoverPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTask || pinInput.length !== 4) return;

    if (isProductionRunner) {
      setIsVerifyingPin(true);
      setPinError(null);
      setPinSuccess(null);
      try {
        const result = await TaskFirestoreService.verifyHandoverPin(activeTask.id, pinInput);
        if (result.success) {
          setPinSuccess('Handover confirmed — errand completed!');
          setPinError(null);
          setPinInput('');

          setTimeout(() => {
            setCompletionSuccessInfo({
              task: activeTask,
              amount: activeTask.earningsMWK,
            });
            setShowCompleteConfirmModal(false);
            setPinSuccess(null);
          }, 600);
        } else {
          setPinError(result.error || 'The handover PIN could not be confirmed.');
          setFailedPinAttempts(result.locked ? 3 : (failedPinAttempts + 1));
          setPinInput('');
        }
      } catch (err: any) {
        setPinError(err.message || 'Error verifying handover PIN.');
      } finally {
        setIsVerifyingPin(false);
      }
      return;
    }

    const result = TrackingRegistry.verifyHandoverPin(activeTask.id, pinInput);

    if (result.success) {
      setPinSuccess('Handover confirmed — task completed.');
      setPinError(null);
      setPinInput('');

      setTimeout(() => {
        handleFinalizeCompletion();
        setPinSuccess(null);
      }, 600);
    } else {
      if (result.locked || (result.attempts !== undefined && result.attempts >= 3)) {
        setFailedPinAttempts(3);
        setPinError('Handover needs TUMA Operations review.');
        setActiveTask((prev) =>
          prev ? { ...prev, handoverStatus: 'needs_ops_review', failedPinAttempts: 3 } : null
        );
      } else {
        const nextAttempts = result.attempts || (failedPinAttempts + 1);
        setFailedPinAttempts(nextAttempts);
        setPinError('The handover PIN could not be confirmed. Please ask the customer to check the PIN.');
        setPinInput('');
      }
    }
  };

  // Step 12A: Save Item Spend Record
  const handleSaveItemSpend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeTask) return;
    setItemSpendError(null);
    setItemSpendSuccess(null);

    const spendNum = parseFloat(itemSpendAmount);
    if (isNaN(spendNum) || spendNum <= 0) {
      setItemSpendError('Please enter a valid item spend amount in MWK.');
      return;
    }

    const budget = activeTask.itemBudgetMWK || 0;
    if (budget > 0 && spendNum > budget) {
      setItemSpendError(`Recorded spend of ${formatMWK(spendNum)} exceeds approved budget of ${formatMWK(budget)}. You cannot proceed to handover without reporting this budget issue.`);
      return;
    }

    const remaining = budget - spendNum;
    const newRecord: ItemSpendRecord = {
      actualSpendMWK: spendNum,
      storeOrMarketArea: itemSpendVendor.trim() || undefined,
      receiptReferenceNote: itemSpendReceiptRef.trim() || undefined,
      recordedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      budgetRemainingMWK: remaining,
      budgetUsedPercent: budget > 0 ? Math.round((spendNum / budget) * 100) : 100,
    };

    if (isProductionRunner) {
      try {
        await TaskFirestoreService.recordItemSpend(activeTask.id, newRecord);
        setIsEditingSpend(false);
        setItemSpendSuccess(`Item spend of ${formatMWK(spendNum)} recorded. Remaining change due to customer: ${formatMWK(remaining)}.`);
      } catch (err: any) {
        setItemSpendError(err.message || 'Failed to save item spend in Firestore.');
      }
      return;
    }

    TrackingRegistry.recordItemSpend(activeTask.id, {
      actualSpendMWK: spendNum,
      storeOrMarketArea: itemSpendVendor.trim() || undefined,
      receiptReferenceNote: itemSpendReceiptRef.trim() || undefined,
    });

    setActiveTask((prev) =>
      prev
        ? {
            ...prev,
            itemSpendRecord: newRecord,
            reconciliationStatus: 'awaiting_customer_review',
            budgetIssueReported: false,
          }
        : null
    );

    setIsEditingSpend(false);
    setItemSpendSuccess(`Item spend of ${formatMWK(spendNum)} recorded. Remaining change due to customer: ${formatMWK(remaining)}.`);

    UpdatesRegistry.notifyCustomer({
      title: 'Runner recorded purchase spend',
      message: `Runner recorded item spend of ${formatMWK(spendNum)} (Change due: ${formatMWK(remaining)}). Please review physical receipt at handover.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });

    UpdatesRegistry.notifyOps({
      title: `Item spend recorded (${activeTask.id})`,
      message: `Runner recorded spend: ${formatMWK(spendNum)} of ${formatMWK(budget)} budget. Change due: ${formatMWK(remaining)}.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });
  };

  // Step 12A: Report Budget Issue to Operations
  const handleReportBudgetIssue = async () => {
    if (!activeTask) return;
    const spendNum = parseFloat(itemSpendAmount) || ((activeTask.itemBudgetMWK || 10000) + 2500);

    if (isProductionRunner) {
      try {
        await TaskFirestoreService.reportBudgetIssue(activeTask.id, spendNum, budgetIssueCustomNote);
        setShowBudgetIssueModal(false);
        setItemSpendError(`Budget issue flagged for Operations review. Handover is paused pending review.`);
      } catch (err: any) {
        setItemSpendError(err.message || 'Failed to report budget issue in Firestore.');
      }
      return;
    }

    const result = TrackingRegistry.reportBudgetIssue(activeTask.id, spendNum, budgetIssueCustomNote);

    setActiveTask((prev) =>
      prev
        ? {
            ...prev,
            needsAttention: true,
            budgetIssueReported: true,
            reconciliationStatus: 'budget_issue_reported',
            handoverStatus: 'needs_ops_review',
          }
        : null
    );

    setShowBudgetIssueModal(false);
    setItemSpendError(`Budget issue flagged for Operations review (Ticket: ${result?.ticketId || 'SUP-MW'}). Handover is paused pending review.`);

    UpdatesRegistry.notifyOps({
      title: `Budget discrepancy reported (${activeTask.id})`,
      message: `Runner reported spend of ${formatMWK(spendNum)} exceeds approved budget of ${formatMWK(activeTask.itemBudgetMWK || 0)}. Ticket created.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });
  };

  // Open Issue Reporting Modal
  const handleOpenReportIssue = () => {
    setSelectedIssueReason('I cannot find the pickup location');
    setIssueDetailsText('');
    setShowReportIssueModal(true);
  };

  // Submit Reported Issue
  const handleSubmitReportedIssue = () => {
    if (!activeTask) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isSafetyIssue = selectedIssueReason.includes('safely');
    const priority = isSafetyIssue ? 'High' : 'Medium';

    // Update active task to "Needs attention"
    const updatedActiveTask: RunnerDashboardTask = {
      ...activeTask,
      needsAttention: true,
      issueReported: {
        reason: selectedIssueReason,
        details: issueDetailsText,
        reportedAt: nowTime,
      },
    };
    setActiveTask(updatedActiveTask);

    // Create item in SupportRegistry for Operations queue
    const ticketId = `SUP-MW-${Math.floor(400 + Math.random() * 599)}`;
    const supportItem: OpsSupportItem = {
      id: ticketId,
      title: `Runner reported issue: ${selectedIssueReason}`,
      description: `Task ${activeTask.id} (${activeTask.pickup} → ${activeTask.destination}). Runner notes: ${issueDetailsText || 'No extra notes provided.'}`,
      priority,
      status: 'Open',
      relatedTaskRef: activeTask.id,
      category: 'Runner Support',
      reportedAt: 'Just now',
      source: 'Runner',
      issueType: selectedIssueReason,
      submittedByNote: issueDetailsText,
    };
    SupportRegistry.addSupportItem(supportItem);

    // In-App Updates
    UpdatesRegistry.notifyRunner({
      title: 'Issue reported to TUMA Operations',
      message: `Support logged for task ${activeTask.id}: "${selectedIssueReason}". Dispatch is alerted.`,
      category: 'support',
      relatedTaskRef: activeTask.id,
      actionTab: 'my_tasks',
    });
    UpdatesRegistry.notifyOps({
      title: `Runner issue reported (${activeTask.id})`,
      message: `Runner Blessings K. reported: "${selectedIssueReason}" on ${activeTask.id}. Notes: ${issueDetailsText || 'None'}.`,
      category: 'support',
      relatedTaskRef: activeTask.id,
    });

    setShowReportIssueModal(false);
    setIssueSuccessMessage('Issue reported to TUMA dispatch (Demo). Task marked as Needs Attention.');
    setTimeout(() => setIssueSuccessMessage(null), 8000);
  };

  // Resolve issue & continue demo flow
  const handleResolveRunnerIssue = () => {
    if (!activeTask) return;
    setActiveTask({
      ...activeTask,
      needsAttention: false,
    });

    UpdatesRegistry.notifyRunner({
      title: 'TUMA Operations has resolved your reported issue',
      message: `Issue on task ${activeTask.id} was marked resolved in the demo session. You may continue.`,
      category: 'support',
      relatedTaskRef: activeTask.id,
      actionTab: 'my_tasks',
    });

    setIssueSuccessMessage('Issue marked resolved for this demo session. You can now proceed with task actions.');
    setTimeout(() => setIssueSuccessMessage(null), 5000);
  };

  // Complete active task
  const handleFinalizeCompletion = () => {
    if (!activeTask) return;

    const completed: RunnerDashboardTask = {
      ...activeTask,
      progressStatus: 'completed',
      completedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setCompletedTasks(prev => [completed, ...prev]);
    setTodayEarnings(prev => prev + activeTask.earningsMWK);
    setCompletionSuccessInfo({
      task: completed,
      amount: activeTask.earningsMWK,
    });

    // In-App Updates
    UpdatesRegistry.notifyRunner({
      title: 'Your task has been completed',
      message: `Task ${activeTask.id} delivered and verified. ${formatMWK(activeTask.earningsMWK)} added to today's earnings.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
      actionTab: 'earnings',
    });

    UpdatesRegistry.notifyCustomer({
      title: 'Your task has been completed',
      message: `Your errand ${activeTask.id} was marked completed and security handover PIN verified.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });

    UpdatesRegistry.notifyOps({
      title: `Task completed (${activeTask.id})`,
      message: `Runner Blessings K. verified handover PIN and finished errand ${activeTask.id}.`,
      category: 'tasks',
      relatedTaskRef: activeTask.id,
    });

    setActiveTask(null);
    setShowCompleteConfirmModal(false);
  };

  // Reset demo tasks
  const handleResetDemoState = () => {
    setAvailableTasks(INITIAL_AVAILABLE_TASKS);
    setActiveTask(null);
    setCompletedTasks([]);
    setTodayEarnings(0);
    setSelectedDetailTask(null);
    setCompletionSuccessInfo(null);
    setActiveTab('available');
  };

  // Sort and evaluate tasks against preferences
  const evaluatedAvailableTasks = availableTasks.map((task) => {
    const evaluation = RunnerPreferencesRegistry.evaluateMatching(task, runnerPrefs);
    return {
      task,
      ...evaluation,
    };
  }).sort((a, b) => {
    // Matching tasks first, then by matchScore descending
    if (a.isMatch && !b.isMatch) return -1;
    if (!a.isMatch && b.isMatch) return 1;
    return b.matchScore - a.matchScore;
  });

  const matchingCount = evaluatedAvailableTasks.filter((t) => t.isMatch).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Top Header Bar */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs shrink-0">
              <Bike className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 font-heading">
                  Good morning, {(isProductionRunner && profile?.fullName ? profile.fullName : runnerPrefs.runnerName).split(' ')[0]}
                </h3>
                
                {/* Production Live Badge */}
                {isProductionRunner && (
                  <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shadow-2xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-200 animate-pulse" />
                    <span>Firestore Live</span>
                  </span>
                )}

                {/* Working Status Indicator Badge */}
                {runnerPrefs.workingStatus === 'available' && (
                  <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-extrabold border border-emerald-300">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                    <span>Available for tasks</span>
                  </span>
                )}

                {runnerPrefs.workingStatus === 'taking_break' && (
                  <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-extrabold border border-amber-300">
                    <Coffee className="w-3 h-3 text-amber-700" />
                    <span>Taking a break</span>
                  </span>
                )}

                {runnerPrefs.workingStatus === 'offline' && (
                  <span className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-slate-200 text-slate-800 text-[11px] font-extrabold border border-slate-300">
                    <Moon className="w-3 h-3 text-slate-600" />
                    <span>Offline</span>
                  </span>
                )}
              </div>
              
              <div className="flex items-center space-x-1.5 text-xs text-slate-500 mt-0.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                <span className="font-semibold text-slate-700">
                  {isProductionRunner ? (runnerCityHub ? `${runnerCityHub}, Malawi` : 'City Hub Not Configured') : `${runnerPrefs.cityHub}, Malawi`}
                </span>
                <span>•</span>
                <span>{runnerPrefs.transportType}</span>
                <span>•</span>
                {isProductionRunner ? (
                  <span className="text-[11px] text-emerald-700 font-bold">
                    {isEligibleProductionRunner ? 'Eligible Runner' : 'Approval pending'}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Demo runner</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
            {/* TUMA Promote Action Button */}
            <button
              type="button"
              onClick={() => setIsPromoteModalOpen(true)}
              className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl transition-all cursor-pointer text-xs font-extrabold flex items-center space-x-1.5 shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
              <span>Promote Profile</span>
            </button>

            {/* Step 8B: Availability & Preferences Action Button */}
            <button
              type="button"
              onClick={() => setIsPreferencesModalOpen(true)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 border border-slate-200 hover:border-emerald-300 rounded-xl transition-all cursor-pointer text-xs font-bold flex items-center space-x-1.5 shadow-2xs"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
              <span>Availability & preferences</span>
            </button>

            <button
              onClick={handleResetDemoState}
              title="Reset Demo Tasks"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer text-xs flex items-center space-x-1"
            >
              <RotateCcw className="w-4 h-4" />
              <span className="hidden sm:inline text-[11px] font-semibold">Reset</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close runner dashboard"
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <RunnerVerificationStatusCard
          profile={profile}
          isPrototypeSession={isPrototypeSession}
        />

        {/* Top Simple Earnings Summary Card */}
        <div className="px-5 sm:px-6 py-3.5 bg-gradient-to-r from-emerald-50 via-emerald-50/50 to-slate-50 border-b border-emerald-100/80">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-6">
              <div>
                <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                  Today's Estimated Earnings
                </span>
                <span className="text-xl sm:text-2xl font-black text-emerald-950 font-heading">
                  {formatMWK(todayEarnings)}
                </span>
              </div>
              <div className="h-8 w-px bg-emerald-200/80" />
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Completed Tasks
                </span>
                <span className="text-xl sm:text-2xl font-black text-slate-900 font-heading">
                  {completedTasks.length}
                </span>
              </div>
              <div className="h-8 w-px bg-emerald-200/80 hidden sm:block" />
              <div className="hidden sm:block">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Active Task
                </span>
                <span className="text-xs font-bold text-slate-700">
                  {activeTask ? (
                    <span className="text-emerald-700">1 In Progress</span>
                  ) : (
                    'None Active'
                  )}
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-500 bg-white/80 px-2.5 py-1.5 rounded-xl border border-emerald-200/60 flex items-center space-x-1.5 max-w-xs">
              <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Demo earnings only — no real payouts are processed.</span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 px-5 sm:px-6 bg-white text-xs font-bold">
          <button
            onClick={() => setActiveTab('available')}
            className={`py-3.5 px-3 border-b-2 transition-all cursor-pointer flex items-center space-x-2 ${
              activeTab === 'available'
                ? 'border-emerald-600 text-emerald-800 font-extrabold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span>Available Tasks</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] ${
              activeTab === 'available'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-100 text-slate-600'
            }`}>
              {availableTasks.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('my_tasks')}
            className={`py-3.5 px-3 border-b-2 transition-all cursor-pointer flex items-center space-x-2 ${
              activeTab === 'my_tasks'
                ? 'border-emerald-600 text-emerald-800 font-extrabold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <span>My Tasks</span>
            {activeTask && (
              <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
            )}
            <span className={`px-2 py-0.5 rounded-full text-[10px] ${
              activeTab === 'my_tasks'
                ? 'bg-emerald-600 text-white'
                : activeTask ? 'bg-emerald-100 text-emerald-800 font-bold' : 'bg-slate-100 text-slate-600'
            }`}>
              {activeTask ? '1' : completedTasks.length > 0 ? `${completedTasks.length} done` : '0'}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('updates')}
            className={`py-3.5 px-3 border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'updates'
                ? 'border-emerald-600 text-emerald-800 font-extrabold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-emerald-600" />
            <span>Updates</span>
            {runnerUpdates.filter((u) => !u.read).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white">
                {runnerUpdates.filter((u) => !u.read).length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('earnings')}
            className={`py-3.5 px-3 border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeTab === 'earnings'
                ? 'border-emerald-600 text-emerald-800 font-extrabold'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 text-emerald-600" />
            <span>Earnings</span>
          </button>
        </div>

        {/* Tab Content Area */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-50/50 space-y-4">
          {/* Low-data / connection status banner */}
          <ConnectionStatusBanner />
          
          {/* TAB 1: AVAILABLE TASKS */}
          {activeTab === 'available' && (
            <div className="space-y-4">
              
              {/* Working Status State Handling (Step 8B) */}
              
              {/* STATE A: TAKING A BREAK */}
              {runnerPrefs.workingStatus === 'taking_break' && (
                <div className="bg-amber-50/90 border-2 border-amber-300 rounded-3xl p-5 text-amber-950 space-y-3 shadow-xs animate-in fade-in">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold shrink-0">
                      <Coffee className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-amber-950">
                        You are currently taking a break
                      </h4>
                      <p className="text-xs text-amber-800/90 mt-0.5">
                        No new task opportunities are being suggested. Task acceptance is temporarily paused.
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-amber-900 leading-relaxed bg-white/70 p-3 rounded-xl border border-amber-200">
                    Your availability is simulated in this prototype. When you're ready to receive and accept errand opportunities again, switch your status back to <strong>Available</strong>.
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleQuickStatusToggle('available')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Switch to Available for tasks</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsPreferencesModalOpen(true)}
                      className="px-3.5 py-2 bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <span>Adjust availability settings</span>
                    </button>
                  </div>
                </div>
              )}

              {/* STATE B: OFFLINE */}
              {runnerPrefs.workingStatus === 'offline' && (
                <div className="bg-slate-200/80 border-2 border-slate-300 rounded-3xl p-5 text-slate-900 space-y-3 shadow-xs animate-in fade-in">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-9 h-9 rounded-2xl bg-slate-300 text-slate-700 flex items-center justify-center font-bold shrink-0">
                      <Moon className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="font-extrabold text-sm text-slate-900">
                        You are currently offline
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        New task suggestions and task acceptance are disabled while offline.
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 leading-relaxed bg-white/80 p-3 rounded-xl border border-slate-300">
                    In the production version, going offline indicates you are off-duty. Any active tasks you have already accepted will remain visible in <strong>My Tasks</strong>.
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleQuickStatusToggle('available')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Go Online (Available for tasks)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsPreferencesModalOpen(true)}
                      className="px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      <span>Manage preferences</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Preferences Summary Filter Strip */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                <div className="flex items-center space-x-2">
                  <div className="w-7 h-7 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block">
                      Showing demo task feed matching your preferences:
                    </span>
                    <span className="text-[11px] text-slate-500">
                      City: <strong className="text-slate-700">{runnerPrefs.cityHub}</strong> • Transport: <strong className="text-slate-700">{runnerPrefs.transportType}</strong> • Max range: <strong className="text-slate-700">{runnerPrefs.maxTravelRange.replace('up_to_', 'Up to ')}</strong> • Categories: <strong className="text-slate-700">{runnerPrefs.taskTypes.length} active</strong>
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2 self-end sm:self-center">
                  <span className="text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                    {matchingCount} matching
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsPreferencesModalOpen(true)}
                    className="text-[11px] font-bold text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>

              {/* Feed Header */}
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-semibold">
                  Open task opportunities nearby ({availableTasks.length})
                </span>
                <span className="text-emerald-700 font-bold text-[11px] flex items-center space-x-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {isProductionRunner ? (
                    runnerCityHub ? (
                      <span>{runnerCityHub} Live Dispatch Feed (Firestore)</span>
                    ) : (
                      <span className="text-amber-700">Dispatch Paused (No City Hub)</span>
                    )
                  ) : (
                    <span>{runnerPrefs.cityHub} Dispatch Feed (Simulated)</span>
                  )}
                </span>
              </div>

              {/* Feed Error Banner */}
              {tasksError && (
                <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-2xl flex items-center space-x-2 text-xs text-rose-800">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                  <span>{tasksError}</span>
                </div>
              )}

              {/* City Hub Not Configured State for Production Runners */}
              {isProductionRunner && !runnerCityHub ? (
                <div className="bg-amber-50/80 rounded-3xl p-8 text-center border border-amber-200 space-y-4">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto border border-amber-300">
                    <AlertCircle className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-amber-950 font-heading">
                      City Hub Not Configured
                    </h4>
                    <p className="text-xs text-amber-900 max-w-md mx-auto leading-relaxed">
                      Your production runner profile does not have an authoritative operational city hub configured (<code className="font-mono text-[11px] bg-amber-100 px-1.5 py-0.5 rounded">users/{'{uid}'}.cityHub</code>).
                    </p>
                  </div>
                  <div className="p-3.5 bg-white/90 rounded-2xl border border-amber-200 text-xs text-slate-700 max-w-md mx-auto space-y-1.5 text-left">
                    <div className="flex items-center space-x-2 text-amber-900 font-bold">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Dispatch Safety Protocol</span>
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed">
                      To prevent dispatching tasks in unauthorized or distant regions, TUMA strictly prohibits querying or claiming production errands without a verified operational hub.
                    </p>
                    <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-800 font-medium">
                      👉 <strong>Action Required:</strong> Please configure your operational city hub (Lilongwe, Blantyre, Zomba, or Mzuzu) in your runner profile or onboarding settings to begin receiving live errands.
                    </div>
                  </div>
                </div>
              ) : isProductionRunner && !isEligibleProductionRunner ? (
                <div className="bg-amber-50/80 rounded-3xl p-8 text-center border border-amber-200 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto border border-amber-300">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold text-amber-950 font-heading">Task acceptance is not available yet</h4>
                  <p className="text-xs text-amber-900 max-w-md mx-auto leading-relaxed">
                    Complete account setup, Didit identity verification, and TUMA Operations approval. Approval in Didit alone does not unlock tasks.
                  </p>
                </div>
              ) : tasksLoading ? (
                <div className="bg-white rounded-3xl p-10 text-center border border-slate-200 space-y-3">
                  <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto" />
                  <p className="text-xs text-slate-500 font-medium">
                    Listening for available errands in {runnerCityHub || runnerPrefs.cityHub}...
                  </p>
                </div>
              ) : availableTasks.length === 0 ? (
                <div className="bg-white rounded-3xl p-8 text-center border border-slate-200 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900">
                    {isProductionRunner ? 'No errands waiting right now' : 'All available tasks accepted!'}
                  </h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    {isProductionRunner
                      ? `There are currently no unclaimed customer errands in ${runnerCityHub}. As customers submit errand requests, they will appear here in real time.`
                      : 'You have accepted all demo tasks. Check "My Tasks" to advance their progress, or reset the demo feed.'}
                  </p>
                  <div className="pt-2 flex justify-center space-x-3">
                    <button
                      onClick={() => setActiveTab('my_tasks')}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Go to My Tasks
                    </button>
                    {!isProductionRunner && (
                      <button
                        onClick={handleResetDemoState}
                        className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center space-x-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Demo Tasks</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3.5">
                  {evaluatedAvailableTasks.map(({ task, isMatch, matchingReasons, mismatchReasons }) => {
                    const CategoryIcon = getCategoryIcon(task.category);
                    const isPaused = runnerPrefs.workingStatus !== 'available';

                    return (
                      <div
                        key={task.id}
                        className={`bg-white rounded-2xl p-4 sm:p-5 border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${
                          isMatch
                            ? 'border-emerald-300 shadow-2xs hover:shadow-md hover:border-emerald-500'
                            : 'border-slate-200/90 bg-slate-50/40 opacity-90'
                        }`}
                      >
                        <div className="space-y-2 flex-1 min-w-0">
                          {/* Top Tags & Matching Badge */}
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 text-[11px]">
                            
                            {/* Step 8B: Preference Matching Badge */}
                            {isMatch ? (
                              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white font-extrabold text-[10px] shadow-2xs">
                                <Sparkles className="w-3 h-3 text-emerald-200" />
                                <span>Matches your preferences</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold text-[10px] border border-slate-200">
                                <Info className="w-3 h-3 text-slate-400" />
                                <span>Outside your usual preferences</span>
                              </span>
                            )}

                            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 font-bold border border-emerald-100">
                              <CategoryIcon className="w-3 h-3 text-emerald-600" />
                              <span>{task.category}</span>
                            </span>

                            {task.cityHub && (
                              <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                                task.cityHub === runnerPrefs.cityHub
                                  ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600'
                              }`}>
                                {task.cityHub}
                              </span>
                            )}

                            {task.travelDistanceLabel && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-50 text-slate-700 border border-slate-200 font-medium text-[10px]">
                                {task.travelDistanceLabel}
                              </span>
                            )}

                            <span className="text-slate-400 font-mono font-semibold">{task.id}</span>
                            <span className="text-slate-500 flex items-center space-x-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              <span>{task.time}</span>
                            </span>
                          </div>

                          {/* Task Title */}
                          <h4 className="text-sm font-bold text-slate-900 group-hover:text-emerald-900 transition-colors">
                            {task.title}
                          </h4>

                          {/* Route & Distance */}
                          <div className="flex items-center space-x-2 text-xs text-slate-600">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-semibold text-slate-800">{task.pickup}</span>
                            <span className="text-slate-400">→</span>
                            <span className="font-semibold text-slate-800">{task.destination}</span>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-500 font-medium">Est. {task.distanceKm} km</span>
                          </div>

                          {/* Matching explanation notes */}
                          {!isMatch && mismatchReasons.length > 0 && (
                            <div className="text-[10px] text-slate-500 flex items-center space-x-1">
                              <span>Note: {mismatchReasons.join(' • ')}</span>
                            </div>
                          )}
                        </div>

                        {/* Earnings & View Task Button */}
                        <div className="flex items-center sm:flex-col sm:items-end justify-between gap-2.5 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <div>
                            <span className="text-[10px] text-slate-400 uppercase font-bold block sm:text-right">
                              Estimated Runner Earnings
                            </span>
                            <span className="text-lg font-extrabold text-emerald-700 font-heading">
                              {formatMWK(task.earningsMWK)}
                            </span>
                            <span className="text-[9px] text-amber-700 font-medium block sm:text-right">
                              Demo estimate
                            </span>
                          </div>

                          <button
                            onClick={() => handleOpenTaskDetails(task)}
                            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center space-x-1.5 cursor-pointer"
                          >
                            <span>View task</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: MY TASKS */}
          {activeTab === 'my_tasks' && (
            <div className="space-y-6">
              {/* Completion Success Banner if just completed */}
              {completionSuccessInfo && (
                <div className="bg-emerald-950 text-white rounded-2xl p-5 border border-emerald-500/50 shadow-md space-y-2 animate-in fade-in">
                  <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Task marked as completed</span>
                  </div>
                  <h4 className="text-lg font-bold text-white">
                    {completionSuccessInfo.task.title}
                  </h4>
                  <div className="text-sm text-emerald-300 font-bold">
                    Demo earnings added: {formatMWK(completionSuccessInfo.amount)}
                  </div>
                  <p className="text-xs text-slate-300">
                    The task has been archived in your completed tasks ledger.
                  </p>
                </div>
              )}

              {/* Issue Success / Info Banner */}
              {issueSuccessMessage && (
                <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 text-xs text-amber-900 flex items-start justify-between space-x-2 animate-in fade-in">
                  <div className="flex items-start space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <span className="font-medium">{issueSuccessMessage}</span>
                  </div>
                  <button
                    onClick={() => setIssueSuccessMessage(null)}
                    className="text-amber-700 hover:text-amber-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Active Task Section */}
              {activeTask ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs font-bold text-emerald-800">
                      <span className={`w-2.5 h-2.5 rounded-full ${activeTask.needsAttention ? 'bg-amber-500 animate-bounce' : 'bg-emerald-600 animate-pulse'}`} />
                      <span>Active Task in Progress</span>
                    </div>

                    <div className="flex items-center space-x-2">
                      <span className="text-[11px] font-mono font-bold text-slate-500">
                        {activeTask.id}
                      </span>
                      {/* Secondary Action: REPORT AN ISSUE */}
                      <button
                        type="button"
                        onClick={handleOpenReportIssue}
                        className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                        <span>Report an issue</span>
                      </button>
                    </div>
                  </div>

                  {/* "Needs attention" Alert Box if issue active */}
                  {activeTask.needsAttention && (
                    <div className="p-4 bg-amber-50 border-2 border-amber-400 rounded-3xl space-y-2.5 text-xs text-amber-950 animate-in fade-in shadow-xs">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2 font-bold text-amber-950 text-sm">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Task Status: Needs Attention</span>
                        </div>
                        <span className="bg-amber-200/70 text-amber-950 px-2 py-0.5 rounded-md font-mono text-[10px] font-bold">
                          Flagged
                        </span>
                      </div>

                      <p className="text-amber-900 leading-relaxed">
                        You reported: <strong>"{activeTask.issueReported?.reason || 'Issue reported'}"</strong>.
                        {activeTask.issueReported?.details && ` Notes: "${activeTask.issueReported.details}".`}
                      </p>

                      <div className="p-2.5 bg-white/90 rounded-xl border border-amber-200 text-[11px] text-amber-800">
                        Task completion is paused while this issue is flagged. In production, TUMA dispatch will contact you. In this demo, you can resolve it whenever ready.
                      </div>

                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={handleResolveRunnerIssue}
                          className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs transition-all shadow-xs cursor-pointer flex items-center space-x-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Resolve issue & continue demo flow</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Runner Quick Actions (Step 12B & 12C) */}
                  <RunnerQuickActionsCard
                    task={activeTask}
                    onAdvanceStatus={(nextStatus) => handleAdvanceStatus(nextStatus)}
                    onOpenReportIssue={handleOpenReportIssue}
                    onOpenSpendModal={activeTask.hasItemBudget ? () => setIsEditingSpend(true) : undefined}
                    onOpenClarificationModal={() => setShowClarificationModal(true)}
                    onFocusHandover={() => {
                      const el = document.getElementById('handover-pin-section');
                      if (el) el.scrollIntoView({ behavior: 'smooth' });
                    }}
                    customerHandoverConfirmed={customerHandoverConfirmed}
                  />

                  {/* Active Task Card */}
                  <div className={`bg-white rounded-3xl p-5 sm:p-6 border-2 transition-colors shadow-md space-y-5 ${
                    activeTask.needsAttention ? 'border-amber-400' : 'border-emerald-600/30'
                  }`}>
                    
                    {/* Status Progress Stepper */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Task Progress Status
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 text-center text-[11px] font-bold">
                        {[
                          { id: 'accepted', label: '1. Accepted' },
                          { id: 'on_the_way', label: '2. On the way' },
                          { id: 'in_progress', label: '3. In progress' },
                          { id: 'completed', label: '4. Completed' },
                        ].map((step, idx) => {
                          const order = ['accepted', 'on_the_way', 'in_progress', 'completed'];
                          const currentIdx = order.indexOf(activeTask.progressStatus || 'accepted');
                          const isCurrent = idx === currentIdx;
                          const isDone = idx <= currentIdx;

                          return (
                            <div
                              key={step.id}
                              className={`p-2 rounded-xl border transition-all ${
                                isCurrent
                                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                  : isDone
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold'
                                  : 'bg-slate-50 text-slate-400 border-slate-100'
                              }`}
                            >
                              <span className="block truncate">{step.label}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Task Details Overview */}
                    <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-3">
                      <div className="flex justify-between items-start">
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                            {activeTask.category}
                          </span>
                          <h4 className="text-base font-bold text-slate-900 mt-1">
                            {activeTask.title}
                          </h4>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] text-slate-400 uppercase font-bold block">
                            Runner Earnings
                          </span>
                          <span className="text-base font-extrabold text-emerald-700 font-heading">
                            {formatMWK(activeTask.earningsMWK)}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed">
                        {activeTask.description}
                      </p>

                      {/* Route & Distance */}
                      <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-2">
                            <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                            <span className="text-slate-400 font-medium">Pickup Area:</span>
                            <strong className="text-slate-900">{activeTask.pickup}</strong>
                          </div>
                          {activeTask.pickupLandmark && (
                            <div className="pl-4 text-[11px] text-emerald-800 font-semibold">
                              Landmark: {activeTask.pickupLandmark}
                            </div>
                          )}
                          {activeTask.pickupNote && (
                            <div className="pl-4 text-[10px] text-slate-500 italic">
                              Note: {activeTask.pickupNote}
                            </div>
                          )}
                        </div>

                        <div className="space-y-0.5 pt-1.5 border-t border-slate-100">
                          <div className="flex items-center space-x-2">
                            <div className="w-2 h-2 rounded-full bg-slate-900 shrink-0" />
                            <span className="text-slate-400 font-medium">Destination:</span>
                            <strong className="text-slate-900">{activeTask.destination}</strong>
                            <span className="text-slate-400">•</span>
                            <span className="text-slate-500">{activeTask.distanceKm} km</span>
                          </div>
                          {activeTask.destinationLandmark && (
                            <div className="pl-4 text-[11px] text-emerald-800 font-semibold">
                              Landmark: {activeTask.destinationLandmark}
                            </div>
                          )}
                          {activeTask.destinationNote && (
                            <div className="pl-4 text-[10px] text-slate-500 italic">
                              Note: {activeTask.destinationNote}
                            </div>
                          )}
                        </div>
                      </div>

                      {activeTask.customerNote && (
                        <div className="text-[11px] text-slate-600 bg-amber-50/80 border border-amber-200/80 p-2.5 rounded-xl">
                          <strong className="text-amber-900">Customer Note:</strong> {activeTask.customerNote}
                        </div>
                      )}

                      {/* Item Budget & Payment Preference Info (Step 7A) */}
                      {activeTask.hasItemBudget && activeTask.itemBudgetMWK ? (
                        <div className="p-3.5 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center space-x-1.5 font-bold text-emerald-950">
                              <Receipt className="w-4 h-4 text-emerald-700" />
                              <span>Customer Item Budget Limit</span>
                            </div>
                            <span className="font-mono font-extrabold text-sm text-emerald-900">
                              {formatMWK(activeTask.itemBudgetMWK)}
                            </span>
                          </div>
                          <p className="text-[11px] text-emerald-800 leading-tight">
                            Do not spend more than this approved limit when purchasing items.
                            {activeTask.itemBudgetNote && ` Note: ${activeTask.itemBudgetNote}`}
                          </p>
                        </div>
                      ) : null}

                      {/* Payment Preference Prototype Banner */}
                      <div className="p-3 bg-slate-900 text-white rounded-2xl text-xs space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                            Customer Payment Preference
                          </span>
                          <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
                            Demo — prototype only
                          </span>
                        </div>
                        <div className="font-semibold text-slate-100 flex items-center space-x-1.5">
                          <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span>
                            Customer selected payment preference:{' '}
                            <strong className="text-emerald-300">
                              {activeTask.paymentPreference === 'cash_on_completion'
                                ? 'Cash on completion'
                                : activeTask.paymentPreference === 'payment_link'
                                ? 'Payment link'
                                : 'Mobile Money (Airtel / TNM)'}
                            </strong>{' '}
                            (Demo — prototype only)
                          </span>
                        </div>
                      </div>

                      {/* Safe Task Clarifications (Step 12C) */}
                      <div className="p-3.5 bg-emerald-50/80 border border-emerald-200/90 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-1.5 text-xs font-bold text-emerald-950">
                            <HelpCircle className="w-4 h-4 text-emerald-700" />
                            <span>Safe Task Clarification</span>
                            {(activeTask.clarificationStatus === 'pending' || (activeTask.clarificationStatus as any) === 'awaiting_customer_response') && (
                              <span className="text-[10px] bg-amber-100 text-amber-900 border border-amber-300 font-bold px-1.5 py-0.5 rounded">
                                Clarification requested
                              </span>
                            )}
                            {((activeTask.clarificationStatus === 'resolved' && activeTask.clarification?.customerResponse) || (activeTask.clarificationStatus as any) === 'customer_responded') && (
                              <span className="text-[10px] bg-emerald-100 text-emerald-900 border border-emerald-300 font-bold px-1.5 py-0.5 rounded">
                                Customer answered
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 leading-snug">
                            Need landmark guidance, time confirmation, or item alternative approval? Ask safely without sharing phone numbers.
                          </p>
                        </div>
                        {(() => {
                          const hasUnsentClarifDraft = typeof window !== 'undefined' && Boolean(TumaDraftStorage.getRunnerClarificationDraft(activeTask.id));
                          return (
                            <button
                              type="button"
                              onClick={() => setShowClarificationModal(true)}
                              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center space-x-1.5 shrink-0 ${
                                hasUnsentClarifDraft
                                  ? 'bg-amber-600 hover:bg-amber-500 text-white'
                                  : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                              }`}
                            >
                              <HelpCircle className="w-3.5 h-3.5" />
                              <span>{hasUnsentClarifDraft ? 'Review unsent draft' : 'Request clarification'}</span>
                            </button>
                          );
                        })()}
                      </div>
                    </div>

                    {/* Step 12A: Item Spend & Receipt Record (Purchase Tasks Only) */}
                    {activeTask.hasItemBudget && (
                      <div className="bg-white border border-emerald-200/90 rounded-2xl p-4 space-y-3.5 shadow-sm">
                        <div className="flex items-center justify-between border-b border-emerald-100 pb-2.5">
                          <div className="flex items-center space-x-2">
                            <div className="w-7 h-7 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-800">
                              <Receipt className="w-4 h-4" />
                            </div>
                            <div>
                              <h4 className="text-xs font-bold text-slate-900">Item Spend & Receipt Record</h4>
                              <p className="text-[10px] text-slate-500">Record actual spend & change before handover</p>
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                              activeTask.budgetIssueReported || activeTask.reconciliationStatus === 'budget_issue_reported'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : activeTask.reconciliationStatus === 'reconciled'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : activeTask.itemSpendRecord
                                ? 'bg-blue-50 text-blue-700 border-blue-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {activeTask.budgetIssueReported || activeTask.reconciliationStatus === 'budget_issue_reported'
                              ? 'Issue Reported'
                              : activeTask.reconciliationStatus === 'reconciled'
                              ? 'Reconciled'
                              : activeTask.itemSpendRecord
                              ? 'Recorded'
                              : 'Spend Required'}
                          </span>
                        </div>

                        {/* Banner if budget issue was reported */}
                        {activeTask.budgetIssueReported && (
                          <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs space-y-1">
                            <div className="flex items-center space-x-1.5 font-bold text-red-900">
                              <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
                              <span>Budget Discrepancy Flagged</span>
                            </div>
                            <p className="text-[11px] text-red-800 leading-relaxed">
                              This task is currently under Operations review because the item spend exceeded the approved limit. Handover is temporarily paused until resolved.
                            </p>
                          </div>
                        )}

                        {itemSpendError && (
                          <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-[11px] text-red-800 flex items-start space-x-2">
                            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                            <span>{itemSpendError}</span>
                          </div>
                        )}

                        {itemSpendSuccess && (
                          <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-[11px] text-emerald-800 flex items-start space-x-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                            <span>{itemSpendSuccess}</span>
                          </div>
                        )}

                        {/* Spend Editing Form */}
                        {isEditingSpend ? (
                          <form onSubmit={handleSaveItemSpend} className="space-y-3">
                            <div>
                              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                                <label htmlFor="actual-spend-input">Actual Items Spend (MWK) *</label>
                                <span className="text-slate-500 font-normal">
                                  Approved: {formatMWK(activeTask.itemBudgetMWK || 0)}
                                </span>
                              </div>
                              <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                                  MWK
                                </span>
                                <input
                                  id="actual-spend-input"
                                  type="number"
                                  min="0"
                                  step="100"
                                  value={itemSpendAmount}
                                  onChange={(e) => setItemSpendAmount(e.target.value)}
                                  placeholder="e.g. 13500"
                                  className="w-full pl-13 pr-3 py-2 text-xs border border-slate-300 rounded-xl font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500"
                                  required
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label htmlFor="vendor-input" className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  Store / Market Stall
                                </label>
                                <input
                                  id="vendor-input"
                                  type="text"
                                  value={itemSpendVendor}
                                  onChange={(e) => setItemSpendVendor(e.target.value)}
                                  placeholder="e.g. Area 3 Market Stall #14"
                                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>

                              <div>
                                <label htmlFor="receipt-ref-input" className="block text-[11px] font-semibold text-slate-700 mb-1">
                                  Receipt Note / Number
                                </label>
                                <input
                                  id="receipt-ref-input"
                                  type="text"
                                  value={itemSpendReceiptRef}
                                  onChange={(e) => setItemSpendReceiptRef(e.target.value)}
                                  placeholder="e.g. Handwritten receipt #82"
                                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                />
                              </div>
                            </div>

                            {/* Live calculation banner */}
                            {itemSpendAmount && !isNaN(parseFloat(itemSpendAmount)) && (
                              <div
                                className={`p-2.5 rounded-xl border text-xs space-y-1 ${
                                  parseFloat(itemSpendAmount) > (activeTask.itemBudgetMWK || 0)
                                    ? 'bg-red-50/80 border-red-200 text-red-900'
                                    : 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                                }`}
                              >
                                <div className="flex justify-between font-semibold text-[11px]">
                                  <span>Customer Approved Budget:</span>
                                  <span>{formatMWK(activeTask.itemBudgetMWK || 0)}</span>
                                </div>
                                <div className="flex justify-between font-semibold text-[11px]">
                                  <span>Runner Recorded Spend:</span>
                                  <span>{formatMWK(parseFloat(itemSpendAmount))}</span>
                                </div>
                                <div className="flex justify-between font-bold border-t border-dashed pt-1 text-xs">
                                  {parseFloat(itemSpendAmount) <= (activeTask.itemBudgetMWK || 0) ? (
                                    <>
                                      <span>Change Due to Customer:</span>
                                      <span className="text-emerald-700 font-mono">
                                        {formatMWK((activeTask.itemBudgetMWK || 0) - parseFloat(itemSpendAmount))}
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="text-red-700">Exceeds Budget By:</span>
                                      <span className="text-red-700 font-mono">
                                        +{formatMWK(parseFloat(itemSpendAmount) - (activeTask.itemBudgetMWK || 0))}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            )}

                            <div className="flex items-center space-x-2 pt-1">
                              <button
                                type="submit"
                                className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
                              >
                                Save Spend Record
                              </button>
                              {activeTask.itemSpendRecord && (
                                <button
                                  type="button"
                                  onClick={() => setIsEditingSpend(false)}
                                  className="py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                                >
                                  Cancel
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setShowBudgetIssueModal(true)}
                                className="py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                              >
                                Report Issue
                              </button>
                            </div>
                          </form>
                        ) : activeTask.itemSpendRecord ? (
                          /* Recorded spend summary */
                          <div className="space-y-2.5">
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
                              <div className="grid grid-cols-2 gap-2 text-[11px]">
                                <div>
                                  <span className="text-slate-500 block">Customer Approved Budget</span>
                                  <strong className="text-slate-800 font-mono">
                                    {formatMWK(activeTask.itemBudgetMWK || 0)}
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-500 block">Actual Spend Recorded</span>
                                  <strong className="text-emerald-700 font-mono">
                                    {formatMWK(activeTask.itemSpendRecord.actualSpendMWK)}
                                  </strong>
                                </div>
                              </div>

                              <div className="pt-1.5 border-t border-slate-200/80 flex items-center justify-between">
                                <span className="font-semibold text-slate-700">Change Due to Customer:</span>
                                <span className="font-mono font-bold text-emerald-800 text-xs">
                                  {formatMWK(activeTask.itemSpendRecord.budgetRemainingMWK)}
                                </span>
                              </div>

                              {(activeTask.itemSpendRecord.storeOrMarketArea || activeTask.itemSpendRecord.receiptReferenceNote) && (
                                <div className="pt-1.5 border-t border-slate-200/80 text-[11px] text-slate-600 space-y-0.5">
                                  {activeTask.itemSpendRecord.storeOrMarketArea && (
                                    <div>
                                      <span className="text-slate-400">Vendor:</span> {activeTask.itemSpendRecord.storeOrMarketArea}
                                    </div>
                                  )}
                                  {activeTask.itemSpendRecord.receiptReferenceNote && (
                                    <div>
                                      <span className="text-slate-400">Receipt note:</span> {activeTask.itemSpendRecord.receiptReferenceNote}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            <p className="text-[11px] text-slate-500 italic">
                              Give the physical paper receipt and {formatMWK(activeTask.itemSpendRecord.budgetRemainingMWK)} change to the customer during in-person review before requesting the handover PIN.
                            </p>

                            {activeTask.progressStatus !== 'completed' && (
                              <div className="flex items-center space-x-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() => setIsEditingSpend(true)}
                                  className="flex-1 py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-semibold transition-all cursor-pointer text-center"
                                >
                                  Edit Recorded Spend
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShowBudgetIssueModal(true)}
                                  className="py-1.5 px-3 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-lg text-xs font-semibold transition-all cursor-pointer"
                                >
                                  Flag Discrepancy
                                </button>
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    )}

                    {/* Progress Control Buttons */}
                    <div className="space-y-3 pt-1 border-t border-slate-100">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                        <span>Update Task Status:</span>
                        {activeTask.needsAttention && (
                          <span className="text-amber-700 text-[11px] font-medium">
                            Action paused due to flagged issue
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2.5">
                        {activeTask.progressStatus === 'accepted' && (
                          <button
                            disabled={activeTask.needsAttention || isAdvancingStatus}
                            onClick={() => handleAdvanceStatus('on_the_way')}
                            className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-sm"
                          >
                            {isAdvancingStatus ? (
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <>
                                <Navigation className="w-4 h-4" />
                                <span>I’m on the way to pickup</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}

                        {activeTask.progressStatus === 'on_the_way' && (
                          <button
                            disabled={activeTask.needsAttention || isAdvancingStatus}
                            onClick={() => handleAdvanceStatus('in_progress')}
                            className="flex-1 py-3 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-sm"
                          >
                            {isAdvancingStatus ? (
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <>
                                <Bike className="w-4 h-4" />
                                <span>Task in progress (Items picked up)</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}

                        {activeTask.progressStatus === 'in_progress' && (
                          <button
                            disabled={activeTask.needsAttention || isAdvancingStatus}
                            onClick={() => handleAdvanceStatus('ready_for_handover')}
                            className="flex-1 py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-md"
                          >
                            {isAdvancingStatus ? (
                              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <>
                                <CheckCircle2 className="w-4 h-4" />
                                <span>Ready for handover</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Step 11B: Ready for Handover Card */}
                    {activeTask.progressStatus === 'ready_for_handover' && (
                      <div id="handover-pin-section" className="bg-slate-900 text-white rounded-3xl p-5 border border-slate-800 space-y-4 shadow-md animate-in fade-in">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                          <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
                            <KeyRound className="w-4 h-4" />
                            <span className="text-sm font-heading text-white">Ready for Handover — With Customer</span>
                          </div>
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            In Person
                          </span>
                        </div>

                        <p className="text-xs text-slate-300 leading-relaxed">
                          Wait for the customer to confirm their review of the errand. Then ask them for their 4-digit handover PIN.
                        </p>

                        {/* Customer Confirmation Status */}
                        {customerHandoverConfirmed ? (
                          <div className="p-3 bg-emerald-950/80 border border-emerald-500/60 rounded-2xl text-xs text-emerald-200 flex items-center space-x-2.5">
                            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                            <div>
                              <strong className="block text-emerald-300">Customer confirmed review</strong>
                              <span className="text-[11px] text-emerald-100/90">Customer has reviewed the errand and is ready to share their 4-digit PIN.</span>
                            </div>
                          </div>
                        ) : (
                          <div className="p-3 bg-amber-950/60 border border-amber-600/50 rounded-2xl text-xs text-amber-200 flex items-center space-x-2.5">
                            <Clock className="w-4.5 h-4.5 text-amber-400 shrink-0" />
                            <div>
                              <strong className="block text-amber-300">Awaiting customer review</strong>
                              <span className="text-[11px] text-amber-100/90">The customer is reviewing the errand in their tracking view.</span>
                            </div>
                          </div>
                        )}

                        {/* PIN Entry or Locked Notice */}
                        {failedPinAttempts >= 3 || activeTask.handoverStatus === 'needs_ops_review' ? (
                          <div className="p-4 bg-red-950/90 border border-red-500 rounded-2xl text-xs text-red-200 space-y-2">
                            <div className="flex items-center space-x-2 font-bold text-red-300">
                              <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
                              <span className="text-sm font-heading">Handover needs TUMA Operations review</span>
                            </div>
                            <p className="text-[11px] leading-relaxed text-red-100">
                              3 failed handover PIN attempts entered. PIN entry is paused for this demo session. A high-priority support ticket has been created for TUMA Operations dispatch to assist.
                            </p>
                          </div>
                        ) : (
                          <form onSubmit={handleVerifyHandoverPin} className="space-y-3">
                            <div className="space-y-1.5">
                              <label className="block text-xs font-bold text-slate-300">
                                Enter 4-Digit Handover PIN (Masked):
                              </label>
                              <input
                                type="password"
                                inputMode="numeric"
                                pattern="[0-9]*"
                                maxLength={4}
                                value={pinInput}
                                onChange={(e) => {
                                  setPinInput(e.target.value.replace(/\D/g, ''));
                                  if (pinError) setPinError(null);
                                }}
                                placeholder="••••"
                                disabled={activeTask.needsAttention}
                                className="w-full text-center text-3xl font-mono tracking-widest py-3 px-4 rounded-2xl bg-slate-800 border border-slate-700 text-emerald-300 placeholder-slate-600 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 transition-all"
                              />
                            </div>

                            {pinError && (
                              <div className="p-3 bg-red-950/70 border border-red-500/60 rounded-xl text-xs text-red-200 flex items-start space-x-2">
                                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                                <div>
                                  <p className="leading-relaxed">{pinError}</p>
                                  {failedPinAttempts > 0 && failedPinAttempts < 3 && (
                                    <p className="text-[10px] text-red-300 mt-0.5">
                                      {3 - failedPinAttempts} attempt(s) remaining before operations review.
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}

                            {pinSuccess && (
                              <div className="p-3 bg-emerald-950/80 border border-emerald-500/60 rounded-xl text-xs text-emerald-200 flex items-center space-x-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                <span>{pinSuccess}</span>
                              </div>
                            )}

                            <button
                              type="submit"
                              disabled={pinInput.length !== 4 || activeTask.needsAttention || isVerifyingPin}
                              className="w-full py-3.5 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-md"
                            >
                              {isVerifyingPin ? (
                                <>
                                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                  <span>Verifying Handover PIN...</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>Confirm Handover PIN</span>
                                </>
                              )}
                            </button>

                            <p className="text-[10px] text-slate-400 text-center leading-relaxed">
                              {isProductionRunner ? (
                                <span>PIN verification completes the task on Firestore and updates the customer tracking view in real time.</span>
                              ) : (
                                <span>This handover process is simulated for the TUMA prototype session. It does not verify real identity, location, payment, or delivery.</span>
                              )}
                            </p>
                          </form>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-8 text-center border border-slate-200 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                    <Bike className="w-6 h-6" />
                  </div>
                  <h4 className="text-base font-bold text-slate-900">No active task in progress</h4>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    You currently do not have any active tasks assigned. Browse the Available Tasks feed to accept an errand.
                  </p>
                  <div className="pt-2">
                    <button
                      onClick={() => setActiveTab('available')}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Browse Available Tasks
                    </button>
                  </div>
                </div>
              )}

              {/* Completed Tasks History Card */}
              {completedTasks.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800">
                      Completed Tasks This Session ({completedTasks.length})
                    </span>
                    <span className="text-emerald-700 font-bold">
                      +{formatMWK(todayEarnings)} Total
                    </span>
                  </div>

                  <div className="space-y-2">
                    {completedTasks.map((task) => (
                      <div
                        key={task.id}
                        className="bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center space-x-3">
                          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                            <Check className="w-4 h-4 stroke-[3]" />
                          </div>
                          <div>
                            <h5 className="font-bold text-slate-900">{task.title}</h5>
                            <span className="text-[11px] text-slate-500">
                              {task.pickup} → {task.destination} • Completed {task.completedAt}
                            </span>
                          </div>
                        </div>

                        <div className="text-right">
                          <span className="font-extrabold text-emerald-700 block font-heading">
                            +{formatMWK(task.earningsMWK)}
                          </span>
                          <span className="text-[10px] text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded font-semibold">
                            Credited
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: EARNINGS */}
          {activeTab === 'earnings' && (
            <div className="space-y-5">
              {/* Earnings Overview Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-2xs space-y-1">
                  <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider block">
                    Today’s earnings
                  </span>
                  <div className="text-2xl font-black text-emerald-950 font-heading">
                    {formatMWK(todayEarnings)}
                  </div>
                  <span className="text-[11px] text-slate-500 block">
                    {completedTasks.length} task{completedTasks.length === 1 ? '' : 's'} completed today
                  </span>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    This week’s earnings
                  </span>
                  <div className="text-2xl font-black text-slate-900 font-heading">
                    {formatMWK(baseWeeklyEarnings + todayEarnings)}
                  </div>
                  <span className="text-[11px] text-emerald-700 font-semibold block">
                    Includes {formatMWK(baseWeeklyEarnings)} demo base
                  </span>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Completed task count
                  </span>
                  <div className="text-2xl font-black text-slate-900 font-heading">
                    {completedTasks.length}
                  </div>
                  <span className="text-[11px] text-slate-500 block">
                    Session demo runs
                  </span>
                </div>
              </div>

              {/* Prototype Earnings Disclaimer Banner */}
              <div className="p-4 bg-amber-50/90 rounded-2xl border border-amber-200 text-xs text-amber-900 flex items-start space-x-2.5">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong className="block font-bold">TUMA Prototype Notice:</strong>
                  All figures are for the TUMA prototype only. Real runner earnings and payout rules will be introduced in a future version.
                </div>
              </div>

              {/* Completed Earnings Breakdown */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                    Session Earnings Breakdown
                  </h4>
                  <span className="text-xs font-bold text-emerald-700">
                    Total: {formatMWK(todayEarnings)}
                  </span>
                </div>

                {completedTasks.length === 0 ? (
                  <div className="text-center py-6 text-slate-400 text-xs space-y-1">
                    <p>No earnings accumulated yet in this session.</p>
                    <p className="text-[11px]">Accept and complete available tasks to preview how runner earnings accumulate in MWK.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {completedTasks.map((t) => (
                      <div key={t.id} className="py-2.5 flex justify-between items-center">
                        <div>
                          <span className="font-bold text-slate-900 block">{t.title}</span>
                          <span className="text-[11px] text-slate-500">{t.category} • {t.pickup} to {t.destination}</span>
                        </div>
                        <span className="font-extrabold text-emerald-800 font-heading">
                          +{formatMWK(t.earningsMWK)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Production Payout Information Preview */}
              <div className="bg-slate-900 text-white rounded-2xl p-5 border border-slate-800 space-y-3">
                <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
                  <Banknote className="w-4 h-4" />
                  <span>Future Payout Infrastructure Preview</span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  In the future production release, TUMA runners will receive regular automatic weekly disbursements directly to their registered <strong>Airtel Money</strong> or <strong>TNM Mpamba</strong> accounts without hidden platform deductions.
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <span className="text-slate-400 block text-[10px]">Mobile Money Partner</span>
                    <strong className="text-white">Airtel Money / Mpamba</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-800/80 border border-slate-700">
                    <span className="text-slate-400 block text-[10px]">Disbursement Schedule</span>
                    <strong className="text-white">Every Monday 09:00 CAT</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: UPDATES CENTRE (Step 9C) */}
          {activeTab === 'updates' && (
            <UpdatesCentreView
              role="runner"
              updates={runnerUpdates}
              isRunnerOffline={runnerPrefs.workingStatus !== 'available'}
              runnerWorkingStatus={runnerPrefs.workingStatus}
              onNavigateTab={(tab) => {
                if (tab === 'available' || tab === 'my_tasks' || tab === 'earnings') {
                  setActiveTab(tab);
                } else if (tab === 'preferences') {
                  setIsPreferencesModalOpen(true);
                }
              }}
              onSelectTaskRef={(taskRef) => {
                if (activeTask && activeTask.id.toUpperCase() === taskRef.toUpperCase()) {
                  setActiveTab('my_tasks');
                } else {
                  const match = availableTasks.find((t) => t.id.toUpperCase() === taskRef.toUpperCase());
                  if (match) {
                    setSelectedDetailTask(match);
                    setActiveTab('available');
                  }
                }
              }}
            />
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MODAL 1: TASK DETAILS MODAL (When clicking "View task")                   */}
      {/* ========================================================================= */}
      {selectedDetailTask && !showAcceptConfirmModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <span className="text-xs font-bold text-emerald-800 uppercase tracking-wider bg-emerald-100 px-2.5 py-0.5 rounded-md">
                  {selectedDetailTask.category}
                </span>
                <span className="text-xs font-mono text-slate-400 font-semibold">{selectedDetailTask.id}</span>
              </div>
              <button
                onClick={() => setSelectedDetailTask(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full hover:bg-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 space-y-4 overflow-y-auto">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                {selectedDetailTask.title}
              </h4>

              {/* Description */}
              <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Customer Request Description
                </span>
                <p className="text-xs text-slate-700 leading-relaxed">
                  {selectedDetailTask.description}
                </p>
                {selectedDetailTask.customerNote && (
                  <p className="text-[11px] text-amber-900 bg-amber-50 p-2 rounded-lg mt-2 border border-amber-200/60">
                    <strong>Special Note:</strong> {selectedDetailTask.customerNote}
                  </p>
                )}
              </div>

              {/* Pickup & Destination Areas */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-200 text-xs space-y-2">
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-600 shrink-0" />
                    <span className="text-slate-500 font-semibold">Pickup:</span>
                    <strong className="text-slate-900">{selectedDetailTask.pickup}</strong>
                  </div>
                  {selectedDetailTask.pickupLandmark && (
                    <div className="pl-4 text-[11px] text-emerald-800 font-semibold">
                      Landmark: {selectedDetailTask.pickupLandmark}
                    </div>
                  )}
                  {selectedDetailTask.pickupNote && (
                    <div className="pl-4 text-[10px] text-slate-500 italic">
                      Note: {selectedDetailTask.pickupNote}
                    </div>
                  )}
                </div>

                <div className="space-y-0.5 pt-1.5 border-t border-slate-100">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-slate-900 shrink-0" />
                    <span className="text-slate-500 font-semibold">Destination:</span>
                    <strong className="text-slate-900">{selectedDetailTask.destination}</strong>
                  </div>
                  {selectedDetailTask.destinationLandmark && (
                    <div className="pl-4 text-[11px] text-emerald-800 font-semibold">
                      Landmark: {selectedDetailTask.destinationLandmark}
                    </div>
                  )}
                  {selectedDetailTask.destinationNote && (
                    <div className="pl-4 text-[10px] text-slate-500 italic">
                      Note: {selectedDetailTask.destinationNote}
                    </div>
                  )}
                </div>
              </div>

              {/* Distance, Time & Earnings Grid */}
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block text-[10px]">Preferred Time</span>
                  <strong className="text-slate-800">{selectedDetailTask.time}</strong>
                </div>
                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-slate-400 block text-[10px]">Travel Distance</span>
                  <strong className="text-slate-800">{selectedDetailTask.travelDistanceLabel || `${selectedDetailTask.distanceKm} km`}</strong>
                </div>
                <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200">
                  <span className="text-emerald-800 block text-[10px] font-bold">Estimated runner earnings</span>
                  <strong className="text-emerald-950 font-extrabold text-sm">{formatMWK(selectedDetailTask.earningsMWK)}</strong>
                </div>
              </div>

              {/* Operational Validation Pilot Runner Rules Banner */}
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-2">
                <div className="font-bold flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Operational Validation Pilot — Runner Guidelines</span>
                </div>
                <ul className="list-disc pl-4 space-y-1 text-[11px] text-amber-800">
                  <li>No customer funds are handled in this pilot test.</li>
                  <li>Do not purchase items or use personal money.</li>
                  <li>For prepaid grocery pickup, collect only items already paid for by the customer.</li>
                  <li>Operational validation task — no runner payout processed in app.</li>
                </ul>
              </div>

              {/* Item Budget & Payment Preference Info (Step 7A) */}
              {selectedDetailTask.hasItemBudget && selectedDetailTask.itemBudgetMWK ? (
                <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-1.5 font-bold text-emerald-950">
                      <Receipt className="w-4 h-4 text-emerald-700" />
                      <span>Item Budget Spending Limit</span>
                    </div>
                    <span className="font-mono font-extrabold text-sm text-emerald-900">
                      {formatMWK(selectedDetailTask.itemBudgetMWK)}
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-800">
                    Max approved funds to purchase items.
                    {selectedDetailTask.itemBudgetNote && ` (${selectedDetailTask.itemBudgetNote})`}
                  </p>
                </div>
              ) : null}

              {/* Payment Preference Prototype Banner */}
              <div className="p-3 bg-slate-900 text-white rounded-2xl text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">
                    Customer Payment Preference
                  </span>
                  <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
                    Demo — prototype only
                  </span>
                </div>
                <div className="font-semibold text-slate-100 flex items-center space-x-1.5">
                  <Wallet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>
                    Customer selected payment preference:{' '}
                    <strong className="text-emerald-300">
                      {selectedDetailTask.paymentPreference === 'cash_on_completion'
                        ? 'Cash on completion'
                        : selectedDetailTask.paymentPreference === 'payment_link'
                        ? 'Payment link'
                        : 'Mobile Money (Airtel / TNM)'}
                    </strong>{' '}
                    (Demo — prototype only)
                  </span>
                </div>
              </div>

              {/* Safety Reminder */}
              <div className="p-3 bg-slate-100 rounded-xl text-xs text-slate-700 flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-medium">
                  Safety reminder: Only accept tasks you can complete safely and on time.
                </span>
              </div>

              {/* Prototype Notice */}
              <div className="p-2.5 bg-amber-50 rounded-xl text-[11px] text-amber-800 border border-amber-200/80 flex items-center space-x-2">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>This is a prototype task. No real customer has submitted this request.</span>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-6 py-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50">
              <button
                type="button"
                onClick={() => setSelectedDetailTask(null)}
                className="px-4 py-2.5 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer flex items-center space-x-1 order-2 sm:order-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to tasks</span>
              </button>

              <div className="flex items-center space-x-2 order-1 sm:order-2">
                {runnerPrefs.workingStatus !== 'available' ? (
                  <button
                    type="button"
                    onClick={() => {
                      handleQuickStatusToggle('available');
                      setShowAcceptConfirmModal(true);
                    }}
                    className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer flex items-center justify-center space-x-1.5"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>Go Available & Accept Task</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAcceptConfirmModal(true)}
                    className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer flex items-center justify-center space-x-1.5"
                  >
                    <span>Accept task</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2: CONFIRM TASK ACCEPTANCE DIALOGUE                                 */}
      {/* ========================================================================= */}
      {showAcceptConfirmModal && selectedDetailTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <Bike className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                Confirm Task Acceptance
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                You are about to accept <strong>"{selectedDetailTask.title}"</strong> ({selectedDetailTask.pickup} → {selectedDetailTask.destination}) for an estimated earning of <strong className="text-emerald-700">{formatMWK(selectedDetailTask.earningsMWK)}</strong>.
              </p>
            </div>

            {claimError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-[11px] text-rose-800 flex items-start space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{claimError}</span>
              </div>
            )}

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-500 leading-normal">
              {isProductionRunner ? (
                <span>You are claiming a live customer errand from Firestore. Once claimed, you are assigned as the runner in real time.</span>
              ) : (
                <span>Please note that accepting tasks in this demo is simulated for prototype preview. No real customer has submitted this request.</span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                disabled={isClaiming}
                onClick={() => setShowAcceptConfirmModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={isClaiming}
                onClick={handleConfirmAcceptTask}
                className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-50 flex items-center justify-center space-x-2"
              >
                {isClaiming ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Claiming Errand...</span>
                  </>
                ) : (
                  <span>Confirm & Accept</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: RUNNER READY FOR HANDOVER TRIGGER DIALOGUE                       */}
      {/* ========================================================================= */}
      {showReadyForHandoverModal && activeTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                Ready for Handover
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Have you arrived with the customer for errand <strong>{activeTask.id}</strong> in <strong>{activeTask.destination}</strong>?
              </p>
            </div>

            {/* Safety Warning */}
            <div className="bg-amber-50 p-3.5 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="flex items-center space-x-1.5 font-bold text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>Safety Notice</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Only use this when you are with the customer and the errand is ready for review.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowReadyForHandoverModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Go Back
              </button>

              <button
                type="button"
                onClick={handleConfirmReadyForHandover}
                className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
              >
                Confirm Ready
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: RUNNER REPORT AN ISSUE DIALOGUE                                  */}
      {/* ========================================================================= */}
      {showReportIssueModal && activeTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-5 shadow-2xl border border-slate-200 text-slate-900 overflow-hidden">
            
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-base font-bold text-slate-900 font-heading">
                    Report an Issue
                  </h4>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Task: {activeTask.id}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setShowReportIssueModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Issue Selection List */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Select the issue you are experiencing:
              </label>

              <div className="space-y-1.5">
                {[
                  'I cannot find the pickup location',
                  'Customer details are unclear',
                  'I have a transport problem',
                  'I cannot complete this task safely',
                  'Other',
                ].map((reason) => {
                  const isSelected = selectedIssueReason === reason;
                  const isSafety = reason.includes('safely');

                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setSelectedIssueReason(reason)}
                      className={`w-full text-left p-3 rounded-2xl border text-xs transition-all flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? isSafety
                            ? 'bg-red-50 border-red-500 text-red-950 font-bold ring-2 ring-red-200'
                            : 'bg-amber-50 border-amber-500 text-amber-950 font-bold ring-2 ring-amber-200'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300'
                      }`}
                    >
                      <span className="flex items-center space-x-2">
                        {isSafety ? (
                          <ShieldAlert className={`w-3.5 h-3.5 ${isSelected ? 'text-red-600' : 'text-slate-400'}`} />
                        ) : (
                          <AlertCircle className={`w-3.5 h-3.5 ${isSelected ? 'text-amber-600' : 'text-slate-400'}`} />
                        )}
                        <span>{reason}</span>
                      </span>

                      <div className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                        isSelected
                          ? isSafety
                            ? 'border-red-600 bg-red-600 text-white'
                            : 'border-amber-600 bg-amber-600 text-white'
                          : 'border-slate-300 bg-white'
                      }`}>
                        {isSelected && <Check className="w-2 h-2 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional Details */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Optional details for TUMA dispatch:
              </label>
              <textarea
                rows={2}
                value={issueDetailsText}
                onChange={(e) => setIssueDetailsText(e.target.value)}
                placeholder="Provide location landmark details, merchant delays, or specific help needed..."
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {/* Safety Requirement Statement */}
            <div className="p-3.5 bg-slate-100 rounded-2xl border border-slate-200 text-xs text-slate-600 flex items-start space-x-2">
              <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
              <p className="text-[11px] leading-relaxed text-slate-600">
                <strong>Safety Notice:</strong> For urgent safety concerns, use appropriate local emergency and support channels. TUMA prototype support is not an emergency service.
              </p>
            </div>

            {/* Actions */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowReportIssueModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleSubmitReportedIssue}
                className="py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                Submit Issue (Demo)
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: STEP 12A REPORT BUDGET DISCREPANCY TO OPERATIONS DIALOGUE       */}
      {/* ========================================================================= */}
      {showBudgetIssueModal && activeTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                Report Budget Difference
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                If the actual merchant item price exceeded the customer’s approved limit of{' '}
                <strong>{formatMWK(activeTask.itemBudgetMWK || 0)}</strong>, report the discrepancy for Operations assistance.
              </p>
            </div>

            {/* Task summary box */}
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs space-y-1.5">
              <div className="flex justify-between text-slate-700 text-[11px]">
                <span>Customer Approved Budget:</span>
                <span className="font-mono font-bold text-slate-900">{formatMWK(activeTask.itemBudgetMWK || 0)}</span>
              </div>
              <div className="flex justify-between text-slate-700 text-[11px]">
                <span>Actual Spend to Report:</span>
                <span className="font-mono font-bold text-red-700">
                  {formatMWK(parseFloat(itemSpendAmount) || ((activeTask.itemBudgetMWK || 10000) + 2500))}
                </span>
              </div>
            </div>

            {/* Details input */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Explanation for Operations and Customer:
              </label>
              <textarea
                rows={3}
                value={budgetIssueCustomNote}
                onChange={(e) => setBudgetIssueCustomNote(e.target.value)}
                placeholder="Explain the price difference (e.g. market vendor increased produce price, store only had larger package size)..."
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
              <strong>Process Notice:</strong> Submitting this ticket pauses the handover workflow and alerts Lilongwe/Blantyre Operations to review the item budget with the customer.
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowBudgetIssueModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReportBudgetIssue}
                className="py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                Submit to Operations
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 12C: RUNNER TASK CLARIFICATION MODAL                                  */}
      {/* ========================================================================= */}
      {activeTask && (
        <RunnerClarificationModal
          isOpen={showClarificationModal}
          onClose={() => setShowClarificationModal(false)}
          taskId={activeTask.id}
          taskTitle={activeTask.title}
          existingClarification={activeTask.clarification}
          onSuccess={(newClarification) => {
            setActiveTask((prev) =>
              prev
                ? {
                    ...prev,
                    clarification: newClarification,
                    clarificationStatus: 'pending',
                  }
                : null
            );
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* STEP 8B: RUNNER AVAILABILITY & PREFERENCES MODAL                           */}
      {/* ========================================================================= */}
      <RunnerPreferencesModal
        isOpen={isPreferencesModalOpen}
        onClose={() => setIsPreferencesModalOpen(false)}
      />

      {/* TUMA PROMOTE PAID PROFILE PROMOTION MODAL */}
      <RunnerPromoteModal
        isOpen={isPromoteModalOpen}
        onClose={() => setIsPromoteModalOpen(false)}
        runnerName={profile?.fullName || 'TUMA Runner'}
        runnerEmail={user?.email || 'runner@tumamw.com'}
        runnerPhone={profile?.phoneNumber || '+265991234567'}
      />

      {/* RUNNER RATING APPEAL MODAL */}
      <RunnerRatingAppealModal
        isOpen={Boolean(ratingAppealTask)}
        onClose={() => setRatingAppealTask(null)}
        runnerId={user?.uid || 'runner-123'}
        runnerName={profile?.fullName || 'TUMA Runner'}
        taskId={ratingAppealTask?.id || ''}
        taskReferenceCode={ratingAppealTask?.id}
        customerRating={5}
        customerFeedback="Rating appeal submitted for review."
      />

    </div>
  );
}
