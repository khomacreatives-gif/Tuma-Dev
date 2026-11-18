/**
 * TUMA Incident & Safety Emergency Reporting Modal (Customer & Runner)
 * Logs safety incidents, accidents, misconduct, or urgent disputes directly for Operations Admin review.
 */

import React, { useState } from 'react';
import { X, ShieldAlert, AlertTriangle, CheckCircle2, Send } from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';

interface IncidentReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reporterId: string;
  reporterRole: 'customer' | 'runner';
  reporterName: string;
  taskId?: string;
}

export function IncidentReportModal({
  isOpen,
  onClose,
  reporterId,
  reporterRole,
  reporterName,
  taskId,
}: IncidentReportModalProps) {
  const [incidentType, setIncidentType] = useState<string>('safety_concern');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return;

    setIsSubmitting(true);
    try {
      await addDoc(collection(db, 'incident_reports'), {
        reporterId,
        reporterRole,
        reporterName,
        taskId: taskId || 'GENERAL-INQUIRY',
        incidentType,
        description: description.trim(),
        status: 'pending_ops_review',
        createdAt: serverTimestamp(),
      });

      setSubmittedSuccess(true);
      setTimeout(() => {
        setSubmittedSuccess(false);
        setDescription('');
        onClose();
      }, 2500);
    } catch (err) {
      console.error('[IncidentReportModal] Failed to submit incident report:', err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="incident-report-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 text-slate-900">
        {/* Header */}
        <div className="bg-rose-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-rose-800 text-white">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 id="incident-report-title" className="text-base font-extrabold text-white">
                Report Safety Incident or Dispute
              </h3>
              <p className="text-[11px] text-rose-200">
                TUMA Operations Emergency Triage — Confidential
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-rose-800 text-slate-200 transition-colors cursor-pointer"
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
              <h4 className="text-lg font-extrabold text-slate-900">Incident Report Received</h4>
              <p className="text-xs text-slate-600 max-w-sm mx-auto">
                Your report has been securely logged and prioritized for immediate review by TUMA Operations Management.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  Use this form to report safety concerns, misconduct, delivery accidents, or urgent payment disputes. All reports are investigated promptly.
                </span>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-900 mb-1">
                  Incident Category
                </label>
                <select
                  value={incidentType}
                  onChange={(e) => setIncidentType(e.target.value)}
                  className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-rose-600 focus:ring-2 focus:ring-rose-600/20 outline-none"
                >
                  <option value="safety_concern">Safety or Harassment Concern</option>
                  <option value="delivery_accident">Delivery Accident or Damaged Item</option>
                  <option value="theft_misconduct">Theft or Serious Misconduct</option>
                  <option value="payment_dispute">Urgent Financial / Payment Dispute</option>
                  <option value="other_dispute">Other Urgent Issue</option>
                </select>
              </div>

              {taskId && (
                <div className="text-xs font-bold text-slate-600 font-mono bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                  Associated Errand ID: <span className="text-slate-900">{taskId}</span>
                </div>
              )}

              <div>
                <label htmlFor="incident-description" className="block text-xs font-extrabold text-slate-900 mb-1">
                  Detailed Description
                </label>
                <textarea
                  id="incident-description"
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Provide clear details of what happened, when, and who was involved..."
                  className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-600 focus:ring-2 focus:ring-rose-600/20 outline-none"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || !description.trim()}
                  className="w-full min-h-[48px] rounded-2xl bg-rose-800 hover:bg-rose-900 disabled:opacity-50 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="h-4 w-4" />
                  <span>{isSubmitting ? 'Submitting Report…' : 'Submit Incident Report to Operations'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
