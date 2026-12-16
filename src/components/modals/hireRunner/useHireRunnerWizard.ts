import { useEffect, useState } from 'react';
import { SERVICE_CATEGORIES } from '../../../data/tumaData';
import {
  APPROVED_PILOT_CITIES,
  PilotRegistry,
  isValidMalawiPhone,
  type PilotConfigStatusMeta,
  type PilotEvaluationResult,
} from '../../../data/demoPilotRegistry';
import { PilotConfigService } from '../../../services/pilotConfig.service';
import { TumaDraftStorage, type CustomerSubmissionIntent } from '../../../data/tumaDraftStorage';
import { useConnectionStatus } from '../../common/ConnectionStatusBanner';
import { useAuth } from '../../../context/AuthContext';
import {
  createTaskIdempotencyKey,
  TaskFirestoreService,
  TaskRepositoryError,
} from '../../../services/taskFirestore.service';
import { PaymentService } from '../../../services/payment.service';
import { PricingEngine } from '../../../services/pricing.service';
import { TaskService } from '../../../services/task.service';
import { formatMWK, getTravelDistanceOption } from '../../../lib/utils';
import type {
  CustomerPaymentPreference,
  CustomerRequestDraft,
  CustomerTrackingTask,
  MalawiCity,
  PilotLaunchSettings,
  Task,
  TaskCategory,
  TaskUrgency,
  TravelDistanceRange,
} from '../../../types';
import type { TaskCreationInput, TumaTask } from '../../../types/task';

export interface UseHireRunnerWizardOptions {
  isOpen: boolean;
  onClose: () => void;
  initialCategory: TaskCategory;
  onTaskCreated?: (task: Task) => void;
  onOpenTracking?: (reference: string, pin: string) => void;
  onRequestCustomerSignIn?: (mode?: 'login' | 'register') => void;
}

// Categories that typically involve purchasing goods from shops/pharmacies
const isPurchaseCategory = (cat: TaskCategory): boolean => {
  return ['pharmacy_medical', 'hardware_supplies', 'personal_errand', 'custom_task', 'custom_errand'].includes(cat);
};

/**
 * Central wizard state + behaviour for the customer errand request flow.
 * Owns: draft hydration/saving, central pilot availability validation,
 * Firestore task submission, and the PayChangu checkout lifecycle.
 */
export function useHireRunnerWizard({
  isOpen,
  onClose,
  initialCategory,
  onTaskCreated,
  onOpenTracking,
  onRequestCustomerSignIn,
}: UseHireRunnerWizardOptions) {
  const [pilotSettings, setPilotSettings] = useState<PilotLaunchSettings>(() => PilotRegistry.getSettings());
  const [pilotStatusMeta, setPilotStatusMeta] = useState<PilotConfigStatusMeta>(() => PilotRegistry.getStatusMeta());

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
  /**
   * Set when the server rejects a booking with PRICE_CHANGED. Holds the two
   * figures so the review screen can show the customer exactly what changed
   * before they re-submit. Cleared as soon as they confirm or edit.
   */
  const [priceChangeNotice, setPriceChangeNotice] = useState<{
    message: string;
    authoritativeFareMWK?: number;
    quotedFareMWK?: number;
  } | null>(null);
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
  const [unresolvedSubmission, setUnresolvedSubmission] = useState<CustomerSubmissionIntent | null>(() =>
    isProductionCustomer && user?.uid ? TumaDraftStorage.getCustomerSubmissionIntent(user.uid) : null
  );

  useEffect(() => {
    if (!isProductionCustomer || !user?.uid) {
      setUnresolvedSubmission(null);
      return;
    }
    const syncIntent = () => {
      const intent = TumaDraftStorage.getCustomerSubmissionIntent(user.uid);
      setUnresolvedSubmission(intent);
      if (isOpen && intent) {
        setStep(3);
      }
    };
    syncIntent();
    window.addEventListener('tuma_submission_intent_updated', syncIntent);
    return () => window.removeEventListener('tuma_submission_intent_updated', syncIntent);
  }, [isOpen, isProductionCustomer, user?.uid]);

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
  }, [isProductionCustomer, profile]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restore saved customer draft when returning to HireRunnerModal after authentication
  useEffect(() => {
    if (!isOpen) return;
    const draft = TumaDraftStorage.getCustomerDraft();
    setSavedDraft(draft);
    if (!draft) return;

    const isFormBlank = !description.trim() && !pickupArea.trim() && !dropoffArea.trim();
    if (!isFormBlank) return;

    applyDraft(draft);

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
  }, [isOpen, isProductionCustomer]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // The base service fee is priced at the platform minimum by the server and
  // is NOT category-dependent. selectedCategoryDef.basePriceMWK is display
  // copy only and is deliberately not passed here — passing it made the quote
  // diverge from the server's charge on every booking.
  const fareInput = {
    category,
    city,
    travelDistance,
    urgency,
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

  // Central pilot availability banner shown while ordering is unavailable (Step 1)
  const unavailableBannerMessage =
    PilotRegistry.evaluateRequest({ city, category }).errorMessage ||
    pilotStatusMeta.errorMessage ||
    'TUMA ordering is currently paused by Operations. Please check back soon.';

  // Central pilot availability evaluation for the current form values
  const evaluatePilotRequest = (): PilotEvaluationResult =>
    PilotRegistry.evaluateRequest({
      city,
      category,
      categoryTitle: selectedCategoryDef.title,
      pickupArea,
      dropoffArea,
      isScheduled,
      preferredDate: isScheduled ? preferredDate : undefined,
      preferredTime: isScheduled ? preferredTime : 'As soon as possible',
    });

  // Applies a saved draft onto the wizard form fields (shared by auto-restore & manual load)
  const applyDraft = (draft: CustomerRequestDraft) => {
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
  };

  // Draft helper methods
  const handleSaveDraft = () => {
    if (isProductionCustomer && user?.uid && TumaDraftStorage.getCustomerSubmissionIntent(user.uid)) {
      setValidationError(
        'Your previous request may already have been received. Retry the original submission before making changes or starting another request. This helps prevent duplicate errands.'
      );
      return;
    }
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
    if (isProductionCustomer && user?.uid && TumaDraftStorage.getCustomerSubmissionIntent(user.uid)) {
      setValidationError(
        'Your previous request may already have been received. Retry the original submission before making changes or starting another request. This helps prevent duplicate errands.'
      );
      return;
    }
    if (!savedDraft) return;
    applyDraft(savedDraft);
    setStep(1);
    setDraftMessage('Draft loaded into form.');
    setTimeout(() => setDraftMessage(null), 3000);
  };

  const handleDiscardDraft = () => {
    if (isProductionCustomer && user?.uid && TumaDraftStorage.getCustomerSubmissionIntent(user.uid)) {
      setValidationError(
        'Your previous request may already have been received. Retry the original submission before making changes or starting another request. This helps prevent duplicate errands.'
      );
      return;
    }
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
    const evalResult = evaluatePilotRequest();

    if (!evalResult.allowed) {
      setValidationError(evalResult.errorMessage || 'This errand request cannot be accepted under current TUMA service settings.');
      return;
    }

    setValidationError('');
    setStep(3);
  };

  const executeSubmissionWithIntent = async (
    customerUid: string,
    creationInput: TaskCreationInput,
    idempotencyKey: string,
    submissionSnapshot: string
  ) => {
    setIsSubmitting(true);
    setValidationError('');
    setPriceChangeNotice(null);

    try {
      const canonicalTask = await TaskFirestoreService.createTask(creationInput, {
        idempotencyKey,
        timeoutMs: 30_000,
      });
      const resolvedPin = await TaskFirestoreService.getCustomerHandoverSecret(canonicalTask.id);

      TumaDraftStorage.clearCustomerSubmissionIntent(customerUid);
      TumaDraftStorage.clearCustomerDraft();
      setUnresolvedSubmission(null);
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
          estimatedDistanceKm:
            creationInput.travelDistanceRange === 'same_area'
              ? 2
              : creationInput.travelDistanceRange === 'short_trip'
                ? 4
                : creationInput.travelDistanceRange === 'medium_trip'
                  ? 8
                  : creationInput.travelDistanceRange === 'longer_trip'
                    ? 15
                    : 4.5,
        });
        legacyTask.id = canonicalTask.id;
        legacyTask.securityPin = resolvedPin || '';
        onTaskCreated(legacyTask);
      }

      setStep(4);
    } catch (err) {
      console.error('[HireRunnerModal] Task creation failed:', err);

      // The server refused the booking because its authoritative fare differs
      // from the figure this customer was shown. Nothing was committed, so we
      // clear the pending intent and surface a re-confirm prompt. We must NOT
      // silently retry with the new price — the customer has to see it.
      if (err instanceof TaskRepositoryError && err.code === 'PRICE_CHANGED') {
        TumaDraftStorage.clearCustomerSubmissionIntent(customerUid);
        setUnresolvedSubmission(null);
        setPriceChangeNotice({
          message: err.message,
          authoritativeFareMWK: (err.originalError as any)?.authoritativeFareMWK,
          quotedFareMWK: (err.originalError as any)?.quotedFareMWK,
        });
        setStep(3);
        return;
      }

      const isDefinitivePreCommitRejection =
        err instanceof TaskRepositoryError &&
        (err.code === 'INVALID_ARGUMENT' ||
          err.code === 'UNAUTHENTICATED' ||
          err.code === 'PERMISSION_DENIED');

      if (isDefinitivePreCommitRejection) {
        TumaDraftStorage.clearCustomerSubmissionIntent(customerUid);
        setUnresolvedSubmission(null);
        setValidationError(err.message);
      } else {
        const savedIntent = TumaDraftStorage.saveCustomerSubmissionIntent({
          customerUid,
          idempotencyKey,
          snapshot: submissionSnapshot,
          creationInput,
          status: 'uncertain',
        });
        setUnresolvedSubmission(savedIntent);
        setValidationError(
          'Your previous request may already have been received. Retry the original submission before making changes or starting another request. This helps prevent duplicate errands.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryUnresolvedSubmission = async () => {
    if (!isOnline) {
      setValidationError(
        'You are offline. Your previous request is still saved on this device. Retry the original submission when reconnected.'
      );
      return;
    }
    if (!isProductionCustomer || !user?.uid) {
      setValidationError('Please sign in with your verified Customer account to retry your submission.');
      return;
    }
    if (isSubmitting) return;

    const activeIntent = TumaDraftStorage.getCustomerSubmissionIntent(user.uid);
    if (!activeIntent) return;

    let originalInput: TaskCreationInput;
    try {
      originalInput = activeIntent.creationInput ?? (JSON.parse(activeIntent.snapshot) as TaskCreationInput);
    } catch {
      setValidationError(
        'The saved submission snapshot could not be read safely. Please contact TUMA support before creating a new errand.'
      );
      return;
    }

    await executeSubmissionWithIntent(
      user.uid,
      originalInput,
      activeIntent.idempotencyKey,
      activeIntent.snapshot
    );
  };

  // Final Errand Submission
  const handleSubmitErrand = async () => {
    if (!isOnline) {
      handleSaveDraft();
      setValidationError('You are offline. Your errand request has been saved as a draft on this device — not submitted. You can review and submit when reconnected.');
      return;
    }

    if (isProductionCustomer && user?.uid) {
      const existingIntent = TumaDraftStorage.getCustomerSubmissionIntent(user.uid);
      if (existingIntent) {
        await handleRetryUnresolvedSubmission();
        return;
      }
    }

    const effectivePhone = customerPhone.trim() || profile?.phoneNumber || '';
    if (!isValidMalawiPhone(effectivePhone)) {
      setValidationError('Please enter a valid Malawi phone number (e.g. +265 999 123 456 or 0999 123 456).');
      setStep(2);
      return;
    }

    const evalResult = evaluatePilotRequest();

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
        // The exact figure shown on the review screen. Sent so the server can
        // refuse the booking rather than charge a different amount.
        estimatedFareMWK: serviceFeeTotal,
        fareBreakdown: transparentFare,
        paymentPreference,
        hasItemBudget: hasEffectiveItemBudget,
        itemBudgetMWK: hasEffectiveItemBudget ? effectiveItemBudget : undefined,
        itemBudgetNote: hasEffectiveItemBudget && itemBudgetNote.trim() ? itemBudgetNote.trim() : undefined,
      };

      const submissionSnapshot = JSON.stringify(creationInput);
      const idempotencyKey = createTaskIdempotencyKey();

      const pendingIntent = TumaDraftStorage.saveCustomerSubmissionIntent({
        customerUid: user.uid,
        idempotencyKey,
        snapshot: submissionSnapshot,
        creationInput,
        status: 'pending',
      });
      setUnresolvedSubmission(pendingIntent);

      await executeSubmissionWithIntent(
        user.uid,
        creationInput,
        idempotencyKey,
        submissionSnapshot
      );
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

  // PayChangu checkout lifecycle (Step 4)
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

  return {
    // wizard navigation
    step,
    setStep,
    // auth & connection context
    user,
    profile,
    isAuthenticated,
    isPrototypeSession,
    emailVerified,
    isOnline,
    isCustomerRole,
    requiresEmailVerification,
    isProductionCustomer,
    // pilot availability
    pilotSettings,
    pilotStatusMeta,
    unavailableBannerMessage,
    // form fields
    category,
    setCategory,
    city,
    setCity,
    title,
    setTitle,
    description,
    setDescription,
    itemBudgetAmount,
    setItemBudgetAmount,
    itemBudgetNote,
    setItemBudgetNote,
    noPurchaseNeeded,
    setNoPurchaseNeeded,
    requiresRunnerToPay,
    setRequiresRunnerToPay,
    pickupArea,
    setPickupArea,
    pickupLandmark,
    setPickupLandmark,
    pickupNote,
    setPickupNote,
    showPickupNote,
    setShowPickupNote,
    dropoffArea,
    setDropoffArea,
    dropoffLandmark,
    setDropoffLandmark,
    dropoffNote,
    setDropoffNote,
    showDropoffNote,
    setShowDropoffNote,
    travelDistance,
    setTravelDistance,
    urgency,
    setUrgency,
    isScheduled,
    setIsScheduled,
    preferredDate,
    setPreferredDate,
    preferredTime,
    setPreferredTime,
    additionalInstructions,
    setAdditionalInstructions,
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    paymentPreference,
    setPaymentPreference,
    showPricingExplanation,
    setShowPricingExplanation,
    // derived values
    selectedCategoryDef,
    purchaseCategory,
    transparentFare,
    serviceFeeTotal,
    currentDistanceOpt,
    parsedBudgetAmount,
    hasEffectiveItemBudget,
    effectiveItemBudget,
    estimatedMaxTotal,
    // submission & confirmation state
    isSubmitting,
    createdTask,
    createdTrackingTask,
    createdCanonicalTask,
    createdDisplayPin,
    isProductionTask,
    validationError,
    setValidationError,
    priceChangeNotice,
    setPriceChangeNotice,
    isOpeningCheckout,
    isCheckoutOpen,
    paymentNotice,
    copiedCode,
    // draft storage & unresolved submission protection
    savedDraft,
    draftMessage,
    setDraftMessage,
    unresolvedSubmission,
    isSubmissionLocked: Boolean(unresolvedSubmission),
    handleSaveDraft,
    handleLoadDraft,
    handleDiscardDraft,
    // navigation & submission handlers
    handleProceedToLocations,
    handleProceedToReview,
    handleSubmitErrand,
    handleRetryUnresolvedSubmission,
    handleTrackCurrentTask,
    handleStartPayChanguCheckout,
    handleCopyCodeAndPin,
    handleResetAndClose,
  };
}

export type HireRunnerWizard = ReturnType<typeof useHireRunnerWizard>;
