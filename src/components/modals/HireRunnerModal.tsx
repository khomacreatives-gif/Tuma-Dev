import React, { useState, useEffect } from 'react';
import { 
  X, 
  MapPin, 
  Clock, 
  ShieldCheck, 
  Sparkles, 
  CheckCircle2, 
  KeyRound,
  ArrowRight,
  ArrowLeft,
  Calendar,
  ShoppingBag,
  Package,
  HeartPulse,
  FileText,
  UserCheck,
  Check,
  Copy,
  Search,
  Wallet,
  Receipt,
  Info,
  AlertCircle,
  Navigation,
  ChevronDown,
  ChevronUp,
  Compass,
  Save,
  Trash2,
  Plus,
  Phone
} from 'lucide-react';
import { SERVICE_CATEGORIES } from '../../data/tumaData';
import { 
  TaskCategory, 
  TaskUrgency, 
  MalawiCity, 
  Task, 
  CustomerTrackingTask, 
  CustomerPaymentPreference, 
  TravelDistanceRange, 
  PilotLaunchSettings, 
  CustomerRequestDraft 
} from '../../types';
import { 
  formatMWK, 
  TRAVEL_DISTANCE_OPTIONS, 
  getTravelDistanceOption 
} from '../../lib/utils';
import { TaskService } from '../../services/task.service';
import {
  APPROVED_PILOT_CITIES,
  PILOT_CITY_AREAS,
  PilotRegistry,
  isValidMalawiPhone,
} from '../../data/demoPilotRegistry';
import { PilotConfigService } from '../../services/pilotConfig.service';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';
import { useConnectionStatus } from '../common/ConnectionStatusBanner';
import { useAuth } from '../../context/AuthContext';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { PaymentService } from '../../services/payment.service';
import { PricingEngine } from '../../services/pricing.service';
import { TaskCreationInput, TumaTask } from '../../types/task';
import { EmailVerificationRequiredCard } from '../auth/EmailVerificationRequiredCard';

interface HireRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: TaskCategory;
  onTaskCreated?: (task: Task) => void;
  onOpenTracking?: (reference: string, pin: string) => void;
  onRequestCustomerSignIn?: (mode?: 'login' | 'register') => void;
}

// Categories that typically involve purchasing goods from shops/pharmacies
const isPurchaseCategory = (cat: TaskCategory): boolean => {
  return ['pharmacy_medical', 'hardware_supplies', 'personal_errand', 'custom_task', 'custom_errand'].includes(cat);
};

export function HireRunnerModal({
  isOpen,
  onClose,
  initialCategory = 'grocery_market',
  onTaskCreated,
  onOpenTracking,
  onRequestCustomerSignIn,
}: HireRunnerModalProps) {
  const [pilotSettings, setPilotSettings] = useState<PilotLaunchSettings>(() => PilotRegistry.getSettings());
  const [pilotStatusMeta, setPilotStatusMeta] = useState(() => PilotRegistry.getStatusMeta());

  useEffect(() => {
    const syncPilot = () => {
      setPilotSettings(PilotRegistry.getSettings());
      setPilotStatusMeta(PilotRegistry.getStatusMeta());
    };
    const unsubscribeFirestore = PilotConfigService.subscribe((updated) => {
      setPilotSettings(updated);
      setPilotStatusMeta(PilotRegistry.getStatusMeta());
    });
    if (isOpen) {
      void PilotConfigService.fetchCurrent().then((latest) => {
        setPilotSettings(latest);
        setPilotStatusMeta(PilotRegistry.getStatusMeta());
      });
    }
    window.addEventListener('tuma_pilot_settings_updated', syncPilot);
    return () => {
      unsubscribeFirestore();
      window.removeEventListener('tuma_pilot_settings_updated', syncPilot);
    };
  }, [isOpen]);

  // 3-Step Wizard: 1 = What do you need?, 2 = Where should we go?, 3 = Review & Confirm, 4 = Success Confirmation
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [category, setCategory] = useState<TaskCategory>(initialCategory);
  const [city, setCity] = useState<MalawiCity>(() => {
    if (pilotSettings.activeCities?.includes('Lilongwe')) return 'Lilongwe';
    return pilotSettings.activeCities?.[0] || pilotSettings.cityHub || 'Lilongwe';
  });
  
  // Connection status & Draft storage
  const { isOnline } = useConnectionStatus();
  const [savedDraft, setSavedDraft] = useState<CustomerRequestDraft | null>(() => TumaDraftStorage.getCustomerDraft());
  const [draftMessage, setDraftMessage] = useState<string | null>(null);

  useEffect(() => {
    const handleDraftUpdated = () => {
      setSavedDraft(TumaDraftStorage.getCustomerDraft());
    };
    window.addEventListener('tuma_draft_updated', handleDraftUpdated);
    return () => window.removeEventListener('tuma_draft_updated', handleDraftUpdated);
  }, []);

  // Step 1: Task Description & Budget
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [itemBudgetAmount, setItemBudgetAmount] = useState<string>('15000');
  const [itemBudgetNote, setItemBudgetNote] = useState('');
  const [noPurchaseNeeded, setNoPurchaseNeeded] = useState(false);
  const [requiresRunnerToPay, setRequiresRunnerToPay] = useState(false);

  // Step 2: Locations & Logistics
  const [pickupArea, setPickupArea] = useState('');
  const [pickupLandmark, setPickupLandmark] = useState('');
  const [pickupNote, setPickupNote] = useState('');
  const [showPickupNote, setShowPickupNote] = useState(false);
  const [dropoffArea, setDropoffArea] = useState('');
  const [dropoffLandmark, setDropoffLandmark] = useState('');
  const [dropoffNote, setDropoffNote] = useState('');
  const [showDropoffNote, setShowDropoffNote] = useState(false);
  const [travelDistance, setTravelDistance] = useState<TravelDistanceRange>('short_trip');
  const [urgency, setUrgency] = useState<TaskUrgency>('standard');
  const [isScheduled, setIsScheduled] = useState(false);
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().split('T')[0]);
  const [preferredTime, setPreferredTime] = useState('As soon as possible');
  const [additionalInstructions, setAdditionalInstructions] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  // Step 3: Payment Preference
  const [paymentPreference, setPaymentPreference] = useState<CustomerPaymentPreference>('mobile_money');
  const [showPricingExplanation, setShowPricingExplanation] = useState(false);

  // Submission & Confirmation state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdTask, setCreatedTask] = useState<Task | null>(null);
  const [createdTrackingTask, setCreatedTrackingTask] = useState<CustomerTrackingTask | null>(null);
  const [createdCanonicalTask, setCreatedCanonicalTask] = useState<TumaTask | null>(null);
  const [createdDisplayPin, setCreatedDisplayPin] = useState<string>('');
  const [isProductionTask, setIsProductionTask] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [isOpeningCheckout, setIsOpeningCheckout] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Auth context
  const { user, profile, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();
  const isCustomerRole = !profile || profile.role === 'customer';
  const requiresEmailVerification = Boolean(
    isAuthenticated && !isPrototypeSession && isCustomerRole && !emailVerified
  );
  const isProductionCustomer = Boolean(
    isAuthenticated && !isPrototypeSession && emailVerified
  );

  // Auto-populate customer contact details if authenticated customer
  useEffect(() => {
    if (isProductionCustomer && profile) {
      if (!customerName && profile.fullName) {
        setCustomerName(profile.fullName);
      }
      if (!customerPhone && profile.phoneNumber) {
        setCustomerPhone(profile.phoneNumber);
      }
    }
  }, [isProductionCustomer, profile]);

  // Restore saved customer draft when returning to HireRunnerModal after authentication
  useEffect(() => {
    if (!isOpen) return;
    const draft = TumaDraftStorage.getCustomerDraft();
    setSavedDraft(draft);
    if (!draft) return;

    const isFormBlank = !description.trim() && !pickupArea.trim() && !dropoffArea.trim();
    if (!isFormBlank) return;

    setCategory(draft.category || initialCategory);
    const safeDraftCity = (APPROVED_PILOT_CITIES as readonly string[]).includes(draft.city)
      ? draft.city
      : pilotSettings.activeCities?.[0] || 'Lilongwe';
    setCity(safeDraftCity);
    setTitle(draft.title || '');
    setDescription(draft.description || '');
    setPickupArea(draft.pickupArea || '');
    setPickupLandmark(draft.pickupLandmark || '');
    setPickupNote(draft.pickupNote || '');
    if (draft.pickupNote) setShowPickupNote(true);
    setDropoffArea(draft.dropoffArea || '');
    setDropoffLandmark(draft.dropoffLandmark || '');
    setDropoffNote(draft.dropoffNote || '');
    if (draft.dropoffNote) setShowDropoffNote(true);
    setTravelDistance(draft.travelDistance || 'short_trip');
    setPreferredDate(draft.preferredDate || new Date().toISOString().split('T')[0]);
    setPreferredTime(draft.preferredTime || 'As soon as possible');
    if (draft.preferredTime && draft.preferredTime !== 'As soon as possible') {
      setIsScheduled(true);
    }
    setUrgency(draft.urgency || 'standard');
    setAdditionalInstructions(draft.additionalInstructions || '');
    if (draft.customerName) setCustomerName(draft.customerName);
    if (draft.customerPhone) setCustomerPhone(draft.customerPhone);
    setItemBudgetAmount(draft.itemBudgetAmount || '15000');
    setItemBudgetNote(draft.itemBudgetNote || '');
    setNoPurchaseNeeded(!!draft.noPurchaseNeeded);
    setRequiresRunnerToPay(!!draft.requiresRunnerToPay);
    setPaymentPreference(draft.paymentPreference || 'mobile_money');

    if (
      draft.description?.trim() &&
      draft.pickupArea?.trim() &&
      draft.pickupLandmark?.trim() &&
      draft.dropoffArea?.trim() &&
      draft.dropoffLandmark?.trim()
    ) {
      setStep(3);
      setDraftMessage('Your saved errand details have been restored for final confirmation.');
    }
  }, [isOpen, isProductionCustomer]);

  useEffect(() => {
    const taskId = createdCanonicalTask?.id;
    if (!isProductionTask || !taskId) return;

    return TaskFirestoreService.subscribeToTask(
      taskId,
      (task) => {
        if (task) setCreatedCanonicalTask(task);
      },
      (error) => {
        console.error('[HireRunnerModal] Could not refresh payment status:', error);
        setPaymentNotice('Payment status could not be refreshed. Check your task tracking page for the latest update.');
      }
    );
  }, [isProductionTask, createdCanonicalTask?.id]);

  useEffect(() => {
    if (!isCheckoutOpen) return;

    let popupWasOpen = false;
    const syncCheckoutState = () => {
      const errorModal = document.getElementById('myModal');
      const popupIsOpen = Boolean(
        document.getElementById('iframe1') ||
        (errorModal && errorModal.style.display !== 'none')
      );

      if (popupIsOpen) {
        popupWasOpen = true;
      } else if (popupWasOpen) {
        setIsCheckoutOpen(false);
        if (createdCanonicalTask?.paymentStatus !== 'verified') {
          setPaymentNotice('Checkout closed. If you submitted payment, wait for server confirmation before retrying.');
        }
      }
    };

    const observer = new MutationObserver(syncCheckoutState);
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['style'],
      childList: true,
      subtree: true,
    });
    syncCheckoutState();
    return () => observer.disconnect();
  }, [createdCanonicalTask?.paymentStatus, isCheckoutOpen]);

  const selectedCategoryDef = SERVICE_CATEGORIES.find((c) => c.id === category) || SERVICE_CATEGORIES[0];
  const purchaseCategory = isPurchaseCategory(category);

  const fareInput = {
    category,
    city,
    travelDistance,
    urgency,
    categoryBasePriceMWK: selectedCategoryDef.basePriceMWK,
  };
  const transparentFare = PricingEngine.calculateTransparentFare(fareInput);
  const serviceFeeTotal = transparentFare.serviceFeeTotal;
  const currentDistanceOpt = getTravelDistanceOption(travelDistance);

  // Effective Item Budget calculation
  const parsedBudgetAmount = Math.max(0, parseInt(itemBudgetAmount.replace(/[^0-9]/g, '')) || 0);
  const hasEffectiveItemBudget = category === 'grocery_market'
    ? false // Grocery pickup is strictly prepaid in the pilot
    : purchaseCategory
    ? (!noPurchaseNeeded && parsedBudgetAmount > 0)
    : (requiresRunnerToPay && parsedBudgetAmount > 0);
  const effectiveItemBudget = hasEffectiveItemBudget ? parsedBudgetAmount : 0;
  const estimatedMaxTotal = serviceFeeTotal + effectiveItemBudget;

  // Draft helper methods
  const handleSaveDraft = () => {
    const draft = TumaDraftStorage.saveCustomerDraft({
      category,
      city,
      title: title || description.slice(0, 50) || selectedCategoryDef.title,
      description,
      pickupArea,
      pickupLandmark,
      pickupNote,
      dropoffArea,
      dropoffLandmark,
      dropoffNote,
      travelDistance,
      preferredDate,
      preferredTime,
      urgency,
      additionalInstructions,
      customerName,
      customerPhone,
      itemBudgetAmount,
      itemBudgetNote,
      noPurchaseNeeded,
      requiresRunnerToPay,
      paymentPreference,
    });
    setSavedDraft(draft);
    setDraftMessage('Saved on this device — not submitted.');
    setTimeout(() => setDraftMessage(null), 4000);
  };

  const handleLoadDraft = () => {
    if (!savedDraft) return;
    setCategory(savedDraft.category);
    const safeDraftCity = (APPROVED_PILOT_CITIES as readonly string[]).includes(savedDraft.city)
      ? savedDraft.city
      : pilotSettings.activeCities?.[0] || 'Lilongwe';
    setCity(safeDraftCity);
    setTitle(savedDraft.title || '');
    setDescription(savedDraft.description || '');
    setPickupArea(savedDraft.pickupArea || '');
    setPickupLandmark(savedDraft.pickupLandmark || '');
    setPickupNote(savedDraft.pickupNote || '');
    if (savedDraft.pickupNote) setShowPickupNote(true);
    setDropoffArea(savedDraft.dropoffArea || '');
    setDropoffLandmark(savedDraft.dropoffLandmark || '');
    setDropoffNote(savedDraft.dropoffNote || '');
    if (savedDraft.dropoffNote) setShowDropoffNote(true);
    setTravelDistance(savedDraft.travelDistance || 'short_trip');
    setPreferredDate(savedDraft.preferredDate || new Date().toISOString().split('T')[0]);
    setPreferredTime(savedDraft.preferredTime || 'As soon as possible');
    if (savedDraft.preferredTime && savedDraft.preferredTime !== 'As soon as possible') {
      setIsScheduled(true);
    }
    setUrgency(savedDraft.urgency || 'standard');
    setAdditionalInstructions(savedDraft.additionalInstructions || '');
    setCustomerName(savedDraft.customerName || '');
    setCustomerPhone(savedDraft.customerPhone || '');
    setItemBudgetAmount(savedDraft.itemBudgetAmount || '15000');
    setItemBudgetNote(savedDraft.itemBudgetNote || '');
    setNoPurchaseNeeded(!!savedDraft.noPurchaseNeeded);
    setRequiresRunnerToPay(!!savedDraft.requiresRunnerToPay);
    setPaymentPreference(savedDraft.paymentPreference || 'mobile_money');
    setStep(1);
    setDraftMessage('Draft loaded into form.');
    setTimeout(() => setDraftMessage(null), 3000);
  };

  const handleDiscardDraft = () => {
    TumaDraftStorage.clearCustomerDraft();
    setSavedDraft(null);
    setDraftMessage('Draft discarded from this device.');
    setTimeout(() => setDraftMessage(null), 3000);
  };

  // Step 1 to Step 2 Validation & Navigation
  const handleProceedToLocations = () => {
    if (
      pilotStatusMeta.state !== 'loaded' ||
      pilotSettings.status !== 'open' ||
      pilotSettings.capacity === 'paused' ||
      pilotSettings.serviceHours.includes('closed') ||
      pilotSettings.serviceHours.length === 0
    ) {
      const statusCheck = PilotRegistry.evaluateRequest({ city, category });
      setValidationError(
        statusCheck.errorMessage || 'TUMA ordering is temporarily unavailable right now. Please check back later.'
      );
      return;
    }

    // Check category availability against central pilot settings
    const isCategoryAllowed = pilotSettings.availableCategoryIds.includes(category);
    if (!isCategoryAllowed) {
      setValidationError(
        `Notice: The "${selectedCategoryDef.title}" category is currently paused in this operating configuration.`
      );
      return;
    }

    // Require task description
    if (!description.trim()) {
      setValidationError('Please describe what you need done.');
      return;
    }

    // If purchase category and runner is expected to purchase, ensure valid budget
    if (purchaseCategory && !noPurchaseNeeded) {
      if (parsedBudgetAmount <= 0) {
        setValidationError('Please enter your maximum item budget in MWK, or check "No purchase needed".');
        return;
      }
    }

    if (!title.trim()) {
      setTitle(description.trim().slice(0, 50));
    }

    setValidationError('');
    setStep(2);
  };

  // Step 2 to Step 3 Validation & Navigation
  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupArea.trim() || !pickupLandmark.trim()) {
      setValidationError('Please provide both the Area and a recognizable Landmark for pickup.');
      return;
    }
    if (!dropoffArea.trim() || !dropoffLandmark.trim()) {
      setValidationError('Please provide both the Area and a recognizable Landmark for delivery destination.');
      return;
    }

    const effectivePhone = customerPhone.trim() || profile?.phoneNumber || '';
    if (!isValidMalawiPhone(effectivePhone)) {
      setValidationError('Please enter a valid Malawi phone number (e.g. +265 999 123 456 or 0999 123 456).');
      return;
    }

    // Central pilot availability, area, category, and schedule validation
    const evalResult = PilotRegistry.evaluateRequest({
      city,
      category,
      categoryTitle: selectedCategoryDef.title,
      pickupArea,
      dropoffArea,
      isScheduled,
      preferredDate: isScheduled ? preferredDate : undefined,
      preferredTime: isScheduled ? preferredTime : 'As soon as possible',
    });

    if (!evalResult.allowed) {
      setValidationError(evalResult.errorMessage || 'This errand request cannot be accepted under current TUMA service settings.');
      return;
    }

    setValidationError('');
    setStep(3);
  };

  // Final Errand Submission
  const handleSubmitErrand = async () => {
    if (!isOnline) {
      handleSaveDraft();
      setValidationError('You are offline. Your errand request has been saved as a draft on this device — not submitted. You can review and submit when reconnected.');
      return;
    }

    const effectivePhone = customerPhone.trim() || profile?.phoneNumber || '';
    if (!isValidMalawiPhone(effectivePhone)) {
      setValidationError('Please enter a valid Malawi phone number (e.g. +265 999 123 456 or 0999 123 456).');
      setStep(2);
      return;
    }

    const evalResult = PilotRegistry.evaluateRequest({
      city,
      category,
      categoryTitle: selectedCategoryDef.title,
      pickupArea,
      dropoffArea,
      isScheduled,
      preferredDate: isScheduled ? preferredDate : undefined,
      preferredTime: isScheduled ? preferredTime : 'As soon as possible',
    });

    if (!evalResult.allowed) {
      setValidationError(evalResult.errorMessage || 'This errand request cannot be accepted under current TUMA service settings.');
      setStep(2);
      return;
    }

    if (isSubmitting) return;

    // =========================================================================
    // PATH 1: AUTHENTICATED PRODUCTION CUSTOMER → FIRESTORE REPOSITORY
    // =========================================================================
    if (isProductionCustomer) {
      if (!user?.uid) {
        setValidationError('Authentication error: Unable to verify your customer identity. Please sign in again.');
        return;
      }

      if (profile && profile.role !== 'customer') {
        setValidationError(
          `Task creation is reserved for Customer accounts. You are currently logged in with a "${profile.role}" account.`
        );
        return;
      }

      setIsSubmitting(true);
      setValidationError('');

      const creationInput: TaskCreationInput = {
        customerId: user.uid,
        customerName: profile?.fullName || user.displayName || customerName.trim() || 'Valued Customer',
        customerPhone: effectivePhone,
        category,
        categoryTitle: selectedCategoryDef.title,
        title: title.trim() || `${selectedCategoryDef.title} (${pickupArea} to ${dropoffArea})`,
        description: description.trim()
          ? `${description.trim()}${additionalInstructions.trim() ? `\n\nAdditional Instructions: ${additionalInstructions.trim()}` : ''}`
          : (additionalInstructions.trim() || selectedCategoryDef.title),
        cityHub: city,
        pickup: {
          area: pickupArea.trim(),
          landmark: pickupLandmark.trim(),
          note: pickupNote.trim() || undefined,
        },
        destination: {
          area: dropoffArea.trim(),
          landmark: dropoffLandmark.trim(),
          note: dropoffNote.trim() || undefined,
        },
        travelDistanceRange: travelDistance,
        travelDistanceLabel: currentDistanceOpt.fullTitle,
        preferredTime: isScheduled && preferredDate ? `${preferredDate} (${preferredTime})` : preferredTime || 'Today, ASAP',
        isScheduled,
        preferredDate: isScheduled ? preferredDate : undefined,
        urgency,
        paymentPreference,
        hasItemBudget: hasEffectiveItemBudget,
        itemBudgetMWK: hasEffectiveItemBudget ? effectiveItemBudget : undefined,
        itemBudgetNote: hasEffectiveItemBudget && itemBudgetNote.trim() ? itemBudgetNote.trim() : undefined,
      };

      try {
        const canonicalTask = await TaskFirestoreService.createTask(creationInput);
        const resolvedPin = await TaskFirestoreService.getCustomerHandoverSecret(canonicalTask.id);

        TumaDraftStorage.clearCustomerDraft();
        setSavedDraft(null);

        setCreatedCanonicalTask(canonicalTask);
        setCreatedDisplayPin(resolvedPin || '');
        setIsProductionTask(true);

        if (onTaskCreated) {
          const legacyTask = TaskService.buildTask({
            title: canonicalTask.title,
            category: canonicalTask.category,
            description: canonicalTask.description,
            pickupLocation: {
              city: canonicalTask.cityHub,
              area: canonicalTask.pickup.area,
              landmark: canonicalTask.pickup.landmark,
            },
            dropoffLocation: {
              city: canonicalTask.cityHub,
              area: canonicalTask.destination.area,
              landmark: canonicalTask.destination.landmark,
            },
            urgency: canonicalTask.urgency,
            customerName: canonicalTask.customerName,
            customerPhone: canonicalTask.customerPhone,
            estimatedDistanceKm: travelDistance === 'same_area' ? 2 : travelDistance === 'short_trip' ? 4 : travelDistance === 'medium_trip' ? 8 : travelDistance === 'longer_trip' ? 15 : 4.5,
          });
          legacyTask.id = canonicalTask.id;
          legacyTask.securityPin = resolvedPin || '';
          onTaskCreated(legacyTask);
        }

        setStep(4);
      } catch (err: any) {
        console.error('[HireRunnerModal] Task creation failed:', err);
        setValidationError(err?.message || 'Failed to submit errand. Please check your connection and try again.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Require authenticated customer account (save draft and route to customer sign-in or verification if needed)
    handleSaveDraft();

    if (requiresEmailVerification) {
      setValidationError(
        'Please verify your email address before submitting an errand request. Your draft has been saved on this device.'
      );
      return;
    }

    if (profile && profile.role !== 'customer') {
      setValidationError(
        `Errand creation requires a Customer account. You are currently signed in with a "${profile.role}" account. Please sign out and use a Customer account.`
      );
      return;
    }

    setValidationError('Please sign in or create a Customer account to submit your errand. Your request details have been saved.');
    if (onRequestCustomerSignIn) {
      onClose();
      onRequestCustomerSignIn('login');
    }
  };

  const handleTrackCurrentTask = () => {
    const taskRef = createdCanonicalTask?.referenceCode || '';
    const pin = createdDisplayPin || createdTask?.securityPin || '';
    handleResetAndClose();
    if (onOpenTracking && taskRef) {
      onOpenTracking(taskRef, pin);
    }
  };

  const handleStartPayChanguCheckout = async () => {
    if (!createdCanonicalTask || isOpeningCheckout || isCheckoutOpen || createdCanonicalTask.paymentStatus === 'verified') return;
    if (!emailVerified) {
      setPaymentNotice('Please verify your email address before initiating PayChangu checkout.');
      return;
    }

    setIsOpeningCheckout(true);
    setPaymentNotice('');
    try {
      const { txRef, amountMWK } = await PaymentService.openPayChanguCheckout({
        taskId: createdCanonicalTask.id,
        taskReference: createdCanonicalTask.referenceCode,
        customerName: profile?.fullName || user?.displayName || customerName.trim(),
        customerEmail: profile?.email || user?.email || '',
      });
      setIsCheckoutOpen(true);
      setPaymentNotice(
        `Checkout opened for ${formatMWK(amountMWK)} (${txRef}). Payment remains pending until TUMA confirms it through the server webhook.`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not start PayChangu checkout.';
      setPaymentNotice(message);
    } finally {
      setIsOpeningCheckout(false);
    }
  };

  const handleCopyCodeAndPin = () => {
    const taskRef = createdCanonicalTask?.referenceCode || '';
    const pin = createdDisplayPin || createdTask?.securityPin || '';
    if (!taskRef) return;
    const text = `TUMA Errand: ${taskRef} (ID: ${createdCanonicalTask?.id || ''}) | Handover PIN: ${pin}`;
    navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleResetAndClose = () => {
    setStep(1);
    setTitle('');
    setDescription('');
    setPickupArea('');
    setPickupLandmark('');
    setPickupNote('');
    setShowPickupNote(false);
    setDropoffArea('');
    setDropoffLandmark('');
    setDropoffNote('');
    setShowDropoffNote(false);
    setIsScheduled(false);
    setAdditionalInstructions('');
    setCreatedTask(null);
    setCreatedTrackingTask(null);
    setCreatedCanonicalTask(null);
    setCreatedDisplayPin('');
    setIsProductionTask(false);
    setIsSubmitting(false);
    setIsOpeningCheckout(false);
    setIsCheckoutOpen(false);
    setValidationError('');
    setPaymentNotice('');
    onClose();
  };

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case 'ShoppingBag': return <ShoppingBag className="w-5 h-5 text-emerald-600" />;
      case 'Package': return <Package className="w-5 h-5 text-emerald-600" />;
      case 'HeartPulse': return <HeartPulse className="w-5 h-5 text-emerald-600" />;
      case 'FileText': return <FileText className="w-5 h-5 text-emerald-600" />;
      case 'Clock': return <Clock className="w-5 h-5 text-emerald-600" />;
      case 'UserCheck': return <UserCheck className="w-5 h-5 text-emerald-600" />;
      default: return <Sparkles className="w-5 h-5 text-emerald-600" />;
    }
  };

  const getPaymentPreferenceLabel = (pref: CustomerPaymentPreference) => {
    switch (pref) {
      case 'mobile_money': return 'Mobile Money (Airtel Money / TNM Mpamba)';
      case 'cash_on_completion': return 'Cash on Handover';
      case 'payment_link': return 'Mobile Payment Link';
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/90 shrink-0">
          <div>
            <div className="inline-flex items-center space-x-1.5 text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>TUMA Errand Request</span>
            </div>
            <h3 className="text-base sm:text-xl font-bold text-slate-900 font-heading">
              {step === 1 && "What do you need?"}
              {step === 2 && "Where should we go?"}
              {step === 3 && "Review & Confirm"}
              {step === 4 && "Errand Submitted Successfully"}
            </h3>
          </div>
          <button
            onClick={handleResetAndClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-full transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean 3-Step Progress Indicator */}
        {step < 4 && (
          <div className="px-4 sm:px-6 py-2.5 bg-slate-100/70 border-b border-slate-200 shrink-0">
            {/* Desktop step labels */}
            <div className="hidden sm:flex items-center justify-between text-xs font-semibold">
              <span className={step === 1 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                1. What you need
              </span>
              <span className="text-slate-300">/</span>
              <span className={step === 2 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                2. Locations & Details
              </span>
              <span className="text-slate-300">/</span>
              <span className={step === 3 ? 'text-emerald-700 font-bold' : 'text-slate-500'}>
                3. Review & Confirm
              </span>
            </div>

            {/* Mobile step labels & progress bars */}
            <div className="sm:hidden flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-700">
                Step {step} of 3: {step === 1 ? 'What you need' : step === 2 ? 'Locations' : 'Review'}
              </span>
              <div className="flex space-x-1.5" aria-hidden="true">
                {[1, 2, 3].map((s) => (
                  <span
                    key={s}
                    className={`h-1.5 rounded-full transition-all ${
                      s === step
                        ? 'w-6 bg-emerald-600'
                        : s < step
                        ? 'w-3 bg-emerald-300'
                        : 'w-3 bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          
          {/* Draft Notification Banner */}
          {savedDraft && step < 4 && (
            <div className="p-3 bg-slate-900 text-white rounded-2xl text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-slate-800 shadow-xs animate-in fade-in">
              <div className="flex items-center space-x-2">
                <Save className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-slate-200">
                  Draft saved for <strong>"{savedDraft.title || savedDraft.category}"</strong>
                </span>
              </div>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadDraft}
                  className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all cursor-pointer"
                >
                  Load draft
                </button>
                <button
                  type="button"
                  onClick={handleDiscardDraft}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Discard</span>
                </button>
              </div>
            </div>
          )}

          {draftMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-2xl text-xs flex items-center justify-between animate-in fade-in">
              <div className="flex items-center space-x-2">
                <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{draftMessage}</span>
              </div>
              <button
                type="button"
                onClick={() => setDraftMessage(null)}
                className="text-emerald-700 hover:text-emerald-900 text-xs font-bold cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Validation Alert */}
          {validationError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-2xl font-medium flex items-start space-x-2.5 animate-in fade-in">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{validationError}</div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 1: WHAT DO YOU NEED? */}
          {/* ========================================================================= */}
          {step === 1 && (
            <div className="space-y-5 animate-in fade-in">
              {(pilotStatusMeta.state !== 'loaded' ||
                pilotSettings.status !== 'open' ||
                pilotSettings.capacity === 'paused' ||
                pilotSettings.serviceHours.includes('closed') ||
                pilotSettings.serviceHours.length === 0) && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-start space-x-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold block">Ordering Temporarily Unavailable</strong>
                    <span>
                      {PilotRegistry.evaluateRequest({ city, category }).errorMessage ||
                        pilotStatusMeta.errorMessage ||
                        'TUMA ordering is currently paused by Operations. Please check back soon.'}
                    </span>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  1. Choose an Errand Category
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SERVICE_CATEGORIES.map((cat) => {
                    const isSelected = category === cat.id;
                    const isCategoryAllowed = pilotSettings.availableCategoryIds.includes(cat.id);

                    return (
                      <button
                        type="button"
                        key={cat.id}
                        onClick={() => {
                          setCategory(cat.id);
                          if (!isCategoryAllowed) {
                            setValidationError(
                              `Notice: The "${cat.title}" category is currently paused in this operating configuration.`
                            );
                          } else {
                            setValidationError('');
                          }
                        }}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex items-start space-x-3 ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20 text-slate-900 shadow-2xs'
                            : isCategoryAllowed
                            ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                            : 'border-slate-200 bg-slate-50/60 text-slate-400 hover:border-slate-300'
                        }`}
                      >
                        <div className={`p-2 rounded-xl shrink-0 ${isSelected ? 'bg-emerald-200/60' : 'bg-slate-100'}`}>
                          {getCategoryIcon(cat.iconName)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-slate-900 truncate">{cat.title}</span>
                            {isSelected && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                          </div>
                          <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{cat.shortDesc}</p>
                          <div className="mt-1.5 flex items-center justify-between text-[11px]">
                            <span className="font-extrabold text-emerald-700">
                              Starts from {formatMWK(cat.basePriceMWK)}
                            </span>
                            {isCategoryAllowed ? (
                              <span className="text-[10px] text-emerald-800 font-semibold">
                                Available
                              </span>
                            ) : (
                              <span className="text-[10px] text-amber-700 font-semibold">
                                Paused
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Main Task Description Field */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1.5">
                  2. Describe what you need done *
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (!title) setTitle(e.target.value.slice(0, 50));
                  }}
                  placeholder="Tell us what you need the runner to do (e.g. Pick up medication from City Pharmacy or Collect sealed documents from Area 10)..."
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 focus:bg-white transition-all leading-relaxed"
                />
              </div>

              {/* Context-Aware Purchase / Budget Handling */}
              {category === 'grocery_market' ? (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                  <div className="font-bold flex items-center space-x-1.5">
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Prepaid Grocery Pickup Notice</span>
                  </div>
                  <p className="text-[11px] text-amber-800 leading-relaxed">
                    Please arrange and pay for items directly with the store before requesting collection. The runner collects your prepaid order and does not carry purchase cash in this pilot.
                  </p>
                </div>
              ) : purchaseCategory ? (
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                      Item Purchase Allowance
                    </span>
                    <label className="inline-flex items-center space-x-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={noPurchaseNeeded}
                        onChange={(e) => setNoPurchaseNeeded(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                      />
                      <span>No purchase required</span>
                    </label>
                  </div>

                  {!noPurchaseNeeded && (
                    <div className="space-y-3 pt-1 animate-in fade-in">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Maximum item budget runner may spend (MWK) *
                        </label>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                            MWK
                          </span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={itemBudgetAmount}
                            onChange={(e) => {
                              const val = e.target.value.replace(/[^0-9]/g, '');
                              setItemBudgetAmount(val);
                            }}
                            placeholder="e.g. 15000"
                            className="w-full pl-14 pr-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                          />
                        </div>
                      </div>

                      {/* Quick Chips */}
                      <div className="flex flex-wrap gap-1.5">
                        {['5000', '10000', '15000', '25000', '50000'].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setItemBudgetAmount(amt)}
                            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              itemBudgetAmount === amt
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {formatMWK(parseInt(amt))}
                          </button>
                        ))}
                      </div>

                      <div>
                        <input
                          type="text"
                          value={itemBudgetNote}
                          onChange={(e) => setItemBudgetNote(e.target.value)}
                          placeholder="Optional shopping note (e.g. brand preference, acceptable substitutes)..."
                          className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-800 focus:outline-hidden focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Non-purchase category */
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                  <label className="flex items-center space-x-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={requiresRunnerToPay}
                      onChange={(e) => setRequiresRunnerToPay(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500 border-slate-300"
                    />
                    <span>Does this errand require paying counter fees or stamps?</span>
                  </label>

                  {requiresRunnerToPay && (
                    <div className="mt-3 space-y-2 pt-2 border-t border-slate-200 animate-in fade-in">
                      <div className="relative">
                        <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500">
                          MWK
                        </span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={itemBudgetAmount}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '');
                            setItemBudgetAmount(val);
                          }}
                          placeholder="e.g. 5000"
                          className="w-full pl-14 pr-3.5 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-hidden focus:border-emerald-600"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-slate-500" />
                  <span>Save draft</span>
                </button>

                <button
                  type="button"
                  onClick={handleProceedToLocations}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-xs"
                >
                  <span>Continue to Locations</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 2: WHERE SHOULD WE GO? */}
          {/* ========================================================================= */}
          {step === 2 && (
            <form onSubmit={handleProceedToReview} className="space-y-5 animate-in fade-in">
              {/* Category Breadcrumb */}
              <div className="flex items-center justify-between bg-emerald-50/80 px-3.5 py-2 rounded-xl border border-emerald-100 text-xs">
                <div className="flex items-center space-x-2">
                  <span className="text-emerald-800 font-bold">Category:</span>
                  <span className="text-slate-800 font-semibold">{selectedCategoryDef.title}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-emerald-700 font-bold hover:underline cursor-pointer"
                >
                  Change
                </button>
              </div>

              {/* Two Distinct Location Cards */}
              <div className="space-y-4">
                {/* 1. Pickup Card */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                      <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                        <MapPin className="w-3.5 h-3.5" />
                      </div>
                      <span>Pickup Location</span>
                    </div>

                    {/* City Selector (Approved TUMA Cities Only) */}
                    <div className="flex items-center space-x-1 text-[11px] text-slate-600">
                      <span>City:</span>
                      <select
                        value={city}
                        onChange={(e) => {
                          setCity(e.target.value as MalawiCity);
                          setPickupArea('');
                          setDropoffArea('');
                          setValidationError('');
                        }}
                        className="bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-xs font-bold text-slate-800 focus:outline-hidden"
                      >
                        {APPROVED_PILOT_CITIES.map((cityName) => {
                          const isCityActive = pilotSettings.activeCities.includes(cityName);
                          return (
                            <option key={cityName} value={cityName}>
                              {cityName} {isCityActive ? '(Active)' : '(Closed)'}
                            </option>
                          );
                        })}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Pickup Area / Neighbourhood *
                      </label>
                      <input
                        type="text"
                        required
                        value={pickupArea}
                        onChange={(e) => setPickupArea(e.target.value)}
                        placeholder="e.g. Area 47 Sector 3, City Centre"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Recognizable Landmark *
                      </label>
                      <input
                        type="text"
                        required
                        value={pickupLandmark}
                        onChange={(e) => setPickupLandmark(e.target.value)}
                        placeholder="e.g. Near Area 18 Puma, Opposite Gateway Mall"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  {/* Expandable Location Note */}
                  {!showPickupNote && !pickupNote ? (
                    <button
                      type="button"
                      onClick={() => setShowPickupNote(true)}
                      className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add gate, building, or specific pickup note</span>
                    </button>
                  ) : (
                    <div>
                      <input
                        type="text"
                        value={pickupNote}
                        onChange={(e) => setPickupNote(e.target.value)}
                        placeholder="e.g. Blue gate, 2nd floor office reception, stall #12..."
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>
                  )}

                  {/* Approved Area Quick Suggestions for Selected City */}
                  <div className="pt-1 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] text-slate-500 font-semibold">Approved areas in {city}:</span>
                    {(PILOT_CITY_AREAS[city] || []).map((ar) => {
                      const activeAreasForCity =
                        city !== 'Other' ? pilotSettings.activeAreasByCity?.[city] || [] : [];
                      const isAreaOpen = pilotSettings.activeCities.includes(city as any) && activeAreasForCity.includes(ar);
                      return (
                        <button
                          key={`pickup-sugg-${ar}`}
                          type="button"
                          disabled={!isAreaOpen}
                          onClick={() => {
                            setPickupArea(ar);
                            setValidationError('');
                          }}
                          title={isAreaOpen ? `Select ${ar}` : `${ar} is currently paused`}
                          className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors ${
                            isAreaOpen
                              ? pickupArea === ar
                                ? 'bg-emerald-600 text-white border-emerald-600 cursor-pointer font-semibold'
                                : 'bg-white hover:bg-emerald-50 hover:text-emerald-800 border-slate-200 text-slate-700 cursor-pointer'
                              : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                          }`}
                        >
                          {ar}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Destination Card */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                    <div className="w-6 h-6 rounded-lg bg-slate-800 text-white flex items-center justify-center">
                      <MapPin className="w-3.5 h-3.5" />
                    </div>
                    <span>Delivery Destination</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Destination Area / Neighbourhood *
                      </label>
                      <input
                        type="text"
                        required
                        value={dropoffArea}
                        onChange={(e) => setDropoffArea(e.target.value)}
                        placeholder="e.g. Area 10, Area 3, Biwi"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                        Recognizable Landmark *
                      </label>
                      <input
                        type="text"
                        required
                        value={dropoffLandmark}
                        onChange={(e) => setDropoffLandmark(e.target.value)}
                        placeholder="e.g. Next to Area 10 Total, Behind Civic Offices"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  {/* Expandable Location Note */}
                  {!showDropoffNote && !dropoffNote ? (
                    <button
                      type="button"
                      onClick={() => setShowDropoffNote(true)}
                      className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold flex items-center space-x-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add gate, building, or specific delivery note</span>
                    </button>
                  ) : (
                    <div>
                      <input
                        type="text"
                        value={dropoffNote}
                        onChange={(e) => setDropoffNote(e.target.value)}
                        placeholder="e.g. Red roof house, ask for Chimwemwe..."
                        className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-hidden focus:border-emerald-600"
                      />
                    </div>
                  )}

                  {/* Approved Area Quick Suggestions for Selected City */}
                  <div className="pt-1 flex flex-wrap gap-1.5 items-center">
                    <span className="text-[10px] text-slate-500 font-semibold">Approved areas in {city}:</span>
                    {(PILOT_CITY_AREAS[city] || []).map((ar) => {
                      const activeAreasForCity =
                        city !== 'Other' ? pilotSettings.activeAreasByCity?.[city] || [] : [];
                      const isAreaOpen = pilotSettings.activeCities.includes(city as any) && activeAreasForCity.includes(ar);
                      return (
                        <button
                          key={`dropoff-sugg-${ar}`}
                          type="button"
                          disabled={!isAreaOpen}
                          onClick={() => {
                            setDropoffArea(ar);
                            setValidationError('');
                          }}
                          title={isAreaOpen ? `Select ${ar}` : `${ar} is currently paused`}
                          className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors ${
                            isAreaOpen
                              ? dropoffArea === ar
                                ? 'bg-emerald-600 text-white border-emerald-600 cursor-pointer font-semibold'
                                : 'bg-white hover:bg-emerald-50 hover:text-emerald-800 border-slate-200 text-slate-700 cursor-pointer'
                              : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                          }`}
                        >
                          {ar}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Travel Distance Range */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
                  Estimated Trip Distance
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TRAVEL_DISTANCE_OPTIONS.map((opt) => {
                    const isSelected = travelDistance === opt.id;
                    const isNotSure = opt.id === 'not_sure';
                    return (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setTravelDistance(opt.id)}
                        className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${
                          isNotSure ? 'col-span-2 sm:col-span-4 flex items-center justify-between' : ''
                        } ${
                          isSelected
                            ? 'border-emerald-600 bg-emerald-50 text-slate-900 font-bold ring-1 ring-emerald-600'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <span className="block text-xs font-bold">
                            {isNotSure ? 'I am not sure — approximately 4 km default' : opt.label}
                          </span>
                          <span className="text-[10px] text-slate-500 block">
                            {opt.distanceDesc}
                          </span>
                        </div>
                        <span className={`text-[11px] font-bold text-emerald-700 ${isNotSure ? '' : 'mt-1 block'}`}>
                          +{formatMWK(opt.feeMWK)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Urgency & Timing */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    Urgency
                  </label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as TaskUrgency)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600"
                  >
                    <option value="standard">Standard (1-2 Hours) (+K0)</option>
                    <option value="express">Express (&lt; 45 Mins) (+K2,500)</option>
                    <option value="same_day">Urgent Same-Day (+K1,000)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
                    Timing
                  </label>
                  {!isScheduled ? (
                    <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs">
                      <span className="font-semibold text-slate-700">Today, as soon as possible</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsScheduled(true);
                          if (!preferredTime || preferredTime === 'As soon as possible') {
                            setPreferredTime('10:00');
                          }
                        }}
                        className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
                      >
                        Schedule for later
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <input
                          type="date"
                          required
                          min={new Date().toISOString().split('T')[0]}
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                        />
                        <input
                          type="text"
                          required
                          value={preferredTime}
                          onChange={(e) => setPreferredTime(e.target.value)}
                          placeholder="e.g. 10:00"
                          className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setIsScheduled(false);
                            setPreferredTime('As soon as possible');
                          }}
                          className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                          title="Reset to ASAP"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-500 block">
                        Enter a future date and time (e.g. 09:30 or 14:00) within active operating hours.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Customer Contact Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Chimwemwe Banda"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1 flex items-center space-x-1">
                    <Phone className="w-3 h-3 text-emerald-600" />
                    <span>Malawi Phone (+265) *</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="+265 999 123 456"
                    className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 font-mono"
                  />
                </div>
              </div>

              {/* Actions */}
              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-slate-500" />
                    <span>Save draft</span>
                  </button>

                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-xs"
                  >
                    <span>Continue to Review</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ========================================================================= */}
          {/* STEP 3: REVIEW & CONFIRM */}
          {/* ========================================================================= */}
          {step === 3 && (
            <div className="space-y-5 animate-in fade-in">
              {/* Context Notice */}
              {isProductionCustomer ? (
                profile?.role === 'customer' ? (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs text-emerald-900 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        Signed in as <strong>{profile?.fullName || user?.displayName || user?.email}</strong>
                      </span>
                    </div>
                    <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-200 text-emerald-800 rounded-full">
                      Live Dispatch
                    </span>
                  </div>
                ) : (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        Signed in as <strong>{profile?.role || 'non-customer'}</strong>. A Customer account is required to submit errands.
                      </span>
                    </div>
                  </div>
                )
              ) : (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center space-x-2">
                    <Info className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>Sign in or create a Customer account to submit your errand. Your details are saved automatically.</span>
                  </div>
                  {onRequestCustomerSignIn && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSaveDraft();
                        onClose();
                        onRequestCustomerSignIn('login');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                    >
                      Sign In / Register
                    </button>
                  )}
                </div>
              )}

              {/* Errand Summary Card */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3 text-xs">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-bold text-slate-900 text-sm">{selectedCategoryDef.title}</span>
                  <span className="text-[11px] font-semibold text-emerald-700">{city} Hub</span>
                </div>

                <div className="space-y-1">
                  <span className="text-slate-500 block text-[11px]">Errand details:</span>
                  <p className="font-medium text-slate-800 leading-relaxed">{description || title}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Pickup:</span>
                    <span className="font-bold text-slate-900 block">{pickupArea}</span>
                    <span className="text-slate-600 block text-[11px]">Landmark: {pickupLandmark}</span>
                    {pickupNote && <span className="text-slate-500 italic block text-[10px]">Note: {pickupNote}</span>}
                  </div>

                  <div>
                    <span className="text-slate-500 block text-[11px]">Destination:</span>
                    <span className="font-bold text-slate-900 block">{dropoffArea}</span>
                    <span className="text-slate-600 block text-[11px]">Landmark: {dropoffLandmark}</span>
                    {dropoffNote && <span className="text-slate-500 italic block text-[10px]">Note: {dropoffNote}</span>}
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">Distance:</span>
                    <span className="font-semibold text-slate-800">{currentDistanceOpt.label}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Urgency:</span>
                    <span className="font-semibold text-slate-800 capitalize">{urgency}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Contact:</span>
                    <span className="font-semibold text-slate-800">{customerPhone}</span>
                  </div>
                </div>
              </div>

              {/* Single Clear Pricing Card */}
              <div className="bg-emerald-950 text-white rounded-2xl p-4 sm:p-5 space-y-3.5 border border-emerald-900 shadow-sm">
                <div className="flex items-center justify-between border-b border-emerald-900 pb-2">
                  <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center space-x-1.5">
                    <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Fare Breakdown</span>
                  </div>
                  <span className="text-[10px] text-emerald-400 font-mono">MWK</span>
                </div>

                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-emerald-200">
                    <span>Base service fee:</span>
                    <span className="font-mono">{formatMWK(transparentFare.baseServiceFee)}</span>
                  </div>

                  <div className="flex justify-between text-emerald-200">
                    <span>Travel distance estimate ({currentDistanceOpt.label}):</span>
                    <span className="font-mono">+{formatMWK(transparentFare.travelDistanceFee)}</span>
                  </div>

                  {transparentFare.urgencyFee > 0 && (
                    <div className="flex justify-between text-emerald-200">
                      <span>Urgency priority ({urgency}):</span>
                      <span className="font-mono">+{formatMWK(transparentFare.urgencyFee)}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-white pt-2 border-t border-emerald-900 font-bold">
                    <span>Estimated TUMA service fee:</span>
                    <span className="text-base font-heading">{formatMWK(serviceFeeTotal)}</span>
                  </div>

                  {hasEffectiveItemBudget && (
                    <div className="flex justify-between items-center text-emerald-200 pt-1.5 border-t border-emerald-900/60">
                      <span>Approved item budget (store receipts):</span>
                      <span className="font-bold text-white">{formatMWK(effectiveItemBudget)}</span>
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-emerald-900 flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-white block">Total estimated spend:</span>
                      <span className="text-[10px] text-emerald-400">
                        {hasEffectiveItemBudget ? 'Service fee + Approved item budget' : 'Service fee only'}
                      </span>
                    </div>
                    <span className="text-xl font-extrabold text-emerald-300 font-heading">
                      {formatMWK(estimatedMaxTotal)}
                    </span>
                  </div>
                </div>

                {/* Expandable Explanation */}
                <div className="pt-1 border-t border-emerald-900/80">
                  <button
                    type="button"
                    onClick={() => setShowPricingExplanation(!showPricingExplanation)}
                    className="w-full py-1 flex items-center justify-between text-[11px] font-semibold text-emerald-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <span>How this estimate works</span>
                    {showPricingExplanation ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showPricingExplanation && (
                    <div className="mt-2 p-2.5 bg-emerald-900/60 rounded-xl text-[11px] text-emerald-200 space-y-1 animate-in fade-in leading-relaxed">
                      <p>
                        The service fee covers your runner’s time and travel across {city}. Item purchases are separate and reimbursed based on actual merchant receipts.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Payment Preference Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                  Payment Preference
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className={`p-3 rounded-xl border text-xs cursor-pointer flex items-center space-x-2.5 transition-all ${
                    paymentPreference === 'mobile_money'
                      ? 'border-emerald-600 bg-emerald-50/60 font-bold text-slate-900 ring-1 ring-emerald-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}>
                    <input
                      type="radio"
                      name="paymentPref"
                      value="mobile_money"
                      checked={paymentPreference === 'mobile_money'}
                      onChange={() => setPaymentPreference('mobile_money')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <span className="block font-bold">Mobile Money</span>
                      <span className="text-[10px] text-slate-500 block">Airtel Money or TNM Mpamba</span>
                    </div>
                  </label>

                  <label className={`p-3 rounded-xl border text-xs cursor-pointer flex items-center space-x-2.5 transition-all ${
                    paymentPreference === 'cash_on_completion'
                      ? 'border-emerald-600 bg-emerald-50/60 font-bold text-slate-900 ring-1 ring-emerald-600'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}>
                    <input
                      type="radio"
                      name="paymentPref"
                      value="cash_on_completion"
                      checked={paymentPreference === 'cash_on_completion'}
                      onChange={() => setPaymentPreference('cash_on_completion')}
                      className="text-emerald-600 focus:ring-emerald-500"
                    />
                    <div>
                      <span className="block font-bold">Cash on Handover</span>
                      <span className="text-[10px] text-slate-500 block">Pay upon delivery and inspection</span>
                    </div>
                  </label>
                </div>
              </div>

              {/* Pilot Disclosure Notice */}
              <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-2xl text-[11px] text-emerald-900 flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong>Operational validation pilot:</strong> No TUMA service fee is collected during this test. No payment is charged today.
                </p>
              </div>

              {requiresEmailVerification && (
                <EmailVerificationRequiredCard
                  compact
                  title="Verify your email to submit your errand"
                  description="Your errand details are saved. Verify your email address before submitting to live dispatch or paying via PayChangu."
                />
              )}

              {/* Actions */}
              <div className="pt-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Locations</span>
                </button>

                <div className="flex items-center space-x-2">
                  <button
                    type="button"
                    onClick={handleSaveDraft}
                    className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-slate-500" />
                    <span>Save draft</span>
                  </button>

                  <button
                    type="button"
                    disabled={isSubmitting || requiresEmailVerification}
                    onClick={handleSubmitErrand}
                    id="submit-errand-btn"
                    className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 shadow-xs cursor-pointer ${
                      isSubmitting || requiresEmailVerification
                        ? 'bg-slate-400 text-white cursor-not-allowed'
                        : isOnline
                        ? 'bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white'
                        : 'bg-amber-600 hover:bg-amber-700 text-white'
                    }`}
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <span>Confirm & Request Runner</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================================= */}
          {/* STEP 4: SUCCESS CONFIRMATION & 4-DIGIT PIN DISPLAY */}
          {/* ========================================================================= */}
          {step === 4 && (createdCanonicalTask || createdTask) && (
            <div className="text-center py-4 space-y-4 animate-in fade-in">
              <div className="w-14 h-14 bg-emerald-100 text-emerald-700 rounded-full flex items-center justify-center mx-auto shadow-xs">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h4 className="text-lg sm:text-xl font-bold text-slate-900 font-heading">
                  {isProductionTask ? 'Your errand has been created in Firestore!' : 'Your errand has been submitted!'}
                </h4>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  {isProductionTask
                    ? `Errand ${createdCanonicalTask?.referenceCode} is now in the live ${city} dispatch queue.`
                    : `Your errand request was logged in the TUMA ${city} network.`}
                </p>
              </div>

              {/* Reference & Security PIN Box */}
              <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 max-w-sm mx-auto space-y-2.5 text-center border border-slate-800 shadow-md">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 flex items-center justify-center space-x-1">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Task Reference & Handover PIN</span>
                </div>
                <div className="text-2xl font-extrabold font-mono tracking-widest text-emerald-300">
                  {createdCanonicalTask?.referenceCode || ''}
                </div>

                <div className="text-xs text-slate-300 pt-2 border-t border-slate-800 flex items-center justify-center space-x-2">
                  <span>Handover Security PIN:</span>
                  {createdDisplayPin ? (
                    <strong className="font-mono text-emerald-400 text-sm">{createdDisplayPin}</strong>
                  ) : (
                    <span className="text-amber-300 text-[11px] font-medium">
                      Check &ldquo;Track this task&rdquo; for your 4-digit handover PIN
                    </span>
                  )}
                </div>

                {createdDisplayPin && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleCopyCodeAndPin}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-all cursor-pointer"
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          <span className="text-emerald-400 font-bold">Copied Reference & PIN!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                          <span>Copy Reference & PIN</span>
                        </>
                      )}
                    </button>
                  </div>
                )}

                <p className="text-[10px] text-slate-400 leading-normal">
                  Never share your 4-digit PIN until your runner delivers your errand in person.
                </p>
              </div>

              {/* Plan Summary */}
              <div className="bg-slate-50 rounded-2xl p-3.5 text-left max-w-sm mx-auto border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Category:</span>
                  <span className="font-bold text-slate-900">{selectedCategoryDef.title}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estimated service fee:</span>
                  <span className="font-bold text-slate-900">
                    {formatMWK(createdCanonicalTask?.estimatedFareMWK ?? serviceFeeTotal)}
                  </span>
                </div>
                {hasEffectiveItemBudget && (
                  <div className="flex justify-between text-slate-600">
                    <span>Approved item budget:</span>
                    <span className="font-bold text-slate-900">{formatMWK(effectiveItemBudget)}</span>
                  </div>
                )}
                <div className="flex justify-between text-slate-600 pt-1 border-t border-slate-200">
                  <span>Payment preference:</span>
                  <span className="font-bold text-slate-900">{getPaymentPreferenceLabel(paymentPreference)}</span>
                </div>
              </div>

              {isProductionTask && createdCanonicalTask && (
                <div className="max-w-md mx-auto rounded-2xl border border-sky-200 bg-sky-50 p-4 text-left space-y-3">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="font-bold text-slate-700">Payment status</span>
                    <span className="rounded-full bg-white px-2.5 py-1 font-bold capitalize text-slate-800">
                      {(createdCanonicalTask.paymentStatus || 'pending').replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    PayChangu collects the service fee only ({formatMWK(createdCanonicalTask.estimatedFareMWK)}). Any item budget remains separate. Payment is confirmed only by TUMA's server.
                  </p>
                  {paymentPreference === 'cash_on_completion' ? (
                    <p className="text-[11px] font-medium text-slate-600">
                      Cash on completion is selected, so PayChangu checkout is not started for this task.
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartPayChanguCheckout}
                      disabled={isOpeningCheckout || isCheckoutOpen || createdCanonicalTask.paymentStatus === 'verified'}
                      className="w-full rounded-xl bg-sky-700 px-4 py-3 text-xs font-bold text-white transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:bg-slate-400 flex items-center justify-center gap-2"
                    >
                      {isOpeningCheckout ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          <span>Opening secure checkout...</span>
                        </>
                      ) : isCheckoutOpen ? (
                        <span>Secure checkout already open</span>
                      ) : (
                        <>
                          <Wallet className="w-4 h-4" />
                          <span>Pay service fee with PayChangu</span>
                        </>
                      )}
                    </button>
                  )}
                  <p role="status" aria-live="polite" className="text-[11px] leading-relaxed text-slate-600">
                    {paymentNotice || 'Awaiting server confirmation. A successful popup message alone does not confirm payment.'}
                  </p>
                </div>
              )}

              {/* Action Buttons */}
              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  id="track-this-task-btn"
                  onClick={handleTrackCurrentTask}
                  className="w-full sm:w-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Track this task</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="w-full sm:w-auto px-6 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Back to Home
                </button>
              </div>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
