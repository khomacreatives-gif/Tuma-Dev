import React, { useState, useEffect } from 'react';
import { 
  X, 
  ShieldCheck, 
  ShieldAlert,
  Users, 
  Bike, 
  FileText, 
  Banknote, 
  AlertTriangle, 
  Clock, 
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Search,
  Filter,
  Check,
  ChevronRight,
  ChevronDown,
  PhoneCall,
  UserCheck,
  RotateCcw,
  Sparkles,
  MapPin,
  HelpCircle,
  MessageSquare,
  Building,
  Flag,
  Activity,
  Layers,
  Info,
  Wallet,
  Receipt,
  SlidersHorizontal,
  Zap,
  Coffee,
  Moon,
  Compass,
  CheckSquare,
  Square,
  Radio,
  Bell,
  TrendingUp,
  BarChart3,
  Coins,
  FileCheck2,
  RefreshCw,
  KeyRound,
  Briefcase
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  isActiveOpsAdminProfile,
  resolveAuthorizedOpsActor,
} from '../../lib/opsAuthorization';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { TaskApiService } from '../../services/taskApi.service';
import { RunnerApplicationReviewAction, VerificationService } from '../../services/verification.service';
import { toOpsActiveTask, toOpsCustomerRequest } from '../../services/taskAdapters';
import { 
  TumaTask, 
  OperationsCancellationCategory, 
  OperationsReassignmentCategory,
  HandoverOverrideAction,
  HandoverVerificationMethod,
  TaskHandoverOverrideAuditEntry,
  TaskHandoverOverrideParams,
  ClarificationChannel,
  TaskClarificationAuditEntry,
  ClarificationAuditDocument,
} from '../../types/task';
import { formatMWK } from '../../lib/utils';
import { 
  OpsCustomerRequest, 
  OpsCustomerRequestStatus, 
  OpsRunnerApplication, 
  OpsRunnerApplicationStatus, 
  OpsActiveTask, 
  OpsActiveTaskStatus, 
  OpsSupportItem, 
  OpsSupportStatus, 
  OpsSupportPriority, 
  OpsActivityEvent,
  RunnerPreferences,
  PilotLaunchSettings,
  PilotStatus,
  PilotCapacitySetting,
  PilotServiceHourSlot,
  MalawiCity,
  ApprovedPilotCity,
  TaskCategory,
  DemoUpdate,
  UserProfile,
} from '../../types';
import { SupportRegistry } from '../../data/demoSupportRegistry';
import { TrackingRegistry } from '../../data/demoTrackingTasks';
import { RunnerPreferencesRegistry } from '../../data/demoRunnerPreferences';
import { UpdatesRegistry } from '../../data/demoUpdatesRegistry';
import { UpdatesCentreView } from '../updates/UpdatesCentreView';
import { PilotInsightsView } from './pilotInsights/PilotInsightsView';
import { PricingRulesView } from './pricingRules/PricingRulesView';
import {
  APPROVED_PILOT_CITIES,
  PilotRegistry,
  PILOT_CITY_AREAS,
  PILOT_TASK_CATEGORIES,
  PILOT_SERVICE_HOURS_CONFIG,
  mapTaskCategoryToPilotName,
} from '../../data/demoPilotRegistry';
import { PilotConfigService } from '../../services/pilotConfig.service';
import { ONLINE_SERVICE_CATEGORIES } from '../../services/onlineService.service';

interface AdminPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Tab shown when the modal mounts (defaults to 'overview'). */
  initialTab?: 'overview' | 'applications';
}


// -------------------------------------------------------------
// INITIAL DEMO DATA
// -------------------------------------------------------------

const INITIAL_REQUESTS: OpsCustomerRequest[] = [
  {
    id: 'TUMA-DEMO-1042',
    category: 'Shopping & Groceries',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickupArea: 'Area 3 Market',
    pickupLandmark: 'Near Area 3 Market main entrance',
    pickupNote: 'Vendor stall #14, Ask for Amai Kondwani',
    destinationArea: 'Area 47 Sector 3',
    destinationLandmark: 'Next to the blue pharmacy',
    destinationNote: 'Behind the red gate',
    urgency: 'Standard',
    estimatedFareMWK: 6000,
    status: 'New',
    submittedTime: '10 mins ago',
    description: 'Purchase fresh market vegetables (tomatoes, onions, greens) and Irish potatoes from Area 3 market vendors.',
    fareBreakdown: { baseFare: 3000, distanceCharge: 2500, serviceFee: 500, total: 6000 },
    transparentFareBreakdown: {
      baseServiceFee: 3000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 6000,
      runnerEstimatedEarningsMWK: 4800,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'medium_trip',
    },
    hasItemBudget: true,
    itemBudgetMWK: 15000,
    itemBudgetNote: 'Fresh market produce',
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '10:15 AM', status: 'New', note: 'Customer submitted errand request via web.' }
    ]
  },
  {
    id: 'TUMA-DEMO-1043',
    category: 'Pickups & Deliveries',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickupArea: 'City Centre Office Complex',
    pickupLandmark: 'Opposite Gateway Mall',
    pickupNote: 'First floor reception desk',
    destinationArea: 'Area 18 Residential',
    destinationLandmark: 'Near Area 18 filling station',
    destinationNote: 'Security gate #2, announce delivery',
    urgency: 'Express',
    estimatedFareMWK: 6000,
    status: 'Awaiting runner',
    submittedTime: '24 mins ago',
    description: 'Collect sealed contract documentation envelope from corporate reception and deliver to Area 18.',
    fareBreakdown: { baseFare: 2500, distanceCharge: 1500, serviceFee: 2000, total: 6000 },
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
    hasItemBudget: false,
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '10:01 AM', status: 'New', note: 'Request created.' },
      { time: '10:05 AM', status: 'Awaiting runner', note: 'Broadcasted to nearby verified runners in City Centre.' }
    ]
  },
  {
    id: 'TUMA-DEMO-1044',
    category: 'Documents & Office',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'same_area',
    travelDistanceLabel: 'Same area / nearby (up to 2 km)',
    pickupArea: 'Capital Hill Ministry HQ',
    destinationArea: 'Area 12 Legal Chambers',
    urgency: 'Scheduled',
    estimatedFareMWK: 4500,
    status: 'Assigned',
    assignedRunnerName: 'Kondwani P. (Lilongwe Runner #08)',
    submittedTime: '45 mins ago',
    description: 'Pick up signed official clearance copies from administrative office at Capital Hill.',
    fareBreakdown: { baseFare: 2500, distanceCharge: 1000, serviceFee: 1000, total: 4500 },
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1000,
      urgencyFee: 0,
      complexityAdjustmentFee: 1000,
      serviceFeeTotal: 4500,
      runnerEstimatedEarningsMWK: 3600,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'same_area',
    },
    hasItemBudget: false,
    paymentPreference: 'cash_on_completion',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '09:40 AM', status: 'New', note: 'Request submitted for scheduled collection.' },
      { time: '09:50 AM', status: 'Assigned', note: 'Assigned to verified runner Kondwani P.' }
    ]
  },
  {
    id: 'TUMA-DEMO-1045',
    category: 'Pharmacy & Health',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickupArea: 'Old Town Retail Pharmacy',
    destinationArea: 'Area 10',
    urgency: 'Standard',
    estimatedFareMWK: 5500,
    status: 'In progress',
    assignedRunnerName: 'Alinafe M. (Lilongwe Runner #14)',
    submittedTime: '1 hr ago',
    description: 'Collect pre-paid wellness medicines and prescription items with reference #RX-8842.',
    fareBreakdown: { baseFare: 2500, distanceCharge: 2500, serviceFee: 500, total: 5500 },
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
    hasItemBudget: true,
    itemBudgetMWK: 25000,
    itemBudgetNote: 'Monthly prescription #RX-8842',
    paymentPreference: 'mobile_money',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '09:20 AM', status: 'New', note: 'Customer placed health errand.' },
      { time: '09:30 AM', status: 'Assigned', note: 'Runner Alinafe M. accepted task.' },
      { time: '09:55 AM', status: 'In progress', note: 'Items picked up from Old Town pharmacy counter.' }
    ]
  },
  {
    id: 'TUMA-DEMO-1046',
    category: 'Food & Takeaway',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'medium_trip',
    travelDistanceLabel: 'Medium trip (6 to 10 km)',
    pickupArea: 'Gateway Mall Eatery',
    destinationArea: 'Area 43',
    urgency: 'Express',
    estimatedFareMWK: 5000,
    status: 'Completed',
    assignedRunnerName: 'Yamikani C. (Lilongwe Runner #21)',
    submittedTime: '2 hrs ago',
    description: 'Pick up prepaid family takeaway meal and deliver with thermal packaging.',
    fareBreakdown: { baseFare: 2500, distanceCharge: 2500, serviceFee: 0, total: 5000 },
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 5000,
      runnerEstimatedEarningsMWK: 4000,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'medium_trip',
    },
    hasItemBudget: true,
    itemBudgetMWK: 18000,
    itemBudgetNote: 'Pre-ordered meal package',
    paymentPreference: 'payment_link',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '08:15 AM', status: 'New', note: 'Request initiated.' },
      { time: '08:25 AM', status: 'Assigned', note: 'Runner dispatched.' },
      { time: '08:50 AM', status: 'In progress', note: 'Order collected.' },
      { time: '09:20 AM', status: 'Completed', note: 'Handed over with 4-digit PIN verification.' }
    ]
  },
  {
    id: 'TUMA-DEMO-1047',
    category: 'Hardware & Supplies',
    cityHub: 'Lilongwe',
    travelDistanceRange: 'short_trip',
    travelDistanceLabel: 'Short trip (3 to 5 km)',
    pickupArea: 'Kanengo Industrial Zone',
    destinationArea: 'Area 25 Sector B',
    urgency: 'Standard',
    estimatedFareMWK: 4500,
    status: 'Cancelled',
    submittedTime: '3 hrs ago',
    description: 'Hardware fittings pickup. Customer cancelled before runner dispatch.',
    fareBreakdown: { baseFare: 2500, distanceCharge: 1500, serviceFee: 500, total: 4500 },
    transparentFareBreakdown: {
      baseServiceFee: 2500,
      travelDistanceFee: 1500,
      urgencyFee: 0,
      complexityAdjustmentFee: 500,
      serviceFeeTotal: 4500,
      runnerEstimatedEarningsMWK: 3600,
      currency: 'MWK',
      isEstimate: true,
      city: 'Lilongwe',
      travelDistance: 'short_trip',
    },
    hasItemBudget: false,
    paymentPreference: 'cash_on_completion',
    paymentStatus: 'Demo — not collected',
    statusHistory: [
      { time: '07:30 AM', status: 'New', note: 'Request submitted.' },
      { time: '07:45 AM', status: 'Cancelled', note: 'Customer cancelled: Hardware store was closed.' }
    ]
  }
];

const INITIAL_RUNNER_APPLICATIONS: OpsRunnerApplication[] = [
  {
    id: 'APP-LL-1092',
    applicantName: 'Kondwani Phiri',
    cityHub: 'Lilongwe (Area 25)',
    transportMethod: 'Motorbike (125cc)',
    preferredTaskTypes: ['Shopping & Groceries', 'Pickups & Deliveries', 'Documents'],
    submittedDate: 'Today, 08:30 AM',
    status: 'Pending review',
    experienceSummary: '3 years courier experience with local logistics firm in Lilongwe; clean safety track record.',
    availability: 'Full-time (Mon-Sat, 07:00 - 18:00)',
    idType: 'Malawi National ID',
    languages: 'Chichewa & English',
    contactArea: 'Lilongwe North'
  },
  {
    id: 'APP-BT-1093',
    applicantName: 'Alinafe Mkandawire',
    cityHub: 'Blantyre (Namiwawa)',
    transportMethod: 'Bicycle & Walking',
    preferredTaskTypes: ['Documents & Office', 'Pharmacy & Health'],
    submittedDate: 'Today, 07:15 AM',
    status: 'Pending review',
    experienceSummary: 'University student looking for flexible errand hours; highly familiar with Blantyre CBD and Limbe.',
    availability: 'Afternoons & Weekends',
    idType: 'Passport',
    languages: 'English & Chichewa',
    contactArea: 'Blantyre Central'
  },
  {
    id: 'APP-ZA-1094',
    applicantName: 'Yamikani Chiumia',
    cityHub: 'Zomba (Chinamwali)',
    transportMethod: 'Motorbike',
    preferredTaskTypes: ['Shopping & Groceries', 'Food Takeaway', 'Deliveries'],
    submittedDate: 'Yesterday, 16:40',
    status: 'Needs follow-up',
    experienceSummary: 'Familiar with Zomba plateau, university campus, and commercial district routes.',
    availability: 'Flexible (All Week)',
    idType: 'Malawi National ID',
    languages: 'Chichewa & English',
    contactArea: 'Zomba Municipality'
  },
  {
    id: 'APP-MZ-1095',
    applicantName: 'Tadala Banda',
    cityHub: 'Mzuzu (Katoto)',
    transportMethod: 'Bicycle',
    preferredTaskTypes: ['Shopping & Groceries', 'Pickups & Deliveries'],
    submittedDate: 'Yesterday, 14:10',
    status: 'Pending review',
    experienceSummary: 'Experienced with market shopping in Mzuzu Main Market; prompt and respectful communication.',
    availability: 'Weekdays',
    idType: 'Malawi National ID',
    languages: 'Chichewa, Tumbuka & English',
    contactArea: 'Mzuzu Central'
  }
];

const INITIAL_ACTIVE_TASKS: OpsActiveTask[] = [
  {
    id: 'TSK-ACT-881',
    category: 'Shopping & Groceries',
    routeAreas: 'Area 3 Market → Area 47 Sector 3',
    pickupArea: 'Area 3 Market',
    pickupLandmark: 'Near Area 3 Market main entrance',
    pickupNote: 'Vendor stall #14, Ask for Amai Kondwani',
    destinationArea: 'Area 47 Sector 3',
    destinationLandmark: 'Next to the blue pharmacy',
    destinationNote: 'Behind the red gate',
    assignedRunner: 'Blessings K. (Runner #04)',
    estimatedRunnerEarningsMWK: 2500,
    status: 'In progress',
    lastUpdateTime: '5 mins ago',
    timeline: [
      { time: '10:00 AM', label: 'Task Assigned', done: true },
      { time: '10:12 AM', label: 'Runner arrived at Area 3 Market', done: true },
      { time: '10:25 AM', label: 'Purchasing groceries at vegetable stall', done: true },
      { time: 'Est 10:45 AM', label: 'Handover & 4-digit PIN at Area 47', done: false },
    ]
  },
  {
    id: 'TSK-ACT-882',
    category: 'Pickups & Deliveries',
    routeAreas: 'City Centre Office → Area 18',
    pickupArea: 'City Centre',
    pickupLandmark: 'Opposite Gateway Mall',
    pickupNote: 'First floor corporate reception',
    destinationArea: 'Area 18',
    destinationLandmark: 'Near Area 18 filling station',
    destinationNote: 'Gate #2, announce delivery',
    assignedRunner: 'Chikondi M. (Runner #12)',
    estimatedRunnerEarningsMWK: 1800,
    status: 'Runner heading to pickup',
    lastUpdateTime: '8 mins ago',
    timeline: [
      { time: '10:10 AM', label: 'Task Assigned', done: true },
      { time: '10:18 AM', label: 'Runner heading to City Centre pickup', done: true },
      { time: 'Est 10:30 AM', label: 'Document collection', done: false },
      { time: 'Est 10:55 AM', label: 'Delivery to Area 18 residence', done: false },
    ]
  },
  {
    id: 'TSK-ACT-883',
    category: 'Pharmacy & Health',
    routeAreas: 'Old Town Pharmacy → Area 10',
    pickupArea: 'Old Town Pharmacy',
    pickupLandmark: 'Next to the blue pharmacy sign in Old Town',
    pickupNote: 'Dispensary counter 1',
    destinationArea: 'Area 10',
    destinationLandmark: 'Near Area 10 roundabout',
    destinationNote: 'House #44B, ring outer buzzer',
    assignedRunner: 'Limbani Z. (Runner #19)',
    estimatedRunnerEarningsMWK: 2800,
    status: 'Needs attention',
    lastUpdateTime: '3 mins ago',
    flaggedForSupport: true,
    supportNote: 'Runner reported pharmacist is awaiting prescription restock verification.',
    timeline: [
      { time: '09:45 AM', label: 'Task Assigned', done: true },
      { time: '10:05 AM', label: 'Runner arrived at Pharmacy', done: true },
      { time: '10:15 AM', label: 'Flagged: Prescription verification check', done: true },
      { time: 'Est 10:40 AM', label: 'Completion & Handover', done: false },
    ]
  },
  {
    id: 'TSK-ACT-884',
    category: 'Shopping & Groceries',
    routeAreas: 'Limbe Market → Namiwawa',
    pickupArea: 'Limbe Market',
    pickupLandmark: 'Near Limbe Market bus depot',
    pickupNote: 'Wholesale produce section',
    destinationArea: 'Namiwawa',
    destinationLandmark: 'Opposite Gateway filling station',
    destinationNote: 'Private residence, announce runner at gate',
    assignedRunner: 'Tamika C. (Runner #07)',
    estimatedRunnerEarningsMWK: 3200,
    status: 'Clarification requested',
    lastUpdateTime: '2 mins ago',
    clarificationStatus: 'pending',
    clarification: {
      id: 'CLR-DEMO-884',
      taskId: 'TSK-ACT-884',
      category: 'item_alternative',
      categoryLabel: 'Which item alternative is acceptable?',
      runnerNote: 'Store is out of 2kg white flour. 1kg bags or whole wheat available. Confirm preference.',
      requestedAt: '10:35 AM',
      status: 'pending',
    },
    timeline: [
      { time: '10:15 AM', label: 'Task Assigned to Tamika C.', done: true },
      { time: '10:28 AM', label: 'Arrived at Limbe Market produce section', done: true },
      { time: '10:35 AM', label: 'Clarification requested: Item alternative', done: true },
      { time: 'Pending', label: 'Customer response confirmation', done: false },
      { time: 'Est 11:15 AM', label: 'Handover at Namiwawa', done: false },
    ]
  }
];

const INITIAL_SUPPORT_ITEMS: OpsSupportItem[] = [
  {
    id: 'SUP-MW-401',
    title: 'Customer cannot reach runner via phone',
    category: 'Communication',
    description: 'Customer in Area 47 reported calling runner phone twice with no answer. Runner was riding to destination.',
    priority: 'Medium',
    status: 'In review',
    relatedTaskRef: 'TSK-ACT-881',
    reportedAt: '12 mins ago',
    resolutionNote: 'Dispatcher verified runner was in transit. In-app automated alert pinged runner.'
  },
  {
    id: 'SUP-MW-402',
    title: 'Runner reports location landmark difficulty',
    category: 'Navigation',
    description: 'Runner in Area 18 requested gate description update for unnumbered residential compound.',
    priority: 'Low',
    status: 'Open',
    relatedTaskRef: 'TSK-ACT-882',
    reportedAt: '18 mins ago',
  },
  {
    id: 'SUP-MW-403',
    title: 'Prescription item stock delay at counter',
    category: 'Merchant & Task Details',
    description: 'Old Town pharmacy counter is preparing final syrup packaging. Runner requested 10-minute wait approval.',
    priority: 'High',
    status: 'In review',
    relatedTaskRef: 'TSK-ACT-883',
    reportedAt: '25 mins ago',
    resolutionNote: 'Customer informed and accepted slight schedule buffer.'
  },
  {
    id: 'SUP-MW-404',
    title: 'Customer requested task cancellation before dispatch',
    category: 'Cancellation',
    description: 'Customer in Kanengo cancelled due to store closure. Fare was released before runner departure.',
    priority: 'Low',
    status: 'Resolved',
    relatedTaskRef: 'TUMA-DEMO-1047',
    reportedAt: '2 hrs ago',
    resolutionNote: 'Request marked cancelled. No cancellation fee assessed.'
  }
];

const INITIAL_ACTIVITY_FEED: OpsActivityEvent[] = [
  { id: 'ACT-1', time: '5 mins ago', text: 'New grocery request received — Area 47', type: 'request' },
  { id: 'ACT-2', time: '14 mins ago', text: 'Runner application submitted — Lilongwe (Kondwani P.)', type: 'application' },
  { id: 'ACT-3', time: '28 mins ago', text: 'Delivery task completed — City Centre (Handover verified)', type: 'task' },
  { id: 'ACT-4', time: '42 mins ago', text: 'Support ticket updated — Area 18 Landmark note', type: 'support' },
  { id: 'ACT-5', time: '1 hr ago', text: 'Pharmacy prescription task dispatched — Old Town', type: 'task' }
];

const FICTIONAL_APPROVED_RUNNERS = [
  { id: 'RUN-001', name: 'Kondwani Phiri', hub: 'Lilongwe (Area 25)', vehicle: 'Motorbike', rating: '4.9 ★', tasksDone: 48 },
  { id: 'RUN-002', name: 'Blessings Kanyenda', hub: 'Lilongwe (Area 3)', vehicle: 'Motorbike', rating: '4.9 ★', tasksDone: 62 },
  { id: 'RUN-003', name: 'Alinafe Mkandawire', hub: 'Lilongwe (City Centre)', vehicle: 'Bicycle', rating: '4.8 ★', tasksDone: 31 },
  { id: 'RUN-004', name: 'Limbani Zgambo', hub: 'Lilongwe (Old Town)', vehicle: 'Motorbike', rating: '5.0 ★', tasksDone: 54 },
];

export function AdminPortalModal({ isOpen, onClose, initialTab }: AdminPortalModalProps) {
  // Navigation tab
  const [activeTab, setActiveTab] = useState<'overview' | 'requests' | 'applications' | 'active_tasks' | 'support' | 'pilot' | 'updates' | 'insights' | 'pricing_rules' | 'online_services'>(initialTab ?? 'overview');

  // Step 11B: Helper to merge static customer requests with live tasks from TrackingRegistry
  const getMergedCustomerRequests = (): OpsCustomerRequest[] => {
    const trackingTasks = TrackingRegistry.getStoredTasks();
    const baseRequests = [...INITIAL_REQUESTS];

    const liveRequests: OpsCustomerRequest[] = trackingTasks.map((t) => {
      let opsStatus: OpsCustomerRequestStatus = 'New';
      if (t.status === 'completed') opsStatus = 'Completed';
      else if (t.status === 'ready_for_handover') opsStatus = 'Ready for handover';
      else if (t.status === 'in_progress') opsStatus = 'In progress';
      else if (t.status === 'heading_to_pickup' || t.status === 'runner_assigned') opsStatus = 'Assigned';
      else if (t.status === 'request_received') opsStatus = 'New';

      return {
        id: t.id,
        category: t.category,
        cityHub: t.cityHub || 'Lilongwe',
        travelDistanceRange: t.travelDistanceRange,
        travelDistanceLabel: t.travelDistanceLabel,
        pickupArea: t.pickupArea,
        pickupLandmark: t.pickupLandmark,
        pickupNote: t.pickupNote,
        destinationArea: t.destinationArea,
        destinationLandmark: t.destinationLandmark,
        destinationNote: t.destinationNote,
        urgency: 'Standard',
        estimatedFareMWK: t.estimatedFareMWK,
        status: opsStatus,
        submittedTime: t.submittedAt || 'Just now',
        description: t.description || t.title,
        assignedRunnerName: t.runner ? `${t.runner.firstName} (${t.runner.transportType})` : undefined,
        hasItemBudget: t.hasItemBudget,
        itemBudgetMWK: t.itemBudgetMWK,
        itemBudgetNote: t.itemBudgetNote,
        paymentPreference: t.paymentPreference,
        paymentStatus: t.paymentStatus,
        fareBreakdown: {
          baseFare: t.transparentFareBreakdown?.baseServiceFee ?? 2500,
          distanceCharge: t.transparentFareBreakdown?.travelDistanceFee ?? 1500,
          serviceFee: t.transparentFareBreakdown?.complexityAdjustmentFee ?? 500,
          total: t.estimatedFareMWK,
        },
        transparentFareBreakdown: t.transparentFareBreakdown,
        statusHistory: t.timeline.map((item) => ({
          time: item.time,
          status: item.label,
          note: item.description,
        })),
      };
    });

    const map = new Map<string, OpsCustomerRequest>();
    baseRequests.forEach((r) => map.set(r.id.toUpperCase(), r));
    liveRequests.forEach((r) => map.set(r.id.toUpperCase(), r));

    return Array.from(map.values());
  };

  // State collections
  const [customerRequests, setCustomerRequests] = useState<OpsCustomerRequest[]>(() => getMergedCustomerRequests());
  const [runnerApplications, setRunnerApplications] = useState<OpsRunnerApplication[]>([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState<string | null>(null);
  const [applicationsNextCursor, setApplicationsNextCursor] = useState<string | null>(null);
  const [applicationsLoadingMore, setApplicationsLoadingMore] = useState(false);
  const [applicationsLoadMoreError, setApplicationsLoadMoreError] = useState<string | null>(null);
  const applicationsLoadingMoreRef = React.useRef(false);
  const applicationsGenerationRef = React.useRef(0);
  const [applicationActionError, setApplicationActionError] = useState<string | null>(null);
  const [isUpdatingApplication, setIsUpdatingApplication] = useState(false);

  // Step 11B: Helper to merge static active tasks with live tasks from TrackingRegistry
  const getMergedOpsActiveTasks = (): OpsActiveTask[] => {
    const trackingTasks = TrackingRegistry.getStoredTasks();
    const baseTasks = [...INITIAL_ACTIVE_TASKS];

    const liveTasks: OpsActiveTask[] = trackingTasks.map((t) => {
      const isFailed = (t.failedPinAttempts || 0) >= 3 || t.handoverStatus === 'needs_ops_review';
      const isReady = t.status === 'ready_for_handover' || t.handoverStatus === 'awaiting_customer_review';
      const isCompleted = t.status === 'completed' || t.handoverStatus === 'handover_confirmed';

      let opsStatus: OpsActiveTaskStatus = 'In progress';
      if (isCompleted) opsStatus = 'Completed';
      else if (isFailed) opsStatus = 'Needs attention';
      else if (t.clarificationStatus === 'pending' || (t.clarificationStatus as any) === 'awaiting_customer_response') opsStatus = 'Clarification requested';
      else if (isReady) opsStatus = 'Ready for handover';
      else if (t.status === 'heading_to_pickup') opsStatus = 'Runner heading to pickup';
      else if (t.status === 'runner_assigned') opsStatus = 'Assigned';

      return {
        id: t.id,
        category: t.category,
        routeAreas: `${t.pickupArea} → ${t.destinationArea}`,
        pickupArea: t.pickupArea,
        pickupLandmark: t.pickupLandmark,
        pickupNote: t.pickupNote,
        destinationArea: t.destinationArea,
        destinationLandmark: t.destinationLandmark,
        destinationNote: t.destinationNote,
        assignedRunner: t.runner ? `${t.runner.firstName} (${t.runner.transportType})` : 'Blessings K. (Bicycle)',
        estimatedRunnerEarningsMWK: Math.round(t.estimatedFareMWK * 0.8),
        status: opsStatus,
        lastUpdateTime: 'Just now',
        flaggedForSupport: isFailed,
        supportNote: isFailed ? 'Handover paused: 3 failed PIN attempts. Safety review required.' : undefined,
        handoverStatus: t.handoverStatus,
        failedPinAttempts: t.failedPinAttempts,
        handoverEvents: t.handoverEvents,
        clarification: t.clarification,
        clarificationStatus: t.clarificationStatus,
        timeline: t.timeline.map((item) => ({
          time: item.time,
          label: item.label,
          done: item.completed,
        })),
      };
    });

    const map = new Map<string, OpsActiveTask>();
    baseTasks.forEach((t) => map.set(t.id.toUpperCase(), t));
    liveTasks.forEach((t) => map.set(t.id.toUpperCase(), t));

    return Array.from(map.values());
  };

  const [activeTasks, setActiveTasks] = useState<OpsActiveTask[]>(() => getMergedOpsActiveTasks());
  const [supportItems, setSupportItems] = useState<OpsSupportItem[]>(() => {
    return SupportRegistry.getAllSupportItems();
  });
  const [activityFeed, setActivityFeed] = useState<OpsActivityEvent[]>(INITIAL_ACTIVITY_FEED);

  // In-App Updates Centre state (Step 9C)
  const [opsUpdates, setOpsUpdates] = useState<DemoUpdate[]>(() =>
    UpdatesRegistry.getUpdatesByRole('ops')
  );

  React.useEffect(() => {
    const unsubscribe = UpdatesRegistry.subscribe(() => {
      setOpsUpdates(UpdatesRegistry.getUpdatesByRole('ops'));
    });
    return unsubscribe;
  }, []);

  // Step 8B: Runner Availability & Preferences State (Synced from Runner Demo registry)
  const [runnerPreferences, setRunnerPreferences] = useState<RunnerPreferences>(() => {
    return RunnerPreferencesRegistry.getPreferences();
  });

  // Step 9A: Pilot Launch & Availability Management State
  const [pilotSettings, setPilotSettings] = useState<PilotLaunchSettings>(() => {
    return PilotRegistry.getSettings();
  });
  const [pilotStatusMeta, setPilotStatusMeta] = useState(() => {
    return PilotRegistry.getStatusMeta();
  });
  const [pilotDraft, setPilotDraft] = useState<PilotLaunchSettings>(() => {
    return PilotRegistry.getSettings();
  });
  const [inspectedPilotCity, setInspectedPilotCity] = useState<ApprovedPilotCity>('Lilongwe');
  const [isSavingPilot, setIsSavingPilot] = useState<boolean>(false);
  const [pilotSaveSuccess, setPilotSaveSuccess] = useState<string | null>(null);
  const [pilotSaveError, setPilotSaveError] = useState<string | null>(null);

  React.useEffect(() => {
    const syncPrefs = () => {
      setRunnerPreferences(RunnerPreferencesRegistry.getPreferences());
    };
    const syncPilot = () => {
      const current = PilotRegistry.getSettings();
      setPilotSettings(current);
      setPilotStatusMeta(PilotRegistry.getStatusMeta());
    };
    const unsubscribePilotFirestore = PilotConfigService.subscribe((updated) => {
      setPilotSettings(updated);
      setPilotStatusMeta(PilotRegistry.getStatusMeta());
    });
    if (isOpen) {
      void PilotConfigService.fetchCurrent().then((latest) => {
        setPilotSettings(latest);
        setPilotStatusMeta(PilotRegistry.getStatusMeta());
      });
    }
    const syncTrackingTasks = () => {
      setActiveTasks(getMergedOpsActiveTasks());
      setCustomerRequests(getMergedCustomerRequests());
    };
    const syncSupportItems = () => {
      setSupportItems(SupportRegistry.getAllSupportItems());
    };

    window.addEventListener('tuma_runner_preferences_updated', syncPrefs);
    window.addEventListener('tuma_pilot_settings_updated', syncPilot);
    window.addEventListener('tuma_tracking_tasks_updated', syncTrackingTasks);
    window.addEventListener('tuma_support_items_updated', syncSupportItems);
    window.addEventListener('storage', syncPrefs);
    window.addEventListener('storage', syncTrackingTasks);
    window.addEventListener('storage', syncSupportItems);
    return () => {
      unsubscribePilotFirestore();
      window.removeEventListener('tuma_runner_preferences_updated', syncPrefs);
      window.removeEventListener('tuma_pilot_settings_updated', syncPilot);
      window.removeEventListener('tuma_tracking_tasks_updated', syncTrackingTasks);
      window.removeEventListener('tuma_support_items_updated', syncSupportItems);
      window.removeEventListener('storage', syncPrefs);
      window.removeEventListener('storage', syncTrackingTasks);
      window.removeEventListener('storage', syncSupportItems);
    };
  }, [isOpen]);

  // Step 2: Role-Based Authorization for Production Operations (Fail-Closed)
  const { user, profile, isAuthenticated, isPrototypeSession } = useAuth();
  const isOpsRole = isActiveOpsAdminProfile(profile);
  const isFirebaseUser = Boolean(user?.uid && !user.uid.startsWith('demo-') && !isPrototypeSession);
  const opsAuthResult = React.useMemo(
    () =>
      resolveAuthorizedOpsActor({
        user,
        profile,
        isAuthenticated,
        isPrototypeSession,
      }),
    [user, profile, isAuthenticated, isPrototypeSession]
  );
  const authorizedOpsActor = opsAuthResult.ok ? opsAuthResult.actor : null;
  const isAuthorizedOps = Boolean(authorizedOpsActor);
  const isUnauthorizedUser = Boolean(isAuthenticated && isFirebaseUser && !isAuthorizedOps);

  React.useEffect(() => {
    if (!isOpen) return;
    // Invalidate any in-flight "load more" from a previous session/open.
    applicationsGenerationRef.current += 1;
    applicationsLoadingMoreRef.current = false;
    setApplicationsLoadingMore(false);
    setApplicationsLoadMoreError(null);
    setApplicationsNextCursor(null);
    if (!isAuthorizedOps) {
      setRunnerApplications(isPrototypeSession && isOpsRole ? INITIAL_RUNNER_APPLICATIONS : []);
      setApplicationsError(null);
      setApplicationsLoading(false);
      return;
    }

    let active = true;
    setApplicationsLoading(true);
    setApplicationsError(null);
    VerificationService.listRunnerApplicationsPage()
      .then((page) => {
        if (active) {
          setRunnerApplications(page.applications);
          setApplicationsNextCursor(page.nextCursor);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setRunnerApplications([]);
          setApplicationsNextCursor(null);
          setApplicationsError(error instanceof Error
            ? error.message
            : 'Could not load runner applications.');
        }
      })
      .finally(() => {
        if (active) setApplicationsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, isAuthorizedOps, isPrototypeSession, isOpsRole]);

  // Append the next page. The ref guard is set synchronously so a double
  // click (or rapid re-render) cannot fire concurrent page requests; the
  // generation guard discards a response that lands after the list was
  // reset/reloaded, so pages can never arrive out of order or duplicated.
  const handleLoadMoreApplications = React.useCallback(async () => {
    const cursor = applicationsNextCursor;
    if (!isAuthorizedOps || !cursor || applicationsLoadingMoreRef.current || applicationsLoading) {
      return;
    }
    const generation = applicationsGenerationRef.current;
    applicationsLoadingMoreRef.current = true;
    setApplicationsLoadingMore(true);
    setApplicationsLoadMoreError(null);
    try {
      const page = await VerificationService.listRunnerApplicationsPage({ cursor });
      if (applicationsGenerationRef.current !== generation) return;
      setRunnerApplications((previous) => {
        const seen = new Set(previous.map((app) => app.runnerUid || app.id));
        const merged = [...previous];
        for (const application of page.applications) {
          const key = application.runnerUid || application.id;
          if (key) {
            if (seen.has(key)) continue;
            seen.add(key);
          }
          merged.push(application);
        }
        return merged;
      });
      setApplicationsNextCursor(page.nextCursor);
    } catch (error: unknown) {
      if (applicationsGenerationRef.current === generation) {
        setApplicationsLoadMoreError(error instanceof Error
          ? error.message
          : 'Could not load more runner applications.');
      }
    } finally {
      applicationsLoadingMoreRef.current = false;
      setApplicationsLoadingMore(false);
    }
  }, [isAuthorizedOps, applicationsNextCursor, applicationsLoading]);

  // Step 3 & 4: Real-Time Production Firestore Task Stream
  const [productionTasks, setProductionTasks] = useState<TumaTask[]>([]);
  const [opsLoading, setOpsLoading] = useState<boolean>(true);
  const [opsError, setOpsError] = useState<string | null>(null);
  const [selectedProductionTask, setSelectedProductionTask] = useState<TumaTask | null>(null);
  const [cityHubFilter, setCityHubFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [streamRevision, setStreamRevision] = useState<number>(0);

  const handleReconnectOpsStream = React.useCallback(() => {
    setStreamRevision(r => r + 1);
  }, []);

  // Real-time Firestore subscription for authorized operations admins
  React.useEffect(() => {
    if (!isOpen || !isAuthorizedOps) {
      return;
    }

    setOpsLoading(true);
    setOpsError(null);

    const unsubscribe = TaskFirestoreService.subscribeToOperationsTasks(
      (tasks) => {
        setProductionTasks(tasks);
        setOpsLoading(false);
        setOpsError(null);
      },
      (err) => {
        console.error('[AdminPortalModal] Operations stream error:', err);
        setOpsError(err.message || 'Failed to connect to real-time Operations task feed.');
        setOpsLoading(false);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isOpen, isAuthorizedOps, streamRevision]);

  // Keep selectedProductionTask in sync with live Firestore updates
  React.useEffect(() => {
    if (selectedProductionTask) {
      const updated = productionTasks.find(t => t.id === selectedProductionTask.id);
      if (updated) {
        setSelectedProductionTask(updated);
      }
    }
  }, [productionTasks]);

  // Phase 7B: Production Manual Runner Assignment States
  const [productionAssignTask, setProductionAssignTask] = useState<TumaTask | null>(null);
  const [productionRunners, setProductionRunners] = useState<UserProfile[]>([]);
  const [productionRunnersLoading, setProductionRunnersLoading] = useState<boolean>(false);
  const [productionRunnersError, setProductionRunnersError] = useState<string | null>(null);
  const [selectedProductionRunnerUid, setSelectedProductionRunnerUid] = useState<string | null>(null);
  const [assignmentDispatchNote, setAssignmentDispatchNote] = useState<string>('');
  const [isAssigningRunner, setIsAssigningRunner] = useState<boolean>(false);
  const [assignRunnerError, setAssignRunnerError] = useState<string | null>(null);
  const [assignRunnerSuccessMsg, setAssignRunnerSuccessMsg] = useState<string | null>(null);
  const [isProvisioningTestRunner, setIsProvisioningTestRunner] = useState<boolean>(false);

  const handleOpenProductionAssignRunner = async (task: TumaTask) => {
    if (!opsAuthResult.ok) {
      setOpsError(opsAuthResult.error);
      return;
    }

    setProductionAssignTask(task);
    setProductionRunners([]);
    setProductionRunnersLoading(true);
    setProductionRunnersError(null);
    setSelectedProductionRunnerUid(null);
    setAssignmentDispatchNote('');
    setAssignRunnerError(null);
    setAssignRunnerSuccessMsg(null);

    try {
      const runners = await TaskFirestoreService.getActiveRunners(task.cityHub as MalawiCity);
      setProductionRunners(runners);
      if (runners.length > 0) {
        setSelectedProductionRunnerUid(runners[0].uid);
      }
    } catch (err: any) {
      setProductionRunnersError(err.message || 'Failed to query active runners from Firestore.');
    } finally {
      setProductionRunnersLoading(false);
    }
  };

  const handleProvisionTestRunnerForHub = async (cityHub: MalawiCity) => {
    if (!opsAuthResult.ok) {
      setAssignRunnerError(opsAuthResult.error);
      return;
    }

    setIsProvisioningTestRunner(true);
    setAssignRunnerError(null);
    try {
      const namesByCity: Record<string, string> = {
        Lilongwe: 'Kondwani Banda',
        Blantyre: 'Alinafe Mwale',
        Zomba: 'Chisomo Phiri',
        Mzuzu: 'Lumbani Gondwe',
      };
      const fullName = namesByCity[cityHub] || 'TUMA Operations Runner';
      const newRunner = await TaskFirestoreService.createProductionTestRunner({
        fullName,
        cityHub,
        phoneNumber: '+265 888 234 567',
        transport: 'Motorbike (Kabaza)',
      });

      const runners = await TaskFirestoreService.getActiveRunners(cityHub);
      setProductionRunners(runners);
      setSelectedProductionRunnerUid(newRunner.uid);
    } catch (err: any) {
      setAssignRunnerError(err.message || 'Failed to provision test runner.');
    } finally {
      setIsProvisioningTestRunner(false);
    }
  };

  const handleConfirmProductionRunnerAssignment = async () => {
    if (!productionAssignTask || !selectedProductionRunnerUid) return;

    if (!opsAuthResult.ok) {
      setAssignRunnerError(opsAuthResult.error);
      return;
    }

    const runner = productionRunners.find((r) => r.uid === selectedProductionRunnerUid);
    if (!runner) {
      setAssignRunnerError('Please select a verified runner to assign.');
      return;
    }

    setIsAssigningRunner(true);
    setAssignRunnerError(null);

    try {
      const updatedTask = await TaskApiService.assignTask({
        taskId: productionAssignTask.id,
        runnerUid: runner.uid,
        assignmentNote: assignmentDispatchNote || undefined,
      });

      const refCode = productionAssignTask.referenceCode || productionAssignTask.id;
      setAssignRunnerSuccessMsg(
        `Runner "${runner.fullName}" successfully assigned to errand ${refCode}. Task transitioned to "Runner assigned" via server API.`
      );
      setProductionAssignTask(null);

      if (selectedProductionTask && selectedProductionTask.id === productionAssignTask.id) {
        setSelectedProductionTask(updatedTask);
      }
    } catch (err: any) {
      setAssignRunnerError(err.message || 'Failed to complete runner assignment.');
    } finally {
      setIsAssigningRunner(false);
    }
  };

  // ==========================================
  // PHASE 7C-1: CONTROLLED OPERATIONS TASK CANCELLATION STATE
  // ==========================================
  const [productionCancelTask, setProductionCancelTask] = useState<TumaTask | null>(null);
  const [cancelCategory, setCancelCategory] = useState<OperationsCancellationCategory>('customer_request');
  const [cancelReason, setCancelReason] = useState<string>('');
  const [cancelNote, setCancelNote] = useState<string>('');
  const [cancelConfirmed, setCancelConfirmed] = useState<boolean>(false);
  const [isCancellingTask, setIsCancellingTask] = useState<boolean>(false);
  const [cancelTaskError, setCancelTaskError] = useState<string | null>(null);
  const [cancelTaskSuccessMsg, setCancelTaskSuccessMsg] = useState<string | null>(null);

  const handleOpenProductionCancelTask = (task: TumaTask) => {
    if (!opsAuthResult.ok) {
      setOpsError(opsAuthResult.error);
      return;
    }

    setProductionCancelTask(task);
    setCancelCategory('customer_request');
    setCancelReason('Customer requested cancellation via operations support.');
    setCancelNote('');
    setCancelConfirmed(false);
    setCancelTaskError(null);
  };

  const handleConfirmProductionTaskCancellation = async () => {
    if (!productionCancelTask) return;

    if (!opsAuthResult.ok) {
      setCancelTaskError(opsAuthResult.error);
      return;
    }

    if (!cancelConfirmed) {
      setCancelTaskError('Please confirm the cancellation checkbox to proceed.');
      return;
    }
    const trimmedReason = cancelReason.trim();
    if (trimmedReason.length < 5) {
      setCancelTaskError('Please provide a meaningful cancellation reason (at least 5 characters).');
      return;
    }
    if (cancelCategory === 'other' && (!cancelNote.trim() || cancelNote.trim().length < 10)) {
      setCancelTaskError('An explanatory note of at least 10 characters is required when selecting "Other".');
      return;
    }

    setIsCancellingTask(true);
    setCancelTaskError(null);

    try {
      const updatedTask = await TaskApiService.cancelTask({
        taskId: productionCancelTask.id,
        category: cancelCategory,
        reason: trimmedReason,
        note: cancelNote.trim() || undefined,
      });

      const refCode = productionCancelTask.referenceCode || productionCancelTask.id;
      setCancelTaskSuccessMsg(
        `Errand ${refCode} successfully cancelled via server API. Status set to "Cancelled" with permanent audit trail.`
      );
      setProductionCancelTask(null);

      // In-App Updates Dispatching
      UpdatesRegistry.notifyOps({
        title: `Errand Cancelled (${refCode})`,
        message: `Operations cancelled errand ${refCode}. Reason: ${trimmedReason}`,
        category: 'support',
        relatedTaskRef: refCode,
      });

      if (selectedProductionTask && selectedProductionTask.id === productionCancelTask.id) {
        setSelectedProductionTask(updatedTask);
      }
    } catch (err: any) {
      setCancelTaskError(err.message || 'Failed to cancel task via API.');
    } finally {
      setIsCancellingTask(false);
    }
  };

  // ==========================================
  // PHASE 7C-2: CONTROLLED OPERATIONS RUNNER REASSIGNMENT STATE
  // ==========================================
  const [productionReassignTask, setProductionReassignTask] = useState<TumaTask | null>(null);
  const [reassignRunners, setReassignRunners] = useState<UserProfile[]>([]);
  const [reassignRunnersLoading, setReassignRunnersLoading] = useState<boolean>(false);
  const [reassignRunnersError, setReassignRunnersError] = useState<string | null>(null);
  const [selectedNewRunnerUid, setSelectedNewRunnerUid] = useState<string | null>(null);
  const [reassignCategory, setReassignCategory] = useState<OperationsReassignmentCategory>('runner_unavailable');
  const [reassignReason, setReassignReason] = useState<string>('');
  const [reassignNote, setReassignNote] = useState<string>('');
  const [reassignConfirmed, setReassignConfirmed] = useState<boolean>(false);
  const [isReassigningRunner, setIsReassigningRunner] = useState<boolean>(false);
  const [reassignRunnerError, setReassignRunnerError] = useState<string | null>(null);
  const [reassignRunnerSuccessMsg, setReassignRunnerSuccessMsg] = useState<string | null>(null);

  const handleOpenProductionReassignRunner = async (task: TumaTask) => {
    if (!opsAuthResult.ok) {
      setOpsError(opsAuthResult.error);
      return;
    }

    setProductionReassignTask(task);
    setReassignRunners([]);
    setReassignRunnersLoading(true);
    setReassignRunnersError(null);
    setSelectedNewRunnerUid(null);
    setReassignCategory('runner_unavailable');
    setReassignReason('Assigned courier is unresponsive or unable to execute errand.');
    setReassignNote('');
    setReassignConfirmed(false);
    setReassignRunnerError(null);
    setReassignRunnerSuccessMsg(null);

    try {
      const runners = await TaskFirestoreService.getActiveRunners(task.cityHub as MalawiCity);
      // Exclude currently assigned runner from selectable new runners
      const availableRunners = runners.filter((r) => r.uid !== task.assignedRunnerId);
      setReassignRunners(availableRunners);
      if (availableRunners.length > 0) {
        setSelectedNewRunnerUid(availableRunners[0].uid);
      }
    } catch (err: any) {
      setReassignRunnersError(err.message || 'Failed to query active runners from Firestore.');
    } finally {
      setReassignRunnersLoading(false);
    }
  };

  const handleConfirmProductionRunnerReassignment = async () => {
    if (!productionReassignTask || !selectedNewRunnerUid) return;

    if (!opsAuthResult.ok) {
      setReassignRunnerError(opsAuthResult.error);
      return;
    }

    if (!reassignConfirmed) {
      setReassignRunnerError('Please confirm the operational reassignment checkbox to proceed.');
      return;
    }

    const runner = reassignRunners.find((r) => r.uid === selectedNewRunnerUid);
    if (!runner) {
      setReassignRunnerError('Please select a verified replacement runner.');
      return;
    }

    const trimmedReason = reassignReason.trim();
    if (trimmedReason.length < 5) {
      setReassignRunnerError('Please provide a meaningful reassignment reason (at least 5 characters).');
      return;
    }

    if (reassignCategory === 'other' && (!reassignNote.trim() || reassignNote.trim().length < 10)) {
      setReassignRunnerError('An explanatory note of at least 10 characters is required when selecting "Other".');
      return;
    }

    setIsReassigningRunner(true);
    setReassignRunnerError(null);

    try {
      const updatedTask = await TaskApiService.reassignTask({
        taskId: productionReassignTask.id,
        runnerUid: runner.uid,
        category: reassignCategory,
        reason: trimmedReason,
        note: reassignNote.trim() || undefined,
      });

      const refCode = productionReassignTask.referenceCode || productionReassignTask.id;
      setReassignRunnerSuccessMsg(
        `Runner successfully reassigned to "${runner.fullName}" for errand ${refCode} via server API.`
      );
      setProductionReassignTask(null);

      // In-App Updates Dispatching
      UpdatesRegistry.notifyOps({
        title: `Runner Reassigned (${refCode})`,
        message: `Errand ${refCode} reassigned to ${runner.fullName}. Reason: ${trimmedReason}`,
        category: 'tasks',
        relatedTaskRef: refCode,
      });

      if (selectedProductionTask && selectedProductionTask.id === productionReassignTask.id) {
        setSelectedProductionTask(updatedTask);
      }
    } catch (err: any) {
      setReassignRunnerError(err.message || 'Failed to reassign runner via API.');
    } finally {
      setIsReassigningRunner(false);
    }
  };

  // ==========================================
  // PHASE 7C-3: CONTROLLED OPERATIONS HANDOVER LOCKOUT OVERRIDE & DEADLOCK RESOLUTION
  // ==========================================
  const [productionHandoverOverrideTask, setProductionHandoverOverrideTask] = useState<TumaTask | null>(null);
  const [handoverAction, setHandoverAction] = useState<HandoverOverrideAction>('override_complete');
  const [handoverVerificationMethod, setHandoverVerificationMethod] = useState<HandoverVerificationMethod>('verbal_recipient_confirmation');
  const [handoverCustomerConfirmed, setHandoverCustomerConfirmed] = useState<boolean>(false);
  const [handoverReason, setHandoverReason] = useState<string>('');
  const [handoverConfirmed, setHandoverConfirmed] = useState<boolean>(false);
  const [isResolvingHandover, setIsResolvingHandover] = useState<boolean>(false);
  const [handoverResolveError, setHandoverResolveError] = useState<string | null>(null);
  const [handoverResolveSuccessMsg, setHandoverResolveSuccessMsg] = useState<string | null>(null);

  const handleOpenProductionHandoverOverride = (task: TumaTask) => {
    if (!opsAuthResult.ok) {
      setOpsError(opsAuthResult.error);
      return;
    }

    setProductionHandoverOverrideTask(task);
    setHandoverAction('override_complete');
    setHandoverVerificationMethod('verbal_recipient_confirmation');
    setHandoverCustomerConfirmed(false);
    setHandoverReason('');
    setHandoverConfirmed(false);
    setHandoverResolveError(null);
    setHandoverResolveSuccessMsg(null);
  };

  const handleConfirmProductionHandoverOverride = async () => {
    if (!productionHandoverOverrideTask) return;

    if (!opsAuthResult.ok) {
      setHandoverResolveError(opsAuthResult.error);
      return;
    }

    if (!handoverConfirmed) {
      setHandoverResolveError('Please check the confirmation box to authorize this operational handover intervention.');
      return;
    }

    const trimmedReason = handoverReason.trim();
    if (trimmedReason.length < 10) {
      setHandoverResolveError('A detailed reason of at least 10 characters is required for audit and compliance.');
      return;
    }
    if (trimmedReason.length > 300) {
      setHandoverResolveError('Reason must not exceed 300 characters.');
      return;
    }

    if (handoverAction === 'override_complete' && !handoverCustomerConfirmed) {
      setHandoverResolveError('Customer confirmation must be explicitly verified before executing a manual completion override.');
      return;
    }

    setIsResolvingHandover(true);
    setHandoverResolveError(null);

    try {
      const updatedTask = await TaskApiService.resolveHandoverLockout({
        taskId: productionHandoverOverrideTask.id,
        action: handoverAction,
        verificationMethod: handoverAction === 'override_complete' ? handoverVerificationMethod : undefined,
        customerConfirmed: handoverAction === 'override_complete' ? true : undefined,
        reason: trimmedReason,
      });

      // Update state collections in memory
      setProductionTasks((prev) =>
        prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
      );

      const refCode = updatedTask.referenceCode || updatedTask.id;
      const successMessage =
        handoverAction === 'override_complete'
          ? `Errand ${refCode} has been manually marked completed via Operations override. Recipient confirmation: ${handoverVerificationMethod.replace(/_/g, ' ')}.`
          : `Errand ${refCode} handover lockout reset. Runner PIN attempts reset to 0.`;

      setHandoverResolveSuccessMsg(successMessage);
      setProductionHandoverOverrideTask(null);

      // In-App Updates Dispatching
      UpdatesRegistry.notifyOps({
        title: handoverAction === 'override_complete' ? `Handover Override (${refCode})` : `Handover Reset (${refCode})`,
        message: `${successMessage} Reason: ${trimmedReason}`,
        category: 'tasks',
        relatedTaskRef: refCode,
      });

      if (selectedProductionTask && selectedProductionTask.id === productionHandoverOverrideTask.id) {
        setSelectedProductionTask(updatedTask);
      }
    } catch (err: any) {
      setHandoverResolveError(err.message || 'Failed to resolve handover lockout via API.');
    } finally {
      setIsResolvingHandover(false);
    }
  };

  // Clarification Audits Subcollection state (Phase 7C-4 Migration)
  const [selectedTaskClarificationAudits, setSelectedTaskClarificationAudits] = useState<ClarificationAuditDocument[]>([]);

  useEffect(() => {
    if (selectedProductionTask?.id) {
      TaskFirestoreService.getClarificationAudits(selectedProductionTask.id)
        .then(audits => setSelectedTaskClarificationAudits(audits))
        .catch(err => console.error('Failed to load clarification audits:', err));
    } else {
      setSelectedTaskClarificationAudits([]);
    }
  }, [selectedProductionTask?.id]);

  // ==========================================
  // PHASE 7C-4: CONTROLLED OPERATIONS CLARIFICATION MEDIATION STATE
  // ==========================================
  const [productionClarificationTask, setProductionClarificationTask] = useState<TumaTask | null>(null);
  const [clarificationAction, setClarificationAction] = useState<'resolve' | 'dismiss'>('resolve');
  const [clarificationAnswer, setClarificationAnswer] = useState<string>('');
  const [clarificationNotes, setClarificationNotes] = useState<string>('');
  const [clarificationChannel, setClarificationChannel] = useState<ClarificationChannel>('phone_call');
  const [clarificationConfirmed, setClarificationConfirmed] = useState<boolean>(false);
  const [isResolvingClarification, setIsResolvingClarification] = useState<boolean>(false);
  const [clarificationError, setClarificationError] = useState<string | null>(null);
  const [clarificationSuccessMsg, setClarificationSuccessMsg] = useState<string | null>(null);

  const handleOpenProductionClarification = (task: TumaTask) => {
    if (!opsAuthResult.ok) {
      setOpsError(opsAuthResult.error);
      return;
    }

    setProductionClarificationTask(task);
    setClarificationAction('resolve');
    setClarificationAnswer('');
    setClarificationNotes('');
    setClarificationChannel('phone_call');
    setClarificationConfirmed(false);
    setClarificationError(null);
    setClarificationSuccessMsg(null);
  };

  const handleConfirmProductionClarification = async () => {
    if (!productionClarificationTask) return;

    if (!opsAuthResult.ok) {
      setClarificationError(opsAuthResult.error);
      return;
    }

    if (!clarificationConfirmed) {
      setClarificationError('Please check the confirmation box to authorize this operational clarification action.');
      return;
    }

    const trimmedNotes = clarificationNotes.trim();
    if (trimmedNotes.length < 10) {
      setClarificationError('Resolution notes must be at least 10 characters long.');
      return;
    }
    if (trimmedNotes.length > 500) {
      setClarificationError('Resolution notes cannot exceed 500 characters.');
      return;
    }

    const trimmedAnswer = clarificationAnswer.trim();
    if (clarificationAction === 'resolve') {
      if (!trimmedAnswer) {
        setClarificationError('Clarification answer cannot be empty when resolving for the runner.');
        return;
      }
      if (trimmedAnswer.length > 500) {
        setClarificationError('Clarification answer cannot exceed 500 characters.');
        return;
      }
    }

    setIsResolvingClarification(true);
    setClarificationError(null);

    try {
      const { actor } = opsAuthResult;
      let updatedTask: TumaTask;

      if (clarificationAction === 'resolve') {
        updatedTask = await TaskFirestoreService.resolveClarificationAsOps(
          productionClarificationTask.id,
          {
            answer: trimmedAnswer,
            resolutionNotes: trimmedNotes,
            channel: clarificationChannel,
            actorUid: actor.uid,
            actorName: actor.fullName,
            actorRole: actor.role,
          }
        );
      } else {
        updatedTask = await TaskFirestoreService.dismissClarificationAsOps(
          productionClarificationTask.id,
          {
            resolutionNotes: trimmedNotes,
            channel: clarificationChannel,
            actorUid: actor.uid,
            actorName: actor.fullName,
            actorRole: actor.role,
          }
        );
      }

      setProductionTasks((prev) =>
        prev.map((t) => (t.id === updatedTask.id ? updatedTask : t))
      );

      const refCode = updatedTask.referenceCode || updatedTask.id;
      const successMessage =
        clarificationAction === 'resolve'
          ? `Clarification resolved on errand ${refCode}. Runner received updated instructions.`
          : `Clarification query dismissed on errand ${refCode}. Errand unblocked.`;

      setClarificationSuccessMsg(successMessage);
      setProductionClarificationTask(null);

      UpdatesRegistry.notifyOps({
        title: clarificationAction === 'resolve' ? `Clarification Resolved (${refCode})` : `Clarification Dismissed (${refCode})`,
        message: `${successMessage} Channel: ${clarificationChannel}. Notes: ${trimmedNotes}`,
        category: 'tasks',
        relatedTaskRef: refCode,
      });

      if (selectedProductionTask && selectedProductionTask.id === productionClarificationTask.id) {
        setSelectedProductionTask(updatedTask);
      }
    } catch (err: any) {
      setClarificationError(err.message || 'Failed to submit clarification mediation in Firestore.');
    } finally {
      setIsResolvingClarification(false);
    }
  };

  // Filtered production tasks based on city hub and search query
  const filteredProductionTasks = React.useMemo(() => {
    return productionTasks.filter((t) => {
      if (cityHubFilter !== 'all' && t.cityHub !== cityHubFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesRef = (t.referenceCode || '').toLowerCase().includes(q);
        const matchesId = (t.id || '').toLowerCase().includes(q);
        const matchesCustomer =
          (t.customerName || '').toLowerCase().includes(q) ||
          (t.customerPhone || '').toLowerCase().includes(q);
        const matchesRunner = (t.assignedRunnerName || '').toLowerCase().includes(q);
        const matchesPickup =
          (t.pickup?.area || '').toLowerCase().includes(q) ||
          (t.pickup?.landmark || '').toLowerCase().includes(q);
        const matchesDest =
          (t.destination?.area || '').toLowerCase().includes(q) ||
          (t.destination?.landmark || '').toLowerCase().includes(q);
        const matchesCategory = (t.categoryTitle || t.category || '').toLowerCase().includes(q);
        return (
          matchesRef ||
          matchesId ||
          matchesCustomer ||
          matchesRunner ||
          matchesPickup ||
          matchesDest ||
          matchesCategory
        );
      }
      return true;
    });
  }, [productionTasks, cityHubFilter, searchQuery]);

  const liveCustomerRequests = React.useMemo(() => {
    return filteredProductionTasks.map(toOpsCustomerRequest);
  }, [filteredProductionTasks]);

  const liveActiveTasks = React.useMemo(() => {
    return filteredProductionTasks
      .filter(
        (t) =>
          [
            'runner_assigned',
            'heading_to_pickup',
            'in_progress',
            'ready_for_handover',
            'completed',
            'cancelled',
          ].includes(t.status) || t.status !== 'request_received'
      )
      .map(toOpsActiveTask);
  }, [filteredProductionTasks]);

  const productionMetrics = React.useMemo(() => {
    const newRequests = filteredProductionTasks.filter((t) => t.status === 'request_received').length;
    const inProgress = filteredProductionTasks.filter((t) =>
      ['runner_assigned', 'heading_to_pickup', 'in_progress'].includes(t.status)
    ).length;
    const readyForHandover = filteredProductionTasks.filter((t) => t.status === 'ready_for_handover').length;
    const completed = filteredProductionTasks.filter((t) => t.status === 'completed').length;
    const attention = filteredProductionTasks.filter(
      (t) =>
        t.supportRequested ||
        (t.failedPinAttempts ?? 0) >= 3 ||
        t.budgetIssueReported ||
        t.clarificationStatus === 'pending' ||
        t.handoverStatus === 'needs_ops_review'
    ).length;
    const totalVolumeMWK = filteredProductionTasks.reduce((sum, t) => sum + (t.estimatedFareMWK || 0), 0);
    return {
      newRequests,
      inFlight: inProgress + readyForHandover,
      inProgress,
      readyForHandover,
      completed,
      attention,
      totalVolumeMWK,
      totalGmv: totalVolumeMWK,
    };
  }, [filteredProductionTasks]);

  // Request sub-modals
  const [selectedRequest, setSelectedRequest] = useState<OpsCustomerRequest | null>(null);
  const [showAssignRunnerModal, setShowAssignRunnerModal] = useState(false);
  const [selectedRunnerForAssignment, setSelectedRunnerForAssignment] = useState<string>('');
  const [assignmentSuccessNote, setAssignmentSuccessNote] = useState<string | null>(null);

  // Application review sub-modals & confirmation
  const [selectedApplication, setSelectedApplication] = useState<OpsRunnerApplication | null>(null);
  const [confirmAppAction, setConfirmAppAction] = useState<{
    app: OpsRunnerApplication;
    action: OpsRunnerApplicationStatus;
    title: string;
    description: string;
  } | null>(null);

  // Task details sub-modal
  const [selectedActiveTask, setSelectedActiveTask] = useState<OpsActiveTask | null>(null);
  const [supportFlagSuccess, setSupportFlagSuccess] = useState<string | null>(null);

  // Support item edit sub-modal
  const [selectedSupportItem, setSelectedSupportItem] = useState<OpsSupportItem | null>(null);
  const [customResolutionNote, setCustomResolutionNote] = useState('');
  const [supportActionSuccess, setSupportActionSuccess] = useState<string | null>(null);

  // Search/filter filters
  const [requestFilter, setRequestFilter] = useState<string>('all');
  const [applicationFilter, setApplicationFilter] = useState<string>('all');
  const [supportFilter, setSupportFilter] = useState<string>('all');


  // Handlers for Request Assignment
  const handleOpenAssignRunner = (request: OpsCustomerRequest) => {
    setSelectedRequest(request);
    setShowAssignRunnerModal(true);
    setSelectedRunnerForAssignment(FICTIONAL_APPROVED_RUNNERS[0].name);
    setAssignmentSuccessNote(null);
  };

  const handleConfirmRunnerAssignment = () => {
    if (!selectedRequest || !selectedRunnerForAssignment) return;

    const updatedRequest: OpsCustomerRequest = {
      ...selectedRequest,
      status: 'Assigned',
      assignedRunnerName: selectedRunnerForAssignment,
      statusHistory: [
        ...selectedRequest.statusHistory,
        {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          status: 'Assigned',
          note: `Simulated assignment to ${selectedRunnerForAssignment} (demo).`
        }
      ]
    };

    setCustomerRequests(prev => prev.map(r => r.id === selectedRequest.id ? updatedRequest : r));
    setSelectedRequest(updatedRequest);
    
    // In-App Updates Dispatching (Step 9C)
    UpdatesRegistry.notifyOps({
      title: `Runner assigned to task (${selectedRequest.id})`,
      message: `Runner ${selectedRunnerForAssignment} was assigned to ${selectedRequest.category} errand (${selectedRequest.pickupArea} → ${selectedRequest.destinationArea}).`,
      category: 'tasks',
      relatedTaskRef: selectedRequest.id,
    });
    UpdatesRegistry.notifyCustomer({
      title: 'A TUMA runner has been assigned',
      message: `Runner ${selectedRunnerForAssignment} has been assigned to your errand (${selectedRequest.id}).`,
      category: 'tasks',
      relatedTaskRef: selectedRequest.id,
    });
    UpdatesRegistry.notifyRunner({
      title: 'A task has been assigned to you',
      message: `You were assigned errand ${selectedRequest.id} (${selectedRequest.pickupArea} → ${selectedRequest.destinationArea}).`,
      category: 'tasks',
      relatedTaskRef: selectedRequest.id,
      actionTab: 'my_tasks',
    });

    // Add to activity feed
    setActivityFeed(prev => [
      {
        id: `ACT-${Date.now()}`,
        time: 'Just now',
        text: `Runner assigned (demo) to ${updatedRequest.id} — ${selectedRunnerForAssignment}`,
        type: 'request'
      },
      ...prev
    ]);

    setAssignmentSuccessNote(`Request ${selectedRequest.id} assigned to ${selectedRunnerForAssignment}. This is a simulated assignment for demonstration purposes.`);
    setShowAssignRunnerModal(false);
  };

  // Handlers for Application Status Changes with Confirmation
  const handleInitiateAppAction = (app: OpsRunnerApplication, action: OpsRunnerApplicationStatus) => {
    let title = '';
    let description = '';

    if (action === 'Approved') {
      title = isAuthorizedOps ? 'Approve Runner Operational Application' : 'Approve Runner Application (Demo)';
      description = isAuthorizedOps
        ? `Approve ${app.applicantName} for TUMA operations. This is separate from Didit identity approval.`
        : `Are you sure you want to mark ${app.applicantName}'s application as Approved? This is a front-end demonstration action.`;
    } else if (action === 'Needs follow-up') {
      title = isAuthorizedOps ? 'Request Runner Application Follow-up' : 'Request Follow-up from Applicant (Demo)';
      description = `Flag ${app.applicantName}'s application for operational follow-up.`;
    } else if (action === 'Declined') {
      title = isAuthorizedOps ? 'Decline Runner Application' : 'Decline Application (Demo)';
      description = isAuthorizedOps
        ? `Record a TUMA operational decision to decline ${app.applicantName}.`
        : `Mark ${app.applicantName}'s application as Declined in this demo session.`;
    }

    setApplicationActionError(null);
    setConfirmAppAction({ app, action, title, description });
  };

  const handleExecuteAppAction = async () => {
    if (!confirmAppAction) return;

    const { app, action } = confirmAppAction;
    if (isFirebaseUser && !opsAuthResult.ok) {
      setApplicationActionError(opsAuthResult.error);
      return;
    }

    if (isAuthorizedOps) {
      if (!app.runnerUid) {
        setApplicationActionError('This application is missing its authenticated Runner UID.');
        return;
      }

      const actionMap: Record<OpsRunnerApplicationStatus, RunnerApplicationReviewAction> = {
        'Pending review': 'needs_follow_up',
        Approved: 'approved',
        'Needs follow-up': 'needs_follow_up',
        Declined: 'declined',
      };
      setIsUpdatingApplication(true);
      setApplicationActionError(null);
      try {
        await VerificationService.reviewRunnerApplication(app.runnerUid, actionMap[action]);
      } catch (error: unknown) {
        setApplicationActionError(error instanceof Error
          ? error.message
          : 'Could not save the application decision.');
        setIsUpdatingApplication(false);
        return;
      }
      setIsUpdatingApplication(false);
    }

    setRunnerApplications(prev => prev.map(a => {
      if (a.id === app.id) {
        return { ...a, status: action };
      }
      return a;
    }));

    if (selectedApplication && selectedApplication.id === app.id) {
      setSelectedApplication({ ...selectedApplication, status: action });
    }

    // Add activity feed item
    setActivityFeed(prev => [
      {
        id: `ACT-${Date.now()}`,
        time: 'Just now',
        text: `Runner application ${app.id} (${app.applicantName}) updated to: ${action}`,
        type: 'application'
      },
      ...prev
    ]);

    setConfirmAppAction(null);
  };

  // Flag Task for Support
  const handleFlagTaskForSupport = (task: OpsActiveTask) => {
    const updatedTask: OpsActiveTask = {
      ...task,
      status: 'Needs attention',
      flaggedForSupport: true,
      supportNote: 'Flagged for operational review by dispatcher.',
      timeline: [
        ...task.timeline,
        {
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          label: 'Flagged for Support / Dispatch review (demo)',
          done: true
        }
      ]
    };

    setActiveTasks(prev => prev.map(t => t.id === task.id ? updatedTask : t));
    setSelectedActiveTask(updatedTask);

    // Create a new support queue item if not existing
    const newSupportItem: OpsSupportItem = {
      id: `SUP-MW-${Math.floor(400 + Math.random() * 100)}`,
      title: `Dispatch review flagged for ${task.id}`,
      category: 'Task Escalation',
      description: `Task ${task.id} (${task.routeAreas}) was flagged for support review.`,
      priority: 'Medium',
      status: 'Open',
      relatedTaskRef: task.id,
      reportedAt: 'Just now'
    };

    setSupportItems(prev => [newSupportItem, ...prev]);

    // Dispatch in-app updates
    UpdatesRegistry.notifyOps({
      title: `Task flagged for operational review (${task.id})`,
      message: `Task ${task.id} (${task.routeAreas}) flagged for dispatch attention.`,
      category: 'support',
      relatedTaskRef: task.id,
    });
    UpdatesRegistry.notifyCustomer({
      title: 'A support update is available for your errand',
      message: `TUMA dispatch is reviewing active errand ${task.id} to ensure smooth delivery.`,
      category: 'support',
      relatedTaskRef: task.id,
    });

    setActivityFeed(prev => [
      {
        id: `ACT-${Date.now()}`,
        time: 'Just now',
        text: `Task ${task.id} flagged for operational support (demo)`,
        type: 'support'
      },
      ...prev
    ]);

    setSupportFlagSuccess(`Task ${task.id} has been flagged for support and logged in the Support & Safety queue.`);
  };

  // Update Support Item Status
  const handleUpdateSupportStatus = (itemId: string, newStatus: OpsSupportStatus, resolutionNote?: string) => {
    // Also persist in SupportRegistry
    SupportRegistry.updateSupportStatus(itemId, newStatus, resolutionNote);

    setSupportItems(prev => prev.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          status: newStatus,
          resolutionNote: resolutionNote !== undefined ? resolutionNote : item.resolutionNote
        };
      }
      return item;
    }));

    if (selectedSupportItem && selectedSupportItem.id === itemId) {
      setSelectedSupportItem({
        ...selectedSupportItem,
        status: newStatus,
        resolutionNote: resolutionNote !== undefined ? resolutionNote : selectedSupportItem.resolutionNote
      });
    }

    setActivityFeed(prev => [
      {
        id: `ACT-${Date.now()}`,
        time: 'Just now',
        text: `Support item ${itemId} status updated to: ${newStatus}`,
        type: 'support'
      },
      ...prev
    ]);
  };

  // Approve cancellation (demo)
  const handleApproveCancellation = (item: OpsSupportItem) => {
    const taskRef = item.relatedTaskRef;
    if (taskRef) {
      TrackingRegistry.cancelTask(taskRef);
    }
    const note = customResolutionNote.trim() || 'Cancellation approved by operations dispatcher. Fare returned and task cancelled (Demo).';
    handleUpdateSupportStatus(item.id, 'Resolved', note);

    // In-App Updates Dispatching
    UpdatesRegistry.notifyOps({
      title: `Cancellation approved (${taskRef || item.id})`,
      message: `Operations approved cancellation for ${taskRef || item.id}. Fare returned in demo.`,
      category: 'support',
      relatedTaskRef: taskRef,
    });
    UpdatesRegistry.notifyCustomer({
      title: 'A cancellation update is available',
      message: `Your cancellation request for ${taskRef || 'your errand'} was approved by TUMA Operations.`,
      category: 'support',
      relatedTaskRef: taskRef,
    });

    setSupportActionSuccess(`Cancellation approved for ${taskRef || item.id}. Task is now cancelled.`);
    setTimeout(() => setSupportActionSuccess(null), 6000);
  };

  // Keep task active (demo)
  const handleKeepTaskActive = (item: OpsSupportItem) => {
    const taskRef = item.relatedTaskRef;
    if (taskRef) {
      TrackingRegistry.keepTaskActive(taskRef);
    }
    const note = customResolutionNote.trim() || 'Task confirmed active by dispatcher after customer review.';
    handleUpdateSupportStatus(item.id, 'In review', note);

    // In-App Updates Dispatching
    UpdatesRegistry.notifyOps({
      title: `Task confirmed active (${taskRef || item.id})`,
      message: `Task ${taskRef || item.id} retained as active following support review.`,
      category: 'support',
      relatedTaskRef: taskRef,
    });
    UpdatesRegistry.notifyCustomer({
      title: 'Your task is actively in progress',
      message: `Operations reviewed your task ${taskRef || ''} and confirmed your runner is continuing.`,
      category: 'tasks',
      relatedTaskRef: taskRef,
    });

    setSupportActionSuccess(`Task ${taskRef || item.id} retained as active. Customer tracking updated.`);
    setTimeout(() => setSupportActionSuccess(null), 6000);
  };

  // Save custom resolution note
  const handleSaveResolutionNote = (item: OpsSupportItem) => {
    if (!customResolutionNote.trim()) return;
    handleUpdateSupportStatus(item.id, item.status, customResolutionNote.trim());
    setCustomResolutionNote('');
    setSupportActionSuccess('Dispatcher note logged successfully.');
    setTimeout(() => setSupportActionSuccess(null), 4000);
  };

  // Central Pilot Availability Handlers (4 Approved Cities, Per-City Areas, 7 Categories)
  const handleToggleActiveCity = (targetCity: ApprovedPilotCity) => {
    setPilotDraft((prev) => {
      const exists = prev.activeCities.includes(targetCity);
      const nextActiveCities = exists
        ? prev.activeCities.filter((c) => c !== targetCity)
        : [...prev.activeCities, targetCity];
      const nextHub: ApprovedPilotCity = nextActiveCities.includes(prev.cityHub as ApprovedPilotCity)
        ? (prev.cityHub as ApprovedPilotCity)
        : nextActiveCities[0] || 'Lilongwe';
      return {
        ...prev,
        cityHub: nextHub,
        activeCities: nextActiveCities,
        activeServiceAreas: [...(prev.activeAreasByCity?.[nextHub] || [])],
      };
    });
  };

  const handleToggleArea = (area: string) => {
    setPilotDraft((prev) => {
      const currentForCity = prev.activeAreasByCity?.[inspectedPilotCity] || [];
      const exists = currentForCity.includes(area);
      const nextCityAreas = exists
        ? currentForCity.filter((a) => a !== area)
        : [...currentForCity, area];
      const nextAreasByCity = {
        ...prev.activeAreasByCity,
        [inspectedPilotCity]: nextCityAreas,
      };
      return {
        ...prev,
        activeAreasByCity: nextAreasByCity,
        activeServiceAreas:
          inspectedPilotCity === prev.cityHub ? nextCityAreas : prev.activeServiceAreas,
      };
    });
  };

  const handleSelectAllAreas = () => {
    const allAreas = PILOT_CITY_AREAS[inspectedPilotCity] || [];
    setPilotDraft((prev) => {
      const nextAreasByCity = {
        ...prev.activeAreasByCity,
        [inspectedPilotCity]: [...allAreas],
      };
      return {
        ...prev,
        activeAreasByCity: nextAreasByCity,
        activeServiceAreas:
          inspectedPilotCity === prev.cityHub ? [...allAreas] : prev.activeServiceAreas,
      };
    });
  };

  const handleClearAllAreas = () => {
    setPilotDraft((prev) => {
      const nextAreasByCity = {
        ...prev.activeAreasByCity,
        [inspectedPilotCity]: [],
      };
      return {
        ...prev,
        activeAreasByCity: nextAreasByCity,
        activeServiceAreas: inspectedPilotCity === prev.cityHub ? [] : prev.activeServiceAreas,
      };
    });
  };

  const handleToggleCategory = (categoryId: TaskCategory) => {
    setPilotDraft((prev) => {
      const exists = prev.availableCategoryIds.includes(categoryId);
      const nextIds = exists
        ? prev.availableCategoryIds.filter((c) => c !== categoryId)
        : [...prev.availableCategoryIds, categoryId];
      return {
        ...prev,
        availableCategoryIds: nextIds,
        availableCategories: nextIds.map((id) => mapTaskCategoryToPilotName(id)),
      };
    });
  };

  const handleSelectAllCategories = () => {
    const allIds = PILOT_TASK_CATEGORIES.map((c) => c.id);
    setPilotDraft((prev) => ({
      ...prev,
      availableCategoryIds: allIds,
      availableCategories: allIds.map((id) => mapTaskCategoryToPilotName(id)),
    }));
  };

  const handleClearAllCategories = () => {
    setPilotDraft((prev) => ({
      ...prev,
      availableCategoryIds: [],
      availableCategories: [],
    }));
  };

  const handleToggleServiceHourSlot = (slotId: PilotServiceHourSlot) => {
    setPilotDraft((prev) => {
      if (slotId === 'closed') {
        const isClosed = prev.serviceHours.includes('closed');
        return {
          ...prev,
          serviceHours: isClosed ? ['morning', 'afternoon'] : ['closed'],
        };
      }

      const withoutClosed = prev.serviceHours.filter((s) => s !== 'closed');
      const exists = withoutClosed.includes(slotId);
      const updated = exists
        ? withoutClosed.filter((s) => s !== slotId)
        : [...withoutClosed, slotId];

      return {
        ...prev,
        serviceHours: updated.length === 0 ? ['closed'] : updated,
      };
    });
  };

  const handleSavePilotSettings = async () => {
    if (isSavingPilot) return;
    setPilotSaveError(null);
    setPilotSaveSuccess(null);

    if (!isAuthorizedOps) {
      setPilotSaveError('Only active Operations administrators can save central pilot settings.');
      return;
    }

    setIsSavingPilot(true);
    try {
      const saved = await PilotConfigService.saveSettings(pilotDraft, profile?.uid);
      setPilotSettings(saved);
      setPilotDraft(saved);
      setPilotSaveSuccess(
        `Central pilot settings saved (${saved.status.toUpperCase()}, ${saved.activeCities.length} active cities, ${saved.availableCategoryIds.length} categories). All new customer requests now enforce this configuration.`
      );

      UpdatesRegistry.notifyOps({
        title: 'Central pilot configuration updated',
        message: `Status: ${saved.status.toUpperCase()} (${saved.activeCities.join(', ') || 'No active cities'}, ${saved.availableCategoryIds.length} categories, ${saved.capacity} capacity).`,
        category: 'pilot',
      });

      setActivityFeed((prev) => [
        {
          id: `ACT-${Date.now()}`,
          time: 'Just now',
          text: `Central pilot settings saved: ${saved.status.toUpperCase()} (${saved.activeCities.length} cities, ${saved.availableCategoryIds.length} categories)`,
          type: 'support',
        },
        ...prev,
      ]);

      setTimeout(() => {
        setPilotSaveSuccess(null);
      }, 6000);
    } catch (err) {
      setPilotSaveError(
        err instanceof Error ? err.message : 'Unable to save central pilot settings to Firestore.'
      );
    } finally {
      setIsSavingPilot(false);
    }
  };

  const handleResetPilotSettings = async () => {
    if (isSavingPilot) return;
    setPilotSaveError(null);
    setPilotSaveSuccess(null);

    if (!isAuthorizedOps) {
      setPilotSaveError('Only active Operations administrators can reset central pilot settings.');
      return;
    }

    setIsSavingPilot(true);
    try {
      const defaults = await PilotConfigService.resetToDefaults(profile?.uid);
      setPilotDraft(defaults);
      setPilotSettings(defaults);
      setPilotSaveSuccess(
        'Central pilot settings reset to default open configuration across all 4 Malawi cities and 7 categories.'
      );

      setActivityFeed((prev) => [
        {
          id: `ACT-${Date.now()}`,
          time: 'Just now',
          text: 'Central pilot settings reset to default 4-city configuration',
          type: 'support',
        },
        ...prev,
      ]);

      setTimeout(() => {
        setPilotSaveSuccess(null);
      }, 4000);
    } catch (err) {
      setPilotSaveError(
        err instanceof Error ? err.message : 'Unable to reset central pilot settings in Firestore.'
      );
    } finally {
      setIsSavingPilot(false);
    }
  };

  // Filtered requests
  const filteredRequests = (isAuthorizedOps ? liveCustomerRequests : customerRequests).filter(req => {
    if (requestFilter === 'all') return true;
    return req.status.toLowerCase().replace(' ', '_') === requestFilter;
  });

  // Filtered applications
  const filteredApplications = runnerApplications.filter(app => {
    if (applicationFilter === 'all') return true;
    return app.status.toLowerCase().replace(' ', '_').replace('-', '_') === applicationFilter;
  });

  // Filtered support items
  const filteredSupportItems = supportItems.filter(item => {
    if (supportFilter === 'all') return true;
    if (supportFilter === 'cancellation') {
      return item.category === 'Cancellation' || item.issueType?.toLowerCase().includes('cancel') || item.title.toLowerCase().includes('cancel');
    }
    return item.status.toLowerCase().replace(' ', '_') === supportFilter;
  });

  if (!isOpen) return null;

  if (isUnauthorizedUser) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
        <div className="bg-slate-900 text-slate-100 rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-2xl border border-slate-800 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-red-500/10 text-red-400 border border-red-500/20 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-black text-white font-heading">
              Access Restricted
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              The TUMA Operations Command Center requires verified <span className="font-mono text-emerald-400 font-bold">operations_admin</span> or <span className="font-mono text-emerald-400 font-bold">super_admin</span> credentials.
            </p>
          </div>
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs text-left space-y-1">
            <div className="text-slate-400">Authenticated user: <strong className="text-slate-200">{user?.email || user?.uid}</strong></div>
            <div className="text-slate-400">Current role: <span className="font-mono text-amber-400 font-bold uppercase">{profile?.role || 'missing_profile'}</span></div>
            {profile?.accountStatus && profile.accountStatus !== 'active' && (
              <div className="text-slate-400">Account status: <span className="font-mono text-red-400 font-bold uppercase">{profile.accountStatus}</span></div>
            )}
            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-900">Production task datasets and live operational feeds are withheld from unauthorized or inactive accounts.</div>
          </div>
          <button
            onClick={onClose}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer border border-slate-700"
          >
            Back to TUMA Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xs overflow-y-auto">
      <div className="bg-slate-900 text-slate-100 rounded-3xl max-w-5xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Top Header Bar */}
        <div className="px-5 sm:px-6 py-4 border-b border-slate-800 bg-slate-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center font-bold shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-base sm:text-lg font-black text-white font-heading tracking-tight">
                  TUMA Operations {isAuthorizedOps ? 'Command Center' : 'Dashboard'}
                </h3>
                {isAuthorizedOps ? (
                  opsLoading ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold flex items-center space-x-1">
                      <RefreshCw className="w-3 h-3 animate-spin text-emerald-400" />
                      <span>Connecting Live...</span>
                    </span>
                  ) : opsError ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-300 border border-red-500/40 text-[10px] font-bold flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3 text-red-400" />
                      <span>Disconnected</span>
                    </span>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold flex items-center space-x-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      <span>● Live Firestore ({filteredProductionTasks.length})</span>
                    </span>
                  )
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                    Demo Portal
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 flex items-center space-x-2">
                <span>{isAuthorizedOps ? `Signed in: ${profile?.fullName || user?.email} (${profile?.role})` : 'Internal preview for KHOMA Creatives operations team'}</span>
                <span>•</span>
                <span className="text-emerald-400 font-semibold">{isAuthorizedOps ? 'Malawi National Dispatch' : 'Malawi Central Hub'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-2 self-end sm:self-center">
            <button
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors flex items-center space-x-1.5 cursor-pointer border border-slate-700"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
              <span>Back to TUMA Home</span>
            </button>
            <button
              onClick={onClose}
              aria-label="Close Operations Dashboard"
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-full transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Prototype / Production Notice Banner */}
        {isAuthorizedOps ? (
          <div className="px-5 sm:px-6 py-2.5 bg-emerald-950/40 border-b border-emerald-500/20 text-emerald-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <div className="flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Production Operations Layer Active</strong> — Real-time Firestore task streaming across Lilongwe, Blantyre, Zomba, and Mzuzu. <span className="text-emerald-300/80 italic">Read-only operational monitoring (Phase 7A).</span>
              </span>
            </div>
            <span className="text-[10px] text-emerald-400/90 font-mono hidden md:inline shrink-0 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
              READ-ONLY COMMAND CENTER
            </span>
          </div>
        ) : (
          <div className="px-5 sm:px-6 py-2.5 bg-amber-500/10 border-b border-amber-500/20 text-amber-300 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Internal prototype only</strong> — this dashboard does not contain real customer, runner, payment, or verification data. <span className="text-amber-200/90 italic">A production Operations Portal would require role-based access and secure authentication.</span>
              </span>
            </div>
            <span className="text-[11px] text-amber-400/80 font-mono hidden md:inline shrink-0">
              TUMA Ops V0.1
            </span>
          </div>
        )}

        {/* Step 13: Operations City Hub & Search Bar (Production Mode) */}
        {isAuthorizedOps && (
          <div className="px-5 sm:px-6 py-2.5 bg-slate-950 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
            <div className="flex items-center space-x-2 overflow-x-auto pb-1 sm:pb-0">
              <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="text-slate-400 font-bold whitespace-nowrap">City Hub:</span>
              <div className="flex items-center space-x-1">
                {(['all', 'Lilongwe', 'Blantyre', 'Zomba', 'Mzuzu'] as const).map((hub) => (
                  <button
                    key={hub}
                    onClick={() => setCityHubFilter(hub)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                      cityHubFilter === hub
                        ? 'bg-emerald-500 text-slate-950 shadow-xs'
                        : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {hub === 'all' ? 'All Hubs (Malawi)' : hub}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative flex-1 sm:max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ref, customer, runner, area..."
                className="w-full pl-8 pr-3 py-1 bg-slate-900 border border-slate-800 rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Firestore Listener Error with Reconnect */}
        {isAuthorizedOps && opsError && (
          <div className="mx-5 sm:mx-6 my-2.5 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              <span><strong>Firestore Stream Error:</strong> {opsError}</span>
            </div>
            <button
              onClick={handleReconnectOpsStream}
              className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-200 rounded-lg font-bold text-[10px] cursor-pointer"
            >
              Reconnect
            </button>
          </div>
        )}

        {/* Primary Navigation Tabs */}
        <div className="flex border-b border-slate-800 px-5 sm:px-6 bg-slate-950 text-xs font-bold overflow-x-auto">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'overview'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-emerald-400" />
            <span>Overview</span>
          </button>

          <button
            onClick={() => setActiveTab('requests')}
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'requests'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5 text-emerald-400" />
            <span>Customer Requests</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-800 text-slate-300">
              {isAuthorizedOps ? liveCustomerRequests.length : customerRequests.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('applications')}
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'applications'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Runner Applications</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/20 text-amber-300 font-semibold">
              {runnerApplications.filter(a => a.status === 'Pending review').length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('active_tasks')}
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'active_tasks'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bike className="w-3.5 h-3.5 text-emerald-400" />
            <span>Active Tasks</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500/20 text-emerald-300 font-semibold">
              {isAuthorizedOps ? liveActiveTasks.length : activeTasks.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('support')}
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'support'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
            <span>Support & Safety</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-800 text-slate-300">
              {supportItems.filter(s => s.status !== 'Resolved').length}
            </span>
          </button>

          {/* Step 9A: Pilot Launch Tab */}
          <button
            onClick={() => {
              setActiveTab('pilot');
              setPilotDraft(PilotRegistry.getSettings());
              setPilotSaveSuccess(null);
            }}
            id="admin-pilot-launch-tab"
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'pilot'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pilot Launch</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
              pilotSettings.status === 'open'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : pilotSettings.status === 'preparing'
                  ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
            }`}>
              {pilotSettings.status === 'open' ? 'Open' : pilotSettings.status === 'preparing' ? 'Preparing' : 'Paused'}
            </span>
          </button>

          {/* Step 9C: In-App Updates Centre Tab */}
          <button
            onClick={() => setActiveTab('updates')}
            id="admin-updates-tab"
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'updates'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-emerald-400" />
            <span>Updates Centre</span>
            {opsUpdates.filter(u => !u.read).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-emerald-500 text-slate-950">
                {opsUpdates.filter(u => !u.read).length}
              </span>
            )}
          </button>

          {/* Step 10A: Pilot Performance and Pricing Validation Dashboard Tab */}
          <button
            onClick={() => setActiveTab('insights')}
            id="admin-pilot-insights-tab"
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'insights'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pilot Insights</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              Demo Validation
            </span>
          </button>

          {/* Step 10B: Pricing Rules and Approval Centre Tab */}
          <button
            onClick={() => setActiveTab('pricing_rules')}
            id="admin-pricing-rules-tab"
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'pricing_rules'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Coins className="w-3.5 h-3.5 text-emerald-400" />
            <span>Pricing Rules</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Approval Centre
            </span>
          </button>

          {/* Stage 5: Online Services & Provider Approval Tab */}
          <button
            onClick={() => setActiveTab('online_services')}
            id="admin-online-services-tab"
            className={`py-3.5 px-3.5 border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center space-x-2 ${
              activeTab === 'online_services'
                ? 'border-emerald-500 text-emerald-400 font-extrabold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 text-emerald-400" />
            <span>Online Services</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
              Stage 5 Marketplace
            </span>
          </button>
        </div>

        {/* Main Dashboard Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 bg-slate-900">
          
          {/* ========================================================================= */}
          {/* TAB 1: OVERVIEW                                                           */}
          {/* ========================================================================= */}
          {activeTab === 'overview' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              
              {/* Top Summary Cards (Dynamic Production vs Demo) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
                <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isAuthorizedOps ? 'New / Queued Requests' : 'New customer requests'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-white font-heading">
                    {isAuthorizedOps ? (opsError ? '—' : opsLoading ? '...' : productionMetrics.newRequests) : 6}
                  </div>
                  <span className={`text-[11px] font-medium block ${isAuthorizedOps ? 'text-emerald-400' : 'text-emerald-400'}`}>
                    {isAuthorizedOps ? (opsError ? 'Stream disconnected' : 'Awaiting assignment') : 'Demo count'}
                  </span>
                </div>

                <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isAuthorizedOps ? 'In Progress' : 'Pending runner apps'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-heading">
                    {isAuthorizedOps ? (opsError ? '—' : opsLoading ? '...' : productionMetrics.inProgress) : 4}
                  </div>
                  <span className={`text-[11px] font-medium block ${isAuthorizedOps ? 'text-emerald-300' : 'text-amber-300/80'}`}>
                    {isAuthorizedOps ? (opsError ? 'Stream disconnected' : 'Dispatched & en route') : 'Awaiting review'}
                  </span>
                </div>

                <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isAuthorizedOps ? 'Ready For Handover' : 'Active tasks'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-amber-400 font-heading">
                    {isAuthorizedOps ? (opsError ? '—' : opsLoading ? '...' : productionMetrics.readyForHandover) : 3}
                  </div>
                  <span className="text-[11px] text-amber-300 font-medium block">
                    {isAuthorizedOps ? (opsError ? 'Stream disconnected' : 'PIN / Handover verification') : 'In dispatch transit'}
                  </span>
                </div>

                <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    {isAuthorizedOps ? 'Completed Tasks' : 'Completed today'}
                  </span>
                  <div className="text-2xl sm:text-3xl font-black text-slate-200 font-heading">
                    {isAuthorizedOps ? (opsError ? '—' : opsLoading ? '...' : productionMetrics.completed) : 8}
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium block">
                    {isAuthorizedOps ? (opsError ? 'Stream disconnected' : 'Fulfilled orders') : 'Successful runs'}
                  </span>
                </div>

                <div className="bg-gradient-to-br from-emerald-950/80 to-slate-800 border border-emerald-500/30 rounded-2xl p-4 space-y-1 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                    {isAuthorizedOps ? 'Active Order Volume' : 'Est. platform activity'}
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-emerald-400 font-heading">
                    {isAuthorizedOps ? (opsError ? '—' : opsLoading ? '...' : formatMWK(productionMetrics.totalVolumeMWK)) : formatMWK(48000)}
                  </div>
                  <span className="text-[10px] text-emerald-300/80 font-semibold block">
                    {isAuthorizedOps ? 'Firestore task totals' : 'Demo value only'}
                  </span>
                </div>
              </div>

              {/* Step 9A: Pilot Launch Status Card */}
              <div className="bg-slate-950 rounded-2xl border border-emerald-500/30 p-5 space-y-4 shadow-lg">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2.5">
                    <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold">
                      <Compass className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="flex items-center space-x-2">
                        <h4 className="text-sm font-bold text-white font-heading">
                          TUMA Pilot Launch Status
                        </h4>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          pilotSettings.status === 'open'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : pilotSettings.status === 'preparing'
                              ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}>
                          {pilotSettings.status === 'open' ? '● Open for demo requests' : pilotSettings.status === 'preparing' ? '● Preparing' : '● Paused'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Central server-controlled availability across Malawi cities, operating areas, hours, and errand categories.
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => {
                      setActiveTab('pilot');
                      setPilotDraft(PilotRegistry.getSettings());
                      setPilotSaveSuccess(null);
                      setPilotSaveError(null);
                    }}
                    className="inline-flex items-center space-x-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs self-start sm:self-auto"
                  >
                    <span>Manage pilot launch settings</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Active Pilot Cities
                    </span>
                    <strong className="text-white text-sm font-bold block">
                      {pilotSettings.activeCities.length} / 4 Cities
                    </strong>
                    <span className="text-[10px] text-emerald-400 truncate block">
                      {pilotSettings.activeCities.length > 0 ? pilotSettings.activeCities.join(', ') : 'None active'}
                    </span>
                  </div>

                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Active Service Areas
                    </span>
                    <strong className="text-white text-sm font-bold block">
                      {APPROVED_PILOT_CITIES.reduce(
                        (sum, cityName) => sum + (pilotSettings.activeAreasByCity?.[cityName]?.length || 0),
                        0
                      )}{' '}
                      Areas
                    </strong>
                    <span className="text-[10px] text-slate-400 truncate block">
                      Lilongwe: {pilotSettings.activeAreasByCity?.Lilongwe?.length || 0} zones
                    </span>
                  </div>

                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Enabled Categories
                    </span>
                    <strong className="text-white text-sm font-bold block">
                      {pilotSettings.availableCategoryIds.length} / 7 Categories
                    </strong>
                    <span className="text-[10px] text-slate-400">
                      {pilotSettings.availableCategoryIds.length === 7 ? 'All task types enabled' : 'Selective scope'}
                    </span>
                  </div>

                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Operational Capacity
                    </span>
                    <strong className={`text-sm font-bold block ${
                      pilotSettings.capacity === 'normal' ? 'text-emerald-400' :
                      pilotSettings.capacity === 'limited' ? 'text-amber-400' : 'text-red-400'
                    }`}>
                      {pilotSettings.capacity === 'normal' ? 'Normal availability' :
                       pilotSettings.capacity === 'limited' ? 'Limited availability' : 'Paused for requests'}
                    </strong>
                    <span className="text-[10px] text-slate-400">
                      Dispatched runner load
                    </span>
                  </div>

                  <div className="bg-slate-900 rounded-xl p-3 border border-slate-800 space-y-1 col-span-2 sm:col-span-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Service Hours
                    </span>
                    <strong className="text-white text-xs font-bold block truncate">
                      {pilotSettings.serviceHours.includes('closed') 
                        ? 'Closed (00:00–24:00)' 
                        : pilotSettings.serviceHours.map(s => s === 'morning' ? '07–12' : s === 'afternoon' ? '12–17' : '17–20').join(', ')}
                    </strong>
                    <span className="text-[10px] text-slate-400">
                      Active operational windows
                    </span>
                  </div>
                </div>
              </div>

              {/* Grid: Activity Feed & Hub Overview */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Left 2 Cols: Activity Feed */}
                <div className="lg:col-span-2 bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div className="flex items-center space-x-2">
                      <Clock className="w-4 h-4 text-emerald-400" />
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                        Today’s Platform Activity Feed
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      Session Simulation
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {activityFeed.map((event) => (
                      <div
                        key={event.id}
                        className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-start justify-between text-xs gap-3"
                      >
                        <div className="flex items-start space-x-2.5">
                          <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                            event.type === 'request' ? 'bg-emerald-400' :
                            event.type === 'application' ? 'bg-amber-400' :
                            event.type === 'task' ? 'bg-blue-400' : 'bg-purple-400'
                          }`} />
                          <span className="text-slate-300 font-medium leading-relaxed">
                            {event.text}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
                          {event.time}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="pt-1 text-[11px] text-slate-500 flex items-center space-x-1.5">
                    <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span>Activity feed reflects fictional event updates in this browser session.</span>
                  </div>
                </div>

                {/* Right 1 Col: Quick Hub Status */}
                <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                  <div className="border-b border-slate-800 pb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                      Malawi Coverage Hubs
                    </h4>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div>
                        <strong className="text-white block">Lilongwe Hub</strong>
                        <span className="text-[11px] text-slate-400">Area 3, 47, 18, 10, Capital Hill</span>
                      </div>
                      <span className="text-emerald-400 font-bold text-xs bg-emerald-500/10 px-2 py-1 rounded">
                        Active (24)
                      </span>
                    </div>

                    <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div>
                        <strong className="text-white block">Blantyre Hub</strong>
                        <span className="text-[11px] text-slate-400">CBD, Namiwawa, Limbe, Sunnyside</span>
                      </div>
                      <span className="text-slate-300 font-bold text-xs bg-slate-800 px-2 py-1 rounded">
                        Active (14)
                      </span>
                    </div>

                    <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 flex items-center justify-between">
                      <div>
                        <strong className="text-white block">Zomba & Mzuzu</strong>
                        <span className="text-[11px] text-slate-400">Chinamwali, Katoto, Central</span>
                      </div>
                      <span className="text-slate-300 font-bold text-xs bg-slate-800 px-2 py-1 rounded">
                        Active (4)
                      </span>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800 text-[11px] text-slate-400 space-y-1">
                    <strong className="text-slate-200 block font-semibold">TUMA Operational Note:</strong>
                    <span>Designed for dispatchers to supervise task distribution across Malawi cities.</span>
                  </div>
                </div>

              </div>

              {/* Step 8B: Live Runner Availability & Preferences Operational Monitor */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    <SlidersHorizontal className="w-4 h-4 text-emerald-400" />
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                      Runner Pool Availability & Preferences Monitor (Step 8B Prototype)
                    </h4>
                  </div>
                  <span className="text-[10px] text-slate-400 bg-slate-900 px-2.5 py-1 rounded-full border border-slate-800">
                    Synced with Runner Demo State
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  
                  {/* Card 1: Active Demo Runner Status */}
                  <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Demo Active Runner
                      </span>
                      {runnerPreferences.workingStatus === 'available' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[10px] border border-emerald-500/30">
                          <Zap className="w-3 h-3 text-emerald-400" />
                          <span>Available</span>
                        </span>
                      ) : runnerPreferences.workingStatus === 'taking_break' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold text-[10px] border border-amber-500/30">
                          <Coffee className="w-3 h-3 text-amber-400" />
                          <span>Taking a break</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-400 font-bold text-[10px] border border-slate-700">
                          <Moon className="w-3 h-3 text-slate-400" />
                          <span>Offline</span>
                        </span>
                      )}
                    </div>

                    <div className="space-y-1">
                      <strong className="text-white text-sm block">Kondwani Phiri</strong>
                      <span className="text-xs text-slate-400 font-mono">Runner ID: RUN-MW-0842</span>
                    </div>

                    <div className="space-y-1.5 text-xs text-slate-300 border-t border-slate-800 pt-2.5">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Operating City:</span>
                        <strong className="text-emerald-400">{runnerPreferences.cityHub}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Transport Method:</span>
                        <strong className="text-white">{runnerPreferences.transportType}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Max Travel Range:</span>
                        <strong className="text-slate-200">{runnerPreferences.maxTravelRange.replace('up_to_', 'Up to ')}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Working Time Preference:</span>
                        <strong className="text-slate-200 capitalize">
                          {runnerPreferences.workingTimes && runnerPreferences.workingTimes.length > 0
                            ? runnerPreferences.workingTimes.map(t => t.replace('_', ' ')).join(', ')
                            : 'Flexible'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Active Task Category Preferences */}
                  <div className="bg-slate-900 rounded-xl p-4 border border-slate-800 space-y-3 md:col-span-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Accepted Errand Categories ({runnerPreferences.taskTypes.length} Active)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Controls task feed dispatch matching
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {runnerPreferences.taskTypes.map((type) => (
                        <span
                          key={type}
                          className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs text-emerald-300 font-medium flex items-center space-x-1"
                        >
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>{type}</span>
                        </span>
                      ))}
                    </div>

                    {runnerPreferences.preferredAreas && runnerPreferences.preferredAreas.length > 0 && (
                      <div className="border-t border-slate-800 pt-2.5 space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Preferred Operating Sectors / Neighbourhoods:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {runnerPreferences.preferredAreas.map((area) => (
                            <span
                              key={area}
                              className="px-2 py-0.5 rounded-md bg-slate-950 text-slate-300 border border-slate-800 text-[11px]"
                            >
                              {area}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <p className="text-[11px] text-slate-400 italic pt-1 border-t border-slate-800/80">
                      Runner availability and preferences shown here are prototype data only.
                    </p>
                  </div>

                </div>
              </div>

              {/* Step 10A: Pilot Performance & Pricing Validation Spotlight Banner */}
              <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950/40 rounded-2xl border border-emerald-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start space-x-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-black flex-shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="text-sm font-bold text-white">
                        Pilot Performance & Pricing Validation Dashboard
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        Step 10A
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                      Compare customer-selected travel distance estimates with manually verified operational outcomes. Validate MWK tariff accuracy, task completion times, and price variance before setting live platform pricing.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab('insights')}
                  className="inline-flex items-center space-x-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-lg shadow-emerald-950 self-start sm:self-auto flex-shrink-0"
                >
                  <span>Open Pilot Insights</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Step 10B: Pricing Rules & Approval Centre Spotlight Banner */}
              <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-amber-950/30 rounded-2xl border border-amber-500/30 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start space-x-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center font-black flex-shrink-0">
                    <Coins className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="text-sm font-bold text-white">
                        Pricing Rules & Approval Centre
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        Step 10B
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                      Test proposed demo pricing revisions using pilot evidence, run side-by-side scenario simulations, and deliberately approve active pricing versions for the prototype session.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => setActiveTab('pricing_rules')}
                  className="inline-flex items-center space-x-1.5 px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-slate-950 rounded-xl text-xs font-black transition-all cursor-pointer shadow-lg shadow-amber-950 self-start sm:self-auto flex-shrink-0"
                >
                  <span>Open Pricing Rules</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 2: CUSTOMER REQUESTS                                                  */}
          {/* ========================================================================= */}
          {activeTab === 'requests' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              
              {/* Filter bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-950 p-4 rounded-2xl border border-slate-800">
                <div className="flex items-center space-x-2">
                  <Filter className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-slate-300">Filter Status:</span>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {['all', 'new', 'awaiting_runner', 'assigned', 'in_progress', 'completed'].map(f => (
                      <button
                        key={f}
                        onClick={() => setRequestFilter(f)}
                        className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer capitalize text-[11px] ${
                          requestFilter === f
                            ? 'bg-emerald-500 text-slate-950 font-bold'
                            : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                        }`}
                      >
                        {f.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="text-xs text-slate-400">
                  Showing {filteredRequests.length} of {isAuthorizedOps ? liveCustomerRequests.length : customerRequests.length} {isAuthorizedOps ? 'live tasks' : 'demo requests'}
                </span>
              </div>

              {/* Assignment Success Alert if just assigned */}
              {(assignmentSuccessNote || assignRunnerSuccessMsg) && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{assignRunnerSuccessMsg || assignmentSuccessNote}</span>
                  </div>
                  <button onClick={() => { setAssignmentSuccessNote(null); setAssignRunnerSuccessMsg(null); }} className="text-emerald-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Cancellation Success Alert if just cancelled (Phase 7C-1) */}
              {cancelTaskSuccessMsg && (
                <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{cancelTaskSuccessMsg}</span>
                  </div>
                  <button onClick={() => setCancelTaskSuccessMsg(null)} className="text-rose-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Reassignment Success Alert if just reassigned (Phase 7C-2) */}
              {reassignRunnerSuccessMsg && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{reassignRunnerSuccessMsg}</span>
                  </div>
                  <button onClick={() => setReassignRunnerSuccessMsg(null)} className="text-amber-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Handover Lockout Override Success Alert (Phase 7C-3) */}
              {handoverResolveSuccessMsg && (
                <div className="p-3.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-xs text-purple-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>{handoverResolveSuccessMsg}</span>
                  </div>
                  <button onClick={() => setHandoverResolveSuccessMsg(null)} className="text-purple-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Requests List */}
              <div className="space-y-3">
                {isAuthorizedOps && opsLoading ? (
                  <div className="p-12 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-3">
                    <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs text-slate-400 font-medium">Connecting to real-time Firestore customer requests...</p>
                  </div>
                ) : isAuthorizedOps && opsError ? (
                  <div className="p-8 bg-red-950/20 rounded-2xl border border-red-500/30 text-center space-y-3">
                    <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
                    <h4 className="text-sm font-bold text-red-300">Production Stream Connection Failure</h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">{opsError}</p>
                    <p className="text-[11px] text-slate-500">
                      TUMA strict security policy prevents falling back to demo data for authorized operations accounts.
                    </p>
                    <button
                      onClick={handleReconnectOpsStream}
                      className="px-3.5 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Connection</span>
                    </button>
                  </div>
                ) : filteredRequests.length === 0 ? (
                  <div className="p-8 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-2">
                    <p className="text-xs text-slate-400">
                      {isAuthorizedOps ? 'No live customer requests found matching the current hub/status filter.' : 'No customer requests found.'}
                    </p>
                  </div>
                ) : (
                  filteredRequests.map((req) => (
                    <div
                      key={req.id}
                      className="bg-slate-950 rounded-2xl p-4 sm:p-5 border border-slate-800 hover:border-emerald-500/40 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            {req.id}
                          </span>
                          {isAuthorizedOps && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                              ● Production
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                            {req.category}
                          </span>
                          {req.cityHub && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-800/80 text-emerald-300 font-bold text-[10px] border border-emerald-500/20">
                              {req.cityHub}
                            </span>
                          )}
                          {req.travelDistanceLabel && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-900 text-slate-300 text-[10px] border border-slate-700">
                              {req.travelDistanceLabel}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            req.status === 'New' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                            req.status === 'Awaiting runner' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                            req.status === 'Assigned' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' :
                            req.status === 'In progress' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                            req.status === 'Completed' ? 'bg-slate-800 text-slate-400' :
                            'bg-red-500/20 text-red-300'
                          }`}>
                            {req.status}
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Submitted {req.submittedTime}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2 text-xs text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="font-semibold text-white">{req.pickupArea}</span>
                          <span className="text-slate-500">→</span>
                          <span className="font-semibold text-white">{req.destinationArea}</span>
                          <span className="text-slate-500">•</span>
                          <span className="text-slate-400 font-medium">Urgency: {req.urgency}</span>
                        </div>

                        <p className="text-xs text-slate-400 line-clamp-1">
                          {req.description}
                        </p>

                        {req.assignedRunnerName && (
                          <div className="text-[11px] text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded inline-flex items-center space-x-1">
                            <Bike className="w-3 h-3 text-emerald-400" />
                            <span>Assigned runner: <strong>{req.assignedRunnerName}</strong></span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center lg:flex-col lg:items-end justify-between gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-800">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block lg:text-right">
                            {isAuthorizedOps ? 'Authoritative Fare' : 'Estimated Customer Fare'}
                          </span>
                          <span className="text-base sm:text-lg font-black text-emerald-400 font-heading">
                            {formatMWK(req.estimatedFareMWK)}
                          </span>
                          <span className="text-[9px] text-slate-500 block lg:text-right">
                            {isAuthorizedOps ? 'Firestore task fare' : 'Demo fare'}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              if (isAuthorizedOps) {
                                const canonical = productionTasks.find(t => t.id === req.id || t.referenceCode === req.id);
                                if (canonical) {
                                  setSelectedProductionTask(canonical);
                                  return;
                                }
                              }
                              setSelectedRequest(req);
                            }}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer border border-slate-700"
                          >
                            {isAuthorizedOps ? 'Inspect Request' : 'View Details'}
                          </button>
                          {(req.status === 'New' || req.status === 'Awaiting runner') && (
                            isAuthorizedOps ? (
                              <button
                                onClick={() => {
                                  const canonical = productionTasks.find(t => t.id === req.id || t.referenceCode === req.id);
                                  if (canonical) {
                                    handleOpenProductionAssignRunner(canonical);
                                  }
                                }}
                                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs inline-flex items-center space-x-1.5"
                              >
                                <Bike className="w-3.5 h-3.5" />
                                <span>Assign runner</span>
                              </button>
                            ) : (
                              <button
                                onClick={() => handleOpenAssignRunner(req)}
                                className="px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs"
                              >
                                Assign runner (demo)
                              </button>
                            )
                          )}
                          {isAuthorizedOps && (() => {
                            const canonical = productionTasks.find(t => t.id === req.id || t.referenceCode === req.id);
                            if (canonical && canonical.status !== 'completed' && canonical.status !== 'cancelled') {
                              return (
                                <button
                                  type="button"
                                  onClick={() => handleOpenProductionCancelTask(canonical)}
                                  className="px-2.5 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1"
                                >
                                  <AlertTriangle className="w-3 h-3 text-rose-400" />
                                  <span>Cancel</span>
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 3: RUNNER APPLICATIONS                                                */}
          {/* ========================================================================= */}
          {activeTab === 'applications' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              
              {/* Disclaimer Notice */}
              <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-slate-300 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    <strong>Runner verification:</strong> Didit identity approval and TUMA operational approval are separate decisions.
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {applicationsLoading ? 'Loading…' : `${runnerApplications.length} ${isAuthorizedOps ? 'applications' : 'demo applicants'}`}
                </span>
              </div>

              {applicationsError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300" role="alert">
                  Could not load persistent Runner applications: {applicationsError}
                </div>
              )}
              {applicationsLoading && (
                <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-400">
                  Loading Runner applications…
                </div>
              )}

              {/* Step 8B: Approved Runner Pool & Live Working Status */}
              <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Bike className="w-4 h-4 text-emerald-400" />
                    <strong className="text-xs text-white uppercase tracking-wider">
                      Active Approved Runner Pool & Working Status (Prototype)
                    </strong>
                  </div>
                  <span className="text-[10px] text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    Prototype Dispatch View
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {FICTIONAL_APPROVED_RUNNERS.map((runner) => {
                    const isDynamicDemoRunner = runner.name === 'Kondwani Phiri';
                    const status = isDynamicDemoRunner ? runnerPreferences.workingStatus : 'available';
                    const transport = isDynamicDemoRunner ? runnerPreferences.transportType : runner.vehicle;
                    const hub = isDynamicDemoRunner ? runnerPreferences.cityHub : runner.hub;

                    return (
                      <div key={runner.id} className="p-3 bg-slate-900 rounded-xl border border-slate-800 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <strong className="text-slate-200">{runner.name}</strong>
                          {status === 'available' ? (
                            <span className="inline-flex items-center space-x-0.5 px-2 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 font-bold text-[9px] border border-emerald-500/30">
                              <Zap className="w-2.5 h-2.5 text-emerald-400" />
                              <span>Available</span>
                            </span>
                          ) : status === 'taking_break' ? (
                            <span className="inline-flex items-center space-x-0.5 px-2 py-0.2 rounded-full bg-amber-500/20 text-amber-300 font-bold text-[9px] border border-amber-500/30">
                              <Coffee className="w-2.5 h-2.5 text-amber-400" />
                              <span>On break</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-0.5 px-2 py-0.2 rounded-full bg-slate-800 text-slate-400 font-bold text-[9px] border border-slate-700">
                              <Moon className="w-2.5 h-2.5 text-slate-400" />
                              <span>Offline</span>
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-400 space-y-0.5">
                          <div>Hub: <span className="text-slate-300 font-medium">{hub}</span></div>
                          <div>Transport: <span className="text-slate-300 font-medium">{transport}</span></div>
                          <div>Rating: <span className="text-emerald-400 font-semibold">{runner.rating} ({runner.tasksDone} runs)</span></div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                
                <p className="text-[11px] text-slate-400 italic">
                  Runner availability and preferences shown here are prototype data only.
                </p>
              </div>

              {/* Filter */}
              <div className="flex items-center space-x-2 text-xs">
                <span className="text-slate-400 font-semibold">Filter:</span>
                {['all', 'pending_review', 'approved', 'needs_follow_up', 'declined'].map(f => (
                  <button
                    key={f}
                    onClick={() => setApplicationFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] cursor-pointer capitalize ${
                      applicationFilter === f
                        ? 'bg-emerald-500 text-slate-950 font-bold'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    {f.replace(/_/g, ' ')}
                  </button>
                ))}
              </div>

              {/* Applications List */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {filteredApplications.map((app) => (
                  <div
                    key={app.id}
                    className="bg-slate-950 rounded-2xl p-5 border border-slate-800 hover:border-emerald-500/40 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <div className="w-8 h-8 rounded-full bg-slate-800 text-emerald-400 flex items-center justify-center font-bold text-xs">
                            {app.applicantName.charAt(0)}
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white">
                              {app.applicantName}
                            </h4>
                            <span className="text-[11px] font-mono text-slate-400">
                              {app.id} • {app.cityHub}
                            </span>
                          </div>
                        </div>

                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          app.status === 'Approved' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                          app.status === 'Needs follow-up' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                          app.status === 'Declined' ? 'bg-red-500/20 text-red-300 border border-red-500/30' :
                          'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                        }`}>
                          {app.status}
                        </span>
                      </div>

                      <div className="p-3 bg-slate-900/90 rounded-xl border border-slate-800 text-xs space-y-1.5">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Transport:</span>
                          <strong className="text-slate-200">{app.transportMethod}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Account/email:</span>
                          <strong className="text-slate-200">{app.contactVerificationStatus || 'pending'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Didit identity:</span>
                          <strong className="text-slate-200">{app.identityStatus || 'Not started'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">TUMA operations:</span>
                          <strong className="text-slate-200">{app.operationalApprovalStatus || 'pending'}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Availability:</span>
                          <strong className="text-slate-200">{app.availability}</strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Languages:</span>
                          <strong className="text-slate-200">{app.languages}</strong>
                        </div>
                      </div>

                      <div className="text-xs text-slate-400 line-clamp-2">
                        <strong className="text-slate-300">Experience: </strong>
                        {app.experienceSummary}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2">
                      <button
                        onClick={() => setSelectedApplication(app)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold cursor-pointer"
                      >
                        Review Details
                      </button>

                      <div className="flex items-center space-x-1.5">
                        <button
                          onClick={() => handleInitiateAppAction(app, 'Approved')}
                          className="px-2.5 py-1.5 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-xl text-[11px] font-bold cursor-pointer"
                          title={isAuthorizedOps ? 'Approve Runner operationally' : 'Approve runner (demo)'}
                        >
                          {isAuthorizedOps ? 'Approve' : 'Approve (demo)'}
                        </button>
                        <button
                          onClick={() => handleInitiateAppAction(app, 'Needs follow-up')}
                          className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-xl text-[11px] font-semibold cursor-pointer"
                          title="Request follow-up (demo)"
                        >
                          Follow-up
                        </button>
                        <button
                          onClick={() => handleInitiateAppAction(app, 'Declined')}
                          className="px-2.5 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 rounded-xl text-[11px] font-semibold cursor-pointer"
                          title="Decline application (demo)"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {!applicationsLoading && !applicationsError && filteredApplications.length === 0 && (
                <div className="rounded-2xl border border-slate-800 bg-slate-950 p-6 text-center text-xs text-slate-400">
                  {isAuthorizedOps
                    ? 'No persistent Runner applications match this filter.'
                    : 'No demo applications match this filter.'}
                </div>
              )}
              {isAuthorizedOps && applicationsNextCursor && (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-400 text-center">
                    Showing {runnerApplications.length} loaded applications — more are available.
                  </p>
                  {applicationsLoadMoreError && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300" role="alert">
                      Could not load more Runner applications: {applicationsLoadMoreError}
                    </div>
                  )}
                  <div className="flex justify-center">
                    <button
                      onClick={() => void handleLoadMoreApplications()}
                      disabled={applicationsLoadingMore || applicationsLoading}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-slate-100 rounded-xl text-xs font-semibold cursor-pointer"
                    >
                      {applicationsLoadingMore ? 'Loading more…' : 'Load more applications'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 4: ACTIVE TASKS                                                       */}
          {/* ========================================================================= */}
          {activeTab === 'active_tasks' && (
            <div className="space-y-4 animate-in fade-in duration-150">
              
              <div className="flex items-center justify-between text-xs text-slate-400 bg-slate-950 p-3.5 rounded-2xl border border-slate-800">
                <span>{isAuthorizedOps ? 'Authoritative real-time dispatcher stream across Malawi Central Hubs' : 'Simulated milestone dispatcher monitoring across Malawi Hubs'}</span>
                <span className="text-emerald-400 font-semibold">
                  {(isAuthorizedOps ? liveActiveTasks : activeTasks).length} {isAuthorizedOps ? 'live active tasks' : 'active demo runs'}
                </span>
              </div>

              {supportFlagSuccess && (
                <div className="p-3.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-xs text-purple-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <Flag className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>{supportFlagSuccess}</span>
                  </div>
                  <button onClick={() => setSupportFlagSuccess(null)} className="text-purple-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Cancellation Success Alert if just cancelled (Phase 7C-1) */}
              {cancelTaskSuccessMsg && (
                <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{cancelTaskSuccessMsg}</span>
                  </div>
                  <button onClick={() => setCancelTaskSuccessMsg(null)} className="text-rose-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Reassignment Success Alert if just reassigned (Phase 7C-2) */}
              {reassignRunnerSuccessMsg && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{reassignRunnerSuccessMsg}</span>
                  </div>
                  <button onClick={() => setReassignRunnerSuccessMsg(null)} className="text-amber-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Handover Lockout Override Success Alert (Phase 7C-3) */}
              {handoverResolveSuccessMsg && (
                <div className="p-3.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-xs text-purple-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />
                    <span>{handoverResolveSuccessMsg}</span>
                  </div>
                  <button onClick={() => setHandoverResolveSuccessMsg(null)} className="text-purple-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="space-y-3">
                {isAuthorizedOps && opsLoading ? (
                  <div className="p-12 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-3">
                    <div className="w-8 h-8 border-3 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs text-slate-400 font-medium">Connecting to real-time Firestore active dispatch feed...</p>
                  </div>
                ) : isAuthorizedOps && opsError ? (
                  <div className="p-8 bg-red-950/20 rounded-2xl border border-red-500/30 text-center space-y-3">
                    <AlertTriangle className="w-8 h-8 text-red-400 mx-auto" />
                    <h4 className="text-sm font-bold text-red-300">Production Stream Connection Failure</h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">{opsError}</p>
                    <p className="text-[11px] text-slate-500">
                      TUMA strict security policy prevents falling back to demo data for authorized operations accounts.
                    </p>
                    <button
                      onClick={handleReconnectOpsStream}
                      className="px-3.5 py-1.5 bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/40 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1.5"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Retry Connection</span>
                    </button>
                  </div>
                ) : (isAuthorizedOps ? liveActiveTasks : activeTasks).length === 0 ? (
                  <div className="p-8 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-2">
                    <p className="text-xs text-slate-400">
                      {isAuthorizedOps ? 'No active production tasks currently in progress for the selected hub.' : 'No active tasks found.'}
                    </p>
                  </div>
                ) : (
                  (isAuthorizedOps ? liveActiveTasks : activeTasks).map((task) => (
                    <div
                      key={task.id}
                      className="bg-slate-950 rounded-2xl p-4 sm:p-5 border border-slate-800 hover:border-emerald-500/40 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                            {task.id}
                          </span>
                          {isAuthorizedOps && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                              ● Production
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                            {task.category}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            task.status === 'Completed' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                            task.status === 'In progress' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                            task.status === 'Ready for handover' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                            task.status === 'Runner heading to pickup' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                            task.status === 'Clarification requested' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                            task.status === 'Needs attention' ? 'bg-red-500/20 text-red-300 border border-red-500/30' :
                            'bg-slate-800 text-slate-400'
                          }`}>
                            {task.status}
                          </span>

                          {/* Handover Status Badges */}
                          {task.handoverStatus === 'needs_ops_review' || (task.failedPinAttempts && task.failedPinAttempts >= 3) ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/20 text-red-300 border border-red-500/40 flex items-center space-x-1">
                              <AlertCircle className="w-3 h-3 text-red-400 shrink-0" />
                              <span>Handover: Needs Review ({task.failedPinAttempts || 3} failed PINs)</span>
                            </span>
                          ) : task.handoverStatus === 'handover_confirmed' || task.status === 'Completed' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center space-x-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                              <span>Handover: Confirmed</span>
                            </span>
                          ) : task.handoverStatus === 'awaiting_customer_review' || task.status === 'Ready for handover' ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center space-x-1">
                              <Clock className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>Handover: Awaiting Review</span>
                            </span>
                          ) : null}

                          {/* Step 12C: Clarification Status Badges */}
                          {task.clarification && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center space-x-1 border ${
                              task.clarificationStatus === 'pending' || (task.clarificationStatus as any) === 'awaiting_customer_response' || task.clarification.status === 'pending' || (task.clarification.status as any) === 'awaiting_customer_response'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : (task.clarificationStatus === 'resolved' && task.clarification.customerResponse) || (task.clarificationStatus as any) === 'customer_responded' || (task.clarification.status as any) === 'customer_responded'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}>
                              <HelpCircle className="w-3 h-3 text-amber-400 shrink-0" />
                              <span>
                                {task.clarificationStatus === 'pending' || (task.clarificationStatus as any) === 'awaiting_customer_response' || task.clarification.status === 'pending' || (task.clarification.status as any) === 'awaiting_customer_response'
                                  ? 'Clarification: Pending customer'
                                  : (task.clarificationStatus === 'resolved' && task.clarification.customerResponse) || (task.clarificationStatus as any) === 'customer_responded' || (task.clarification.status as any) === 'customer_responded'
                                  ? 'Clarification: Customer replied'
                                  : 'Clarification: Resolved'}
                              </span>
                            </span>
                          )}

                          <span className="text-[11px] text-slate-500">
                            Updated {task.lastUpdateTime}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2 text-xs text-slate-300">
                          <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="font-semibold text-white">{task.routeAreas}</span>
                        </div>

                        <div className="flex items-center space-x-2 text-xs text-slate-400">
                          <Bike className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Runner: <strong className="text-slate-200">{task.assignedRunner}</strong></span>
                        </div>

                        {/* Step 12C: Clarification preview */}
                        {task.clarification && (
                          <div className="text-[11px] bg-amber-500/10 p-2.5 rounded-xl border border-amber-500/20 space-y-1">
                            <div className="flex items-center justify-between text-[10px] text-amber-400 font-bold uppercase tracking-wider">
                              <span>Safe Clarification — {task.clarification.categoryLabel}</span>
                              <span className="font-mono text-slate-400 font-normal">{task.clarification.requestedAt}</span>
                            </div>
                            {task.clarification.runnerNote && (
                              <div className="text-slate-300">
                                <strong className="text-slate-200">Runner query:</strong> {task.clarification.runnerNote}
                              </div>
                            )}
                            {task.clarification.customerResponse && (
                              <div className="text-emerald-300 bg-emerald-500/10 p-1.5 rounded border border-emerald-500/20">
                                <strong className="text-emerald-200">Customer response:</strong> {task.clarification.customerResponse}
                                {task.clarification.customerRespondedAt && (
                                  <span className="text-[10px] text-emerald-400/70 font-mono ml-2">
                                    ({task.clarification.customerRespondedAt})
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {task.supportNote && (
                          <div className="text-[11px] text-red-300 bg-red-500/10 p-2 rounded-lg border border-red-500/20 flex items-start space-x-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                            <span>{task.supportNote}</span>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center md:flex-col md:items-end justify-between gap-3 pt-2 md:pt-0 border-t md:border-t-0 border-slate-800">
                        <div>
                          <span className="text-[10px] text-slate-400 uppercase font-bold block md:text-right">
                            {isAuthorizedOps ? 'Est. Runner Earnings' : 'Est. Runner Earnings'}
                          </span>
                          <span className="text-base sm:text-lg font-black text-emerald-400 font-heading">
                            {formatMWK(task.estimatedRunnerEarningsMWK)}
                          </span>
                          <span className="text-[9px] text-slate-500 block md:text-right">
                            {isAuthorizedOps ? 'Non-authoritative estimate' : 'Demo estimate'}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2">
                          <button
                            onClick={() => {
                              if (isAuthorizedOps) {
                                const canonical = productionTasks.find(t => t.id === task.id || t.referenceCode === task.id);
                                if (canonical) {
                                  setSelectedProductionTask(canonical);
                                  return;
                                }
                              }
                              setSelectedActiveTask(task);
                            }}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold cursor-pointer border border-slate-700"
                          >
                            {isAuthorizedOps ? 'Inspect Live Task' : 'View Timeline'}
                          </button>
                          {isAuthorizedOps ? (
                            <>
                              {(() => {
                                const canonical = productionTasks.find(t => t.id === task.id || t.referenceCode === task.id);
                                if (!canonical) return null;
                                const isReassignable = (canonical.status === 'runner_assigned' || canonical.status === 'heading_to_pickup') && Boolean(canonical.assignedRunnerId);
                                const isHandoverLocked = canonical.status === 'ready_for_handover' && canonical.handoverStatus === 'needs_ops_review' && (canonical.failedPinAttempts || 0) >= 3;
                                const isCancellable = canonical.status !== 'completed' && canonical.status !== 'cancelled';
                                const hasPendingClarification =
                                  (canonical.status === 'heading_to_pickup' || canonical.status === 'in_progress') &&
                                  (canonical.clarificationStatus === 'pending' ||
                                   canonical.clarification?.status === 'pending');
                                return (
                                  <>
                                    {hasPendingClarification && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenProductionClarification(canonical)}
                                        className="px-2.5 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-xl text-xs font-bold cursor-pointer transition-all inline-flex items-center space-x-1"
                                      >
                                        <HelpCircle className="w-3 h-3 text-amber-400" />
                                        <span>Needs Clarification</span>
                                      </button>
                                    )}
                                    {isHandoverLocked && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenProductionHandoverOverride(canonical)}
                                        className="px-2.5 py-1.5 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 border border-rose-500/40 rounded-xl text-xs font-bold cursor-pointer transition-all inline-flex items-center space-x-1"
                                      >
                                        <KeyRound className="w-3 h-3 text-rose-400" />
                                        <span>Resolve Lockout</span>
                                      </button>
                                    )}
                                    {isReassignable && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenProductionReassignRunner(canonical)}
                                        className="px-2.5 py-1.5 bg-amber-950/40 hover:bg-amber-900/60 text-amber-300 border border-amber-800/40 rounded-xl text-xs font-bold cursor-pointer transition-all inline-flex items-center space-x-1"
                                      >
                                        <RotateCcw className="w-3 h-3 text-amber-400" />
                                        <span>Reassign</span>
                                      </button>
                                    )}
                                    {isCancellable && (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenProductionCancelTask(canonical)}
                                        className="px-2.5 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-xl text-xs font-bold cursor-pointer transition-all inline-flex items-center space-x-1"
                                      >
                                        <AlertTriangle className="w-3 h-3 text-rose-400" />
                                        <span>Cancel</span>
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                              <span className="text-[10px] text-slate-500 italic bg-slate-900 px-2 py-1 rounded border border-slate-800">
                                Live dispatch
                              </span>
                            </>
                          ) : (
                            <button
                              onClick={() => handleFlagTaskForSupport(task)}
                              className="px-3 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-semibold cursor-pointer"
                            >
                              Flag for support (demo)
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 5: SUPPORT & SAFETY                                                   */}
          {/* ========================================================================= */}
          {activeTab === 'support' && (
            <div className="space-y-5 animate-in fade-in duration-150">
              
              {/* Prominent Safety Statement */}
              <div className="p-4 bg-red-950/40 border border-red-500/40 rounded-2xl text-xs text-red-200 space-y-1.5">
                <div className="flex items-center space-x-2 text-red-400 font-bold">
                  <ShieldCheck className="w-4 h-4" />
                  <span>TUMA Safety & Emergency Support Policy</span>
                </div>
                <p className="leading-relaxed text-slate-300 text-[11px]">
                  For urgent safety concerns, use appropriate local emergency and support channels. TUMA prototype support is not an emergency service.
                </p>
              </div>

              {/* Support Action Success Banner */}
              {supportActionSuccess && (
                <div className="p-3.5 bg-emerald-500/15 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between animate-in fade-in">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{supportActionSuccess}</span>
                  </div>
                  <button onClick={() => setSupportActionSuccess(null)} className="text-emerald-400 hover:text-white">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: `All (${supportItems.length})` },
                    { id: 'open', label: `Open (${supportItems.filter(i => i.status === 'Open').length})` },
                    { id: 'in_review', label: `In review (${supportItems.filter(i => i.status === 'In review').length})` },
                    { id: 'resolved', label: `Resolved (${supportItems.filter(i => i.status === 'Resolved').length})` },
                    { id: 'cancellation', label: `Cancellations (${supportItems.filter(i => i.category === 'Cancellation' || i.issueType?.toLowerCase().includes('cancel') || i.title.toLowerCase().includes('cancel')).length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSupportFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl font-bold transition-all cursor-pointer ${
                        supportFilter === tab.id
                          ? 'bg-emerald-500 text-slate-950 shadow-xs'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="text-[11px] text-slate-400">
                  Showing {filteredSupportItems.length} support ticket{filteredSupportItems.length === 1 ? '' : 's'}
                </div>
              </div>

              {/* Support Queue List */}
              <div className="space-y-3">
                {filteredSupportItems.length === 0 ? (
                  <div className="p-8 text-center bg-slate-950 rounded-2xl border border-slate-800 text-slate-400 text-xs">
                    No support tickets match the selected filter.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {filteredSupportItems.map((item) => {
                      const itemSource = item.source || (item.category === 'Runner Support' ? 'Runner' : item.category === 'Cancellation' ? 'Customer' : 'Operations');
                      const isCancellation = item.category === 'Cancellation' || item.issueType?.toLowerCase().includes('cancel') || item.title.toLowerCase().includes('cancel');

                      return (
                        <div
                          key={item.id}
                          className={`bg-slate-950 rounded-2xl p-4 sm:p-5 border transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                            item.status === 'Open' ? 'border-amber-500/40 hover:border-amber-500/60' :
                            item.status === 'In review' ? 'border-blue-500/30 hover:border-blue-500/50' :
                            'border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="space-y-2 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {/* Source Badge */}
                              <span className={`px-2 py-0.5 rounded-md font-bold text-[10px] uppercase tracking-wider ${
                                itemSource === 'Customer' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                                itemSource === 'Runner' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                                itemSource === 'Operations' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' :
                                'bg-slate-800 text-slate-300'
                              }`}>
                                Source: {itemSource}
                              </span>

                              <span className="font-mono font-bold text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
                                {item.id}
                              </span>

                              <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                                {item.category}
                              </span>

                              {/* Priority Badge */}
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.priority === 'High' ? 'bg-red-500/20 text-red-300 border border-red-500/30' :
                                item.priority === 'Medium' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                                'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                              }`}>
                                {item.priority} Priority
                              </span>

                              {/* Status Badge */}
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                item.status === 'Resolved' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                                item.status === 'In review' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                                'bg-red-500/20 text-red-300 border border-red-500/30'
                              }`}>
                                {item.status}
                              </span>

                              {item.relatedTaskRef && (
                                <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800/40">
                                  Task: {item.relatedTaskRef}
                                </span>
                              )}
                            </div>

                            <h4 className="text-sm font-bold text-white flex items-center space-x-2">
                              <span>{item.title}</span>
                              {isCancellation && (
                                <span className="text-[10px] bg-red-950 text-red-300 px-2 py-0.2 rounded-md font-medium border border-red-800/40">
                                  Cancellation Request
                                </span>
                              )}
                            </h4>

                            <p className="text-xs text-slate-400 leading-relaxed">
                              {item.description}
                            </p>

                            {item.submittedByNote && (
                              <div className="text-[11px] text-slate-300 bg-slate-900 p-2.5 rounded-xl border border-slate-800">
                                <strong className="text-slate-400">{itemSource} Note:</strong> "{item.submittedByNote}"
                              </div>
                            )}

                            {item.resolutionNote && (
                              <div className="text-[11px] text-emerald-300 bg-emerald-500/10 p-2.5 rounded-xl border border-emerald-500/20">
                                <strong>Resolution Note:</strong> {item.resolutionNote}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center md:flex-col md:items-end justify-between gap-2.5 pt-2 md:pt-0 border-t md:border-t-0 border-slate-800">
                            <span className="text-[11px] text-slate-500">
                              Reported {item.reportedAt}
                            </span>

                            <div className="flex items-center space-x-2">
                              <button
                                onClick={() => {
                                  setSelectedSupportItem(item);
                                  setCustomResolutionNote(item.resolutionNote || '');
                                }}
                                className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-xl text-xs font-bold cursor-pointer border border-slate-700 transition-all flex items-center space-x-1.5"
                              >
                                <span>Review & Action</span>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 6: CENTRAL PILOT LAUNCH SETTINGS                                      */}
          {/* ========================================================================= */}
          {activeTab === 'pilot' && (
            <div className="space-y-6 animate-in fade-in duration-150">
              
              {/* Header & Central Operations Banner */}
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div>
                    <h3 className="text-lg font-bold text-white font-heading flex items-center space-x-2">
                      <Compass className="w-5 h-5 text-emerald-400" />
                      <span>Central Pilot Availability Controls</span>
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Authoritative Operations configuration enforced centrally across customer ordering, Firestore security rules, and backend validation.
                    </p>
                  </div>

                  <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20 self-start sm:self-auto">
                    Firestore Central Policy
                  </span>
                </div>

                {/* Fail-Closed Missing / Malformed Central Policy Alert */}
                {pilotStatusMeta.state !== 'loaded' && (
                  <div className="p-4 bg-amber-500/15 border border-amber-500/40 rounded-2xl text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start space-x-3">
                      <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <strong className="text-amber-300 font-bold block">
                          Central Pilot Configuration {pilotStatusMeta.state === 'missing' ? 'Not Initialized' : pilotStatusMeta.state === 'malformed' ? 'Invalid' : 'Unavailable'} — Ordering Paused
                        </strong>
                        <p className="text-[11px] leading-relaxed text-amber-100/90">
                          {pilotStatusMeta.errorMessage || 'Customer ordering is paused safely until Operations saves or initializes the central `/pilotConfigurations/current` document.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSavingPilot}
                      onClick={() => void handleResetPilotSettings()}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      Initialize Open 4-City Pilot
                    </button>
                  </div>
                )}

                {/* Governance Notice */}
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl text-xs text-emerald-200 flex items-start space-x-3">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <strong className="text-emerald-300 font-bold block">
                      Server-Controlled Customer Access
                    </strong>
                    <p className="text-[11px] leading-relaxed text-emerald-100/85">
                      Changes saved here update the live central configuration immediately for all customers across devices. Opening pilot status will never automatically enable disabled cities, areas, or categories.
                    </p>
                  </div>
                </div>

                {/* Error Feedback Banner */}
                {pilotSaveError && (
                  <div className="p-4 bg-red-500/15 border border-red-500/30 rounded-2xl text-xs text-red-300 flex items-center justify-between animate-in fade-in shadow-md">
                    <div className="flex items-center space-x-2.5">
                      <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
                      <span className="font-semibold">{pilotSaveError}</span>
                    </div>
                    <button
                      onClick={() => setPilotSaveError(null)}
                      className="text-red-300 hover:text-white text-xs underline cursor-pointer ml-3"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Save Feedback Banner */}
                {pilotSaveSuccess && (
                  <div className="p-4 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl text-xs text-emerald-300 flex items-center justify-between animate-in fade-in shadow-md">
                    <div className="flex items-center space-x-2.5">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <span className="font-semibold">{pilotSaveSuccess}</span>
                    </div>
                    <button
                      onClick={() => setPilotSaveSuccess(null)}
                      className="text-emerald-400 hover:text-white text-xs underline cursor-pointer ml-3"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>

              {/* CONTROL 1: PILOT STATUS */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                <div className="border-b border-slate-800 pb-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                    1. Pilot Status
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Controls overall customer errand acceptance. Selecting Open respects the specific cities, areas, and categories enabled below.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'open' as PilotStatus,
                      label: 'Open for customer requests',
                      desc: 'Accepts customer requests matching enabled cities, areas, hours, and categories.',
                      badge: 'Live Service',
                      color: 'border-emerald-500/60 bg-emerald-950/40 text-emerald-300'
                    },
                    {
                      id: 'preparing' as PilotStatus,
                      label: 'Preparing',
                      desc: 'Operational preparation mode. Customer errand submissions are blocked.',
                      badge: 'Pre-Launch',
                      color: 'border-blue-500/60 bg-blue-950/40 text-blue-300'
                    },
                    {
                      id: 'paused' as PilotStatus,
                      label: 'Paused',
                      desc: 'Temporarily suspends new errand requests while keeping active tasks accessible.',
                      badge: 'Standby',
                      color: 'border-amber-500/60 bg-amber-950/40 text-amber-300'
                    }
                  ].map((statusOpt) => {
                    const isSelected = pilotDraft.status === statusOpt.id;
                    return (
                      <button
                        key={statusOpt.id}
                        type="button"
                        onClick={() => setPilotDraft(prev => ({ ...prev, status: statusOpt.id }))}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-3 ${
                          isSelected
                            ? `${statusOpt.color} ring-2 ring-emerald-500/30 shadow-md`
                            : 'border-slate-800 bg-slate-900/80 hover:bg-slate-800/80 text-slate-300'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-xs text-white">
                              {statusOpt.label}
                            </span>
                            <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                              isSelected ? 'border-emerald-400 bg-emerald-500' : 'border-slate-600'
                            }`}>
                              {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed">
                            {statusOpt.desc}
                          </p>
                        </div>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-950/60 text-slate-400 self-start border border-slate-800">
                          {statusOpt.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CONTROL 2: APPROVED PILOT CITIES & PER-CITY SERVICE AREAS */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-5">
                <div className="border-b border-slate-800 pb-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                      2. Approved Pilot Cities & Operating Areas
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Enable or pause each approved Malawi city, then configure exact active neighborhoods per city.
                    </p>
                  </div>
                  <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-500/20">
                    {(pilotDraft.activeAreasByCity?.[inspectedPilotCity] || []).length} / {(PILOT_CITY_AREAS[inspectedPilotCity] || []).length} Areas in {inspectedPilotCity}
                  </span>
                </div>

                {/* City Active Toggles + Inspector Selection */}
                <div className="space-y-2">
                  <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                    Approved Operating Cities (Toggle Active Status & Select to Edit Areas):
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {APPROVED_PILOT_CITIES.map((city) => {
                      const isCityActive = pilotDraft.activeCities.includes(city);
                      const isInspected = inspectedPilotCity === city;
                      const cityAreasCount = pilotDraft.activeAreasByCity?.[city]?.length || 0;
                      const totalCityAreas = PILOT_CITY_AREAS[city]?.length || 0;
                      return (
                        <div
                          key={city}
                          className={`p-3 rounded-xl border transition-all flex flex-col justify-between space-y-2 ${
                            isInspected
                              ? 'border-emerald-500 bg-emerald-950/50 ring-2 ring-emerald-500/30'
                              : 'border-slate-800 bg-slate-900'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => setInspectedPilotCity(city)}
                              className="font-bold text-xs text-white flex items-center space-x-1.5 cursor-pointer text-left"
                            >
                              <MapPin className={`w-3.5 h-3.5 ${isCityActive ? 'text-emerald-400' : 'text-slate-500'}`} />
                              <span>{city}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActiveCity(city)}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer transition-colors ${
                                isCityActive
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : 'bg-slate-800 text-slate-400 border-slate-700'
                              }`}
                            >
                              {isCityActive ? 'Active' : 'Closed'}
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setInspectedPilotCity(city)}
                            className="text-[10px] text-slate-400 hover:text-slate-200 text-left cursor-pointer"
                          >
                            {cityAreasCount}/{totalCityAreas} approved zones active {isInspected ? '• Editing' : '• Edit zones'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Service Areas for Selected City */}
                <div className="space-y-3 pt-2 border-t border-slate-850">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                        Approved Service Areas in {inspectedPilotCity}:
                      </label>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {inspectedPilotCity === 'Lilongwe'
                          ? 'All 10 approved Lilongwe operating areas (Lilongwe Town / City Centre, Area 3, Area 9, Area 10, Area 18, Area 25, Area 43, Area 47, Old Town, Kanengo).'
                          : `Verified operating zones for ${inspectedPilotCity}.`}
                      </p>
                    </div>
                    <div className="flex items-center space-x-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleSelectAllAreas}
                        className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer underline"
                      >
                        Select all
                      </button>
                      <span className="text-slate-600">•</span>
                      <button
                        type="button"
                        onClick={handleClearAllAreas}
                        className="text-[11px] text-slate-400 hover:text-slate-300 font-semibold cursor-pointer underline"
                      >
                        Clear all
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {(PILOT_CITY_AREAS[inspectedPilotCity] || []).map((area) => {
                      const isSelected = (pilotDraft.activeAreasByCity?.[inspectedPilotCity] || []).includes(area);

                      return (
                        <button
                          key={area}
                          type="button"
                          onClick={() => handleToggleArea(area)}
                          className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between space-x-2 ${
                            isSelected
                              ? 'border-emerald-500/80 bg-emerald-950/40 text-emerald-200 ring-1 ring-emerald-500/30'
                              : 'border-slate-800 bg-slate-900/60 hover:bg-slate-850 text-slate-400'
                          }`}
                        >
                          <div className="flex items-center space-x-2 min-w-0">
                            <span className={`w-4 h-4 rounded shrink-0 flex items-center justify-center text-[10px] ${
                              isSelected ? 'bg-emerald-500 text-slate-950 font-bold' : 'border border-slate-600'
                            }`}>
                              {isSelected ? '✓' : ''}
                            </span>
                            <span className="text-xs font-semibold text-slate-200 truncate">
                              {area}
                            </span>
                          </div>
                          <span className={`text-[9px] px-1.5 py-0.5 rounded shrink-0 font-mono ${
                            isSelected
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-slate-800 text-slate-400'
                          }`}>
                            {isSelected ? 'Open' : 'Paused'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* CONTROL 3: OPERATING HOURS */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                <div className="border-b border-slate-800 pb-2.5 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                      3. Operating Service Hours (CAT)
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Default daylight operations run 07:00–17:00 CAT (Morning + Afternoon). Scheduled requests outside enabled windows are rejected.
                    </p>
                  </div>
                  <Clock className="w-4 h-4 text-emerald-400" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {PILOT_SERVICE_HOURS_CONFIG.map((slot) => {
                    const isSelected = pilotDraft.serviceHours.includes(slot.id);
                    return (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => handleToggleServiceHourSlot(slot.id)}
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2.5 ${
                          isSelected
                            ? slot.id === 'closed'
                              ? 'border-red-500/70 bg-red-950/40 text-red-300 ring-2 ring-red-500/20'
                              : 'border-emerald-500/70 bg-emerald-950/40 text-emerald-300 ring-2 ring-emerald-500/20'
                            : 'border-slate-800 bg-slate-900/80 hover:bg-slate-850 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-white">
                            {slot.label}
                          </span>
                          <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            isSelected ? (slot.id === 'closed' ? 'border-red-400 bg-red-500' : 'border-emerald-400 bg-emerald-500') : 'border-slate-600'
                          }`}>
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                          </span>
                        </div>
                        <span className="text-xs font-mono font-bold text-slate-300">
                          {slot.timeRange}
                        </span>
                        <p className="text-[11px] text-slate-400 leading-tight">
                          {slot.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CONTROL 4: AVAILABLE TASK CATEGORIES */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                <div className="border-b border-slate-800 pb-2.5 flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                      4. Available Errand Categories (All 7 Supported Categories)
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      Control which end-to-end TUMA categories customers can book. Disabled categories are rejected both in the UI and backend.
                    </p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={handleSelectAllCategories}
                      className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer underline"
                    >
                      Select all
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={handleClearAllCategories}
                      className="text-[11px] text-slate-400 hover:text-slate-300 font-semibold cursor-pointer underline"
                    >
                      Clear all
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                  {PILOT_TASK_CATEGORIES.map((cat) => {
                    const isSelected = pilotDraft.availableCategoryIds.includes(cat.id);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleToggleCategory(cat.id)}
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2 ${
                          isSelected
                            ? 'border-emerald-500/70 bg-emerald-950/40 text-emerald-200'
                            : 'border-slate-800 bg-slate-900/60 hover:bg-slate-850 text-slate-400'
                        }`}
                      >
                        <div className="flex items-start justify-between space-x-2">
                          <span className="text-xs font-bold text-white">
                            {cat.name}
                          </span>
                          <span className={`w-4 h-4 rounded shrink-0 flex items-center justify-center text-[10px] ${
                            isSelected ? 'bg-emerald-500 text-slate-950 font-bold' : 'border border-slate-600'
                          }`}>
                            {isSelected ? '✓' : ''}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-tight">
                          {cat.desc}
                        </p>
                        <div className="pt-1">
                          {isSelected ? (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Enabled
                            </span>
                          ) : (
                            <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700">
                              Disabled
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CONTROL 5: CAPACITY SETTING */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 space-y-4">
                <div className="border-b border-slate-800 pb-2.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-200 font-heading">
                    5. Capacity Setting
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Controls runner dispatch availability and customer throughput alerts.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      id: 'normal' as PilotCapacitySetting,
                      label: 'Normal availability',
                      desc: 'Full dispatch capacity with standard turnaround estimates.',
                      color: 'border-emerald-500/60 bg-emerald-950/40'
                    },
                    {
                      id: 'limited' as PilotCapacitySetting,
                      label: 'Limited availability',
                      desc: 'Shows high-demand warning on customer requests while allowing orders.',
                      color: 'border-amber-500/60 bg-amber-950/40'
                    },
                    {
                      id: 'paused' as PilotCapacitySetting,
                      label: 'Paused for new requests',
                      desc: 'Customer errand submissions are temporarily paused due to maximum pilot load.',
                      color: 'border-red-500/60 bg-red-950/40'
                    }
                  ].map((capOpt) => {
                    const isSelected = pilotDraft.capacity === capOpt.id;
                    return (
                      <button
                        key={capOpt.id}
                        type="button"
                        onClick={() => setPilotDraft(prev => ({ ...prev, capacity: capOpt.id }))}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2.5 ${
                          isSelected
                            ? `${capOpt.color} text-white ring-2 ring-emerald-500/30 shadow-md`
                            : 'border-slate-800 bg-slate-900/80 hover:bg-slate-850 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-white">
                            {capOpt.label}
                          </span>
                          <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center ${
                            isSelected ? 'border-emerald-400 bg-emerald-500' : 'border-slate-600'
                          }`}>
                            {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-slate-950" />}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {capOpt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* ACTION TOOLBAR: SAVE & RESET */}
              <div className="bg-slate-950 rounded-2xl border border-slate-800 p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-xs text-slate-400 text-center sm:text-left">
                  <span className="font-semibold text-slate-300 block">
                    Central Server Configuration (/pilotConfigurations/current):
                  </span>
                  <span>Saving publishes immediately to Firestore for all customer sessions and backend checks.</span>
                </div>

                <div className="flex items-center space-x-3 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={isSavingPilot}
                    onClick={() => void handleResetPilotSettings()}
                    className="flex-1 sm:flex-none px-4 py-3 bg-slate-900 hover:bg-slate-850 border border-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center space-x-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset to Defaults</span>
                  </button>

                  <button
                    type="button"
                    id="save-pilot-settings-btn"
                    disabled={isSavingPilot}
                    onClick={() => void handleSavePilotSettings()}
                    className="flex-1 sm:flex-none px-6 py-3 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-60 shadow-md flex items-center justify-center space-x-2"
                  >
                    <Check className="w-4 h-4" />
                    <span>{isSavingPilot ? 'Saving...' : 'Save Pilot Settings'}</span>
                  </button>
                </div>
              </div>

            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 7: IN-APP UPDATES CENTRE (Step 9C)                                    */}
          {/* ========================================================================= */}
          {activeTab === 'updates' && (
            <div className="bg-slate-950 p-6 rounded-3xl border border-slate-800 space-y-4">
              <UpdatesCentreView
                role="ops"
                updates={opsUpdates}
                onSelectTaskRef={(taskRef) => {
                  const reqMatch = customerRequests.find(
                    (r) => r.id.toUpperCase() === taskRef.toUpperCase()
                  );
                  if (reqMatch) {
                    setSelectedRequest(reqMatch);
                    setActiveTab('requests');
                    return;
                  }
                  const activeMatch = activeTasks.find(
                    (t) => t.id.toUpperCase() === taskRef.toUpperCase()
                  );
                  if (activeMatch) {
                    setSelectedActiveTask(activeMatch);
                    setActiveTab('active_tasks');
                    return;
                  }
                  const supMatch = supportItems.find(
                    (s) =>
                      s.relatedTaskRef?.toUpperCase() === taskRef.toUpperCase() ||
                      s.id.toUpperCase() === taskRef.toUpperCase()
                  );
                  if (supMatch) {
                    setSelectedSupportItem(supMatch);
                    setActiveTab('support');
                    return;
                  }
                  setActiveTab('requests');
                }}
              />
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 8: PILOT INSIGHTS & PRICING VALIDATION (Step 10A)                     */}
          {/* ========================================================================= */}
          {activeTab === 'insights' && (
            <div className="space-y-4">
              <PilotInsightsView onNavigateToTab={(tab) => setActiveTab(tab as any)} />
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 9: PRICING RULES & APPROVAL CENTRE (Step 10B)                          */}
          {/* ========================================================================= */}
          {activeTab === 'pricing_rules' && (
            <div className="space-y-4">
              <PricingRulesView onNavigateToTab={(tab) => setActiveTab(tab as any)} />
            </div>
          )}

          {/* ========================================================================= */}
          {/* TAB 10: TUMA ONLINE SERVICES & PROVIDER APPROVAL (Stage 5)                */}
          {/* ========================================================================= */}
          {activeTab === 'online_services' && (
            <div className="space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-white space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xl font-bold font-heading">Online Service Provider Approvals & Catalogue</h3>
                    <p className="text-slate-400 text-sm">Review professional applications, manage service listings, and govern digital service categories.</p>
                  </div>
                  <span className="bg-purple-500/20 text-purple-300 border border-purple-500/30 px-3 py-1 rounded-full text-xs font-bold">
                    Stage 5 Active
                  </span>
                </div>
              </div>

              {/* Provider Applications Section */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                <h4 className="font-bold text-slate-100 text-base flex items-center gap-2">
                  <Users className="w-5 h-5 text-emerald-400" />
                  <span>Pending & Active Online Provider Applications</span>
                </h4>
                <div className="space-y-3">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">Chikondi Phiri</span>
                        <span className="bg-blue-500/20 text-blue-300 px-2 py-0.5 rounded text-[10px] font-bold">Business Plans & Advisory</span>
                      </div>
                      <p className="text-slate-400 text-xs">Lilongwe • 5+ years experience • Portfolio verified</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button 
                        onClick={() => alert('Provider application approved successfully!')}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-lg text-xs transition flex items-center gap-1.5"
                      >
                        <Check className="w-4 h-4" /> Approve
                      </button>
                      <button 
                        onClick={() => alert('Provider application rejected.')}
                        className="bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 font-bold px-4 py-2 rounded-lg text-xs transition"
                      >
                        Reject
                      </button>
                    </div>
                  </div>

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">Tadala Banda</span>
                        <span className="bg-purple-500/20 text-purple-300 px-2 py-0.5 rounded text-[10px] font-bold">Career & Résumé Services</span>
                      </div>
                      <p className="text-slate-400 text-xs">Blantyre • Executive CV Writer • Portfolio verified</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" /> Approved
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Service Categories Governance */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                <h4 className="font-bold text-slate-100 text-base flex items-center gap-2">
                  <Layers className="w-5 h-5 text-emerald-400" />
                  <span>Online Service Categories & Pricing Rules</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {ONLINE_SERVICE_CATEGORIES.map(cat => (
                    <div key={cat.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                      <div className="flex justify-between items-start">
                        <h5 className="font-bold text-white text-sm">{cat.title}</h5>
                        <span className="text-xs font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                          Min Base: K{cat.basePriceMWK.toLocaleString()}
                        </span>
                      </div>
                      <p className="text-slate-400 text-xs leading-relaxed">{cat.shortDescription}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ========================================================================= */}
      {/* SUB-MODAL: PRODUCTION TASK INSPECTION (READ-ONLY OPERATIONS DESK)         */}
      {/* ========================================================================= */}
      {selectedProductionTask && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden text-slate-100">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2.5">
                <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded border border-emerald-500/20">
                  {selectedProductionTask.id}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold border border-emerald-500/30">
                  ● Production Firestore Task
                </span>
                <span className="text-xs text-slate-400 font-semibold truncate max-w-[140px]">
                  {selectedProductionTask.categoryTitle || selectedProductionTask.category}
                </span>
              </div>
              <button
                onClick={() => setSelectedProductionTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              {/* Status Banner */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Operational Status
                  </span>
                  <span className="text-sm font-bold text-emerald-400 font-mono">
                    {selectedProductionTask.status}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    City Hub
                  </span>
                  <span className="text-xs font-bold text-white">
                    {selectedProductionTask.cityHub}
                  </span>
                </div>
              </div>

              {/* Errand Description */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Errand Scope & Instructions
                </span>
                <p className="text-xs text-slate-200 leading-relaxed bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  {selectedProductionTask.description || selectedProductionTask.title}
                </p>
              </div>

              {/* Route & Landmark Locations */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center space-x-2">
                    <MapPin className="w-4 h-4 text-emerald-400" />
                    <span className="text-slate-400 font-medium">Urban Hub:</span>
                    <strong className="text-white">{selectedProductionTask.cityHub}</strong>
                  </div>
                  {selectedProductionTask.travelDistanceLabel && (
                    <span className="text-[10px] bg-slate-900 border border-slate-700 text-emerald-400 px-2 py-0.5 rounded font-mono">
                      {selectedProductionTask.travelDistanceLabel}
                    </span>
                  )}
                </div>

                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                    <span className="text-slate-400 font-semibold">Origin / Pickup:</span>
                    <strong className="text-white">{selectedProductionTask.pickup.area}</strong>
                  </div>
                  {selectedProductionTask.pickup.landmark && (
                    <div className="pl-4 text-[11px] text-emerald-400 font-medium">
                      Landmark: {selectedProductionTask.pickup.landmark}
                    </div>
                  )}
                  {selectedProductionTask.pickup.note && (
                    <div className="pl-4 text-[10px] text-slate-400 italic">
                      Note: {selectedProductionTask.pickup.note}
                    </div>
                  )}
                </div>

                <div className="space-y-0.5 pt-1.5 border-t border-slate-900">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-blue-400 shrink-0" />
                    <span className="text-slate-400 font-semibold">Destination / Handover:</span>
                    <strong className="text-white">{selectedProductionTask.destination.area}</strong>
                  </div>
                  {selectedProductionTask.destination.landmark && (
                    <div className="pl-4 text-[11px] text-blue-300 font-medium">
                      Landmark: {selectedProductionTask.destination.landmark}
                    </div>
                  )}
                  {selectedProductionTask.destination.note && (
                    <div className="pl-4 text-[10px] text-slate-400 italic">
                      Note: {selectedProductionTask.destination.note}
                    </div>
                  )}
                </div>
              </div>

              {/* Stakeholders: Customer & Runner */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-1.5 text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Requester (Customer)
                  </span>
                  <div className="font-semibold text-white">{selectedProductionTask.customerName}</div>
                  <div className="text-[11px] text-slate-400">{selectedProductionTask.customerPhone}</div>
                  <div className="text-[9px] font-mono text-slate-500 truncate">UID: {selectedProductionTask.customerId}</div>
                </div>

                <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-1.5 text-xs">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Assigned Runner
                  </span>
                  <div className="font-semibold text-emerald-400">
                    {selectedProductionTask.assignedRunnerName || 'Unassigned'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {selectedProductionTask.assignedRunnerTransport || 'No transport info'}
                  </div>
                  <div className="text-[9px] font-mono text-slate-500 truncate">
                    {selectedProductionTask.assignedRunnerId ? `UID: ${selectedProductionTask.assignedRunnerId}` : 'Awaiting claim'}
                  </div>
                </div>
              </div>

              {/* Upfront Fare & Runner Payout Data (Directive 3) */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    Fare & Runner Compensation
                  </span>
                  <span className="text-[9px] font-mono bg-slate-900 text-slate-400 px-1.5 py-0.5 rounded border border-slate-800">
                    Phase 7A Read-Only
                  </span>
                </div>

                <div className="space-y-1 text-slate-300 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Upfront Customer Service Fee (Authoritative):</span>
                    <span className="font-mono font-bold text-white">
                      {formatMWK(selectedProductionTask.estimatedFareMWK)}
                    </span>
                  </div>

                  {selectedProductionTask.fareBreakdown && (
                    <>
                      <div className="flex justify-between text-slate-400 pl-2 text-[10px]">
                        <span>• Base Service Fee:</span>
                        <span className="font-mono text-slate-300">{formatMWK(selectedProductionTask.fareBreakdown.baseServiceFee)}</span>
                      </div>
                      <div className="flex justify-between text-slate-400 pl-2 text-[10px]">
                        <span>• Distance Charge:</span>
                        <span className="font-mono text-slate-300">+{formatMWK(selectedProductionTask.fareBreakdown.travelDistanceFee)}</span>
                      </div>
                      {(selectedProductionTask.fareBreakdown.urgencyFee ?? 0) > 0 && (
                        <div className="flex justify-between text-slate-400 pl-2 text-[10px]">
                          <span>• Urgency Fee:</span>
                          <span className="font-mono text-slate-300">+{formatMWK(selectedProductionTask.fareBreakdown.urgencyFee)}</span>
                        </div>
                      )}
                    </>
                  )}

                  <div className="flex justify-between pt-1.5 border-t border-slate-800 text-emerald-300 font-semibold">
                    <span>Est. Runner Earnings (Non-Authoritative Estimate):</span>
                    <span className="font-mono font-bold">
                      {formatMWK(selectedProductionTask.fareBreakdown?.runnerEstimatedEarningsMWK ?? Math.round(selectedProductionTask.estimatedFareMWK * 0.8))}
                    </span>
                  </div>
                </div>

                <div className="p-2.5 bg-slate-900 rounded-lg border border-slate-800 text-[10px] text-slate-400 leading-relaxed">
                  <strong className="text-amber-400 block mb-0.5">ℹ️ Financial Notice (Phase 7A):</strong>
                  Customer fee is the authoritative upfront charge stored in Firestore. Runner payout is a client-calculated earnings projection (80% dispatch estimate). Payments and automated disbursements are not integrated in Phase 7A.
                </div>
              </div>

              {/* Item Shopping Budget & Spend Reconciliation (if applicable) */}
              {selectedProductionTask.hasItemBudget && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Item Shopping Budget & Reconciliation
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Approved Budget:</span>
                      <strong className="text-white font-mono">{formatMWK(selectedProductionTask.itemBudgetMWK || 0)}</strong>
                    </div>
                    <div className="bg-slate-900 p-2.5 rounded-lg border border-slate-800">
                      <span className="text-slate-400 block text-[10px]">Reconciliation:</span>
                      <strong className="text-amber-300 font-mono capitalize">{selectedProductionTask.reconciliationStatus || 'Pending'}</strong>
                    </div>
                  </div>
                  {selectedProductionTask.itemSpendRecord && (
                    <div className="flex justify-between text-[11px] text-slate-300 pt-1">
                      <span>Total Spend Recorded:</span>
                      <strong className="font-mono text-emerald-400">{formatMWK(selectedProductionTask.itemSpendRecord.actualSpendMWK)}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* Handover Safety Status */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  In-Person Handover Safety State
                </span>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Handover Status:</span>
                  <strong className="text-white capitalize">{selectedProductionTask.handoverStatus || 'Not started'}</strong>
                </div>
                {(selectedProductionTask.failedPinAttempts ?? 0) > 0 && (
                  <div className="flex items-center justify-between text-[11px] text-red-400">
                    <span>Incorrect PIN Attempts:</span>
                    <strong className="font-mono">{selectedProductionTask.failedPinAttempts} / 3</strong>
                  </div>
                )}
                {selectedProductionTask.handoverCustomerConfirmed && (
                  <div className="text-[11px] text-emerald-400">
                    ✓ Recipient has inspected and confirmed items
                  </div>
                )}
              </div>

              {/* Operations Dispatch Audit Details (Phase 7B) */}
              {selectedProductionTask.assignmentAudit && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-emerald-500/20 text-xs space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                      Operations Dispatch Audit Log
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Dispatched By:</span>
                      <strong className="text-slate-200">
                        {selectedProductionTask.assignmentAudit.assignedByName || 'Operations Admin'} ({selectedProductionTask.assignmentAudit.assignedByRole})
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Timestamp:</span>
                      <strong className="text-slate-200 font-mono text-[10px]">
                        {new Date(selectedProductionTask.assignmentAudit.assignedAt).toLocaleString()}
                      </strong>
                    </div>
                  </div>
                  {selectedProductionTask.assignmentAudit.note && (
                    <div className="text-[11px] text-slate-300 pt-1 border-t border-slate-900">
                      <span className="text-slate-400 text-[10px] block">Dispatcher Note:</span>
                      <p className="italic text-slate-300">{selectedProductionTask.assignmentAudit.note}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Operations Assignment History Details (Phase 7C-2) */}
              {selectedProductionTask.assignmentHistory && selectedProductionTask.assignmentHistory.length > 0 && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-sky-500/30 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
                        Assignment & Reassignment Audit Trail ({selectedProductionTask.assignmentHistory.length})
                      </span>
                    </div>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-800/40 font-mono">
                      Append-Only
                    </span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1 divide-y divide-slate-900">
                    {selectedProductionTask.assignmentHistory.map((hist, idx) => (
                      <div key={idx} className="pt-2 first:pt-0 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            hist.action === 'operations_reassignment'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}>
                            {hist.action === 'operations_reassignment' ? 'Operations Reassignment' : 'Initial Dispatch / Claim'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(hist.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-300">
                          {hist.previousRunnerName && (
                            <span className="text-slate-400">Replaced: <strong className="text-slate-300">{hist.previousRunnerName}</strong> → </span>
                          )}
                          <span className="text-emerald-300">Assigned: <strong>{hist.newRunnerName}</strong></span>
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center justify-between">
                          <span>By: {hist.actorName} ({hist.actorRole})</span>
                          {hist.category && (
                            <span className="text-amber-400/90 font-mono text-[9px] uppercase">[{hist.category}]</span>
                          )}
                        </div>
                        {hist.reason && (
                          <div className="text-[10px] text-slate-300 bg-slate-900/60 p-1.5 rounded border border-slate-800">
                            Reason: {hist.reason}
                            {hist.note && <div className="italic text-slate-400 mt-0.5">Note: {hist.note}</div>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Operations Cancellation Audit Details (Phase 7C-1) */}
              {selectedProductionTask.cancellationAudit && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-rose-500/30 text-xs space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
                      Operations Cancellation Audit Log
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
                    <div>
                      <span className="text-slate-400 block text-[10px]">Cancelled By:</span>
                      <strong className="text-slate-200">
                        {selectedProductionTask.cancellationAudit.cancelledByName || 'Operations Admin'} ({selectedProductionTask.cancellationAudit.cancelledByRole})
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[10px]">Timestamp:</span>
                      <strong className="text-slate-200 font-mono text-[10px]">
                        {new Date(selectedProductionTask.cancellationAudit.cancelledAt).toLocaleString()}
                      </strong>
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300 pt-1 border-t border-slate-900 space-y-1">
                    <div>
                      <span className="text-slate-400 text-[10px] block">Cancellation Reason:</span>
                      <p className="text-rose-300 font-medium">{selectedProductionTask.cancellationAudit.reason}</p>
                    </div>
                    {selectedProductionTask.cancellationAudit.note && (
                      <div>
                        <span className="text-slate-400 text-[10px] block">Explanatory Note:</span>
                        <p className="italic text-slate-300">{selectedProductionTask.cancellationAudit.note}</p>
                      </div>
                    )}
                    {selectedProductionTask.cancellationAudit.assignedRunnerName && (
                      <div className="text-[10px] text-slate-400 pt-0.5">
                        Historical runner record preserved: <span className="text-slate-300 font-medium">{selectedProductionTask.cancellationAudit.assignedRunnerName}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Handover Lockout Alert Banner (Phase 7C-3) */}
              {selectedProductionTask.status === 'ready_for_handover' &&
                selectedProductionTask.handoverStatus === 'needs_ops_review' &&
                (selectedProductionTask.failedPinAttempts || 0) >= 3 && (
                  <div className="bg-rose-950/40 rounded-xl p-3.5 border border-rose-500/40 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <KeyRound className="w-4 h-4 text-rose-400 shrink-0" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
                          Handover Deadlock — Recipient PIN Lockout
                        </span>
                      </div>
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-900/60 text-rose-200 border border-rose-700/50 font-mono font-bold">
                        {selectedProductionTask.failedPinAttempts} Failed Attempts
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300">
                      Runner entered invalid recipient PIN 3+ times. Keypad is locked. Errand requires Operations intervention to resolve the deadlock.
                    </p>
                    {isAuthorizedOps && (
                      <button
                        type="button"
                        onClick={() => handleOpenProductionHandoverOverride(selectedProductionTask)}
                        className="w-full mt-1 px-3 py-2 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-sm"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Resolve Handover Lockout</span>
                      </button>
                    )}
                  </div>
                )}

              {/* Operations Handover Override Audit Trail (Phase 7C-3) */}
              {selectedProductionTask.handoverOverrideAudit && selectedProductionTask.handoverOverrideAudit.length > 0 && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-purple-500/30 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <KeyRound className="w-3.5 h-3.5 text-purple-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 block">
                        Handover Override Audit Trail ({selectedProductionTask.handoverOverrideAudit.length})
                      </span>
                    </div>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-purple-950 text-purple-300 border border-purple-800/40 font-mono">
                      Append-Only
                    </span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1 divide-y divide-slate-900">
                    {selectedProductionTask.handoverOverrideAudit.map((entry, idx) => (
                      <div key={idx} className="pt-2 first:pt-0 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            entry.action === 'override_complete'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}>
                            {entry.action === 'override_complete' ? 'Manual Override Complete' : 'Lockout Reset (0 Attempts)'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center justify-between">
                          <span>By: <strong className="text-slate-200">{entry.actorName || 'Operations'}</strong> ({entry.actorRole})</span>
                          {entry.verificationMethod && (
                            <span className="text-emerald-400 font-mono text-[9px]">[{entry.verificationMethod.replace(/_/g, ' ')}]</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-300 bg-slate-900/60 p-1.5 rounded border border-slate-800">
                          Reason: {entry.reason}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Clarification Details Card & Resolution (Phase 7C-4) */}
              {(selectedProductionTask.clarification || selectedProductionTask.clarificationStatus === 'pending') && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-amber-500/40 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <HelpCircle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                        Runner Clarification Request (Phase 7C-4)
                      </span>
                    </div>
                    <span className={`text-[9px] px-2 py-0.5 rounded font-mono font-bold ${
                      selectedProductionTask.clarificationStatus === 'resolved' || selectedProductionTask.clarification?.status === 'resolved'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800/40'
                        : 'bg-amber-950 text-amber-300 border border-amber-800/40'
                    }`}>
                      {selectedProductionTask.clarificationStatus === 'resolved' || selectedProductionTask.clarification?.status === 'resolved'
                        ? 'RESOLVED'
                        : 'PENDING RESPONSE'}
                    </span>
                  </div>

                  <div className="p-2.5 bg-slate-900/60 rounded-lg border border-slate-800 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between text-[10px] text-slate-400">
                      <span>Category: <strong className="text-amber-300">{selectedProductionTask.clarification?.categoryLabel || selectedProductionTask.clarification?.category || 'General Errand Query'}</strong></span>
                      {selectedProductionTask.clarification?.requestedAt && (
                        <span className="font-mono">{new Date(selectedProductionTask.clarification.requestedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      )}
                    </div>
                    {selectedProductionTask.clarification?.runnerNote && (
                      <div className="text-slate-200">
                        <span className="text-[10px] text-slate-400 block">Runner Query / Instructions:</span>
                        <p className="italic">“{selectedProductionTask.clarification.runnerNote}”</p>
                      </div>
                    )}
                    {selectedProductionTask.assignedRunnerName && (
                      <div className="text-[10px] text-slate-400">
                        Assigned Courier: <strong className="text-slate-300">{selectedProductionTask.assignedRunnerName}</strong>
                      </div>
                    )}
                    {selectedProductionTask.clarification?.customerResponse && (
                      <div className="mt-2 p-2 bg-emerald-950/40 border border-emerald-500/30 rounded text-emerald-200">
                        <span className="text-[10px] text-emerald-400 font-bold block uppercase tracking-wider">Answer Recorded:</span>
                        “{selectedProductionTask.clarification.customerResponse}”
                        {selectedProductionTask.clarification.customerRespondedAt && (
                          <span className="block text-[9px] text-emerald-400/80 font-mono mt-0.5">
                            Recorded at {new Date(selectedProductionTask.clarification.customerRespondedAt).toLocaleTimeString()}
                          </span>
                        )}
                      </div>
                    )}
                    {selectedProductionTask.clarification?.resolutionNote && (
                      <div className="text-[10px] text-slate-300 bg-slate-900 p-1.5 rounded border border-slate-800">
                        <span className="text-slate-400 block font-semibold">Operations Resolution Note:</span>
                        {selectedProductionTask.clarification.resolutionNote}
                      </div>
                    )}
                  </div>

                  {isAuthorizedOps &&
                    (selectedProductionTask.status === 'heading_to_pickup' || selectedProductionTask.status === 'in_progress') &&
                    (selectedProductionTask.clarificationStatus === 'pending' || selectedProductionTask.clarification?.status === 'pending') && (
                      <button
                        type="button"
                        onClick={() => handleOpenProductionClarification(selectedProductionTask)}
                        className="w-full py-2 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 font-bold rounded-lg text-xs transition-colors flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>Mediate / Resolve Clarification</span>
                      </button>
                    )}
                </div>
              )}

              {/* Clarification Audit Trail (Phase 7C-4 Subcollection) */}
              {selectedTaskClarificationAudits && selectedTaskClarificationAudits.length > 0 && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-amber-500/30 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                        Clarification Mediation Audit Trail ({selectedTaskClarificationAudits.length})
                      </span>
                    </div>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800/40 font-mono">
                      Subcollection Append-Only
                    </span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1 divide-y divide-slate-900">
                    {selectedTaskClarificationAudits.map((entry, idx) => (
                      <div key={entry.id || idx} className="pt-2 first:pt-0 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            entry.action === 'ops_resolution'
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : entry.action === 'ops_dismissal'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                          }`}>
                            {entry.action === 'ops_resolution'
                              ? 'Operations Resolution'
                              : entry.action === 'ops_dismissal'
                              ? 'Operations Dismissal'
                              : 'Customer Response'}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {new Date(entry.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center justify-between">
                          <span>By: <strong className="text-slate-200">{entry.actorName || 'Operations'}</strong> ({entry.actorRole})</span>
                          {entry.channel && (
                            <span className="text-amber-400 font-mono text-[9px]">[{entry.channel.replace(/_/g, ' ')}]</span>
                          )}
                        </div>
                        {entry.answer && (
                          <div className="text-[10px] text-emerald-300 bg-slate-900/60 p-1.5 rounded border border-slate-800">
                            Answer: “{entry.answer}”
                          </div>
                        )}
                        {entry.notes && (
                          <div className="text-[10px] text-slate-300 bg-slate-900/40 p-1.5 rounded border border-slate-800">
                            Notes: {entry.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Handover Verification Events Log */}
              {selectedProductionTask.handoverEvents && selectedProductionTask.handoverEvents.length > 0 && (
                <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Handover Verification Events ({selectedProductionTask.handoverEvents.length})
                    </span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 font-mono">
                      Log
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {selectedProductionTask.handoverEvents.map((evt, idx) => (
                      <div key={idx} className="p-2 bg-slate-900/50 rounded-lg text-slate-300 text-[11px] border border-slate-800/80">
                        <div className="flex justify-between items-center text-[10px] text-slate-500 font-mono mb-0.5">
                          <span className="text-slate-400 font-semibold">{evt.label}</span>
                          <span>{evt.time}</span>
                        </div>
                        {evt.detail && <p className="text-slate-400 text-[10px]">{evt.detail}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Milestone Timeline */}
              {selectedProductionTask.timeline && selectedProductionTask.timeline.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Milestone Audit Timeline
                  </span>
                  <div className="space-y-1">
                    {selectedProductionTask.timeline.map((step, sIdx) => (
                      <div key={sIdx} className="p-2.5 bg-slate-950 rounded-lg text-xs border border-slate-800 flex justify-between items-center">
                        <div className="flex items-center space-x-2">
                          <div className={`w-2 h-2 rounded-full ${step.completed ? 'bg-emerald-400' : 'bg-slate-600'}`} />
                          <span className={step.completed ? 'text-slate-200 font-semibold' : 'text-slate-500'}>
                            {step.label}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-500 font-mono">{step.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Action / Inspection Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950">
              <div className="flex items-center space-x-2 text-[11px] text-slate-400">
                {selectedProductionTask.status === 'request_received' ? (
                  <span className="text-emerald-400 font-medium">
                    ● Errand awaiting runner assignment
                  </span>
                ) : (
                  <span>
                    Current Status: <strong className="text-white capitalize">{selectedProductionTask.status.replace(/_/g, ' ')}</strong>
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-3">
                {selectedProductionTask.status === 'request_received' && (
                  <button
                    type="button"
                    onClick={() => handleOpenProductionAssignRunner(selectedProductionTask)}
                    className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs inline-flex items-center space-x-1.5"
                  >
                    <Bike className="w-3.5 h-3.5" />
                    <span>Assign Runner</span>
                  </button>
                )}
                {isAuthorizedOps && (selectedProductionTask.status === 'runner_assigned' || selectedProductionTask.status === 'heading_to_pickup') && Boolean(selectedProductionTask.assignedRunnerId) && (
                  <button
                    type="button"
                    onClick={() => handleOpenProductionReassignRunner(selectedProductionTask)}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs inline-flex items-center space-x-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reassign Runner</span>
                  </button>
                )}
                {isAuthorizedOps &&
                  (selectedProductionTask.status === 'heading_to_pickup' || selectedProductionTask.status === 'in_progress') &&
                  (selectedProductionTask.clarificationStatus === 'pending' || selectedProductionTask.clarification?.status === 'pending') && (
                    <button
                      type="button"
                      onClick={() => handleOpenProductionClarification(selectedProductionTask)}
                      className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs inline-flex items-center space-x-1.5"
                    >
                      <HelpCircle className="w-3.5 h-3.5" />
                      <span>Resolve Clarification</span>
                    </button>
                  )}
                {isAuthorizedOps &&
                  selectedProductionTask.status === 'ready_for_handover' &&
                  selectedProductionTask.handoverStatus === 'needs_ops_review' &&
                  (selectedProductionTask.failedPinAttempts || 0) >= 3 && (
                    <button
                      type="button"
                      onClick={() => handleOpenProductionHandoverOverride(selectedProductionTask)}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs inline-flex items-center space-x-1.5"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      <span>Resolve Handover Lockout</span>
                    </button>
                  )}
                {isAuthorizedOps && selectedProductionTask.status !== 'completed' && selectedProductionTask.status !== 'cancelled' && (
                  <button
                    type="button"
                    onClick={() => handleOpenProductionCancelTask(selectedProductionTask)}
                    className="px-3.5 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-700/50 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs inline-flex items-center space-x-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                    <span>Cancel Errand</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedProductionTask(null)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-bold cursor-pointer transition-all border border-slate-700"
                >
                  Close Inspector
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: CUSTOMER REQUEST DETAILS & ASSIGNMENT PANEL                    */}
      {/* ========================================================================= */}
      {selectedRequest && !showAssignRunnerModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden text-slate-100">
            
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2">
                <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded border border-emerald-500/20">
                  {selectedRequest.id}
                </span>
                <span className="text-xs text-slate-400 font-semibold">{selectedRequest.category}</span>
              </div>
              <button
                onClick={() => setSelectedRequest(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Task Request Description
                </span>
                <p className="text-xs text-slate-200 leading-relaxed bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  {selectedRequest.description}
                </p>
              </div>

              {/* Area Locations & Distance */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center space-x-2">
                    <MapPin className="w-4 h-4 text-emerald-400" />
                    <span className="text-slate-400 font-medium">City Hub:</span>
                    <strong className="text-white">{selectedRequest.cityHub || 'Lilongwe'}</strong>
                  </div>
                  {selectedRequest.travelDistanceLabel && (
                    <span className="text-[10px] bg-slate-900 border border-slate-700 text-emerald-400 px-2 py-0.5 rounded font-mono">
                      {selectedRequest.travelDistanceLabel}
                    </span>
                  )}
                </div>
                <div className="space-y-0.5">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                    <span className="text-slate-400 font-semibold">Pickup Area:</span>
                    <strong className="text-white">{selectedRequest.pickupArea}</strong>
                  </div>
                  {selectedRequest.pickupLandmark && (
                    <div className="pl-4 text-[11px] text-emerald-400 font-medium">
                      Landmark: {selectedRequest.pickupLandmark}
                    </div>
                  )}
                  {selectedRequest.pickupNote && (
                    <div className="pl-4 text-[10px] text-slate-400 italic">
                      Note: {selectedRequest.pickupNote}
                    </div>
                  )}
                </div>

                <div className="space-y-0.5 pt-1.5 border-t border-slate-900">
                  <div className="flex items-center space-x-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-blue-400 shrink-0" />
                    <span className="text-slate-400 font-semibold">Destination Area:</span>
                    <strong className="text-white">{selectedRequest.destinationArea}</strong>
                  </div>
                  {selectedRequest.destinationLandmark && (
                    <div className="pl-4 text-[11px] text-blue-300 font-medium">
                      Landmark: {selectedRequest.destinationLandmark}
                    </div>
                  )}
                  {selectedRequest.destinationNote && (
                    <div className="pl-4 text-[10px] text-slate-400 italic">
                      Note: {selectedRequest.destinationNote}
                    </div>
                  )}
                </div>
              </div>

              {/* Step 7B: Transparent Demo Fare Breakdown */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2">
                <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    Transparent Demo Fare Model (MWK)
                  </span>
                  <span className="text-[9px] font-mono bg-slate-900 text-slate-400 px-1.5 py-0.5 rounded border border-slate-800">
                    Interactive Demo
                  </span>
                </div>

                <div className="space-y-1 text-slate-300 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Base Service Fee ({selectedRequest.category}):</span>
                    <span className="font-mono text-white">
                      {formatMWK(selectedRequest.transparentFareBreakdown?.baseServiceFee ?? selectedRequest.fareBreakdown.baseFare)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">
                      Distance Fee ({selectedRequest.travelDistanceLabel || 'Distance Estimate'}):
                    </span>
                    <span className="font-mono text-white">
                      +{formatMWK(selectedRequest.transparentFareBreakdown?.travelDistanceFee ?? selectedRequest.fareBreakdown.distanceCharge)}
                    </span>
                  </div>
                  {(selectedRequest.transparentFareBreakdown?.urgencyFee ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Urgency Priority ({selectedRequest.urgency}):</span>
                      <span className="font-mono text-white">
                        +{formatMWK(selectedRequest.transparentFareBreakdown!.urgencyFee)}
                      </span>
                    </div>
                  )}
                  {(selectedRequest.transparentFareBreakdown?.complexityAdjustmentFee ?? 0) > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-400">Complexity Adjustment:</span>
                      <span className="font-mono text-white">
                        +{formatMWK(selectedRequest.transparentFareBreakdown!.complexityAdjustmentFee)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between pt-1.5 border-t border-slate-800 font-bold text-white text-xs">
                    <span>Total Customer Service Fee:</span>
                    <span className="font-mono text-emerald-400">
                      {formatMWK(selectedRequest.transparentFareBreakdown?.serviceFeeTotal ?? selectedRequest.fareBreakdown.total)}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-300 text-xs font-semibold">
                    <span>Estimated runner earnings:</span>
                    <span className="font-mono font-bold">
                      {formatMWK(selectedRequest.transparentFareBreakdown?.runnerEstimatedEarningsMWK ?? Math.round(selectedRequest.fareBreakdown.total * 0.8))}
                    </span>
                  </div>
                </div>

                <div className="pt-1 border-t border-slate-800 text-[10px] text-slate-500 text-center">
                  Runner earnings shown are prototype estimates only. TUMA’s final payout rules will be introduced before launch.
                </div>
              </div>

              {/* Operational Validation Pilot Operations Overview */}
              <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 font-bold text-slate-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    <span>Operational Validation Pilot</span>
                  </div>
                  <span className="text-[10px] bg-amber-950 border border-amber-800 text-amber-300 px-2 py-0.5 rounded font-mono">
                    Operational validation task
                  </span>
                </div>

                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-2 text-[11px] text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Customer payment:</span>
                    <strong className="text-emerald-400">No customer payment collected</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Runner payout:</span>
                    <strong className="text-emerald-400">No runner payout processed in app</strong>
                  </div>
                  <div className="pt-2 border-t border-slate-800 space-y-1">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Operations Focus Areas:
                    </span>
                    <p className="text-slate-300">
                      Timing, landmark clarity, task completion, handover, and incidents.
                    </p>
                  </div>
                </div>

                <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 space-y-1.5">
                  <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Operations Manual Note (Runner Compensation):
                  </label>
                  <div className="text-xs text-slate-200 bg-slate-950 p-2.5 rounded border border-slate-800 italic">
                    “KHOMA internal test-runner compensation handled outside the prototype, if applicable.”
                  </div>
                </div>
              </div>

              {/* Status History */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Status History
                </span>
                <div className="space-y-1.5">
                  {selectedRequest.statusHistory.map((hist, idx) => (
                    <div key={idx} className="p-2.5 bg-slate-950 rounded-lg text-xs border border-slate-800 flex justify-between items-center">
                      <div>
                        <strong className="text-slate-200">{hist.status}</strong>
                        <p className="text-[11px] text-slate-400">{hist.note}</p>
                      </div>
                      <span className="text-[10px] text-slate-500 font-mono">{hist.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                onClick={() => setSelectedRequest(null)}
                className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>

              {(selectedRequest.status === 'New' || selectedRequest.status === 'Awaiting runner') && (
                isAuthorizedOps ? (
                  <button
                    type="button"
                    onClick={() => {
                      const canonical = productionTasks.find((t) => t.id === selectedRequest.id || t.referenceCode === selectedRequest.id);
                      if (canonical) {
                        setSelectedRequest(null);
                        handleOpenProductionAssignRunner(canonical);
                      }
                    }}
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center space-x-1.5"
                  >
                    <Bike className="w-4 h-4" />
                    <span>Assign Runner (Live Dispatch)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowAssignRunnerModal(true)}
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Assign runner (demo)
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: SIMULATED RUNNER SELECTION PANEL                               */}
      {/* ========================================================================= */}
      {showAssignRunnerModal && selectedRequest && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-800 text-slate-100">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30">
              <Bike className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1">
              <h4 className="text-lg font-bold text-white font-heading">
                Assign Runner (Simulated)
              </h4>
              <p className="text-xs text-slate-400 leading-relaxed">
                Select an approved fictional runner to assign to request <strong className="text-white">{selectedRequest.id}</strong>.
              </p>
            </div>

            {/* Runner Selection List */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Available Approved Runners in Lilongwe Hub:
              </span>
              <div className="space-y-2">
                {FICTIONAL_APPROVED_RUNNERS.map((runner) => {
                  const isDynamicDemoRunner = runner.name === 'Kondwani Phiri';
                  const runnerStatus = isDynamicDemoRunner ? runnerPreferences.workingStatus : 'available';
                  const runnerVehicle = isDynamicDemoRunner ? runnerPreferences.transportType : runner.vehicle;
                  const runnerCity = isDynamicDemoRunner ? runnerPreferences.cityHub : runner.hub;

                  return (
                    <label
                      key={runner.id}
                      className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        selectedRunnerForAssignment === runner.name
                          ? 'bg-emerald-500/10 border-emerald-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <input
                          type="radio"
                          name="runnerAssignment"
                          checked={selectedRunnerForAssignment === runner.name}
                          onChange={() => setSelectedRunnerForAssignment(runner.name)}
                          className="accent-emerald-500"
                        />
                        <div>
                          <div className="flex items-center space-x-2">
                            <strong className="text-xs">{runner.name}</strong>
                            {runnerStatus === 'available' ? (
                              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                Available
                              </span>
                            ) : runnerStatus === 'taking_break' ? (
                              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold">
                                On Break
                              </span>
                            ) : (
                              <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-slate-800 text-slate-400 border border-slate-700 font-bold">
                                Offline
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-slate-400">{runnerCity} • {runnerVehicle}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[11px] font-semibold text-emerald-400 block">
                          {runner.rating}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {runner.tasksDone} runs
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Note */}
            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400 leading-relaxed">
              <strong>Simulated Assignment Notice:</strong> This action updates the request status to "Assigned" in this prototype session. It does not dispatch SMS or contact a real individual.
            </div>

            {/* Modal Actions */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowAssignRunnerModal(false)}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleConfirmRunnerAssignment}
                className="py-2.5 px-4 bg-emerald-500 hover:bg-emerald-600 active:bg-emerald-700 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm"
              >
                Confirm Assignment
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: PRODUCTION MANUAL RUNNER ASSIGNMENT PANEL (Phase 7B)           */}
      {/* ========================================================================= */}
      {productionAssignTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 text-slate-100 overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                  <Bike className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white font-heading">
                    Manual Runner Assignment
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    Operations Dispatch • Errand <span className="font-mono text-emerald-400 font-bold">{productionAssignTask.referenceCode || productionAssignTask.id}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProductionAssignTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto">

              {/* Errand Overview Card */}
              <div className="bg-slate-950 rounded-2xl p-4 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                    {productionAssignTask.categoryTitle || productionAssignTask.category}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-300 font-bold text-[10px] border border-emerald-500/20">
                    {productionAssignTask.cityHub} Hub
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Pickup Location:</span>
                    <strong className="text-white block">{productionAssignTask.pickup?.area || '—'}</strong>
                    {productionAssignTask.pickup?.landmark && (
                      <span className="text-[10px] text-emerald-400/90">{productionAssignTask.pickup.landmark}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Destination:</span>
                    <strong className="text-white block">{productionAssignTask.destination?.area || '—'}</strong>
                    {productionAssignTask.destination?.landmark && (
                      <span className="text-[10px] text-emerald-400/90">{productionAssignTask.destination.landmark}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-slate-800 pt-2 text-[11px]">
                  <span className="text-slate-400">Customer: <strong className="text-slate-200">{productionAssignTask.customerName}</strong></span>
                  <span className="text-slate-400">Est. Fare: <strong className="text-emerald-400 font-mono">{formatMWK(productionAssignTask.estimatedFareMWK || 0)}</strong></span>
                </div>
              </div>

              {/* Runner Selection Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Verified Active Runners in {productionAssignTask.cityHub} Hub:
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {productionRunners.length} eligible
                  </span>
                </div>

                {productionRunnersLoading ? (
                  <div className="p-8 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-2">
                    <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs text-slate-400">Querying active runners for {productionAssignTask.cityHub} from Firestore...</p>
                  </div>
                ) : productionRunnersError ? (
                  <div className="p-4 bg-red-950/20 border border-red-500/30 rounded-xl space-y-2 text-xs">
                    <div className="flex items-center space-x-2 text-red-400 font-semibold">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>Failed to fetch runners</span>
                    </div>
                    <p className="text-slate-400 text-[11px]">{productionRunnersError}</p>
                    <button
                      type="button"
                      onClick={() => handleOpenProductionAssignRunner(productionAssignTask)}
                      className="px-3 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg text-[11px] font-bold cursor-pointer inline-flex items-center space-x-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Retry</span>
                    </button>
                  </div>
                ) : productionRunners.length === 0 ? (
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3 text-xs">
                    <div className="space-y-1">
                      <p className="text-slate-300 font-medium">
                        No active verified runners found registered to the <strong className="text-white">{productionAssignTask.cityHub}</strong> hub.
                      </p>
                      <p className="text-[11px] text-slate-400">
                        In accordance with TUMA security invariants, runners must have an active Firestore profile with a matching city hub to accept dispatches.
                      </p>
                    </div>

                    {import.meta.env.DEV ? (
                      <button
                        type="button"
                        disabled={isProvisioningTestRunner}
                        onClick={() => handleProvisionTestRunnerForHub(productionAssignTask.cityHub as MalawiCity)}
                        className="px-3.5 py-2 bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 rounded-xl text-xs font-bold cursor-pointer transition-all inline-flex items-center space-x-2 disabled:opacity-50"
                      >
                        {isProvisioningTestRunner ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
                            <span>Provisioning active test runner in {productionAssignTask.cityHub}...</span>
                          </>
                        ) : (
                          <>
                            <UserCheck className="w-4 h-4" />
                            <span>Provision Active Test Runner (Dev Only)</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 italic block">
                        New couriers must complete identity verification and activate their profiles via the Runner Onboarding portal.
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {productionRunners.map((runner) => {
                      const isSelected = selectedProductionRunnerUid === runner.uid;
                      return (
                        <label
                          key={runner.uid}
                          className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-emerald-500/10 border-emerald-500 text-white shadow-xs'
                              : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex items-center space-x-3">
                            <input
                              type="radio"
                              name="productionRunnerAssignment"
                              checked={isSelected}
                              onChange={() => setSelectedProductionRunnerUid(runner.uid)}
                              className="accent-emerald-500 w-4 h-4 cursor-pointer"
                            />
                            <div>
                              <div className="flex items-center space-x-2">
                                <strong className="text-xs">{runner.fullName}</strong>
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                                  Active Runner
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-400 flex items-center space-x-2 pt-0.5">
                                <span>{runner.phoneNumber || '+265 (No phone)'}</span>
                                <span>•</span>
                                <span>{runner.cityHub} Hub</span>
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <span className="text-[10px] text-emerald-400 font-mono font-bold bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                              ✓ City Match
                            </span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Assignment Note for Audit Trail */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Dispatcher Note (Recorded in Audit Trail)
                </label>
                <input
                  type="text"
                  value={assignmentDispatchNote}
                  onChange={(e) => setAssignmentDispatchNote(e.target.value)}
                  placeholder="e.g. Manual assignment via Area 3 operational pool"
                  className="w-full px-3.5 py-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-emerald-500"
                />
              </div>

              {/* Security & Audit Notice */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-start space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 leading-relaxed">
                  <span className="text-slate-300 font-semibold block">Atomic Firestore Operations Dispatch</span>
                  <span>
                    Executes inside a Firestore transaction. Validates runner eligibility, updates status to &quot;runner_assigned&quot;, and creates an immutable audit trail entry under <strong className="text-slate-300">{authorizedOpsActor?.fullName || profile?.fullName || user?.displayName || user?.email || 'Unauthorized user'}</strong> ({authorizedOpsActor?.role || 'unauthorized'}).
                  </span>
                </div>
              </div>

              {/* Error banner if submission fails */}
              {assignRunnerError && (
                <div className="p-3 bg-red-950/30 border border-red-500/40 rounded-xl text-xs text-red-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <strong className="block text-red-200">Assignment Failed</strong>
                    <span>{assignRunnerError}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions */}
            <div className="px-6 py-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
              <button
                type="button"
                disabled={isAssigningRunner}
                onClick={() => setProductionAssignTask(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={!selectedProductionRunnerUid || isAssigningRunner || productionRunnersLoading}
                onClick={handleConfirmProductionRunnerAssignment}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-2"
              >
                {isAssigningRunner ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Committing Transaction...</span>
                  </>
                ) : (
                  <>
                    <Bike className="w-4 h-4" />
                    <span>Confirm & Dispatch Runner</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: PRODUCTION CONTROLLED TASK CANCELLATION PANEL (Phase 7C-1)     */}
      {/* ========================================================================= */}
      {productionCancelTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-rose-900/40 text-slate-100 overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-rose-950/60 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/20 text-rose-400 flex items-center justify-center border border-rose-500/30">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white font-heading flex items-center space-x-2">
                    <span>Controlled Task Cancellation</span>
                    <span className="text-[10px] bg-rose-500/20 text-rose-300 px-2 py-0.5 rounded font-mono font-bold border border-rose-500/30 uppercase">
                      Irreversible
                    </span>
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    Operations Override • Errand <span className="font-mono text-rose-400 font-bold">{productionCancelTask.referenceCode || productionCancelTask.id}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isCancellingTask}
                onClick={() => setProductionCancelTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              
              {/* Irreversible Destruction Warning Banner */}
              <div className="p-3.5 bg-rose-950/30 border border-rose-500/40 rounded-2xl space-y-1.5 text-xs text-rose-200">
                <div className="flex items-center space-x-2 font-bold text-rose-300">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Destructive Operations Action</span>
                </div>
                <p className="text-[11px] text-rose-200/90 leading-relaxed">
                  Cancelling an errand immediately halts operational execution across customer and runner interfaces. A permanent, immutable audit entry will be committed directly to Firestore.
                </p>
              </div>

              {/* Errand Overview Card */}
              <div className="bg-slate-950 rounded-2xl p-4 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div className="flex items-center space-x-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                      {productionCancelTask.categoryTitle || productionCancelTask.category}
                    </span>
                    <span className="font-mono text-slate-400 text-[10px]">
                      {productionCancelTask.referenceCode || productionCancelTask.id}
                    </span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-300 font-bold text-[10px] border border-amber-500/20 capitalize">
                    Status: {productionCancelTask.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Customer:</span>
                    <strong className="text-white block">{productionCancelTask.customerName}</strong>
                    {productionCancelTask.customerPhone && (
                      <span className="text-[10px] text-slate-400">{productionCancelTask.customerPhone}</span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Urban Hub:</span>
                    <strong className="text-white block">{productionCancelTask.cityHub} Hub</strong>
                    <span className="text-[10px] text-emerald-400 font-mono">
                      {formatMWK(productionCancelTask.estimatedFareMWK || 0)} fare
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] border-t border-slate-900">
                  <div>
                    <span className="text-slate-400 block text-[10px]">Pickup:</span>
                    <span className="text-slate-300">{productionCancelTask.pickup?.area || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Destination:</span>
                    <span className="text-slate-300">{productionCancelTask.destination?.area || '—'}</span>
                  </div>
                </div>
              </div>

              {/* Runner Assignment State & Preservation Notice */}
              <div className="bg-slate-950 rounded-2xl p-4 border border-slate-800 space-y-2 text-xs">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Assigned Runner Status & Historical Preservation:
                </span>
                {productionCancelTask.assignedRunnerId ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <Bike className="w-4 h-4 text-emerald-400" />
                        <span className="text-white font-semibold">{productionCancelTask.assignedRunnerName || 'Assigned Runner'}</span>
                      </div>
                      {productionCancelTask.assignedRunnerTransport && (
                        <span className="text-[10px] text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                          {productionCancelTask.assignedRunnerTransport}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed bg-slate-900/60 p-2.5 rounded-xl border border-slate-800/80">
                      ℹ️ <strong>In-Flight Preservation:</strong> The existing runner assignment will remain intact in document history for audit verification. No runner reassignment, penalty, or automatic payment adjustment will be applied in this phase.
                    </p>
                  </div>
                ) : (
                  <div className="text-slate-400 text-[11px] bg-slate-900/60 p-2.5 rounded-xl border border-slate-800/80">
                    Errand is currently unassigned. No courier has been dispatched.
                  </div>
                )}
              </div>

              {/* Structured Reason Category */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                  Structured Cancellation Category <span className="text-rose-400">*</span>
                </label>
                <select
                  disabled={isCancellingTask}
                  value={cancelCategory}
                  onChange={(e) => {
                    const cat = e.target.value as OperationsCancellationCategory;
                    setCancelCategory(cat);
                    if (cat === 'customer_request') {
                      setCancelReason('Customer requested cancellation via operations support.');
                    } else if (cat === 'runner_unavailable') {
                      setCancelReason('Assigned courier is unresponsive or unable to execute errand.');
                    } else if (cat === 'duplicate_request') {
                      setCancelReason('Duplicate customer booking detected for the same errand.');
                    } else if (cat === 'safety_operational_issue') {
                      setCancelReason('Safety or logistical disruption prevents errand fulfillment.');
                    } else if (cat === 'unable_to_fulfill') {
                      setCancelReason('Required items, store inventory, or delivery route unavailable.');
                    } else {
                      setCancelReason('');
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-rose-500/60"
                >
                  <option value="customer_request">Customer requested cancellation</option>
                  <option value="runner_unavailable">Runner unavailable / unresponsive</option>
                  <option value="duplicate_request">Duplicate errand submission</option>
                  <option value="safety_operational_issue">Safety or operational concern</option>
                  <option value="unable_to_fulfill">Unable to fulfill errand items/route</option>
                  <option value="other">Other operational reason (requires explanatory note)</option>
                </select>
              </div>

              {/* Cancellation Reason Textarea */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                    Cancellation Reason Summary <span className="text-rose-400">*</span>
                  </label>
                  <span className="text-[10px] text-slate-500">
                    {cancelReason.trim().length}/300 chars (min 5)
                  </span>
                </div>
                <textarea
                  disabled={isCancellingTask}
                  rows={2}
                  maxLength={300}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Summarize the authoritative operational reason for cancellation..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/60 resize-none"
                />
              </div>

              {/* Explanatory Note (Required if 'other') */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                    Explanatory Note {cancelCategory === 'other' ? <span className="text-rose-400">* (Required)</span> : <span className="text-slate-500">(Optional)</span>}
                  </label>
                  <span className="text-[10px] text-slate-500">
                    {cancelNote.trim().length}/300 chars {cancelCategory === 'other' ? '(min 10)' : ''}
                  </span>
                </div>
                <textarea
                  disabled={isCancellingTask}
                  rows={2}
                  maxLength={300}
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                  placeholder={cancelCategory === 'other' ? 'Mandatory detailed explanation for choosing "Other" category...' : 'Additional internal notes for operations audit log...'}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-500/60 resize-none"
                />
              </div>

              {/* Explicit Confirmation Checkbox */}
              <div className="pt-2">
                <label className="flex items-start space-x-3 p-3 bg-slate-950 rounded-xl border border-slate-800/80 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    disabled={isCancellingTask}
                    checked={cancelConfirmed}
                    onChange={(e) => setCancelConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 text-rose-500 focus:ring-rose-400"
                  />
                  <span className="text-[11px] text-slate-300 leading-snug">
                    I confirm that I am executing a permanent operational cancellation for errand <strong className="text-white font-mono">{productionCancelTask.referenceCode || productionCancelTask.id}</strong>. This state cannot be undone.
                  </span>
                </label>
              </div>

              {/* Error Banner */}
              {cancelTaskError && (
                <div className="p-3 bg-rose-950/40 border border-rose-500/50 rounded-xl text-xs text-rose-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong className="block text-rose-200">Cancellation Error:</strong>
                    <span>{cancelTaskError}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                disabled={isCancellingTask}
                onClick={() => setProductionCancelTask(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Dismiss / Back
              </button>

              <button
                type="button"
                disabled={!cancelConfirmed || cancelReason.trim().length < 5 || (cancelCategory === 'other' && cancelNote.trim().length < 10) || isCancellingTask}
                onClick={handleConfirmProductionTaskCancellation}
                className="px-5 py-2.5 bg-rose-600 hover:bg-rose-500 active:bg-rose-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-2"
              >
                {isCancellingTask ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Executing Atomic Cancellation...</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-4 h-4" />
                    <span>Confirm Operational Cancellation</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: PRODUCTION CONTROLLED RUNNER REASSIGNMENT PANEL (Phase 7C-2)   */}
      {/* ========================================================================= */}
      {productionReassignTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-amber-900/40 text-slate-100 overflow-hidden">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-amber-950/60 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center border border-amber-500/30">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white font-heading flex items-center space-x-2">
                    <span>Controlled Runner Reassignment</span>
                    <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded font-mono font-bold border border-amber-500/30 uppercase">
                      Atomic Dispatch
                    </span>
                  </h4>
                  <span className="text-[11px] text-slate-400">
                    Operations Command • Errand <span className="font-mono text-amber-400 font-bold">{productionReassignTask.referenceCode || productionReassignTask.id}</span>
                  </span>
                </div>
              </div>
              <button
                type="button"
                disabled={isReassigningRunner}
                onClick={() => setProductionReassignTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              
              {/* Context Banner */}
              <div className="p-3.5 bg-amber-950/30 border border-amber-500/40 rounded-2xl space-y-1.5 text-xs text-amber-200">
                <div className="flex items-center space-x-2 font-bold text-amber-300">
                  <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Controlled Operational Reassignment</span>
                </div>
                <p className="text-[11px] text-amber-200/90 leading-relaxed">
                  Replaces the current runner with another active, verified runner in the <strong className="text-white">{productionReassignTask.cityHub}</strong> hub. Previous runner identity and assignment history are permanently preserved in Firestore. Fares and financial calculations remain unchanged.
                </p>
              </div>

              {/* Side-by-Side Runner Comparison */}
              <div className="grid grid-cols-2 gap-3">
                {/* Current Runner Card */}
                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Current Runner</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-bold">
                      Replaced
                    </span>
                  </div>
                  <strong className="text-white text-xs block truncate">{productionReassignTask.assignedRunnerName || 'Assigned Runner'}</strong>
                  <div className="text-[11px] text-slate-400 space-y-0.5">
                    <div className="flex items-center space-x-1">
                      <Bike className="w-3 h-3 text-slate-500" />
                      <span className="truncate">{productionReassignTask.assignedRunnerTransport || 'Motorbike'}</span>
                    </div>
                    {productionReassignTask.assignedRunnerPhone && (
                      <div className="font-mono text-[10px] text-slate-400">{productionReassignTask.assignedRunnerPhone}</div>
                    )}
                  </div>
                </div>

                {/* New Runner Card */}
                <div className="p-3 bg-slate-950 rounded-2xl border border-emerald-500/30 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">New Runner</span>
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                      Target
                    </span>
                  </div>
                  {(() => {
                    const selectedRunner = reassignRunners.find((r) => r.uid === selectedNewRunnerUid);
                    if (!selectedRunner) {
                      return <span className="text-slate-500 text-xs italic block">Select replacement below</span>;
                    }
                    return (
                      <>
                        <strong className="text-emerald-300 text-xs block truncate">{selectedRunner.fullName}</strong>
                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          <div className="flex items-center space-x-1">
                            <Bike className="w-3 h-3 text-emerald-400" />
                            <span className="truncate">{selectedRunner.transportMethod || 'Motorbike'}</span>
                          </div>
                          <div className="font-mono text-[10px] text-slate-400">{selectedRunner.phoneNumber || 'Verified'}</div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Select Replacement Runner List */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Available Active Runners in {productionReassignTask.cityHub} Hub <span className="text-amber-400">*</span>
                  </label>
                  <span className="text-[10px] font-bold text-slate-400">
                    {reassignRunners.length} verified available
                  </span>
                </div>

                {reassignRunnersLoading ? (
                  <div className="p-6 bg-slate-950 rounded-2xl border border-slate-800 text-center space-y-2">
                    <div className="w-5 h-5 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p className="text-xs text-slate-400">Loading active runners for {productionReassignTask.cityHub} Hub...</p>
                  </div>
                ) : reassignRunnersError ? (
                  <div className="p-3 bg-red-950/20 border border-red-500/30 rounded-xl space-y-2 text-xs">
                    <p className="text-red-300">{reassignRunnersError}</p>
                    <button
                      type="button"
                      onClick={() => handleOpenProductionReassignRunner(productionReassignTask)}
                      className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded text-[11px] font-bold cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : reassignRunners.length === 0 ? (
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3 text-xs">
                    <p className="text-slate-300">
                      No other active verified runners registered in <strong className="text-white">{productionReassignTask.cityHub}</strong> hub (excluding currently assigned runner).
                    </p>
                    {import.meta.env.DEV ? (
                      <button
                        type="button"
                        disabled={isProvisioningTestRunner}
                        onClick={async () => {
                          await handleProvisionTestRunnerForHub(productionReassignTask.cityHub as MalawiCity);
                          const runners = await TaskFirestoreService.getActiveRunners(productionReassignTask.cityHub as MalawiCity);
                          const available = runners.filter((r) => r.uid !== productionReassignTask.assignedRunnerId);
                          setReassignRunners(available);
                          if (available.length > 0) {
                            setSelectedNewRunnerUid(available[available.length - 1].uid);
                          }
                        }}
                        className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold cursor-pointer text-xs transition-all shadow-xs inline-flex items-center justify-center space-x-1.5"
                      >
                        {isProvisioningTestRunner ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                            <span>Provisioning Verified Runner...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-3.5 h-3.5" />
                            <span>Provision Active Test Runner (Dev Only)</span>
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-500 italic block text-center">
                        Alternative active couriers must be verified and registered in the {productionReassignTask.cityHub} hub prior to reassignment.
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {reassignRunners.map((runner) => {
                      const isSelected = selectedNewRunnerUid === runner.uid;
                      return (
                        <div
                          key={runner.uid}
                          onClick={() => setSelectedNewRunnerUid(runner.uid)}
                          className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                            isSelected
                              ? 'bg-amber-500/15 border-amber-500 text-white shadow-xs'
                              : 'bg-slate-950 border-slate-800 hover:border-slate-700 text-slate-300'
                          }`}
                        >
                          <div className="flex items-center space-x-3">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${
                              isSelected ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-400'
                            }`}>
                              <Bike className="w-4 h-4" />
                            </div>
                            <div>
                              <strong className="text-xs font-bold block">{runner.fullName}</strong>
                              <div className="text-[10px] text-slate-400 flex items-center space-x-2">
                                <span>{runner.transportMethod || 'Motorbike'}</span>
                                <span>•</span>
                                <span>{runner.phoneNumber || '+265 888...'}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            <span className="text-[9px] px-2 py-0.5 rounded bg-emerald-950/60 text-emerald-300 border border-emerald-800/60 font-bold">
                              {runner.cityHub} Hub
                            </span>
                            <input
                              type="radio"
                              name="reassignRunnerSelect"
                              checked={isSelected}
                              onChange={() => setSelectedNewRunnerUid(runner.uid)}
                              className="text-amber-500 focus:ring-amber-400"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Structured Reassignment Category */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                  Structured Reassignment Category <span className="text-amber-400">*</span>
                </label>
                <select
                  disabled={isReassigningRunner}
                  value={reassignCategory}
                  onChange={(e) => {
                    const cat = e.target.value as OperationsReassignmentCategory;
                    setReassignCategory(cat);
                    if (cat === 'runner_unavailable') {
                      setReassignReason('Assigned courier is unresponsive or unable to execute errand.');
                    } else if (cat === 'runner_declined') {
                      setReassignReason('Assigned runner declined assignment after dispatch.');
                    } else if (cat === 'runner_transport_issue') {
                      setReassignReason('Runner experienced vehicle/transport breakdown before pickup.');
                    } else if (cat === 'operational_rebalancing') {
                      setReassignReason('Operational rebalancing across active urban corridors.');
                    } else if (cat === 'customer_request') {
                      setReassignReason('Customer requested alternative courier through operations support.');
                    } else if (cat === 'safety_operational_issue') {
                      setReassignReason('Safety or operational issue identified requiring courier replacement.');
                    } else if (cat === 'other') {
                      setReassignReason('');
                    }
                  }}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                >
                  <option value="runner_unavailable">Runner Unavailable / Unresponsive</option>
                  <option value="runner_declined">Runner Declined Assignment</option>
                  <option value="runner_transport_issue">Runner Vehicle / Transport Breakdown</option>
                  <option value="operational_rebalancing">Operational Rebalancing / Hub Optimization</option>
                  <option value="customer_request">Customer Request via Support</option>
                  <option value="safety_operational_issue">Safety / Operational Protocol</option>
                  <option value="other">Other Reason (Mandatory Explanatory Note)</option>
                </select>
              </div>

              {/* Reassignment Reason */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Reassignment Reason <span className="text-amber-400">*</span>
                  </label>
                  <span className="text-[10px] text-slate-500">
                    {reassignReason.trim().length}/300 chars (min 5)
                  </span>
                </div>
                <input
                  type="text"
                  disabled={isReassigningRunner}
                  value={reassignReason}
                  onChange={(e) => setReassignReason(e.target.value)}
                  placeholder="State the operational reason for reassignment..."
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                />
              </div>

              {/* Explanatory Note */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Explanatory Note {reassignCategory === 'other' ? <span className="text-amber-400">* (Required for 'Other')</span> : <span className="text-slate-500">(Optional)</span>}
                  </label>
                  {reassignCategory === 'other' && (
                    <span className="text-[10px] text-slate-500">
                      {reassignNote.trim().length}/300 chars (min 10)
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  disabled={isReassigningRunner}
                  value={reassignNote}
                  onChange={(e) => setReassignNote(e.target.value)}
                  placeholder={reassignCategory === 'other' ? 'Describe specific operational context (at least 10 chars)...' : 'Additional operational notes for internal audit...'}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                />
              </div>

              {/* Operations Confirmation Checkbox */}
              <div className="p-3 bg-amber-950/20 border border-amber-500/30 rounded-xl">
                <label className="flex items-start space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isReassigningRunner}
                    checked={reassignConfirmed}
                    onChange={(e) => setReassignConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-400"
                  />
                  <span className="text-[11px] text-slate-300 leading-snug">
                    I confirm that I am executing a controlled operational runner reassignment for errand <strong className="text-white font-mono">{productionReassignTask.referenceCode || productionReassignTask.id}</strong>. The previous runner will be archived in immutable audit history, and pricing remains unchanged.
                  </span>
                </label>
              </div>

              {/* Error Banner */}
              {reassignRunnerError && (
                <div className="p-3 bg-red-950/40 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong className="block text-red-200">Reassignment Error:</strong>
                    <span>{reassignRunnerError}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                disabled={isReassigningRunner}
                onClick={() => setProductionReassignTask(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Dismiss / Back
              </button>

              <button
                type="button"
                disabled={
                  !reassignConfirmed ||
                  !selectedNewRunnerUid ||
                  reassignReason.trim().length < 5 ||
                  (reassignCategory === 'other' && reassignNote.trim().length < 10) ||
                  isReassigningRunner
                }
                onClick={handleConfirmProductionRunnerReassignment}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-2"
              >
                {isReassigningRunner ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Executing Atomic Reassignment...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>Confirm Runner Reassignment</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: HANDOVER LOCKOUT OVERRIDE & DEADLOCK RESOLUTION (PHASE 7C-3)   */}
      {/* ========================================================================= */}
      {productionHandoverOverrideTask && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden text-slate-100">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2.5">
                <div className="p-2 rounded-xl bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-100 leading-tight">
                    Resolve Handover Lockout
                  </h3>
                  <div className="flex items-center space-x-2 mt-0.5">
                    <span className="font-mono text-xs font-bold text-purple-300">
                      {productionHandoverOverrideTask.referenceCode || productionHandoverOverrideTask.id}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">● Phase 7C-3 Controlled Intervention</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={isResolvingHandover}
                onClick={() => setProductionHandoverOverrideTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Task Summary Banner */}
              <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Customer / Recipient</span>
                    <strong className="text-slate-100 font-semibold">{productionHandoverOverrideTask.customerName}</strong>
                    <span className="text-[10px] text-slate-400 block font-mono">{productionHandoverOverrideTask.customerPhone}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] text-slate-400 block">Assigned Runner</span>
                    <strong className="text-emerald-300 font-semibold">{productionHandoverOverrideTask.assignedRunnerName || 'None'}</strong>
                    <span className="text-[10px] text-slate-400 block font-mono">{productionHandoverOverrideTask.assignedRunnerPhone || '—'}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-900 flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">
                    Route: <strong className="text-slate-200">{productionHandoverOverrideTask.pickup?.area || 'Pickup'}</strong> → <strong className="text-slate-200">{productionHandoverOverrideTask.destination?.area || 'Dropoff'}</strong>
                  </span>
                  <span className="px-2 py-0.5 rounded bg-rose-950 text-rose-300 border border-rose-800/60 font-mono font-bold text-[10px]">
                    {productionHandoverOverrideTask.failedPinAttempts || 3} Failed PIN Entries
                  </span>
                </div>
              </div>

              {/* Action Selection (Strictly override_complete or reset_attempts) */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                  Select Controlled Intervention Action <span className="text-purple-400">*</span>
                </label>
                <div className="grid grid-cols-1 gap-2.5">
                  {/* Action 1: Override Complete */}
                  <label
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-start space-x-3 ${
                      handoverAction === 'override_complete'
                        ? 'bg-purple-950/30 border-purple-500/60 text-purple-200 shadow-xs'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="handoverActionSelect"
                      value="override_complete"
                      checked={handoverAction === 'override_complete'}
                      onChange={() => setHandoverAction('override_complete')}
                      disabled={isResolvingHandover}
                      className="mt-0.5 text-purple-500 focus:ring-purple-400"
                    />
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <strong className="text-slate-100 text-xs font-bold">A. Manual Completion Override</strong>
                        <span className="text-[9px] px-1.5 py-0.2 bg-emerald-950 text-emerald-300 border border-emerald-800/50 rounded font-semibold">
                          Closes Errand
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Independently verify delivery with recipient or customer and advance task directly to <code className="text-purple-300 font-mono">completed</code> without recipient PIN.
                      </p>
                    </div>
                  </label>

                  {/* Action 2: Reset Attempts */}
                  <label
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-start space-x-3 ${
                      handoverAction === 'reset_attempts'
                        ? 'bg-purple-950/30 border-purple-500/60 text-purple-200 shadow-xs'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="handoverActionSelect"
                      value="reset_attempts"
                      checked={handoverAction === 'reset_attempts'}
                      onChange={() => setHandoverAction('reset_attempts')}
                      disabled={isResolvingHandover}
                      className="mt-0.5 text-purple-500 focus:ring-purple-400"
                    />
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <strong className="text-slate-100 text-xs font-bold">B. Reset PIN Attempts</strong>
                        <span className="text-[9px] px-1.5 py-0.2 bg-amber-950 text-amber-300 border border-amber-800/50 rounded font-semibold">
                          Unlocks Keypad
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug">
                        Clear failed counter to 0 and revert <code className="text-amber-300 font-mono">handoverStatus</code> to <code className="text-amber-300 font-mono">awaiting_runner_pin</code>. Courier can re-prompt recipient for correct PIN.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Conditional Fields for override_complete */}
              {handoverAction === 'override_complete' && (
                <div className="p-3.5 bg-slate-950 rounded-2xl border border-purple-500/30 space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-purple-300 block">
                      Verification Method <span className="text-rose-400">*</span>
                    </label>
                    <select
                      disabled={isResolvingHandover}
                      value={handoverVerificationMethod}
                      onChange={(e) => setHandoverVerificationMethod(e.target.value as HandoverVerificationMethod)}
                      className="w-full p-2.5 bg-slate-900 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-purple-500"
                    >
                      <option value="verbal_recipient_confirmation">Verbal Recipient Phone Confirmation</option>
                      <option value="physical_dropoff_verified">Physical Dropoff Confirmed by Photos/Visuals</option>
                      <option value="emergency_customer_bypass">Emergency Customer Authorization Bypass</option>
                    </select>
                  </div>

                  <div className="p-2.5 bg-purple-950/20 border border-purple-800/40 rounded-xl">
                    <label className="flex items-start space-x-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={isResolvingHandover}
                        checked={handoverCustomerConfirmed}
                        onChange={(e) => setHandoverCustomerConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-slate-700 text-purple-500 focus:ring-purple-400"
                      />
                      <span className="text-[11px] text-slate-200 leading-snug">
                        I confirm that the customer or recipient has explicitly verified receipt of the parcel / errand items.
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {/* Mandatory Reason */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-300 block">
                    Authoritative Operational Justification <span className="text-rose-400">*</span>
                  </label>
                  <span className={`text-[10px] font-mono ${handoverReason.trim().length >= 10 && handoverReason.trim().length <= 300 ? 'text-emerald-400' : 'text-slate-500'}`}>
                    {handoverReason.trim().length}/300 (min 10)
                  </span>
                </div>
                <textarea
                  rows={3}
                  disabled={isResolvingHandover}
                  value={handoverReason}
                  onChange={(e) => setHandoverReason(e.target.value)}
                  placeholder={
                    handoverAction === 'override_complete'
                      ? 'e.g., Contacted recipient on phone; confirmed items received in good order. PIN keypad failed due to recipient forgetting PIN.'
                      : 'e.g., Contacted customer who provided recipient with correct PIN. Resetting keypad attempts so runner can proceed.'
                  }
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-purple-500"
                />
              </div>

              {/* Operations Confirmation Checkbox */}
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <label className="flex items-start space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isResolvingHandover}
                    checked={handoverConfirmed}
                    onChange={(e) => setHandoverConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 text-purple-500 focus:ring-purple-400"
                  />
                  <span className="text-[11px] text-slate-300 leading-snug">
                    I confirm this controlled Operations intervention for errand <strong className="text-white font-mono">{productionHandoverOverrideTask.referenceCode || productionHandoverOverrideTask.id}</strong>. An append-only record will be logged with my credentials ({user?.uid}).
                  </span>
                </label>
              </div>

              {/* Error Banner */}
              {handoverResolveError && (
                <div className="p-3 bg-red-950/40 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong className="block text-red-200">Handover Resolution Error:</strong>
                    <span>{handoverResolveError}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                disabled={isResolvingHandover}
                onClick={() => setProductionHandoverOverrideTask(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Dismiss / Back
              </button>

              <button
                type="button"
                disabled={
                  !handoverConfirmed ||
                  handoverReason.trim().length < 10 ||
                  handoverReason.trim().length > 300 ||
                  (handoverAction === 'override_complete' && !handoverCustomerConfirmed) ||
                  isResolvingHandover
                }
                onClick={handleConfirmProductionHandoverOverride}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-2"
              >
                {isResolvingHandover ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Resolving Handover Lockout...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>
                      {handoverAction === 'override_complete'
                        ? 'Execute Completion Override'
                        : 'Reset PIN Attempts'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: PHASE 7C-4 CONTROLLED OPERATIONS CLARIFICATION MEDIATION       */}
      {/* ========================================================================= */}
      {productionClarificationTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-amber-500/50 overflow-hidden text-slate-100">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center">
                  <HelpCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Operations Clarification Mediation</h3>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Phase 7C-4 • Errand: {productionClarificationTask.referenceCode || productionClarificationTask.id}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProductionClarificationTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto">
              {/* Context Summary Card */}
              <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Errand Status:</span>
                  <span className="font-bold text-white capitalize bg-slate-800 px-2 py-0.5 rounded">
                    {productionClarificationTask.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Assigned Runner:</span>
                  <strong className="text-emerald-400">{productionClarificationTask.assignedRunnerName || 'None assigned'}</strong>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Customer Requester:</span>
                  <strong className="text-white">{productionClarificationTask.customerName} ({productionClarificationTask.customerPhone})</strong>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Clarification Category:</span>
                  <span className="text-amber-300 font-semibold">
                    {productionClarificationTask.clarification?.categoryLabel || productionClarificationTask.clarification?.category || 'General Errand Query'}
                  </span>
                </div>
                {productionClarificationTask.clarification?.runnerNote && (
                  <div className="pt-1.5 border-t border-slate-800 text-[11px] text-slate-300">
                    <span className="text-slate-400 block text-[10px]">Runner Inquiry:</span>
                    <p className="italic bg-slate-900/80 p-2 rounded border border-slate-800/80 text-amber-200">
                      “{productionClarificationTask.clarification.runnerNote}”
                    </p>
                  </div>
                )}
              </div>

              {/* Action Selection (Resolve vs Dismiss) */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                  Select Mediation Action:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isResolvingClarification}
                    onClick={() => setClarificationAction('resolve')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                      clarificationAction === 'resolve'
                        ? 'bg-amber-500/20 border-amber-500/70 text-amber-200 shadow-xs'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <strong className="text-xs font-bold block text-white">1. Resolve for Runner</strong>
                    <span className="text-[10px] text-slate-300 block mt-0.5">
                      Contacted customer; record instructions for courier.
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={isResolvingClarification}
                    onClick={() => setClarificationAction('dismiss')}
                    className={`p-3 rounded-xl border text-left cursor-pointer transition-all ${
                      clarificationAction === 'dismiss'
                        ? 'bg-purple-950/40 border-purple-500/70 text-purple-200 shadow-xs'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <strong className="text-xs font-bold block text-white">2. Dismiss Query</strong>
                    <span className="text-[10px] text-slate-300 block mt-0.5">
                      Inquiry obsolete or mistaken; unblock courier.
                    </span>
                  </button>
                </div>
              </div>

              {/* Channel Selector */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">
                  Customer Contact Channel:
                </label>
                <select
                  value={clarificationChannel}
                  disabled={isResolvingClarification}
                  onChange={(e) => setClarificationChannel(e.target.value as ClarificationChannel)}
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                >
                  <option value="phone_call">Phone Call (Voice)</option>
                  <option value="whatsapp">WhatsApp / Messaging</option>
                  <option value="radio">Radio / Dispatch Relay</option>
                  <option value="in_app">In-App Customer Chat</option>
                </select>
              </div>

              {/* Resolution Answer (Only if Action === 'resolve') */}
              {clarificationAction === 'resolve' && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <label className="font-bold text-slate-300">
                      Customer Clarification Answer: <span className="text-amber-400">*</span>
                    </label>
                    <span className={`text-[10px] ${clarificationAnswer.trim().length > 500 ? 'text-red-400' : 'text-slate-500'}`}>
                      {clarificationAnswer.trim().length} / 500
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    disabled={isResolvingClarification}
                    value={clarificationAnswer}
                    onChange={(e) => setClarificationAnswer(e.target.value)}
                    placeholder="e.g. Spoke to customer; they confirmed brand substitution 'Sunseed Sunflower Oil 2L' is acceptable."
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                  />
                </div>
              )}

              {/* Resolution / Dismissal Notes */}
              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px]">
                  <label className="font-bold text-slate-300">
                    Operations Resolution Audit Notes (min 10 chars): <span className="text-amber-400">*</span>
                  </label>
                  <span className={`text-[10px] ${clarificationNotes.trim().length < 10 ? 'text-amber-400' : clarificationNotes.trim().length > 500 ? 'text-red-400' : 'text-slate-500'}`}>
                    {clarificationNotes.trim().length} / 500
                  </span>
                </div>
                <textarea
                  rows={2}
                  disabled={isResolvingClarification}
                  value={clarificationNotes}
                  onChange={(e) => setClarificationNotes(e.target.value)}
                  placeholder={
                    clarificationAction === 'resolve'
                      ? 'e.g., Called customer via Airtel. Verified item preference directly and briefed courier on phone.'
                      : 'e.g., Courier called in stating the vendor found the original item; clarification is no longer needed.'
                  }
                  className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-amber-500"
                />
              </div>

              {/* Confirmation Checkbox */}
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl">
                <label className="flex items-start space-x-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isResolvingClarification}
                    checked={clarificationConfirmed}
                    onChange={(e) => setClarificationConfirmed(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 text-amber-500 focus:ring-amber-400"
                  />
                  <span className="text-[11px] text-slate-300 leading-snug">
                    I confirm this operational clarification mediation for errand <strong className="text-white font-mono">{productionClarificationTask.referenceCode || productionClarificationTask.id}</strong>. An append-only record will be logged with my credentials ({user?.uid}).
                  </span>
                </label>
              </div>

              {/* Error Banner */}
              {clarificationError && (
                <div className="p-3 bg-red-950/40 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-start space-x-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <strong className="block text-red-200">Clarification Resolution Error:</strong>
                    <span>{clarificationError}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                disabled={isResolvingClarification}
                onClick={() => setProductionClarificationTask(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                Dismiss / Back
              </button>

              <button
                type="button"
                disabled={
                  !clarificationConfirmed ||
                  clarificationNotes.trim().length < 10 ||
                  clarificationNotes.trim().length > 500 ||
                  (clarificationAction === 'resolve' && (!clarificationAnswer.trim() || clarificationAnswer.trim().length > 500)) ||
                  isResolvingClarification
                }
                onClick={handleConfirmProductionClarification}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-slate-950 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center space-x-2"
              >
                {isResolvingClarification ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Submitting Mediation...</span>
                  </>
                ) : (
                  <>
                    <HelpCircle className="w-4 h-4" />
                    <span>
                      {clarificationAction === 'resolve'
                        ? 'Submit Clarification Answer'
                        : 'Dismiss Clarification Query'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: RUNNER APPLICATION REVIEW DETAILS                              */}
      {/* ========================================================================= */}
      {selectedApplication && !confirmAppAction && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden text-slate-100">
            
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2">
                <span className="font-mono text-xs font-bold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded border border-amber-500/20">
                  {selectedApplication.id}
                </span>
                <span className="text-xs text-slate-300 font-semibold">{selectedApplication.applicantName}</span>
              </div>
              <button
                onClick={() => setSelectedApplication(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">City Hub & Sector:</span>
                  <strong className="text-white">{selectedApplication.cityHub} ({selectedApplication.contactArea})</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Primary Transport:</span>
                  <strong className="text-white">{selectedApplication.transportMethod}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Account/email status:</span>
                  <strong className="text-white">{selectedApplication.contactVerificationStatus || 'pending'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Didit identity status:</span>
                  <strong className="text-white">{selectedApplication.identityStatus || 'Not started'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">TUMA operational status:</span>
                  <strong className="text-white">{selectedApplication.operationalApprovalStatus || 'pending'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Availability:</span>
                  <strong className="text-white">{selectedApplication.availability}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Spoken Languages:</span>
                  <strong className="text-white">{selectedApplication.languages}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Submitted Timestamp:</span>
                  <span className="text-slate-400 font-mono">{selectedApplication.submittedDate}</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Preferred Task Types
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedApplication.preferredTaskTypes.map((type, i) => (
                    <span key={i} className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-300 font-medium">
                      {type}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Applicant Experience & Motivation Statement
                </span>
                <p className="text-xs text-slate-200 leading-relaxed bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  {selectedApplication.experienceSummary}
                </p>
              </div>

              <div className="p-3 bg-amber-500/10 rounded-xl border border-amber-500/20 text-[11px] text-amber-300">
              <strong>Separate approvals:</strong> Didit verifies identity; this TUMA review controls operational approval and task eligibility.
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950 gap-2">
              <button
                type="button"
                onClick={() => setSelectedApplication(null)}
                className="px-3.5 py-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleInitiateAppAction(selectedApplication, 'Approved')}
                  className="px-3 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isAuthorizedOps ? 'Approve' : 'Approve (demo)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleInitiateAppAction(selectedApplication, 'Needs follow-up')}
                  className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Request follow-up
                </button>
                <button
                  type="button"
                  onClick={() => handleInitiateAppAction(selectedApplication, 'Declined')}
                  className="px-3 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Decline
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: APPLICATION ACTION CONFIRMATION DIALOGUE                       */}
      {/* ========================================================================= */}
      {confirmAppAction && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-800 text-slate-100">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto ${
              confirmAppAction.action === 'Approved' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
              confirmAppAction.action === 'Needs follow-up' ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
              'bg-red-500/20 text-red-400 border border-red-500/30'
            }`}>
              <UserCheck className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-base font-bold text-white font-heading">
                {confirmAppAction.title}
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                {confirmAppAction.description}
              </p>
            </div>

            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400">
              {isAuthorizedOps
                ? 'This decision is saved to Firestore with an audit record. It does not change Didit identity status.'
                : 'This status change will be updated for the duration of this demo session.'}
            </div>
            {applicationActionError && (
              <p className="text-xs text-rose-300" role="alert">{applicationActionError}</p>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAppAction(null)}
                className="py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleExecuteAppAction}
                disabled={isUpdatingApplication}
                className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  confirmAppAction.action === 'Approved' ? 'bg-emerald-500 hover:bg-emerald-600 text-slate-950' :
                  confirmAppAction.action === 'Needs follow-up' ? 'bg-amber-500 hover:bg-amber-600 text-slate-950' :
                  'bg-red-500 hover:bg-red-600 text-white'
                }`}
              >
                {isUpdatingApplication ? 'Saving…' : 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: ACTIVE TASK DETAILS & TIMELINE                                 */}
      {/* ========================================================================= */}
      {selectedActiveTask && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 overflow-hidden text-slate-100">
            
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2">
                <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-0.5 rounded border border-emerald-500/20">
                  {selectedActiveTask.id}
                </span>
                <span className="text-xs text-slate-300 font-semibold">{selectedActiveTask.category}</span>
              </div>
              <button
                onClick={() => setSelectedActiveTask(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-full hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Route:</span>
                  <strong className="text-white">{selectedActiveTask.routeAreas}</strong>
                </div>
                {(selectedActiveTask.pickupLandmark || selectedActiveTask.destinationLandmark) && (
                  <div className="space-y-1.5 pt-1.5 border-t border-slate-900">
                    <div className="space-y-0.5">
                      <div className="flex items-center space-x-1.5">
                        <div className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        <span className="text-slate-400 font-semibold">Pickup:</span>
                        <span className="text-slate-200">{selectedActiveTask.pickupArea}</span>
                      </div>
                      {selectedActiveTask.pickupLandmark && (
                        <div className="pl-3.5 text-[11px] text-emerald-400 font-medium">
                          Landmark: {selectedActiveTask.pickupLandmark}
                        </div>
                      )}
                      {selectedActiveTask.pickupNote && (
                        <div className="pl-3.5 text-[10px] text-slate-400 italic">
                          Note: {selectedActiveTask.pickupNote}
                        </div>
                      )}
                    </div>
                    <div className="space-y-0.5 pt-1 border-t border-slate-900/60">
                      <div className="flex items-center space-x-1.5">
                        <div className="w-2 h-2 rounded-full bg-blue-400 shrink-0" />
                        <span className="text-slate-400 font-semibold">Destination:</span>
                        <span className="text-slate-200">{selectedActiveTask.destinationArea}</span>
                      </div>
                      {selectedActiveTask.destinationLandmark && (
                        <div className="pl-3.5 text-[11px] text-blue-300 font-medium">
                          Landmark: {selectedActiveTask.destinationLandmark}
                        </div>
                      )}
                      {selectedActiveTask.destinationNote && (
                        <div className="pl-3.5 text-[10px] text-slate-400 italic">
                          Note: {selectedActiveTask.destinationNote}
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-400">Assigned Runner:</span>
                  <strong className="text-emerald-400">{selectedActiveTask.assignedRunner}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Est. Runner Earnings:</span>
                  <strong className="text-white">{formatMWK(selectedActiveTask.estimatedRunnerEarningsMWK)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Current Status:</span>
                  <span className="text-emerald-400 font-bold">{selectedActiveTask.status}</span>
                </div>
                {selectedActiveTask.handoverStatus && (
                  <div className="flex justify-between border-t border-slate-900 pt-1.5">
                    <span className="text-slate-400">Handover Safety State:</span>
                    <span className={`font-semibold ${
                      selectedActiveTask.handoverStatus === 'needs_ops_review' ? 'text-red-400' :
                      selectedActiveTask.handoverStatus === 'handover_confirmed' ? 'text-emerald-400' :
                      'text-amber-400'
                    }`}>
                      {selectedActiveTask.handoverStatus === 'needs_ops_review' ? 'Needs Operations Review (Locked)' :
                       selectedActiveTask.handoverStatus === 'handover_confirmed' ? 'Handover Confirmed & Completed' :
                       selectedActiveTask.handoverStatus === 'awaiting_customer_review' ? 'Awaiting Customer Review' :
                       'Awaiting Runner PIN'}
                    </span>
                  </div>
                )}
                {typeof selectedActiveTask.failedPinAttempts === 'number' && selectedActiveTask.failedPinAttempts > 0 && (
                  <div className="flex justify-between border-t border-slate-900 pt-1.5 text-red-300">
                    <span>Incorrect PIN Attempts:</span>
                    <span className="font-mono font-bold">{selectedActiveTask.failedPinAttempts} / 3</span>
                  </div>
                )}
              </div>

              {/* Step 11B: In-Person Handover Event Log */}
              {selectedActiveTask.handoverEvents && selectedActiveTask.handoverEvents.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      In-Person Handover Activity Log
                    </span>
                    <span className="text-[10px] font-mono text-emerald-400">
                      {selectedActiveTask.handoverEvents.length} event(s)
                    </span>
                  </div>
                  <div className="space-y-2">
                    {selectedActiveTask.handoverEvents.map((evt, eIdx) => (
                      <div
                        key={eIdx}
                        className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <strong className="text-slate-200 font-semibold">{evt.label}</strong>
                          <span className="font-mono text-[10px] text-slate-500">{evt.time}</span>
                        </div>
                        <div className="flex items-center space-x-2 text-[11px] text-slate-400">
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-bold text-slate-300">
                            {evt.actor}
                          </span>
                          {evt.detail && <span>{evt.detail}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Step 12C: Safe Task Clarification Details & Resolution (Operations Desk) */}
              {selectedActiveTask.clarification && (
                <div className="space-y-3 bg-slate-950 p-4 rounded-2xl border border-amber-500/30">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs font-bold text-amber-300">
                      <HelpCircle className="w-4 h-4 text-amber-400" />
                      <span>Safe Task Clarification Activity</span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                      selectedActiveTask.clarification.status === 'pending' || (selectedActiveTask.clarification.status as any) === 'awaiting_customer_response'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : (selectedActiveTask.clarification.status === 'resolved' && selectedActiveTask.clarification.customerResponse) || (selectedActiveTask.clarification.status as any) === 'customer_responded'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}>
                      {selectedActiveTask.clarification.status === 'pending' || (selectedActiveTask.clarification.status as any) === 'awaiting_customer_response'
                        ? 'Pending Customer Response'
                        : (selectedActiveTask.clarification.status === 'resolved' && selectedActiveTask.clarification.customerResponse) || (selectedActiveTask.clarification.status as any) === 'customer_responded'
                        ? 'Customer Responded'
                        : 'Resolved'}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs text-slate-300">
                    <div className="flex justify-between text-[11px] border-b border-slate-900 pb-1.5">
                      <span className="text-slate-400">Category:</span>
                      <strong className="text-slate-200">{selectedActiveTask.clarification.categoryLabel}</strong>
                    </div>

                    {selectedActiveTask.clarification.runnerNote && (
                      <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800 space-y-1">
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span className="font-bold uppercase tracking-wider text-slate-300">Runner Query</span>
                          <span className="font-mono">{selectedActiveTask.clarification.requestedAt}</span>
                        </div>
                        <p className="text-slate-200 text-[11px] leading-relaxed">
                          {selectedActiveTask.clarification.runnerNote}
                        </p>
                      </div>
                    )}

                    {selectedActiveTask.clarification.customerResponse ? (
                      <div className="bg-emerald-950/30 p-2.5 rounded-xl border border-emerald-500/30 space-y-1">
                        <div className="flex justify-between text-[10px] text-emerald-400">
                          <span className="font-bold uppercase tracking-wider text-emerald-300">Customer Response</span>
                          <span className="font-mono">{selectedActiveTask.clarification.customerRespondedAt || 'Recorded'}</span>
                        </div>
                        <p className="text-emerald-100 font-semibold text-[11px] leading-relaxed">
                          {selectedActiveTask.clarification.customerResponse}
                        </p>
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-300/90 italic bg-amber-500/10 p-2 rounded-xl border border-amber-500/20">
                        Customer has not yet submitted an answer to this clarification (simulated for current prototype session).
                      </div>
                    )}

                    {selectedActiveTask.clarification.resolutionNote && (
                      <div className="bg-blue-950/40 p-2.5 rounded-xl border border-blue-500/30 text-[11px] text-blue-200 space-y-1">
                        <div className="flex justify-between text-[10px] text-blue-300 font-bold uppercase tracking-wider">
                          <span>Operations Resolution</span>
                          {selectedActiveTask.clarification.resolvedAt && (
                            <span className="font-mono">{selectedActiveTask.clarification.resolvedAt}</span>
                          )}
                        </div>
                        <p>{selectedActiveTask.clarification.resolutionNote}</p>
                      </div>
                    )}
                  </div>

                  {/* Operations Review & Resolve Controls */}
                  {selectedActiveTask.clarification.status !== 'resolved' && (
                    <div className="pt-2 border-t border-slate-900 space-y-2">
                      <p className="text-[11px] text-slate-400">
                        If a customer response requires operational mediation or dispute resolution:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const note = prompt('Enter resolution note for this clarification (e.g. Landmark verified directly with customer, item swap confirmed):');
                            if (note !== null) {
                              TrackingRegistry.resolveClarification(selectedActiveTask.id, 'Operations', note || 'Resolved by Operations Desk in this demo session');
                              setSelectedActiveTask(prev => prev ? {
                                ...prev,
                                status: 'In progress',
                                clarificationStatus: 'resolved',
                                clarification: prev.clarification ? {
                                  ...prev.clarification,
                                  status: 'resolved',
                                  resolvedAt: 'Just now',
                                  resolvedBy: 'Operations',
                                  resolutionNote: note || 'Resolved by Operations Desk in this demo session',
                                } : undefined
                              } : null);
                              setActiveTasks(getMergedOpsActiveTasks());
                            }
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs flex items-center space-x-1.5"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Review & Resolve Clarification</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            handleFlagTaskForSupport(selectedActiveTask);
                          }}
                          className="px-3 py-1.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-semibold cursor-pointer"
                        >
                          Flag as Support Ticket
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Status Timeline */}
              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Milestone Dispatch Timeline
                </span>
                <div className="space-y-2">
                  {selectedActiveTask.timeline.map((step, idx) => (
                    <div
                      key={idx}
                      className={`p-3 rounded-xl border flex items-start space-x-3 text-xs ${
                        step.done
                          ? 'bg-slate-950 border-slate-800 text-slate-200'
                          : 'bg-slate-950/50 border-slate-800/50 text-slate-500'
                      }`}
                    >
                      <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                        step.done ? 'bg-emerald-400' : 'bg-slate-600'
                      }`} />
                      <div className="flex-1">
                        <span className="font-semibold block">{step.label}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{step.time}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-800 flex items-center justify-between bg-slate-950">
              <button
                type="button"
                onClick={() => setSelectedActiveTask(null)}
                className="px-4 py-2 text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
              >
                Close
              </button>

              {!isAuthorizedOps && (
                <button
                  type="button"
                  onClick={() => {
                    handleFlagTaskForSupport(selectedActiveTask);
                  }}
                  className="px-4 py-2 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Flag for support (demo)
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL: UPDATE SUPPORT ITEM STATUS & CANCELLATION WORKFLOW             */}
      {/* ========================================================================= */}
      {selectedSupportItem && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-800 text-slate-100 overflow-hidden">
            
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center space-x-2">
                <HelpCircle className="w-4 h-4 text-emerald-400" />
                <h4 className="text-sm font-bold text-white font-heading">
                  Support Ticket ({selectedSupportItem.id})
                </h4>
              </div>
              <button
                onClick={() => setSelectedSupportItem(null)}
                className="p-1 text-slate-400 hover:text-white rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 overflow-y-auto text-xs">
              
              {/* Ticket Meta Header */}
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2.5 py-0.5 rounded-md font-bold text-[10px] uppercase tracking-wider ${
                  (selectedSupportItem.source || 'Customer') === 'Customer' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                  selectedSupportItem.source === 'Runner' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                  'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                }`}>
                  Source: {selectedSupportItem.source || (selectedSupportItem.category === 'Runner Support' ? 'Runner' : 'Customer')}
                </span>

                <span className="px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 font-semibold text-[11px]">
                  {selectedSupportItem.category}
                </span>

                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  selectedSupportItem.priority === 'High' ? 'bg-red-500/20 text-red-300 border border-red-500/30' :
                  selectedSupportItem.priority === 'Medium' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                  'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                }`}>
                  {selectedSupportItem.priority} Priority
                </span>

                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  selectedSupportItem.status === 'Resolved' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                  selectedSupportItem.status === 'In review' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' :
                  'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}>
                  Status: {selectedSupportItem.status}
                </span>
              </div>

              {/* Title & Task Ref */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <strong className="text-white text-sm block">{selectedSupportItem.title}</strong>
                  {selectedSupportItem.relatedTaskRef && (
                    <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800/60 shrink-0">
                      {selectedSupportItem.relatedTaskRef}
                    </span>
                  )}
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {selectedSupportItem.description}
                </p>
                {selectedSupportItem.submittedByNote && (
                  <div className="text-[11px] text-slate-400 pt-1 border-t border-slate-850">
                    <strong className="text-slate-300">Submitted notes:</strong> "{selectedSupportItem.submittedByNote}"
                  </div>
                )}
              </div>

              {/* Special Cancellation Action Module */}
              {(selectedSupportItem.category === 'Cancellation' || 
                selectedSupportItem.issueType?.toLowerCase().includes('cancel') || 
                selectedSupportItem.title.toLowerCase().includes('cancel')) && (
                <div className="p-4 bg-red-950/30 border-2 border-red-500/40 rounded-2xl space-y-3">
                  <div className="flex items-center space-x-2 text-red-300 font-bold">
                    <AlertTriangle className="w-4 h-4 text-red-400" />
                    <span>Cancellation Request Decision (Demo)</span>
                  </div>

                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    The customer or runner has submitted a request to cancel this task. In this prototype, you can either approve the cancellation or keep the task active.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleApproveCancellation(selectedSupportItem)}
                      className="p-2.5 bg-red-600 hover:bg-red-700 active:bg-red-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer text-center"
                    >
                      Approve cancellation (demo)
                    </button>

                    <button
                      type="button"
                      onClick={() => handleKeepTaskActive(selectedSupportItem)}
                      className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer text-center"
                    >
                      Keep task active (demo)
                    </button>
                  </div>
                </div>
              )}

              {/* Step 11B: Special Handover Safety Review Guidance */}
              {(selectedSupportItem.category === 'Handover confirmation needs review' || 
                selectedSupportItem.issueType?.toLowerCase().includes('handover') || 
                selectedSupportItem.title.toLowerCase().includes('handover')) && (
                <div className="p-4 bg-amber-950/40 border-2 border-amber-500/50 rounded-2xl space-y-3">
                  <div className="flex items-center space-x-2 text-amber-300 font-bold">
                    <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>Handover Confirmation Needs Review</span>
                  </div>

                  <div className="p-3 bg-amber-950/80 border border-amber-500/40 rounded-xl">
                    <p className="text-amber-200 text-xs font-semibold leading-relaxed">
                      Verify the situation using TUMA’s future support procedures. This prototype cannot override a handover PIN.
                    </p>
                  </div>

                  <p className="text-slate-400 text-[11px] leading-relaxed">
                    Three consecutive incorrect PIN attempts were recorded. Completion remains securely locked in this demo session.
                  </p>
                </div>
              )}

              {/* Status Update Quick Toggles */}
              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                  Quick Status Update:
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['Open', 'In review', 'Resolved'] as OpsSupportStatus[]).map((statusOption) => (
                    <button
                      key={statusOption}
                      type="button"
                      onClick={() => handleUpdateSupportStatus(selectedSupportItem.id, statusOption)}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                        selectedSupportItem.status === statusOption
                          ? 'bg-emerald-500 text-slate-950 border-emerald-500 shadow-xs'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {statusOption}
                    </button>
                  ))}
                </div>
              </div>

              {/* Internal Dispatcher Resolution Note */}
              <div className="space-y-1.5">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Log Dispatcher / Internal Note:
                </label>
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    value={customResolutionNote}
                    onChange={(e) => setCustomResolutionNote(e.target.value)}
                    placeholder="Enter resolution notes, customer contact outcome, or dispatch updates..."
                    className="w-full p-2.5 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-200 focus:outline-hidden focus:border-emerald-500"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSaveResolutionNote(selectedSupportItem)}
                      disabled={!customResolutionNote.trim()}
                      className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                      Save Note
                    </button>
                  </div>
                </div>
              </div>

              {/* Safety Requirement Statement */}
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-[11px] text-slate-400 flex items-start space-x-2">
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  For urgent safety concerns, use appropriate local emergency and support channels. TUMA prototype support is not an emergency service.
                </p>
              </div>

            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-800 flex justify-end bg-slate-950">
              <button
                type="button"
                onClick={() => setSelectedSupportItem(null)}
                className="px-5 py-2 bg-emerald-500 hover:bg-emerald-600 text-slate-950 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs"
              >
                Close Ticket View
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
