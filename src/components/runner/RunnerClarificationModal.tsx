import React, { useState, useEffect } from 'react';
import { 
  X, 
  HelpCircle, 
  AlertTriangle, 
  Send, 
  ShieldAlert, 
  Save, 
  CheckCircle2, 
  WifiOff, 
  Clock,
  Trash2,
  Info
} from 'lucide-react';
import { 
  TaskClarification, 
  TaskClarificationCategory, 
  TASK_CLARIFICATION_CATEGORIES 
} from '../../types';
import { TrackingRegistry } from '../../data/demoTrackingTasks';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';
import { useConnectionStatus } from '../common/ConnectionStatusBanner';
import { useAuth } from '../../context/AuthContext';
import { TaskFirestoreService } from '../../services/taskFirestore.service';
import { isDemoModeAllowed } from '../../lib/workspaceAccess';

interface RunnerClarificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  taskTitle: string;
  existingClarification?: TaskClarification;
  onSuccess?: (clarification: TaskClarification) => void;
}

const NOTE_CHAR_LIMIT = 150;

export function RunnerClarificationModal({
  isOpen,
  onClose,
  taskId,
  taskTitle,
  existingClarification,
  onSuccess,
}: RunnerClarificationModalProps) {
  const { isOnline } = useConnectionStatus();
  const [category, setCategory] = useState<TaskClarificationCategory>('confirm_pickup_landmark');
  const [runnerNote, setRunnerNote] = useState('');
  const [hasSavedDraft, setHasSavedDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const { user, isAuthenticated, isPrototypeSession } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Load existing draft or initialize
  useEffect(() => {
    if (!isOpen) {
      setSuccessMessage(null);
      setErrorMessage(null);
      return;
    }

    const draft = TumaDraftStorage.getRunnerClarificationDraft(taskId);
    if (draft) {
      if (draft.category && TASK_CLARIFICATION_CATEGORIES.some(c => c.id === draft.category)) {
        setCategory(draft.category as TaskClarificationCategory);
      }
      setRunnerNote(draft.runnerNote || '');
      setHasSavedDraft(true);
      setDraftSavedAt(draft.savedAt);
    } else if (existingClarification && (existingClarification.status === 'pending' || (existingClarification.status as any) === 'awaiting_customer_response')) {
      setCategory(existingClarification.category);
      setRunnerNote(existingClarification.runnerNote || '');
      setHasSavedDraft(false);
      setDraftSavedAt(null);
    } else {
      setRunnerNote('');
      setHasSavedDraft(false);
      setDraftSavedAt(null);
    }
  }, [isOpen, taskId, existingClarification]);

  if (!isOpen) return null;

  const handleSaveDraft = () => {
    const saved = TumaDraftStorage.saveRunnerClarificationDraft(taskId, {
      category,
      runnerNote,
    });
    setHasSavedDraft(true);
    setDraftSavedAt(saved.savedAt);
    setSuccessMessage('Saved on this device — not sent.');
    setErrorMessage(null);
  };

  const handleDiscardDraft = () => {
    TumaDraftStorage.clearRunnerClarificationDraft(taskId);
    setHasSavedDraft(false);
    setDraftSavedAt(null);
    setRunnerNote('');
    setCategory('confirm_pickup_landmark');
    setSuccessMessage('Local draft discarded.');
  };

  const handleSend = async () => {
    if (!category) {
      setErrorMessage('Please select a structured clarification reason.');
      return;
    }

    if (!isOnline) {
      // Must save as offline draft only
      handleSaveDraft();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      if (isAuthenticated && !isPrototypeSession && user?.uid && !user.uid.startsWith('demo-')) {
        const clarification = await TaskFirestoreService.requestClarification(taskId, category, runnerNote);
        TumaDraftStorage.clearRunnerClarificationDraft(taskId);
        setHasSavedDraft(false);
        setDraftSavedAt(null);
        setSuccessMessage('Clarification sent in real-time to customer.');
        if (onSuccess) {
          onSuccess(clarification);
        }
        setTimeout(() => {
          onClose();
        }, 1200);
        return;
      }

      if (!isDemoModeAllowed()) {
        setErrorMessage('Please sign in with an active runner account to send a clarification.');
        return;
      }

      const result = TrackingRegistry.requestClarification(taskId, category, runnerNote, false);
      if (result) {
        // Clear saved draft on send
        TumaDraftStorage.clearRunnerClarificationDraft(taskId);
        setHasSavedDraft(false);
        setDraftSavedAt(null);
        setSuccessMessage('Clarification sent — updated in this session.');
        if (onSuccess) {
          onSuccess(result.clarification);
        }
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        setErrorMessage('Failed to submit clarification request. Please retry.');
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Unexpected error submitting clarification. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-emerald-50/70">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
              <HelpCircle className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                Runner Quick Actions
              </div>
              <h3 className="text-base font-extrabold text-slate-900 font-heading">
                Request Clarification
              </h3>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-full transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto max-h-[80vh]">
          
          {/* Runner Safety Warning (Prompt requirement 4) */}
          <div className="p-3.5 bg-amber-500/10 border-2 border-amber-500/40 rounded-2xl flex items-start space-x-2.5 text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-amber-950">Runner Road Safety Notice:</div>
              <p className="text-amber-900 leading-snug">
                “Only request or review clarifications when you are safely stopped. Do not use TUMA while driving or riding.”
              </p>
            </div>
          </div>

          {/* Task Info Pill */}
          <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
            <div className="space-y-0.5">
              <span className="text-[10px] font-bold uppercase text-slate-500 tracking-wider">Active Task</span>
              <div className="font-bold text-slate-900 line-clamp-1">{taskTitle}</div>
            </div>
            <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-md">
              {taskId}
            </span>
          </div>

          {/* Feedback messages */}
          {successMessage && (
            <div className="p-3 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl text-xs flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-medium">{successMessage}</span>
            </div>
          )}

          {errorMessage && (
            <div className="p-3 bg-red-50 border border-red-300 text-red-900 rounded-xl text-xs flex items-center space-x-2">
              <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
              <span className="font-medium">{errorMessage}</span>
            </div>
          )}

          {/* Offline Draft Notice (Prompt requirement 4) */}
          {hasSavedDraft && (
            <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl flex items-center justify-between text-xs text-indigo-950">
              <div className="flex items-center space-x-2">
                <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <span className="font-bold block">Saved on this device — not sent.</span>
                  <span className="text-[11px] text-indigo-700">Draft saved at {draftSavedAt}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDiscardDraft}
                className="px-2 py-1 text-slate-500 hover:text-red-700 text-[11px] font-semibold flex items-center space-x-1 cursor-pointer"
                title="Discard draft"
              >
                <Trash2 className="w-3 h-3" />
                <span>Discard</span>
              </button>
            </div>
          )}

          {/* 1. Structured Reasons Selection (Prompt requirement 1) */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-800 block">
              Reason for clarification <span className="text-red-600">*</span>
            </label>
            <div className="space-y-2">
              {TASK_CLARIFICATION_CATEGORIES.map((cat) => (
                <label
                  key={cat.id}
                  className={`flex items-start space-x-2.5 p-3 rounded-xl border transition-all cursor-pointer text-xs ${
                    category === cat.id
                      ? 'border-emerald-600 bg-emerald-50/70 text-emerald-950 font-semibold shadow-2xs'
                      : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <input
                    type="radio"
                    name="clarification_category"
                    value={cat.id}
                    checked={category === cat.id}
                    onChange={() => setCategory(cat.id)}
                    className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>{cat.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 2. Optional Short Note (Prompt requirement 1) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="runner-note-input" className="text-xs font-bold text-slate-800">
                Optional short note
              </label>
              <span className={`text-[11px] font-mono ${runnerNote.length >= NOTE_CHAR_LIMIT ? 'text-red-600 font-bold' : 'text-slate-400'}`}>
                {runnerNote.length}/{NOTE_CHAR_LIMIT}
              </span>
            </div>

            <textarea
              id="runner-note-input"
              value={runnerNote}
              onChange={(e) => setRunnerNote(e.target.value.slice(0, NOTE_CHAR_LIMIT))}
              placeholder="e.g. Which vendor or brand should I check if out of stock?"
              rows={3}
              className="w-full text-xs p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-transparent text-slate-900 bg-white placeholder-slate-400 resize-none"
            />

            {/* Privacy Guidance (Prompt requirement 1) */}
            <p className="text-[11px] text-slate-500 italic flex items-start space-x-1.5 leading-snug">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <span>“Do not include phone numbers, payment details, identity information, or other sensitive information.”</span>
            </p>
          </div>

          {/* Operations Transparency Notice */}
          <div className="p-3 bg-slate-100 rounded-xl border border-slate-200/80 text-[11px] text-slate-600 space-y-1">
            <span className="font-semibold text-slate-800 block">Operations Notice:</span>
            <p>
              Clarifications are logged directly on the active task so both the customer and TUMA Operations can review instructions clearly.
            </p>
          </div>

          {/* Offline Warning Banner if disconnected */}
          {!isOnline && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 flex items-start space-x-2">
              <WifiOff className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold block">Offline Mode Active</span>
                <p className="text-[11px] leading-snug">
                  Because this device is offline, clarification can only be saved locally as an unsent draft. Saved on this device — not sent. When connection returns, review and press Send clarification.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer / Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-white hover:border-slate-400 text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-slate-500" />
            <span>Save as Unsent Draft</span>
          </button>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 sm:w-auto px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleSend}
              disabled={isSubmitting}
              className={`w-1/2 sm:w-auto px-5 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center space-x-1.5 cursor-pointer shadow-xs ${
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
                  <span>{isSubmitting ? 'Sending...' : 'Send clarification'}</span>
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
