import React, { useState, useEffect } from 'react';
import { 
  HelpCircle, 
  Send, 
  CheckCircle2, 
  Clock, 
  ShieldAlert, 
  Info, 
  Save, 
  Trash2, 
  WifiOff, 
  MessageSquare,
  Check
} from 'lucide-react';
import { CustomerTrackingTask, TaskClarification } from '../../types';
import { TrackingRegistry } from '../../data/demoTrackingTasks';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';
import { useConnectionStatus } from '../common/ConnectionStatusBanner';
import { useAuth } from '../../context/AuthContext';
import { TaskFirestoreService } from '../../services/taskFirestore.service';

interface CustomerClarificationCardProps {
  task: CustomerTrackingTask;
  onResponded?: () => void;
}

const ITEM_ALTERNATIVE_OPTIONS = [
  'Choose the closest available alternative',
  'Do not buy a substitute',
  'Contact TUMA Operations in the future',
  'Custom response',
];

export function CustomerClarificationCard({ task, onResponded }: CustomerClarificationCardProps) {
  const { user, isAuthenticated, isPrototypeSession } = useAuth();
  const { isOnline } = useConnectionStatus();
  const clarification = task.clarification;

  const [selectedChoice, setSelectedChoice] = useState<string>('');
  const [responseText, setResponseText] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [hasDraft, setHasDraft] = useState<boolean>(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const isItemAlternative = clarification?.category === 'item_alternative';

  // Load existing draft
  useEffect(() => {
    const draft = TumaDraftStorage.getCustomerClarificationDraft(task.id);
    if (draft) {
      setResponseText(draft.responseText || '');
      setSelectedChoice(draft.responseChoice || '');
      setHasDraft(true);
      setDraftSavedAt(draft.savedAt);
    } else {
      setHasDraft(false);
      setDraftSavedAt(null);
      if (isItemAlternative && !selectedChoice) {
        setSelectedChoice(ITEM_ALTERNATIVE_OPTIONS[0]);
      }
    }
  }, [task.id, isItemAlternative]);

  // If there is no clarification or status is empty/undefined, do not render anything
  if (!clarification || !task.clarificationStatus || (task.clarificationStatus as any) === 'none') {
    return null;
  }

  // If resolved by customer response (canonical 'resolved' with customerResponse, or demo 'customer_responded')
  if (
    (task.clarificationStatus === 'resolved' && clarification.customerResponse) ||
    (task.clarificationStatus as any) === 'customer_responded'
  ) {
    return (
      <div className="p-4 sm:p-5 rounded-2xl bg-emerald-950 text-white border-2 border-emerald-500/80 shadow-md space-y-3 animate-in fade-in">
        <div className="flex items-start space-x-3">
          <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="space-y-1 flex-1">
            <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-widest font-mono">
              Safe Clarification
            </div>
            <h4 className="text-sm sm:text-base font-extrabold text-white font-heading leading-tight">
              Clarification response recorded.
            </h4>
            <div className="text-xs text-emerald-200/90 pt-1 space-y-1">
              <p>
                <strong className="text-white">Question:</strong> {clarification.categoryLabel}
              </p>
              {clarification.runnerNote && (
                <p>
                  <strong className="text-white">Runner Note:</strong> “{clarification.runnerNote}”
                </p>
              )}
              <div className="p-2.5 bg-emerald-900/60 rounded-xl border border-emerald-700/60 text-emerald-100 font-medium text-xs mt-2">
                <span className="text-[10px] text-emerald-400 font-bold block uppercase tracking-wider mb-0.5">
                  Your Answer:
                </span>
                “{clarification.customerResponse}”
                {clarification.customerRespondedAt && (
                  <span className="block text-[10px] text-emerald-300/80 mt-1 font-mono">
                    Sent at {clarification.customerRespondedAt} • Ref: {task.id}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="pt-2 border-t border-emerald-900/80 text-[10px] text-emerald-400 font-mono">
          Response recorded securely on platform. No phone numbers or direct contact shared.
        </div>
      </div>
    );
  }

  // If resolved by Operations / Runner (mediation or dismissal)
  if (task.clarificationStatus === 'resolved') {
    return (
      <div className="p-4 rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-md space-y-2 animate-in fade-in">
        <div className="flex items-center space-x-2 text-emerald-400 font-bold text-xs">
          <Check className="w-4 h-4" />
          <span>Clarification Resolved ({clarification.resolvedBy || 'Operations'})</span>
        </div>
        <p className="text-xs text-slate-300">
          {clarification.resolutionNote || 'This clarification item has been verified and resolved.'}
        </p>
        <span className="text-[10px] text-slate-500 font-mono block">
          Ref: {task.id} • Resolved at {clarification.resolvedAt}
        </span>
      </div>
    );
  }

  // Active / Pending clarification ('pending' or legacy 'awaiting_customer_response')
  const handleSaveDraft = () => {
    const finalContent = isItemAlternative
      ? selectedChoice === 'Custom response'
        ? responseText.trim()
        : selectedChoice
      : responseText.trim();

    if (!finalContent) {
      setErrorNotice('Please select or type your response before saving a draft.');
      return;
    }

    const saved = TumaDraftStorage.saveCustomerClarificationDraft(task.id, {
      responseText: finalContent,
      responseChoice: selectedChoice,
    });
    setHasDraft(true);
    setDraftSavedAt(saved.savedAt);
    setSuccessNotice('Saved on this device — not sent.');
    setErrorNotice(null);
  };

  const handleDiscardDraft = () => {
    TumaDraftStorage.clearCustomerClarificationDraft(task.id);
    setHasDraft(false);
    setDraftSavedAt(null);
    setResponseText('');
    setSelectedChoice(isItemAlternative ? ITEM_ALTERNATIVE_OPTIONS[0] : '');
    setSuccessNotice('Draft discarded.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice(null);

    let finalContent = '';
    if (isItemAlternative) {
      if (!selectedChoice) {
        setErrorNotice('Please select one of the response choices.');
        return;
      }
      if (selectedChoice === 'Custom response') {
        if (!responseText.trim()) {
          setErrorNotice('Please enter your custom response instructions.');
          return;
        }
        finalContent = responseText.trim();
      } else {
        finalContent = responseText.trim() ? `${selectedChoice} — ${responseText.trim()}` : selectedChoice;
      }
    } else {
      if (!responseText.trim()) {
        setErrorNotice('Please type a short response for your runner.');
        return;
      }
      finalContent = responseText.trim();
    }

    if (!isOnline) {
      // If offline, save only as unsent local draft
      handleSaveDraft();
      return;
    }

    setIsSubmitting(true);

    const isDemoTask =
      task.id.startsWith('demo-') ||
      task.id.startsWith('TUMA-DEMO') ||
      task.id.toLowerCase().includes('demo');

    const isProductionTask =
      isAuthenticated &&
      !isPrototypeSession &&
      Boolean(user?.uid) &&
      !user?.uid?.startsWith('demo-') &&
      !isDemoTask;

    if (isProductionTask) {
      try {
        await TaskFirestoreService.respondClarification(task.id, finalContent, user!.uid);
        TumaDraftStorage.clearCustomerClarificationDraft(task.id);
        setHasDraft(false);
        setDraftSavedAt(null);
        setSuccessNotice('Clarification response sent in real-time to your runner.');
        if (onResponded) {
          onResponded();
        }
      } catch (err: any) {
        // Explicitly surface error - NO silent fallback to TrackingRegistry
        setErrorNotice(err?.message || 'Failed to submit clarification response to server. Please try again.');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    // Prototype / Demo preview session
    try {
      const result = TrackingRegistry.respondClarification(task.id, finalContent, selectedChoice, false);
      if (result) {
        TumaDraftStorage.clearCustomerClarificationDraft(task.id);
        setHasDraft(false);
        setDraftSavedAt(null);
        setSuccessNotice('Clarification response sent — updated in this demo session.');
        if (onResponded) {
          onResponded();
        }
      } else {
        setErrorNotice('Unable to record your response. Please try again.');
      }
    } catch {
      setErrorNotice('An error occurred submitting clarification. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-3xl bg-amber-500/10 border-2 border-amber-500/80 shadow-md space-y-4 animate-in fade-in">
      
      {/* Heading (Prompt requirement 2) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-amber-500/30 pb-3">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <HelpCircle className="w-4 h-4" />
          </div>
          <div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-amber-900 font-mono">
              Action Required
            </span>
            <h3 className="text-base sm:text-lg font-extrabold text-amber-950 font-heading leading-snug">
              Your runner needs clarification
            </h3>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <span className="text-[11px] text-amber-900 font-medium">Task Ref:</span>
          <span className="font-mono text-xs font-bold bg-white text-slate-800 px-2 py-0.5 rounded-md border border-amber-300">
            {task.id}
          </span>
        </div>
      </div>

      {/* Runner question card */}
      <div className="p-3.5 bg-white/90 rounded-2xl border border-amber-300 space-y-2 text-xs">
        <div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
            Clarification Requested:
          </span>
          <p className="font-bold text-slate-900 text-sm">
            {clarification.categoryLabel}
          </p>
        </div>

        {clarification.runnerNote && (
          <div className="p-2.5 bg-amber-50/80 rounded-xl border border-amber-200/80 text-amber-950 space-y-0.5">
            <span className="text-[10px] font-bold text-amber-800 uppercase tracking-wider">
              Runner Note:
            </span>
            <p className="font-medium text-xs text-amber-900">
              “{clarification.runnerNote}”
            </p>
          </div>
        )}

        <div className="text-[10px] text-slate-500 flex items-center space-x-2 pt-0.5">
          <span>Requested: {clarification.requestedAt}</span>
          <span>•</span>
          <span className="text-emerald-700 font-semibold">TUMA Safe In-App Channel</span>
        </div>
      </div>

      {/* Feedback alerts */}
      {successNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl text-xs flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span className="font-medium">{successNotice}</span>
        </div>
      )}

      {errorNotice && (
        <div className="p-3 bg-red-50 border border-red-300 text-red-900 rounded-xl text-xs flex items-center space-x-2">
          <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
          <span className="font-medium">{errorNotice}</span>
        </div>
      )}

      {/* Unsent Local Draft Notice (Prompt requirement 4) */}
      {hasDraft && (
        <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-xs text-indigo-950">
          <div className="flex items-center space-x-2">
            <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <span className="font-bold block">Saved on this device — not sent.</span>
              <span className="text-[11px] text-indigo-700">Draft recorded locally at {draftSavedAt}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="px-2 py-1 text-slate-500 hover:text-red-700 text-[11px] font-semibold flex items-center space-x-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3" />
            <span>Discard</span>
          </button>
        </div>
      )}

      {/* Form response options */}
      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Item alternative options */}
        {isItemAlternative ? (
          <div className="space-y-2">
            <label className="text-xs font-bold text-slate-900 block">
              Select an alternative instruction:
            </label>
            <div className="space-y-1.5">
              {ITEM_ALTERNATIVE_OPTIONS.map((opt) => (
                <label
                  key={opt}
                  className={`flex items-center space-x-2.5 p-3 rounded-xl border transition-all cursor-pointer text-xs ${
                    selectedChoice === opt
                      ? 'border-emerald-600 bg-white text-emerald-950 font-bold shadow-2xs'
                      : 'border-amber-200/80 bg-white/70 hover:bg-white text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="alternative_option"
                    value={opt}
                    checked={selectedChoice === opt}
                    onChange={() => setSelectedChoice(opt)}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>

            {/* If custom response selected, or optional extra note */}
            {(selectedChoice === 'Custom response' || selectedChoice === 'Choose the closest available alternative') && (
              <div className="pt-2 space-y-1">
                <label className="text-xs font-semibold text-slate-800 block">
                  {selectedChoice === 'Custom response' ? 'Type your specific instructions:' : 'Optional item preference note:'}
                </label>
                <input
                  type="text"
                  value={responseText}
                  onChange={(e) => setResponseText(e.target.value)}
                  placeholder={selectedChoice === 'Custom response' ? 'e.g. Only buy 1kg pack, otherwise cancel purchase' : 'e.g. Any reputable brand under K2,000 is fine'}
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}
          </div>
        ) : (
          /* Landmark / Time / Other short response field */
          <div className="space-y-1.5">
            <label htmlFor="customer-response-input" className="text-xs font-bold text-slate-900 block">
              Your guidance for the runner:
            </label>
            <textarea
              id="customer-response-input"
              value={responseText}
              onChange={(e) => setResponseText(e.target.value)}
              placeholder="e.g. Please use the West side gate near the church. Ring the silver buzzer."
              rows={3}
              className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>
        )}

        {/* Privacy Guideline Notice (Prompt requirement 2) */}
        <p className="text-[11px] text-amber-950/80 italic flex items-start space-x-1.5 bg-amber-500/15 p-2.5 rounded-xl border border-amber-400/40 leading-snug">
          <Info className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
          <span>“Do not include phone numbers, financial details, or sensitive personal information.”</span>
        </p>

        {/* Prototype Session Notice */}
        <div className="p-2.5 bg-white/80 rounded-xl border border-amber-200/90 text-[11px] text-slate-600 space-y-0.5">
          <span className="font-semibold text-slate-800 block">Prototype Notice:</span>
          <p>
            This response is simulated for the current prototype session.
          </p>
        </div>

        {/* Offline Warning if disconnected */}
        {!isOnline && (
          <div className="p-3 bg-amber-100 border border-amber-300 rounded-xl text-xs text-amber-950 flex items-start space-x-2">
            <WifiOff className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span className="font-bold block">Offline Mode Active</span>
              <p className="text-[11px] leading-snug">
                This device is offline. Saved on this device — not sent. When connection returns, review and press Send response.
              </p>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-amber-300 bg-white text-amber-950 hover:bg-amber-50 text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs"
          >
            <Save className="w-3.5 h-3.5 text-amber-800" />
            <span>Save as Unsent Draft</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className={`w-full sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-2 cursor-pointer shadow-xs ${
              !isOnline
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {!isOnline ? (
              <>
                <Save className="w-3.5 h-3.5" />
                <span>Save as Unsent Draft</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Sending...' : 'Send response'}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
