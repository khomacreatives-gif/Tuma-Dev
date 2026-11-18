import React, { useState } from 'react';
import { X, Star, ShieldAlert, CheckCircle2, Send } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';

interface RunnerRatingAppealModalProps {
  isOpen: boolean;
  onClose: () => void;
  runnerId: string;
  runnerName: string;
  taskId: string;
  taskReferenceCode?: string;
  customerRating: number;
  customerFeedback?: string;
}

export function RunnerRatingAppealModal({
  isOpen,
  onClose,
  runnerId,
  runnerName,
  taskId,
  taskReferenceCode,
  customerRating,
  customerFeedback,
}: RunnerRatingAppealModalProps) {
  const [appealReason, setAppealReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appealReason.trim()) return;

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'rating_appeals'), {
        runnerId,
        runnerName,
        taskId,
        taskReferenceCode: taskReferenceCode || taskId,
        customerRating,
        customerFeedback: customerFeedback || '',
        appealReason: appealReason.trim(),
        status: 'pending_ops_review',
        submittedAt: serverTimestamp(),
      });

      setSubmittedSuccess(true);
      setTimeout(() => {
        setSubmittedSuccess(false);
        setAppealReason('');
        onClose();
      }, 2000);
    } catch (err) {
      console.error('[RunnerRatingAppealModal] Failed to submit rating appeal:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rating-appeal-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="bg-slate-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-amber-400" />
            <h3 id="rating-appeal-modal-title" className="text-base font-extrabold text-white">
              Appeal Errand Rating
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-800 text-slate-300 transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4">
          {submittedSuccess ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto animate-bounce" />
              <h4 className="text-lg font-extrabold text-slate-900">Rating Appeal Submitted!</h4>
              <p className="text-xs text-slate-600">
                TUMA Operations will review your appeal against errand timeline & messages.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitAppeal} className="space-y-4">
              {/* Task & Customer Feedback details */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between font-bold text-slate-700">
                  <span>Task: {taskReferenceCode || taskId}</span>
                  <span className="flex items-center gap-1 text-amber-600">
                    <Star className="h-3.5 w-3.5 fill-amber-500" />
                    {customerRating.toFixed(1)} Stars
                  </span>
                </div>
                {customerFeedback && (
                  <p className="italic text-slate-600 bg-white p-2.5 rounded-xl border border-slate-200">
                    "{customerFeedback}"
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="rating-appeal-reason" className="block text-xs font-extrabold text-slate-900 mb-1">
                  Reason for Rating Appeal
                </label>
                <textarea
                  id="rating-appeal-reason"
                  rows={4}
                  required
                  value={appealReason}
                  onChange={(e) => setAppealReason(e.target.value)}
                  placeholder="Explain why this rating is unfair (e.g. Customer provided inaccurate pickup landmarks causing unavoidable delay...)"
                  className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !appealReason.trim()}
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="h-4 w-4" />
                  <span>{isSubmitting ? 'Submitting Appeal…' : 'Submit Rating Appeal to TUMA Ops'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
