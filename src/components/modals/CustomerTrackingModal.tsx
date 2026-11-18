import React, { useState, useEffect } from 'react';
import { 
  X, 
  Search, 
  MapPin, 
  Clock, 
  KeyRound, 
  ShieldCheck, 
  UserCheck,
  CheckCircle2, 
  Sparkles, 
  ArrowLeft, 
  PlusCircle, 
  Star, 
  Bike, 
  Car, 
  Footprints, 
  AlertCircle, 
  AlertTriangle,
  HelpCircle,
  Copy, 
  Check, 
  ChevronRight,
  Info,
  Layers,
  ArrowRight,
  RotateCcw,
  Ban,
  Wallet,
  Banknote,
  Receipt,
  Bell,
  Eye,
  EyeOff,
  ShieldAlert,
  FileCheck
} from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import { CustomerTrackingTask, CustomerTrackingStage, OpsSupportItem, DemoUpdate, PublicRunnerProfile } from '../../types';
import { TrackingRegistry } from '../../data/demoTrackingTasks';
import { SupportRegistry } from '../../data/demoSupportRegistry';
import { UpdatesRegistry } from '../../data/demoUpdatesRegistry';
import { UpdatesCentreView } from '../updates/UpdatesCentreView';
import { TaskStatusSummaryCard } from '../tracking/TaskStatusSummaryCard';
import { LiveRouteTrackerView } from '../tracking/LiveRouteTrackerView';
import { CustomerClarificationCard } from '../customer/CustomerClarificationCard';
import { ConnectionStatusBanner } from '../common/ConnectionStatusBanner';
import { useAuth } from '../../context/AuthContext';
import { TaskFirestoreService, computePinHash } from '../../services/taskFirestore.service';
import { toCustomerTrackingTask } from '../../services/taskAdapters';
import { RunnerProfileService } from '../../services/runnerProfile.service';
import { RunnerProfileCard } from '../customer/RunnerProfileCard';

interface CustomerTrackingModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialReference?: string;
  initialPin?: string;
  onOpenHireModal: () => void;
}

type CustomerHelpOption = 
  | 'delayed'
  | 'change_details'
  | 'cancel_task'
  | 'something_else';

type CancellationReason = 
  | 'No longer needed'
  | 'Runner is taking too long'
  | 'I entered incorrect details'
  | 'Other';

export function CustomerTrackingModal({
  isOpen,
  onClose,
  initialReference = '',
  initialPin = '',
  onOpenHireModal,
}: CustomerTrackingModalProps) {
  const { user, isAuthenticated, isPrototypeSession } = useAuth();
  const isProductionCustomer = Boolean(isAuthenticated && !isPrototypeSession && user?.uid);

  const [activeCustomerTab, setActiveCustomerTab] = useState<'tracking' | 'updates'>('tracking');
  const [referenceInput, setReferenceInput] = useState(initialReference);
  const [pinInput, setPinInput] = useState(initialPin);
  const [currentTask, setCurrentTask] = useState<CustomerTrackingTask | null>(null);
  const [assignedRunnerProfile, setAssignedRunnerProfile] = useState<PublicRunnerProfile | null>(null);
  const [assignedRunnerProfileError, setAssignedRunnerProfileError] = useState(false);
  const [isLoadingAssignedRunnerProfile, setIsLoadingAssignedRunnerProfile] = useState(false);
  const [assignedRunnerProfileRetry, setAssignedRunnerProfileRetry] = useState(0);
  const [searchError, setSearchError] = useState('');
  const [selectedRating, setSelectedRating] = useState<number>(5);
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [recentTasks, setRecentTasks] = useState<CustomerTrackingTask[]>([]);
  const [customerUpdates, setCustomerUpdates] = useState<DemoUpdate[]>(() =>
    UpdatesRegistry.getUpdatesByRole('customer')
  );

  // Step 6F: Help & Cancellation State
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [selectedHelpOption, setSelectedHelpOption] = useState<CustomerHelpOption | null>(null);
  const [cancellationReason, setCancellationReason] = useState<CancellationReason>('No longer needed');
  const [helpDetailsText, setHelpDetailsText] = useState('');
  const [showCancelConfirmModal, setShowCancelConfirmModal] = useState(false);
  const [supportSuccessMessage, setSupportSuccessMessage] = useState<string | null>(null);

  // Step 11B: Handover State
  const [showPin, setShowPin] = useState(false);
  const [confirmReceivedItems, setConfirmReceivedItems] = useState(false);
  const [confirmReviewedBudget, setConfirmReviewedBudget] = useState(false);

  // Step 12A: Item Spend Reconciliation & Dispute State
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [disputeReason, setDisputeReason] = useState('Receipt amount does not match recorded spend');
  const [disputeNotes, setDisputeNotes] = useState('');
  const [disputeSuccessMsg, setDisputeSuccessMsg] = useState<string | null>(null);

  // Keep PIN hidden by default if customer leaves or returns to the view
  useEffect(() => {
    setShowPin(false);
  }, [isOpen, currentTask?.id, activeCustomerTab]);

  useEffect(() => {
    let cancelled = false;
    setAssignedRunnerProfile(null);
    setAssignedRunnerProfileError(false);

    if (!isOpen || !isProductionCustomer || !currentTask?.assignedRunnerId) {
      setIsLoadingAssignedRunnerProfile(false);
      return () => {
        cancelled = true;
      };
    }

    setIsLoadingAssignedRunnerProfile(true);
    RunnerProfileService.getAssignedProfile(currentTask.id)
      .then((profile) => {
        if (!cancelled) setAssignedRunnerProfile(profile);
      })
      .catch((error: unknown) => {
        console.error('[CustomerTrackingModal] Could not load assigned runner profile:', error);
        if (!cancelled) setAssignedRunnerProfileError(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingAssignedRunnerProfile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isOpen,
    isProductionCustomer,
    currentTask?.id,
    currentTask?.assignedRunnerId,
    assignedRunnerProfileRetry,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    setCustomerUpdates(UpdatesRegistry.getUpdatesByRole('customer'));

    if (isProductionCustomer && user?.uid) {
      const unsubscribe = TaskFirestoreService.subscribeToCustomerTasks(
        user.uid,
        async (firestoreTasks) => {
          const mapped = firestoreTasks.map((t) => toCustomerTrackingTask(t));
          setRecentTasks(mapped);

          if (initialReference) {
            const cleanRef = initialReference.trim();
            const match = mapped.find(
              (t) =>
                t.id.toLowerCase() === cleanRef.toLowerCase() ||
                t.referenceCode?.toLowerCase() === cleanRef.toLowerCase() ||
                t.referenceCode?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() ===
                  cleanRef.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
            );

            if (match) {
              setReferenceInput(match.referenceCode || match.id);
              let pinToUse = initialPin || match.pin;

              if (!pinToUse || pinToUse === '••••') {
                const secret = await TaskFirestoreService.getCustomerHandoverSecret(match.id);
                if (secret) {
                  pinToUse = secret;
                  setPinInput(secret);
                }
              } else {
                setPinInput(pinToUse);
              }

              setCurrentTask({ ...match, pin: pinToUse || '••••' });
              setSearchError('');
              setFeedbackSubmitted(match.feedbackSubmitted || false);
              if (match.rating) setSelectedRating(match.rating);
              if (match.feedbackText) setFeedbackNote(match.feedbackText);
              if (match.customerHandoverConfirmed) {
                setConfirmReceivedItems(true);
                setConfirmReviewedBudget(true);
              }
            }
          }
        },
        (err) => {
          console.error('[CustomerTrackingModal] Tasks listener error:', err);
        }
      );

      return () => {
        unsubscribe();
      };
    } else {
      const allTasks = TrackingRegistry.getAllTasks();
      setRecentTasks(allTasks);

      if (initialReference && initialPin) {
        setReferenceInput(initialReference);
        setPinInput(initialPin);
        const match = TrackingRegistry.findTask(initialReference, initialPin);
        if (match) {
          setCurrentTask(match);
          setSearchError('');
          setFeedbackSubmitted(match.feedbackSubmitted || false);
          if (match.rating) setSelectedRating(match.rating);
          if (match.feedbackText) setFeedbackNote(match.feedbackText);
          if (match.customerHandoverConfirmed) {
            setConfirmReceivedItems(true);
            setConfirmReviewedBudget(true);
          }
        }
      } else if (initialReference) {
        setReferenceInput(initialReference);
      }
    }
  }, [isOpen, initialReference, initialPin, isProductionCustomer, user?.uid]);

  // Real-time single-task subscription for open production task
  useEffect(() => {
    if (!isOpen || !currentTask || !isProductionCustomer) return;
    if (currentTask.id.startsWith('TUMA-DEMO')) return;

    const unsubscribe = TaskFirestoreService.subscribeToTask(
      currentTask.id,
      (liveTask) => {
        if (liveTask) {
          setCurrentTask((prev) => toCustomerTrackingTask(liveTask, { pin: prev?.pin || '••••' }));
          if (liveTask.customerReviewedSpend && liveTask.customerReviewedChange) {
            setConfirmReviewedBudget(true);
          }
          if (liveTask.handoverCustomerConfirmed) {
            setConfirmReceivedItems(true);
          }
          if (liveTask.feedbackSubmitted) {
            setFeedbackSubmitted(true);
          }
        }
      },
      (err) => {
        console.warn('[CustomerTrackingModal] Real-time task subscription error:', err);
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isOpen, currentTask?.id, isProductionCustomer]);

  // Listen to cross-session task updates for prototype demo tasks
  useEffect(() => {
    if (isProductionCustomer) return;
    const handleTasksUpdated = () => {
      const allTasks = TrackingRegistry.getAllTasks();
      setRecentTasks(allTasks);
      if (currentTask) {
        const updated = allTasks.find((t) => t.id === currentTask.id);
        if (updated) {
          setCurrentTask(updated);
          if (updated.customerHandoverConfirmed) {
            setConfirmReceivedItems(true);
            setConfirmReviewedBudget(true);
          }
        }
      }
    };
    window.addEventListener('tuma_tracking_tasks_updated', handleTasksUpdated);
    return () => window.removeEventListener('tuma_tracking_tasks_updated', handleTasksUpdated);
  }, [currentTask, isProductionCustomer]);

  // Subscribe to in-app updates
  useEffect(() => {
    const unsubscribe = UpdatesRegistry.subscribe((all) => {
      setCustomerUpdates(all.filter((u) => u.role === 'customer'));
    });
    return unsubscribe;
  }, []);

  if (!isOpen) return null;

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchError('');

    if (!referenceInput.trim()) {
      setSearchError('Please enter your TUMA task reference.');
      return;
    }

    const cleanRef = referenceInput.trim();
    const cleanPin = pinInput.trim();

    // 1. If customer is authenticated with Firestore, search customer tasks first
    if (isProductionCustomer && user?.uid) {
      let matched = recentTasks.find(
        (t) =>
          t.id.toLowerCase() === cleanRef.toLowerCase() ||
          t.referenceCode?.toLowerCase() === cleanRef.toLowerCase() ||
          t.referenceCode?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() ===
            cleanRef.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
      );

      if (!matched) {
        try {
          const direct = await TaskFirestoreService.getCustomerTaskByReferenceOrId(user.uid, cleanRef);
          if (direct) {
            matched = toCustomerTrackingTask(direct);
          }
        } catch (err) {
          console.error('[CustomerTrackingModal] Error querying task:', err);
        }
      }

      if (matched) {
        // If PIN entered, verify against hash
        if (cleanPin) {
          const enteredHash = await computePinHash(cleanPin);
          if (matched.securityPinHash && matched.securityPinHash !== enteredHash) {
            setSearchError('The 4-digit handover PIN entered is incorrect. Please check and try again.');
            return;
          }
        }

        let secretPin = cleanPin;
        if (!secretPin || secretPin.length !== 4) {
          const fetchedSecret = await TaskFirestoreService.getCustomerHandoverSecret(matched.id);
          if (fetchedSecret) {
            secretPin = fetchedSecret;
            setPinInput(secretPin);
          }
        }

        setCurrentTask({ ...matched, pin: secretPin || matched.pin || '••••' });
        setSearchError('');
        setFeedbackSubmitted(matched.feedbackSubmitted || false);
        if (matched.rating) setSelectedRating(matched.rating);
        if (matched.feedbackText) setFeedbackNote(matched.feedbackText);
        if (matched.customerHandoverConfirmed) {
          setConfirmReceivedItems(true);
          setConfirmReviewedBudget(true);
        }
        return;
      }
    }

    // 2. Fallback to demo tracking registry
    if (!cleanPin) {
      setSearchError('Please enter both your TUMA task reference and 4-digit handover PIN.');
      return;
    }

    const found = TrackingRegistry.findTask(cleanRef, cleanPin);
    if (found) {
      setCurrentTask(found);
      setSearchError('');
      setFeedbackSubmitted(found.feedbackSubmitted || false);
      if (found.rating) setSelectedRating(found.rating);
      if (found.feedbackText) setFeedbackNote(found.feedbackText);
      if (found.customerHandoverConfirmed) {
        setConfirmReceivedItems(true);
        setConfirmReviewedBudget(true);
      }
    } else {
      setCurrentTask(null);
      setSearchError(
        'We could not find an errand matching those details. Please check the reference and PIN, then try again.'
      );
    }
  };

  const handleQuickLoad = async (task: CustomerTrackingTask) => {
    setReferenceInput(task.referenceCode || task.id);
    setSearchError('');
    setFeedbackSubmitted(task.feedbackSubmitted || false);
    if (task.rating) setSelectedRating(task.rating);
    if (task.feedbackText) setFeedbackNote(task.feedbackText);
    setSupportSuccessMessage(null);
    if (task.customerHandoverConfirmed) {
      setConfirmReceivedItems(true);
      setConfirmReviewedBudget(true);
    }

    if (isProductionCustomer && (!task.pin || task.pin === '••••')) {
      setCurrentTask(task);
      const secret = await TaskFirestoreService.getCustomerHandoverSecret(task.id);
      if (secret) {
        setPinInput(secret);
        setCurrentTask((prev) => (prev && prev.id === task.id ? { ...prev, pin: secret } : prev));
      }
    } else {
      setPinInput(task.pin || '');
      setCurrentTask(task);
    }
  };

  const handleCopyReference = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentTask) return;

    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      try {
        await TaskFirestoreService.updateTask(currentTask.id, {
          rating: selectedRating,
          feedbackText: feedbackNote,
          feedbackSubmitted: true,
        });
        setCurrentTask((prev) =>
          prev
            ? {
                ...prev,
                rating: selectedRating,
                feedbackText: feedbackNote,
                feedbackSubmitted: true,
              }
            : null
        );
        setFeedbackSubmitted(true);
      } catch (err) {
        console.error('[CustomerTrackingModal] Error submitting feedback:', err);
      }
    } else {
      const updated = TrackingRegistry.updateFeedback(currentTask.id, selectedRating, feedbackNote);
      if (updated) {
        setCurrentTask(updated);
        setFeedbackSubmitted(true);
      }
    }
  };

  const handleSimulateAdvance = () => {
    if (!currentTask) return;
    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      return; // Real Firestore tasks update via live runner / Firestore listeners
    }
    const updated = TrackingRegistry.simulateAdvanceStage(currentTask.id);
    if (updated) {
      setCurrentTask(updated);

      if (updated.status === 'runner_assigned') {
        UpdatesRegistry.notifyCustomer({
          title: 'A TUMA runner has been assigned',
          message: `A verified runner has been assigned to your errand (${updated.id}).`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
      } else if (updated.status === 'heading_to_pickup') {
        UpdatesRegistry.notifyCustomer({
          title: 'Your runner is heading to the pickup location',
          message: `Your runner is heading to ${updated.pickupArea} for your errand.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
      } else if (updated.status === 'in_progress') {
        UpdatesRegistry.notifyCustomer({
          title: 'Your task is now in progress',
          message: `Your errand at ${updated.pickupArea} is actively in progress.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
      } else if (updated.status === 'ready_for_handover') {
        UpdatesRegistry.notifyCustomer({
          title: 'Your runner has arrived with your errand',
          message: `Your runner is ready for handover for errand ${updated.id}. Please review items and confirm readiness.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
        UpdatesRegistry.notifyOps({
          title: 'Task ready for handover',
          message: `Task ${updated.id} reached ready for handover.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
      } else if (updated.status === 'completed') {
        UpdatesRegistry.notifyCustomer({
          title: 'Your task has been completed',
          message: `Your errand ${updated.id} was completed successfully and handover verified.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
        UpdatesRegistry.notifyOps({
          title: 'Task completed',
          message: `Task ${updated.id} completed with verified PIN handover.`,
          category: 'tasks',
          relatedTaskRef: updated.id,
        });
      }
    }
  };

  const handleConfirmCustomerHandover = async () => {
    if (!currentTask) return;
    setShowPin(false);

    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      try {
        await TaskFirestoreService.updateTask(currentTask.id, {
          handoverCustomerConfirmed: true,
          handoverStatus: 'customer_confirmed',
        });
        setCurrentTask((prev) =>
          prev
            ? {
                ...prev,
                customerHandoverConfirmed: true,
                handoverStatus: 'customer_confirmed',
              }
            : null
        );
      } catch (err) {
        console.error('[CustomerTrackingModal] Error confirming handover:', err);
      }
      return;
    }

    const updated = TrackingRegistry.confirmCustomerHandover(currentTask.id);
    if (updated) {
      setCurrentTask(updated);
      UpdatesRegistry.notifyCustomer({
        title: 'Handover review confirmed',
        message: `You confirmed the errand review. Please tap “Reveal PIN to share in person” when your runner is present to complete ${currentTask.id}.`,
        category: 'tasks',
        relatedTaskRef: currentTask.id,
      });
      UpdatesRegistry.notifyRunner({
        title: 'Customer confirmed errand review',
        message: `Customer is ready for handover on task ${currentTask.id}. In-person masked PIN entry required.`,
        category: 'tasks',
        relatedTaskRef: currentTask.id,
      });
    }
  };

  // Step 12A: Customer Spend Reconciliation Handlers
  const handleConfirmCustomerSpend = async () => {
    if (!currentTask) return;

    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      try {
        await TaskFirestoreService.updateTask(currentTask.id, {
          customerReviewedSpend: true,
          customerReviewedChange: true,
        });
        setCurrentTask((prev) =>
          prev
            ? {
                ...prev,
                customerReviewedSpend: true,
                customerReviewedChange: true,
              }
            : null
        );
        setConfirmReviewedBudget(true);
      } catch (err) {
        console.error('[CustomerTrackingModal] Error reviewing spend:', err);
      }
      return;
    }

    const updated = TrackingRegistry.confirmCustomerSpendReview(currentTask.id, true, true);
    if (updated) {
      setCurrentTask(updated);
      setConfirmReviewedBudget(true);
      UpdatesRegistry.notifyCustomer({
        title: 'Item spend reconciled',
        message: `You confirmed the item spend and change for errand ${currentTask.id}.`,
        category: 'tasks',
        relatedTaskRef: currentTask.id,
      });
      UpdatesRegistry.notifyRunner({
        title: 'Customer confirmed item spend',
        message: `Customer verified the receipt and change for task ${currentTask.id}.`,
        category: 'tasks',
        relatedTaskRef: currentTask.id,
      });
      UpdatesRegistry.notifyOps({
        title: `Item spend reconciled (${currentTask.id})`,
        message: `Customer and runner reconciled item spend (${formatMWK(updated.itemSpendRecord?.actualSpendMWK || 0)}) and change (${formatMWK(updated.itemSpendRecord?.budgetRemainingMWK || 0)}).`,
        category: 'tasks',
        relatedTaskRef: currentTask.id,
      });
    }
  };

  const handleReportCustomerBudgetDiscrepancy = async () => {
    if (!currentTask) return;
    const fullNote = `${disputeReason}${disputeNotes.trim() ? `: ${disputeNotes.trim()}` : ''}`;

    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      try {
        await TaskFirestoreService.updateTask(currentTask.id, {
          budgetIssueReported: true,
          budgetIssueNote: fullNote,
        });
        setCurrentTask((prev) =>
          prev
            ? {
                ...prev,
                budgetIssueReported: true,
                budgetIssueNote: fullNote,
              }
            : null
        );
        setShowDisputeModal(false);
        setDisputeSuccessMsg('Budget discrepancy report recorded. Handover is on hold while operations investigates.');
      } catch (err) {
        console.error('[CustomerTrackingModal] Error reporting dispute:', err);
      }
      return;
    }

    const result = TrackingRegistry.reportCustomerBudgetDifference(currentTask.id, fullNote);
    if (result?.task) {
      setCurrentTask(result.task);
    }
    setShowDisputeModal(false);
    setDisputeSuccessMsg(`Budget difference reported (Ticket: ${result?.ticketId || 'SUP-MW'}). Handover is paused while TUMA Operations assists.`);
  };

  const handleBackToSearch = () => {
    setShowPin(false);
    setCurrentTask(null);
    setSearchError('');
    setSupportSuccessMessage(null);
    setShowHelpModal(false);
    setShowCancelConfirmModal(false);
  };

  // Open Help Flow
  const handleOpenHelp = () => {
    setSelectedHelpOption(null);
    setCancellationReason('No longer needed');
    setHelpDetailsText('');
    setShowHelpModal(true);
  };

  // Submit General Help (Non-cancellation)
  const handleSubmitGeneralHelp = () => {
    if (!currentTask || !selectedHelpOption) return;

    let title = 'Customer Help Request';
    let issueType = 'Something else';
    let category = 'Customer Support';

    if (selectedHelpOption === 'delayed') {
      title = `Customer reports runner delayed (${currentTask.id})`;
      issueType = 'Runner delayed';
      category = 'Schedule Delay';
    } else if (selectedHelpOption === 'change_details') {
      title = `Customer requested change of task details (${currentTask.id})`;
      issueType = 'Change task details';
      category = 'Task Details';
    } else {
      title = `Customer support inquiry (${currentTask.id})`;
      issueType = 'General inquiry';
      category = 'Customer Inquiry';
    }

    const result = TrackingRegistry.requestHelp(currentTask.id, issueType, helpDetailsText);
    if (result) {
      // Add to Support Registry for Ops queue
      const supportTicket: OpsSupportItem = {
        id: result.ticketId,
        title,
        description: `Customer submitted inquiry via tracking view. Notes: ${helpDetailsText || 'No additional details provided.'}`,
        priority: selectedHelpOption === 'delayed' ? 'High' : 'Medium',
        status: 'Open',
        relatedTaskRef: currentTask.id,
        category,
        reportedAt: 'Just now',
        source: 'Customer',
        issueType,
        submittedByNote: helpDetailsText,
      };
      SupportRegistry.addSupportItem(supportTicket);

      // In-app Updates
      UpdatesRegistry.notifyCustomer({
        title: 'Your support request has been added to the TUMA queue',
        message: `Inquiry submitted for ${currentTask.id}: ${helpDetailsText || issueType}. Dispatchers are reviewing your errand.`,
        category: 'support',
        relatedTaskRef: currentTask.id,
      });
      UpdatesRegistry.notifyOps({
        title: `Customer support request (${currentTask.id})`,
        message: `${title} — ${helpDetailsText || 'No additional notes'}`,
        category: 'support',
        relatedTaskRef: currentTask.id,
      });

      setCurrentTask(result.task);
      setShowHelpModal(false);
      setSupportSuccessMessage('Your demo support request has been added to the TUMA support queue.');
      setTimeout(() => setSupportSuccessMessage(null), 7000);
    }
  };

  // Trigger Cancellation Confirmation
  const handleInitiateCancellation = () => {
    setShowCancelConfirmModal(true);
  };

  // Confirm and Execute Cancellation
  const handleConfirmCancellation = async () => {
    if (!currentTask) return;

    if (isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO')) {
      try {
        if (currentTask.status === 'request_received') {
          await TaskFirestoreService.updateTask(currentTask.id, {
            status: 'cancelled',
            cancelledAt: new Date().toISOString(),
            cancellationReason,
            cancellationRequestedAt: new Date().toISOString(),
          });
          setCurrentTask((prev) =>
            prev
              ? {
                  ...prev,
                  status: 'cancelled',
                  statusLabel: 'Cancelled by customer',
                  cancellationReason,
                }
              : null
          );
        } else {
          await TaskFirestoreService.updateTask(currentTask.id, {
            cancellationReason,
            cancellationRequestedAt: new Date().toISOString(),
          });
          setCurrentTask((prev) =>
            prev
              ? {
                  ...prev,
                  cancellationReason,
                }
              : null
          );
        }
        setShowCancelConfirmModal(false);
        setShowHelpModal(false);
        setSupportSuccessMessage(
          `Cancellation recorded for ${currentTask.referenceCode || currentTask.id}.`
        );
      } catch (err) {
        console.error('[CustomerTrackingModal] Error updating cancellation in Firestore:', err);
      }
      return;
    }

    const result = TrackingRegistry.requestCancellation(currentTask.id, cancellationReason, helpDetailsText);
    if (result) {
      // Add to Support Registry for Ops queue
      const supportTicket: OpsSupportItem = {
        id: result.ticketId,
        title: `Customer requested task cancellation (${currentTask.id})`,
        description: `Cancellation Reason: ${cancellationReason}. Customer Notes: ${helpDetailsText || 'No additional details provided.'}`,
        priority: 'High',
        status: 'Open',
        relatedTaskRef: currentTask.id,
        category: 'Cancellation',
        reportedAt: 'Just now',
        source: 'Customer',
        issueType: 'Cancellation request',
        isCancellationRequest: true,
        cancellationReason,
        submittedByNote: helpDetailsText,
      };
      SupportRegistry.addSupportItem(supportTicket);

      // In-app Updates
      UpdatesRegistry.notifyCustomer({
        title: 'A cancellation request is being reviewed',
        message: `Your cancellation request for ${currentTask.id} (${cancellationReason}) has been logged in the TUMA Operations queue.`,
        category: 'support',
        relatedTaskRef: currentTask.id,
      });
      UpdatesRegistry.notifyOps({
        title: `Cancellation request (${currentTask.id})`,
        message: `Customer requested cancellation for ${currentTask.id}: ${cancellationReason}. Notes: ${helpDetailsText || 'None'}`,
        category: 'support',
        relatedTaskRef: currentTask.id,
      });

      setCurrentTask(result.task);
      setShowCancelConfirmModal(false);
      setShowHelpModal(false);
      setSupportSuccessMessage(
        `Cancellation requested (Demo). Your request (${cancellationReason}) has been logged in the TUMA Operations queue.`
      );
    }
  };

  const getTransportIcon = (method?: string) => {
    if (!method) return <Bike className="w-4 h-4 text-emerald-600" />;
    const lower = method.toLowerCase();
    if (lower.includes('motor') || lower.includes('bike')) {
      return <Bike className="w-4 h-4 text-emerald-600" />;
    }
    if (lower.includes('car') || lower.includes('vehicle')) {
      return <Car className="w-4 h-4 text-emerald-600" />;
    }
    return <Footprints className="w-4 h-4 text-emerald-600" />;
  };

  const getStatusBadge = (status: CustomerTrackingStage) => {
    switch (status) {
      case 'request_received':
        return {
          label: 'Request received',
          badgeClass: 'bg-blue-100 text-blue-800 border-blue-200',
        };
      case 'runner_assigned':
        return {
          label: 'Runner assigned',
          badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        };
      case 'heading_to_pickup':
        return {
          label: 'Runner heading to pickup',
          badgeClass: 'bg-amber-100 text-amber-900 border-amber-200',
        };
      case 'in_progress':
        return {
          label: 'Task in progress',
          badgeClass: 'bg-purple-100 text-purple-900 border-purple-200',
        };
      case 'ready_for_handover':
        return {
          label: 'Ready for handover',
          badgeClass: 'bg-indigo-100 text-indigo-950 border-indigo-300 font-bold',
        };
      case 'cancellation_requested':
        return {
          label: 'Cancellation requested',
          badgeClass: 'bg-amber-500 text-white border-amber-600 shadow-xs',
        };
      case 'cancelled':
        return {
          label: 'Cancelled',
          badgeClass: 'bg-slate-800 text-white border-slate-700',
        };
      case 'completed':
        return {
          label: 'Completed',
          badgeClass: 'bg-emerald-600 text-white border-emerald-600',
        };
      default:
        return {
          label: 'Active',
          badgeClass: 'bg-slate-100 text-slate-800 border-slate-200',
        };
    }
  };

  const isCancelledOrRequested = currentTask?.status === 'cancellation_requested' || currentTask?.status === 'cancelled';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/60">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shadow-xs">
              <Search className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                TUMA Customer Post-Submission
              </div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 font-heading">
                Task Tracking Experience (Demo)
              </h3>
            </div>
          </div>

          <button
            onClick={onClose}
            aria-label="Close tracking modal"
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-white rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Header Navigation Tabs */}
        <div className="px-6 pt-2.5 pb-0 border-b border-slate-200 bg-slate-50 flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setActiveCustomerTab('tracking')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeCustomerTab === 'tracking'
                ? 'border-emerald-600 text-emerald-950 bg-white rounded-t-xl shadow-xs'
                : 'border-transparent text-slate-700 hover:text-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-emerald-600" />
            <span>Track Errand</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCustomerTab('updates')}
            className={`px-3.5 py-2 text-xs font-bold border-b-2 transition-all cursor-pointer flex items-center space-x-1.5 ${
              activeCustomerTab === 'updates'
                ? 'border-emerald-600 text-emerald-950 bg-white rounded-t-xl shadow-xs'
                : 'border-transparent text-slate-700 hover:text-slate-900'
            }`}
          >
            <Bell className="w-3.5 h-3.5 text-emerald-600" />
            <span>Task Updates</span>
            {customerUpdates.filter((u) => !u.read).length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white">
                {customerUpdates.filter((u) => !u.read).length}
              </span>
            )}
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {/* Low-data / connection status banner */}
          <ConnectionStatusBanner />
          
          {/* TAB: IN-APP UPDATES CENTRE */}
          {activeCustomerTab === 'updates' ? (
            <UpdatesCentreView
              role="customer"
              updates={customerUpdates}
              onSelectTaskRef={(taskRef) => {
                setReferenceInput(taskRef);
                const match = TrackingRegistry.getAllTasks().find(
                  (t) => t.id.toUpperCase() === taskRef.toUpperCase()
                );
                if (match) {
                  setPinInput(match.pin);
                  setCurrentTask(match);
                }
                setActiveCustomerTab('tracking');
              }}
            />
          ) : (
            <>
              {/* VIEW 1: SEARCH / LOOKUP FORM */}
              {!currentTask ? (
            <div className="space-y-6">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4.5 space-y-2">
                <div className="flex items-center space-x-2 text-slate-900 font-bold text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Secure Task Status Verification</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Enter your TUMA Task Reference and 4-digit handover PIN from your submission confirmation to view the simulated progress of your errand in this prototype session across Lilongwe, Blantyre, Zomba, or Mzuzu.
                </p>
              </div>

              <form onSubmit={handleSearch} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      Task Reference Number:
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. TUMA-DEMO-1042"
                      value={referenceInput}
                      onChange={(e) => setReferenceInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500 uppercase placeholder:normal-case placeholder:font-sans"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      4-Digit Handover PIN:
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={4}
                      placeholder="e.g. 4821"
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 tracking-widest focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500 placeholder:normal-case placeholder:font-sans placeholder:tracking-normal"
                    />
                  </div>
                </div>

                {searchError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex items-start space-x-2 animate-in fade-in">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{searchError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Find & Track Task</span>
                </button>
              </form>

              {/* Sample / Quick-Select Demo Tasks */}
              <div className="pt-2 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    {isProductionCustomer ? 'Your Live Errands (Click to track):' : 'Sample Demo Tasks (Click to test):'}
                  </span>
                  <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-md">
                    {isProductionCustomer ? 'Firestore Realtime' : 'Session Registry'}
                  </span>
                </div>

                {recentTasks.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                    {isProductionCustomer
                      ? 'No active errands found on your account. Tap Hire a Runner to create your first errand.'
                      : 'No sample demo errands found in this session.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {recentTasks.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => handleQuickLoad(t)}
                        className="text-left p-3 rounded-2xl border border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40 transition-all cursor-pointer group bg-white shadow-2xs flex flex-col justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-xs font-bold text-emerald-700 group-hover:text-emerald-800">
                              {t.referenceCode || t.id}
                            </span>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${getStatusBadge(t.status).badgeClass}`}>
                              {getStatusBadge(t.status).label}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold text-slate-800 line-clamp-1">
                            {t.title}
                          </h4>
                        </div>

                        <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-100 text-[10px] text-slate-500 font-mono">
                          <span className="text-slate-400">PIN protected</span>
                          <span className="text-emerald-600 font-sans font-bold flex items-center group-hover:translate-x-0.5 transition-transform">
                            Track <ChevronRight className="w-3 h-3 ml-0.5" />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* VIEW 2: TASK TRACKING DETAILS VIEW */
            <div className="space-y-6">
              
              {/* Back to search & Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={handleBackToSearch}
                  className="inline-flex items-center space-x-1.5 text-xs font-bold text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Track another errand</span>
                </button>

                <div className="flex items-center space-x-2">
                  <span className="text-[11px] text-slate-500">Ref:</span>
                  <span className="font-mono text-xs font-bold bg-slate-100 text-slate-800 px-2 py-0.5 rounded-md border border-slate-200">
                    {currentTask.referenceCode || currentTask.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyReference(currentTask.referenceCode || currentTask.id)}
                    className="p-1 text-slate-400 hover:text-slate-700 rounded transition-colors cursor-pointer"
                    title="Copy task reference"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>

                  {/* Secondary Action: NEED HELP? */}
                  <button
                    type="button"
                    onClick={handleOpenHelp}
                    className="ml-1 px-3 py-1 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer shadow-2xs"
                  >
                    <HelpCircle className="w-3.5 h-3.5 text-amber-700" />
                    <span>Need help?</span>
                  </button>
                </div>
              </div>

              {/* Support Success Feedback Banner */}
              {supportSuccessMessage && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl text-xs flex items-start justify-between space-x-2 animate-in fade-in">
                  <div className="flex items-start space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="font-medium">{supportSuccessMessage}</span>
                  </div>
                  <button
                    onClick={() => setSupportSuccessMessage(null)}
                    className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Cancellation Requested / Cancelled Notice */}
              {currentTask.status === 'cancellation_requested' && (
                <div className="p-4 bg-amber-50 border-2 border-amber-300 rounded-2xl text-xs text-amber-900 space-y-1.5 animate-in fade-in">
                  <div className="flex items-center space-x-2 font-bold text-amber-950">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>Cancellation Requested (Demo)</span>
                  </div>
                  <p className="text-amber-800 leading-relaxed">
                    You submitted a request to cancel this errand ({currentTask.cancellationReason || 'Requested'}). This request has been forwarded to the TUMA Operations team for review. Completion controls are disabled.
                  </p>
                </div>
              )}

              {currentTask.status === 'cancelled' && (
                <div className="p-4 bg-slate-900 border border-slate-800 rounded-2xl text-xs text-slate-200 space-y-2 animate-in fade-in">
                  <div className="flex items-center space-x-2 font-bold text-red-400">
                    <Ban className="w-4 h-4 text-red-400 shrink-0" />
                    <span>Errand Cancelled (Demo)</span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    This errand has been cancelled by operations approval. No payment or cancellation fee was assessed. You can submit a new errand request whenever you are ready.
                  </p>
                </div>
              )}

              {/* Clear Task Status Summary (Step 12B) */}
              <TaskStatusSummaryCard task={currentTask} />

              {/* Live Route Map Tracking Simulation */}
              <LiveRouteTrackerView
                pickupArea={currentTask.pickupArea}
                destinationArea={currentTask.destinationArea}
                cityHub={currentTask.cityHub || 'Lilongwe'}
                status={currentTask.status}
                runnerName={assignedRunnerProfile?.displayName || 'Ellen Kylie'}
              />

              {/* Safe Task Clarifications Response Card (Step 12C) */}
              <CustomerClarificationCard 
                task={currentTask} 
                onResponded={() => {
                  const refreshed = TrackingRegistry.getAllTasks().find((t) => t.id === currentTask.id);
                  if (refreshed) setCurrentTask(refreshed);
                }} 
              />

              {/* 1. TASK OVERVIEW CARD */}
              <div className="bg-slate-900 text-white rounded-3xl p-5 border border-slate-800 shadow-md space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                      <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest font-mono">
                        {currentTask.category}
                      </span>
                      {currentTask.cityHub && (
                        <>
                          <span className="text-slate-600">•</span>
                          <span className="text-[10px] font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded-full">
                            {currentTask.cityHub} Hub
                          </span>
                        </>
                      )}
                      {currentTask.travelDistanceLabel && (
                        <>
                          <span className="text-slate-600">•</span>
                          <span className="text-[10px] text-emerald-300 bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-800">
                            {currentTask.travelDistanceLabel}
                          </span>
                        </>
                      )}
                      <span className="text-slate-600">•</span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        Submitted: {currentTask.submittedAt}
                      </span>
                    </div>
                    <h4 className="text-base sm:text-lg font-bold text-white font-heading leading-snug">
                      {currentTask.title}
                    </h4>
                  </div>
                  <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold w-fit border ${getStatusBadge(currentTask.status).badgeClass}`}>
                    {getStatusBadge(currentTask.status).label}
                  </span>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {currentTask.description}
                </p>

                {/* Locations & Pricing Overview */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                  <div className="bg-slate-800/80 rounded-2xl p-3 space-y-1">
                    <span className="text-slate-400 text-[11px] block">Pickup Location:</span>
                    <span className="font-semibold text-slate-100 flex items-center space-x-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{currentTask.pickupArea}</span>
                    </span>
                    {currentTask.pickupLandmark && (
                      <span className="text-[11px] text-emerald-300 font-medium block">
                        Landmark: {currentTask.pickupLandmark}
                      </span>
                    )}
                    {currentTask.pickupNote && (
                      <span className="text-[10px] text-slate-400 italic block">
                        Note: {currentTask.pickupNote}
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-800/80 rounded-2xl p-3 space-y-1">
                    <span className="text-slate-400 text-[11px] block">Delivery Destination:</span>
                    <span className="font-semibold text-slate-100 flex items-center space-x-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{currentTask.destinationArea}</span>
                    </span>
                    {currentTask.destinationLandmark && (
                      <span className="text-[11px] text-emerald-300 font-medium block">
                        Landmark: {currentTask.destinationLandmark}
                      </span>
                    )}
                    {currentTask.destinationNote && (
                      <span className="text-[10px] text-slate-400 italic block">
                        Note: {currentTask.destinationNote}
                      </span>
                    )}
                  </div>

                  <div className="bg-slate-800/80 rounded-2xl p-3 space-y-1">
                    <span className="text-slate-400 text-[11px] block">Estimated Customer Fare:</span>
                    <span className="font-extrabold text-emerald-400 text-sm">
                      {formatMWK(currentTask.estimatedFareMWK)}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {currentTask.hasItemBudget && currentTask.itemBudgetMWK 
                        ? `+ Item budget: ${formatMWK(currentTask.itemBudgetMWK)}`
                        : 'No item budget required'}
                    </span>
                  </div>
                </div>
              </div>

              {/* PAYMENT PLAN & TRANSPARENT PRICING CARD (Step 7A / 7B) */}
              <div className="bg-slate-50 border border-slate-200 rounded-3xl p-4.5 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                    <Wallet className="w-4 h-4 text-emerald-600" />
                    <span>Transparent Fare & Payment Summary</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-600 bg-white border border-slate-200 px-2.5 py-0.5 rounded-full font-mono">
                    Status: {currentTask.paymentStatus || 'Demo — not collected'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-white p-3 rounded-2xl border border-slate-200/80 space-y-0.5">
                    <span className="text-slate-500 text-[11px] block">Service fee estimate:</span>
                    <span className="font-bold text-slate-900 text-sm">
                      {formatMWK(currentTask.estimatedFareMWK)}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {currentTask.transparentFareBreakdown 
                        ? `Base (${formatMWK(currentTask.transparentFareBreakdown.baseServiceFee)}) + Dist (${formatMWK(currentTask.transparentFareBreakdown.travelDistanceFee)})`
                        : 'Covers runner travel & time'}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-2xl border border-slate-200/80 space-y-0.5">
                    <span className="text-slate-500 text-[11px] block">Item-budget limit:</span>
                    <span className={`font-bold text-sm ${currentTask.hasItemBudget && currentTask.itemBudgetMWK ? 'text-slate-900' : 'text-slate-500'}`}>
                      {currentTask.hasItemBudget && currentTask.itemBudgetMWK ? formatMWK(currentTask.itemBudgetMWK) : 'No purchase budget'}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {currentTask.hasItemBudget ? 'Max approved spending' : 'Delivery / Handover only'}
                    </span>
                  </div>

                  <div className="bg-white p-3 rounded-2xl border border-slate-200/80 space-y-0.5">
                    <span className="text-slate-500 text-[11px] block">Selected payment preference:</span>
                    <span className="font-bold text-emerald-800 text-xs">
                      {currentTask.paymentPreference === 'cash_on_completion' 
                        ? 'Cash on completion'
                        : currentTask.paymentPreference === 'payment_link'
                        ? 'Payment link in a future version'
                        : 'Mobile money (e.g. Airtel Money, TNM Mpamba)'}
                    </span>
                    <span className="text-[10px] text-amber-700 font-semibold block">Demo only — TUMA cannot accept mobile-money payments yet.</span>
                  </div>
                </div>

                {/* Granular Transparent Breakdown if present */}
                {currentTask.transparentFareBreakdown && (
                  <div className="bg-emerald-950 text-white rounded-2xl p-3.5 text-xs space-y-2 border border-emerald-900">
                    <div className="font-bold text-emerald-300 flex items-center justify-between text-[11px] border-b border-emerald-900 pb-1.5">
                      <span>Transparent Estimate Components</span>
                      <span className="text-[10px] font-mono text-emerald-400">Demo Pricing</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-emerald-200">
                      <div>
                        <span className="text-emerald-400 block text-[10px]">Base Fee:</span>
                        <span className="font-mono font-bold text-white">{formatMWK(currentTask.transparentFareBreakdown.baseServiceFee)}</span>
                      </div>
                      <div>
                        <span className="text-emerald-400 block text-[10px]">Distance Est:</span>
                        <span className="font-mono font-bold text-white">+{formatMWK(currentTask.transparentFareBreakdown.travelDistanceFee)}</span>
                      </div>
                      {currentTask.transparentFareBreakdown.urgencyFee > 0 && (
                        <div>
                          <span className="text-emerald-400 block text-[10px]">Urgency:</span>
                          <span className="font-mono font-bold text-white">+{formatMWK(currentTask.transparentFareBreakdown.urgencyFee)}</span>
                        </div>
                      )}
                      {currentTask.transparentFareBreakdown.complexityAdjustmentFee > 0 && (
                        <div>
                          <span className="text-emerald-400 block text-[10px]">Complexity:</span>
                          <span className="font-mono font-bold text-white">+{formatMWK(currentTask.transparentFareBreakdown.complexityAdjustmentFee)}</span>
                        </div>
                      )}
                    </div>
                    <div className="pt-1.5 border-t border-emerald-900 text-[10px] text-emerald-400 text-center">
                      Demo estimate only. Final pricing rules will be confirmed before TUMA launches.
                    </div>
                  </div>
                )}

                {currentTask.itemBudgetNote && (
                  <div className="text-[11px] text-slate-600 bg-white p-2.5 rounded-xl border border-slate-200 flex items-start space-x-1.5">
                    <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span><strong>Item Note:</strong> {currentTask.itemBudgetNote}</span>
                  </div>
                )}
              </div>

              {/* Step 12A: Item Spend & Receipt Reconciliation (Purchase Errands Only) */}
              {(currentTask.hasItemBudget || (currentTask.itemBudgetMWK && currentTask.itemBudgetMWK > 0)) && (
                <div className="bg-white border border-emerald-200/90 rounded-3xl p-5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-emerald-100 pb-3">
                    <div className="flex items-center space-x-2">
                      <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                        <Receipt className="w-4.5 h-4.5" />
                      </div>
                      <div>
                        <h5 className="text-sm font-bold text-slate-900 font-heading">
                          Item Spend & Receipt Reconciliation
                        </h5>
                        <p className="text-[11px] text-slate-500">
                          Verify runner spend against your approved budget before handover
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${
                        currentTask.budgetIssueReported || currentTask.reconciliationStatus === 'budget_issue_reported'
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : currentTask.reconciliationStatus === 'reconciled'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : currentTask.itemSpendRecord
                          ? 'bg-amber-50 text-amber-800 border-amber-300'
                          : 'bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {currentTask.budgetIssueReported || currentTask.reconciliationStatus === 'budget_issue_reported'
                        ? 'Discrepancy Reported'
                        : currentTask.reconciliationStatus === 'reconciled'
                        ? 'Reconciled & Confirmed'
                        : currentTask.itemSpendRecord
                        ? 'Awaiting In-Person Review'
                        : 'Pending Runner Spend Entry'}
                    </span>
                  </div>

                  {disputeSuccessMsg && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-start space-x-2 animate-in fade-in">
                      <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>{disputeSuccessMsg}</span>
                    </div>
                  )}

                  {currentTask.budgetIssueReported && (
                    <div className="p-3.5 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-900 space-y-1.5 animate-in fade-in">
                      <div className="flex items-center space-x-2 font-bold text-red-800">
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                        <span>Budget Difference Under Review</span>
                      </div>
                      <p className="text-[11px] text-red-800 leading-relaxed">
                        A budget discrepancy was flagged for this errand. Handover is currently paused while TUMA Operations reviews the merchant receipt and spend details.
                      </p>
                      {currentTask.budgetIssueNote && (
                        <div className="text-[11px] bg-white/80 p-2 rounded-xl border border-red-200 text-red-900 font-mono">
                          {currentTask.budgetIssueNote}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-1">
                      <span className="text-slate-500 text-[11px] block">Approved Item Budget:</span>
                      <span className="font-bold text-slate-900 text-sm font-mono">
                        {formatMWK(currentTask.itemBudgetMWK || 0)}
                      </span>
                      <span className="text-[10px] text-slate-400 block">Maximum limit authorized</span>
                    </div>

                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-1">
                      <span className="text-slate-500 text-[11px] block">Actual Recorded Spend:</span>
                      <span className={`font-bold text-sm font-mono ${currentTask.itemSpendRecord ? 'text-emerald-700' : 'text-slate-500'}`}>
                        {currentTask.itemSpendRecord
                          ? formatMWK(currentTask.itemSpendRecord.actualSpendMWK)
                          : 'Pending runner'}
                      </span>
                      <span className="text-[10px] text-slate-400 block">
                        {currentTask.itemSpendRecord
                          ? `${currentTask.itemSpendRecord.budgetUsedPercent || 100}% of approved budget`
                          : 'Recorded before handover'}
                      </span>
                    </div>

                    <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-200/80 space-y-1">
                      <span className="text-slate-500 text-[11px] block">Change Due to You:</span>
                      <span className={`font-bold text-sm font-mono ${currentTask.itemSpendRecord ? 'text-emerald-900' : 'text-slate-500'}`}>
                        {currentTask.itemSpendRecord
                          ? formatMWK(currentTask.itemSpendRecord.budgetRemainingMWK)
                          : 'Pending calculation'}
                      </span>
                      <span className="text-[10px] text-slate-400 block">Handover cash return</span>
                    </div>
                  </div>

                  {/* Merchant & Receipt Note Details */}
                  {currentTask.itemSpendRecord && (
                    <div className="p-3.5 bg-emerald-50/50 rounded-2xl border border-emerald-100 text-xs text-slate-700 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100/80 pb-2">
                        <div className="flex items-center space-x-1.5">
                          <Receipt className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="font-semibold text-slate-900">Receipt Details:</span>
                          <span className="text-slate-600">
                            {currentTask.itemSpendRecord.receiptReferenceNote || 'Paper receipt provided in parcel'}
                          </span>
                        </div>
                        {currentTask.itemSpendRecord.storeOrMarketArea && (
                          <div className="text-[11px] text-slate-500">
                            Merchant: <strong>{currentTask.itemSpendRecord.storeOrMarketArea}</strong>
                          </div>
                        )}
                      </div>

                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Inspect the items and the physical receipt handed over by your runner. Ensure the change returned matches{' '}
                        <strong className="text-emerald-950 font-mono">
                          {formatMWK(currentTask.itemSpendRecord.budgetRemainingMWK)}
                        </strong>.
                      </p>

                      {/* Reconciliation Actions */}
                      {currentTask.reconciliationStatus === 'reconciled' ? (
                        <div className="flex items-center space-x-2 text-xs font-bold text-emerald-800 bg-emerald-100/80 p-2.5 rounded-xl border border-emerald-200">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>You have verified and confirmed this item spend & change.</span>
                        </div>
                      ) : currentTask.reconciliationStatus === 'budget_issue_reported' ? (
                        <div className="flex items-center space-x-2 text-xs font-bold text-red-800 bg-red-100/80 p-2.5 rounded-xl border border-red-200">
                          <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
                          <span>Budget discrepancy flagged. Handover paused for Operations review.</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={handleConfirmCustomerSpend}
                            className="flex-1 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center justify-center space-x-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Confirm Item Spend & Change</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowDisputeModal(true)}
                            className="py-2 px-3 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-semibold rounded-xl transition-all cursor-pointer flex items-center space-x-1.5"
                          >
                            <AlertCircle className="w-3.5 h-3.5 text-amber-700" />
                            <span>Report Difference</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!currentTask.itemSpendRecord && (
                    <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-[11px] text-slate-600 flex items-start space-x-2">
                      <Info className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <span>
                        Your runner has not yet submitted the purchase spend record. When the purchase is completed, actual spend and change due will appear here before in-person handover.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* 2. STATUS TIMELINE */}
              <div className="bg-white border border-slate-200 rounded-3xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <div>
                    <h5 className="text-sm font-bold text-slate-900 font-heading">
                      Status Timeline
                    </h5>
                    <p className="text-[11px] text-slate-500">
                      Step-by-step progress updates (Simulated demo status)
                    </p>
                  </div>
                  <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                    Demo Updates
                  </span>
                </div>

                <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                  {currentTask.timeline.map((item, idx) => {
                    const isDone = item.completed;
                    const isCurrent = item.current;

                    return (
                      <div key={`${item.stage}-${idx}`} className="relative group">
                        {/* Step Marker */}
                        <div
                          className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center transition-all ${
                            item.stage === 'cancelled'
                              ? 'bg-red-600 text-white ring-4 ring-red-100'
                              : item.stage === 'cancellation_requested'
                              ? 'bg-amber-500 text-white ring-4 ring-amber-100'
                              : isCurrent
                              ? 'bg-emerald-600 text-white ring-4 ring-emerald-100'
                              : isDone
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-200 text-slate-400'
                          }`}
                        >
                          {item.stage === 'cancelled' ? (
                            <Ban className="w-3 h-3 stroke-[3]" />
                          ) : item.stage === 'cancellation_requested' ? (
                            <AlertTriangle className="w-3 h-3 stroke-[3]" />
                          ) : isDone ? (
                            <Check className="w-3 h-3 stroke-[3]" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                          )}
                        </div>

                        {/* Timeline Step Content */}
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span
                              className={`text-xs font-bold ${
                                item.stage === 'cancelled'
                                  ? 'text-red-700'
                                  : item.stage === 'cancellation_requested'
                                  ? 'text-amber-900'
                                  : isCurrent
                                  ? 'text-emerald-900'
                                  : isDone
                                  ? 'text-slate-900'
                                  : 'text-slate-400'
                              }`}
                            >
                              {item.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500">
                              {item.time}
                            </span>
                          </div>
                          <p
                            className={`text-xs ${
                              isDone ? 'text-slate-600' : 'text-slate-400'
                            }`}
                          >
                            {item.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 3. RUNNER INFORMATION (Privacy-Safe) */}
              {(currentTask.runner || (isProductionCustomer && currentTask.assignedRunnerId)) && (
                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-3xl p-4.5 space-y-2.5">
                  <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                    <UserCheck className="w-4 h-4 text-emerald-700" />
                    <span>Assigned TUMA runner</span>
                  </div>

                  {isProductionCustomer ? (
                    assignedRunnerProfile ? (
                      <RunnerProfileCard profile={assignedRunnerProfile} featured />
                    ) : isLoadingAssignedRunnerProfile ? (
                      <div role="status" className="rounded-2xl bg-white p-4 text-xs text-slate-600 border border-emerald-100">
                        Loading the runner's public profile…
                      </div>
                    ) : assignedRunnerProfileError ? (
                      <div role="alert" className="rounded-2xl bg-white p-4 text-xs text-rose-700 border border-rose-100 flex items-center justify-between gap-3">
                        <span>Could not load this runner's profile.</span>
                        <button
                          type="button"
                          onClick={() => setAssignedRunnerProfileRetry((retry) => retry + 1)}
                          className="font-bold text-emerald-700 hover:underline cursor-pointer shrink-0"
                        >
                          Try again
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-2xl bg-white p-4 text-xs text-slate-600 border border-emerald-100">
                        The assigned runner profile is not available yet.
                      </div>
                    )
                  ) : currentTask.runner ? (
                    <div className="flex items-center bg-white rounded-2xl p-3.5 border border-emerald-100">
                      <div className="flex items-center space-x-3">
                        <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-sm">
                          {currentTask.runner.firstName.charAt(0)}
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-900">
                            {currentTask.runner.firstName}
                          </div>
                          <div className="text-xs text-slate-600 flex items-center space-x-1.5">
                            {getTransportIcon(currentTask.runner.transportType)}
                            <span>Transport: {currentTask.runner.transportType}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {!isProductionCustomer && (
                    <>
                      <div className="text-[11px] text-emerald-900 leading-relaxed px-1">
                        Your runner has been assigned to this errand.
                      </div>

                      <p className="text-[11px] text-slate-600 px-3 py-2 bg-white/80 rounded-2xl border border-emerald-200/60 leading-relaxed">
                        Runner information shown here is for the TUMA prototype only. TUMA’s production verification and contact procedures will be introduced later.
                      </p>
                    </>
                  )}
                </div>
              )}

              {/* 4. CONFIRM HANDOVER & PIN GUIDANCE CARD (Step 11B) */}
              {currentTask.status !== 'completed' && !isCancelledOrRequested && (
                <div className="space-y-4">
                  {/* Ready for Handover - Customer Confirmation Module */}
                  {currentTask.status === 'ready_for_handover' && (
                    <div className="bg-indigo-950 text-white rounded-3xl p-5 border-2 border-indigo-400/50 shadow-md space-y-4 animate-in fade-in">
                      <div className="flex items-center justify-between border-b border-indigo-800/80 pb-3">
                        <div className="flex items-center space-x-2 text-xs font-bold text-indigo-200">
                          <FileCheck className="w-4.5 h-4.5 text-indigo-300" />
                          <span className="text-sm font-heading font-bold text-white">Confirm your handover</span>
                        </div>
                        <span className="text-[10px] font-bold bg-indigo-500/20 text-indigo-200 px-2.5 py-0.5 rounded-full border border-indigo-400/30">
                          Runner is present
                        </span>
                      </div>

                      <p className="text-xs text-indigo-100/90 leading-relaxed">
                        Review the errand before sharing your handover PIN. Only share it with the runner when you are satisfied.
                      </p>

                      {/* Step 12A Item Spend Summary in Handover */}
                      {currentTask.hasItemBudget && currentTask.itemSpendRecord && (
                        <div className="p-3 bg-indigo-900/90 rounded-2xl border border-indigo-700/80 text-xs space-y-1.5">
                          <div className="flex items-center justify-between text-indigo-200 text-[11px] font-semibold">
                            <span className="flex items-center space-x-1.5">
                              <Receipt className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Item Spend & Change Check</span>
                            </span>
                            <span className="font-mono text-emerald-300">
                              Change: {formatMWK(currentTask.itemSpendRecord.budgetRemainingMWK)}
                            </span>
                          </div>
                          <div className="text-[11px] text-indigo-100 flex justify-between">
                            <span>Actual Spend: <strong>{formatMWK(currentTask.itemSpendRecord.actualSpendMWK)}</strong></span>
                            <span>Budget: <strong>{formatMWK(currentTask.itemBudgetMWK || 0)}</strong></span>
                          </div>
                        </div>
                      )}

                      {/* Budget Issue Alert in Handover */}
                      {currentTask.budgetIssueReported && (
                        <div className="p-3.5 bg-red-900/90 border border-red-500 rounded-2xl text-xs text-red-100 space-y-1">
                          <div className="flex items-center space-x-2 font-bold text-red-200">
                            <ShieldAlert className="w-4 h-4 text-red-300 shrink-0" />
                            <span>Handover Paused — Budget Difference Flagged</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-red-100">
                            A discrepancy between the item spend and budget has been flagged for TUMA Operations review. PIN reveal is paused until resolved.
                          </p>
                        </div>
                      )}

                      {/* Verification Checkboxes */}
                      <div className="bg-indigo-900/60 p-3.5 rounded-2xl border border-indigo-700/60 space-y-2.5 text-xs">
                        <label className="flex items-start space-x-2.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={confirmReceivedItems}
                            onChange={(e) => setConfirmReceivedItems(e.target.checked)}
                            disabled={Boolean(currentTask.budgetIssueReported)}
                            className="w-4 h-4 rounded mt-0.5 text-emerald-600 focus:ring-emerald-500 focus:ring-offset-0 border-indigo-400 cursor-pointer disabled:opacity-40"
                          />
                          <span className="text-indigo-100 font-medium">
                            I have received the items or confirmed that the errand was completed as requested.
                          </span>
                        </label>

                        {(currentTask.hasItemBudget || currentTask.itemBudgetMWK || currentTask.category === 'Shopping & Groceries' || currentTask.category === 'Pharmacy & Health') && (
                          <label className="flex items-start space-x-2.5 cursor-pointer select-none pt-1 border-t border-indigo-800/60">
                            <input
                              type="checkbox"
                              checked={confirmReviewedBudget}
                              onChange={(e) => setConfirmReviewedBudget(e.target.checked)}
                              disabled={Boolean(currentTask.budgetIssueReported)}
                              className="w-4 h-4 rounded mt-0.5 text-emerald-600 focus:ring-emerald-500 focus:ring-offset-0 border-indigo-400 cursor-pointer disabled:opacity-40"
                            />
                            <span className="text-indigo-100 font-medium">
                              I have reviewed the item total and any change due.
                            </span>
                          </label>
                        )}
                      </div>

                      {/* Action Button / Confirmed Notice */}
                      {!currentTask.customerHandoverConfirmed ? (
                        <button
                          type="button"
                          onClick={handleConfirmCustomerHandover}
                          disabled={
                            Boolean(currentTask.budgetIssueReported) ||
                            !confirmReceivedItems ||
                            (Boolean(currentTask.hasItemBudget || currentTask.itemBudgetMWK || currentTask.category === 'Shopping & Groceries' || currentTask.category === 'Pharmacy & Health') && !confirmReviewedBudget)
                          }
                          className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer flex items-center justify-center space-x-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>I am ready to confirm handover</span>
                        </button>
                      ) : (
                        <div className="p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-2xl text-xs text-emerald-200 space-y-1 animate-in fade-in">
                          <div className="flex items-center space-x-2 font-bold text-emerald-300">
                            <CheckCircle2 className="w-4 h-4" />
                            <span>Handover readiness confirmed</span>
                          </div>
                          <p className="text-[11px] text-emerald-100/90 leading-relaxed">
                            You may now reveal your handover PIN below when the runner is standing with you.
                          </p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Failed PIN Alert Notice */}
                  {currentTask.failedPinAttempts && currentTask.failedPinAttempts >= 3 && (
                    <div className="p-4 bg-red-950/90 border-2 border-red-500 rounded-3xl text-xs text-red-200 space-y-2 animate-in fade-in shadow-md">
                      <div className="flex items-center space-x-2 font-bold text-red-300">
                        <ShieldAlert className="w-5 h-5 text-red-400 shrink-0" />
                        <span className="text-sm font-heading">Handover needs TUMA Operations review</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-red-100">
                        Multiple incorrect PIN attempts were entered. For safety in this demo session, PIN entry has been paused and an operations support ticket has been created to assist you and the runner.
                      </p>
                    </div>
                  )}

                  {/* Handover PIN Display Box */}
                  <div className="bg-slate-900 text-white rounded-3xl p-5 border border-slate-800 space-y-4 shadow-sm">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                      <div className="flex items-center space-x-2 text-xs font-bold text-emerald-400">
                        <KeyRound className="w-4 h-4" />
                        <span>Security Handover PIN</span>
                      </div>
                      {currentTask.status === 'ready_for_handover' && currentTask.customerHandoverConfirmed && showPin ? (
                        <button
                          type="button"
                          onClick={() => setShowPin(false)}
                          className="inline-flex items-center space-x-1.5 text-xs text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 px-2.5 py-1 rounded-lg border border-slate-700 transition-colors cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>Hide PIN</span>
                        </button>
                      ) : (
                        <span className="text-[10px] bg-slate-800 text-slate-400 px-2.5 py-0.5 rounded-full font-mono">
                          {currentTask.status === 'ready_for_handover'
                            ? currentTask.customerHandoverConfirmed
                              ? 'Protected (Hidden)'
                              : 'Hidden (Inspection required)'
                            : 'Hidden during transit'}
                        </span>
                      )}
                    </div>

                    {/* Conditional PIN views based on errand status and confirmation */}
                    {currentTask.status === 'ready_for_handover' && currentTask.customerHandoverConfirmed ? (
                      showPin ? (
                        <div className="text-center py-2 space-y-3 animate-in fade-in">
                          <div className="text-3xl font-extrabold font-mono tracking-widest text-emerald-300">
                            {currentTask.pin}
                          </div>
                          <div className="p-3 bg-emerald-950/80 border border-emerald-500/50 rounded-2xl max-w-sm mx-auto">
                            <p className="text-xs font-bold text-emerald-200 leading-relaxed">
                              Share this PIN only with the runner standing with you.
                            </p>
                          </div>
                          <p className="text-[10px] text-slate-400 max-w-md mx-auto leading-relaxed">
                            This handover process is simulated for the TUMA prototype session. It does not verify real identity, location, payment, or delivery.
                          </p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => setShowPin(false)}
                              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition-all cursor-pointer inline-flex items-center space-x-1.5"
                            >
                              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
                              <span>Hide PIN</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="text-center py-2 space-y-3 animate-in fade-in">
                          <div className="text-3xl font-extrabold font-mono tracking-widest text-slate-600">
                            ••••
                          </div>
                          <p className="text-xs text-slate-300 max-w-sm mx-auto leading-relaxed">
                            Errand inspection confirmed. Tap below when your runner is with you in person to view your 4-digit PIN.
                          </p>
                          <div>
                            <button
                              type="button"
                              onClick={async () => {
                                if (isProductionCustomer && currentTask && (!currentTask.pin || currentTask.pin === '••••')) {
                                  const secret = await TaskFirestoreService.getCustomerHandoverSecret(currentTask.id);
                                  if (secret) {
                                    setCurrentTask((prev) => (prev ? { ...prev, pin: secret } : null));
                                    setPinInput(secret);
                                  }
                                }
                                setShowPin(true);
                              }}
                              className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer inline-flex items-center justify-center space-x-2"
                            >
                              <Eye className="w-4 h-4" />
                              <span>Reveal PIN to share in person</span>
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-400">
                            {isProductionCustomer
                              ? 'Keep this PIN private. Only share verbally with your runner at the delivery location.'
                              : 'This handover process is simulated for the TUMA prototype session.'}
                          </p>
                        </div>
                      )
                    ) : (
                      <div className="text-center py-2 space-y-2">
                        <div className="text-3xl font-extrabold font-mono tracking-widest text-slate-600">
                          ••••
                        </div>
                        <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                          {currentTask.status === 'ready_for_handover'
                            ? 'Complete and confirm your errand inspection above before revealing the handover PIN.'
                            : 'Your 4-digit handover PIN remains protected and hidden. It can only be revealed in person once your runner arrives and you confirm errand inspection.'}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {isProductionCustomer
                            ? 'Handover PIN is encrypted and securely stored in Firestore.'
                            : 'This handover process is simulated for the TUMA prototype session.'}
                        </p>
                      </div>
                    )}

                    {/* Live status or Prototype Simulation Controls */}
                    {isProductionCustomer && !currentTask.id.startsWith('TUMA-DEMO') ? (
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                        <div className="flex items-center space-x-2 text-[11px] text-emerald-400 font-medium">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                          </span>
                          <span>Live Firestore updates active</span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Ref: {currentTask.referenceCode || currentTask.id}
                        </span>
                      </div>
                    ) : (
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                        <span className="text-[11px] text-slate-400">
                          Prototype simulation controls:
                        </span>
                        <button
                          type="button"
                          onClick={handleSimulateAdvance}
                          className="px-3.5 py-1.5 bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition-all flex items-center space-x-1.5 cursor-pointer shadow-xs"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Advance Demo Progress</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Handover Activity Events (if present) */}
                  {currentTask.handoverEvents && currentTask.handoverEvents.length > 0 && (
                    <div className="bg-slate-50 border border-slate-200 rounded-3xl p-4.5 space-y-3">
                      <div className="flex items-center space-x-2 text-xs font-bold text-slate-900 border-b border-slate-200/80 pb-2">
                        <Clock className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Handover Activity (Demo)</span>
                      </div>
                      <div className="space-y-2">
                        {currentTask.handoverEvents.map((evt, idx) => (
                          <div key={idx} className="flex items-start justify-between text-xs bg-white p-2.5 rounded-xl border border-slate-200/70">
                            <div>
                              <strong className="text-slate-800 block text-[11px]">{evt.label}</strong>
                              <span className="text-[11px] text-slate-500">{evt.description}</span>
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0 ml-2">{evt.time}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 5. COMPLETION VIEW (When task is completed) */}
              {currentTask.status === 'completed' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-3xl p-6 space-y-5 text-center shadow-xs animate-in fade-in">
                  <div className="w-14 h-14 bg-emerald-600 text-white rounded-full flex items-center justify-center mx-auto shadow-md">
                    <CheckCircle2 className="w-8 h-8" />
                  </div>

                  <div className="space-y-1.5">
                    <h4 className="text-xl font-bold text-slate-900 font-heading">
                      Your demo handover has been confirmed
                    </h4>
                    <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                      Thank you for using TUMA. We hope your experience was smooth and helpful.
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-emerald-100 text-xs text-left max-w-sm mx-auto space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Final Demo Task Status:</span>
                      <span className="font-bold text-emerald-800">Completed & Handed Over</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Demo Fare Estimated:</span>
                      <span className="font-extrabold text-slate-900">{formatMWK(currentTask.estimatedFareMWK)}</span>
                    </div>
                  </div>

                  {/* Handover Activity Log for Completed Tasks */}
                  {currentTask.handoverEvents && currentTask.handoverEvents.length > 0 && (
                    <div className="bg-white rounded-2xl p-4 border border-emerald-100 text-xs text-left max-w-md mx-auto space-y-2">
                      <div className="flex items-center space-x-1.5 font-bold text-slate-800 pb-1 border-b border-slate-100 text-[11px]">
                        <Clock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Handover Activity Log (Demo)</span>
                      </div>
                      <div className="space-y-1.5">
                        {currentTask.handoverEvents.map((evt, idx) => (
                          <div key={idx} className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-700">{evt.label}</span>
                            <span className="font-mono text-[10px] text-slate-400">{evt.time}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Feedback Form */}
                  <div className="pt-2 max-w-md mx-auto text-left space-y-3">
                    {!feedbackSubmitted ? (
                      <form onSubmit={handleSubmitFeedback} className="space-y-3 bg-white p-4 rounded-2xl border border-emerald-200">
                        <label className="block text-xs font-bold text-slate-800 text-center">
                          Rate your runner experience (Demo):
                        </label>
                        <div className="flex items-center justify-center space-x-2">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setSelectedRating(star)}
                              className="p-1 text-amber-400 hover:scale-110 transition-transform cursor-pointer"
                            >
                              <Star
                                className={`w-6 h-6 ${
                                  star <= selectedRating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>

                        <div className="space-y-1">
                          <label className="block text-[11px] font-semibold text-slate-600">
                            Optional feedback (e.g., speed, communication, item condition):
                          </label>
                          <textarea
                            rows={2}
                            value={feedbackNote}
                            onChange={(e) => setFeedbackNote(e.target.value)}
                            placeholder="Kondwani was very prompt and handled the items carefully..."
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>

                        <button
                          type="submit"
                          className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                        >
                          Submit feedback
                        </button>
                      </form>
                    ) : (
                      <div className="p-3 bg-emerald-100/70 border border-emerald-200 rounded-2xl text-xs text-emerald-900 text-center space-y-1 animate-in fade-in">
                        <div className="font-bold flex items-center justify-center space-x-1 text-emerald-800">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Feedback Recorded ({selectedRating} ★)</span>
                        </div>
                        <p className="text-[11px] text-emerald-700">
                          Thank you for your feedback. This has been recorded for the prototype only.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 6. NAVIGATION ACTIONS */}
              <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 py-2.5 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Back to Home
                </button>

                <div className="flex items-center space-x-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleBackToSearch}
                    className="w-full sm:w-auto px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  >
                    Track another task
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHireModal();
                    }}
                    className="w-full sm:w-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Request another errand</span>
                  </button>
                </div>
              </div>

            </div>
          )}
          </>
          )}

        </div>

      </div>

      {/* ========================================================================= */}
      {/* SUB-MODAL 1: NEED HELP? OPTIONS MENU                                      */}
      {/* ========================================================================= */}
      {showHelpModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden text-slate-900">
            
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-amber-50/60">
              <div className="flex items-center space-x-2">
                <HelpCircle className="w-5 h-5 text-amber-700" />
                <h4 className="text-base font-bold text-slate-900 font-heading">
                  How can we help with this errand?
                </h4>
              </div>
              <button
                onClick={() => setShowHelpModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-full cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto">
              {/* Task reference indicator */}
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between">
                <span>Task: <strong className="font-mono text-slate-900">{currentTask?.id}</strong></span>
                <span className="text-slate-500 font-medium">Lilongwe Central Network</span>
              </div>

              {/* Option Selection List */}
              <div className="space-y-2.5">
                <label className="block text-xs font-bold text-slate-700">
                  Select your issue or request:
                </label>

                {[
                  {
                    id: 'delayed' as CustomerHelpOption,
                    title: 'My runner is delayed',
                    desc: 'Runner has not arrived within the estimated time window.',
                  },
                  {
                    id: 'change_details' as CustomerHelpOption,
                    title: 'I need to change task details',
                    desc: 'Update destination, notes, item specifics, or contact details.',
                  },
                  {
                    id: 'cancel_task' as CustomerHelpOption,
                    title: 'I want to cancel this task',
                    desc: 'Request task cancellation before delivery is completed.',
                    isDestructive: true,
                  },
                  {
                    id: 'something_else' as CustomerHelpOption,
                    title: 'Something else',
                    desc: 'General inquiry or other task question.',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedHelpOption(opt.id)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start justify-between ${
                      selectedHelpOption === opt.id
                        ? opt.isDestructive
                          ? 'border-red-500 bg-red-50 ring-2 ring-red-200'
                          : 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-200'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <h5 className={`text-xs font-bold ${
                        opt.isDestructive ? 'text-red-700' : 'text-slate-900'
                      }`}>
                        {opt.title}
                      </h5>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {opt.desc}
                      </p>
                    </div>
                    <div className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 ${
                      selectedHelpOption === opt.id
                        ? opt.isDestructive
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white'
                    }`}>
                      {selectedHelpOption === opt.id && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                    </div>
                  </button>
                ))}
              </div>

              {/* Sub-form for Cancellation Reason */}
              {selectedHelpOption === 'cancel_task' && (
                <div className="p-4 bg-red-50 border border-red-200 rounded-2xl space-y-3 animate-in fade-in">
                  <label className="block text-xs font-bold text-red-950">
                    Why do you want to cancel this errand?
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      'No longer needed',
                      'Runner is taking too long',
                      'I entered incorrect details',
                      'Other',
                    ].map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => setCancellationReason(reason as CancellationReason)}
                        className={`p-2.5 rounded-xl border text-xs font-medium text-left cursor-pointer transition-all ${
                          cancellationReason === reason
                            ? 'bg-red-600 text-white border-red-600 font-bold shadow-2xs'
                            : 'bg-white text-slate-700 border-red-200 hover:bg-red-100/50'
                        }`}
                      >
                        {reason}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-1 pt-1">
                    <label className="block text-[11px] font-semibold text-red-900">
                      Optional cancellation details:
                    </label>
                    <textarea
                      rows={2}
                      value={helpDetailsText}
                      onChange={(e) => setHelpDetailsText(e.target.value)}
                      placeholder="Add any extra notes for the TUMA dispatcher..."
                      className="w-full p-2.5 bg-white border border-red-300 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>
              )}

              {/* Sub-form for non-cancellation help */}
              {selectedHelpOption && selectedHelpOption !== 'cancel_task' && (
                <div className="space-y-1.5 animate-in fade-in">
                  <label className="block text-xs font-bold text-slate-700">
                    Provide details for the TUMA support team:
                  </label>
                  <textarea
                    rows={3}
                    value={helpDetailsText}
                    onChange={(e) => setHelpDetailsText(e.target.value)}
                    placeholder="Describe what you need assistance with..."
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              {/* Safety Requirement Statement */}
              <div className="p-3.5 bg-slate-100 rounded-2xl border border-slate-200 text-xs text-slate-600 flex items-start space-x-2">
                <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                <p className="text-[11px] leading-relaxed text-slate-600">
                  <strong>Safety Notice:</strong> For urgent safety concerns, use appropriate local emergency and support channels. TUMA prototype support is not an emergency service.
                </p>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-between bg-slate-50 gap-2">
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Close
              </button>

              {selectedHelpOption === 'cancel_task' ? (
                <button
                  type="button"
                  onClick={handleInitiateCancellation}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  Proceed to Cancel (Demo)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!selectedHelpOption}
                  onClick={handleSubmitGeneralHelp}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  Submit Support Request
                </button>
              )}
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL 2: CANCELLATION CONFIRMATION DIALOGUE                           */}
      {/* ========================================================================= */}
      {showCancelConfirmModal && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-slate-900">
            
            <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                Confirm Cancellation Request
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                Are you sure you want to request cancellation for task <strong className="font-mono">{currentTask?.id}</strong>?
              </p>
            </div>

            {/* Prototype Cancellation Disclaimer */}
            <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1 text-center">
              <strong className="block font-bold">Prototype Notice</strong>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                “This is a prototype cancellation. No real task or payment will be affected.”
              </p>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Selected Reason:</span>
                <span className="font-bold text-slate-800">{cancellationReason}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status will update to:</span>
                <span className="font-bold text-amber-700">Cancellation requested</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirmModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Back
              </button>

              <button
                type="button"
                onClick={handleConfirmCancellation}
                className="py-2.5 px-4 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
              >
                Confirm Cancellation (Demo)
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODAL 3: STEP 12A REPORT BUDGET DISCREPANCY DIALOGUE                  */}
      {/* ========================================================================= */}
      {showDisputeModal && currentTask && (
        <div className="fixed inset-0 z-70 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200 text-slate-900">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <Receipt className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-lg font-bold text-slate-900 font-heading">
                Report Item Spend Difference
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                If the physical receipt or change provided does not match your errand agreement, alert Operations for assistance.
              </p>
            </div>

            <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-600">
                <span>Approved Budget:</span>
                <span className="font-mono font-bold text-slate-900">{formatMWK(currentTask.itemBudgetMWK || 0)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Runner Recorded Spend:</span>
                <span className="font-mono font-bold text-emerald-700">
                  {formatMWK(currentTask.itemSpendRecord?.actualSpendMWK || 0)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Calculated Change Due:</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatMWK(currentTask.itemSpendRecord?.budgetRemainingMWK || 0)}
                </span>
              </div>
            </div>

            {/* Reason selection */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Select discrepancy reason:
              </label>
              <div className="space-y-1.5">
                {[
                  'Receipt amount does not match recorded spend',
                  'Change returned does not match the remaining balance',
                  'Missing physical paper receipt',
                  'Different items purchased than requested',
                  'Price exceeded budget without prior approval',
                ].map((reason) => {
                  const isSelected = disputeReason === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setDisputeReason(reason)}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs flex items-center justify-between transition-all cursor-pointer ${
                        isSelected
                          ? 'border-amber-600 bg-amber-50 text-amber-950 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{reason}</span>
                      <div
                        className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-2 h-2 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Optional details */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Additional details for TUMA dispatch:
              </label>
              <textarea
                rows={2}
                value={disputeNotes}
                onChange={(e) => setDisputeNotes(e.target.value)}
                placeholder="Explain the difference (e.g. receipt says MWK 14,000, short change by MWK 1,000)..."
                className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
              <strong>Process Notice:</strong> Handover PIN will remain protected while TUMA Operations reviews the receipt discrepancy with both you and the runner.
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDisputeModal(false)}
                className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReportCustomerBudgetDiscrepancy}
                className="py-2.5 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                Submit to Operations
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
}
