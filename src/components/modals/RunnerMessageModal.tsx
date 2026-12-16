/**
 * TUMA Secure In-App Messaging Modal (48-Hour Expiration Rule)
 * Strict in-platform communication. No external WhatsApp redirection.
 */

import React, { useState } from 'react';
import { X, Send, ShieldCheck, CheckCircle2, MessageSquare, AlertCircle, Clock } from 'lucide-react';
import { PublicRunnerProfile } from '../../types';
import { NotificationService } from '../../services/notification.service';
import { isDemoModeAllowed } from '../../lib/workspaceAccess';

interface RunnerMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  runner: PublicRunnerProfile | null;
  onOpenHireModal?: (runner?: PublicRunnerProfile) => void;
}

export function RunnerMessageModal({
  isOpen,
  onClose,
  runner,
  onOpenHireModal,
}: RunnerMessageModalProps) {
  const [messageText, setMessageText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);

  // Prototype-only: NotificationService does not deliver messages yet.
  // Hidden in production until a real messaging service backs this modal.
  if (!isOpen || !runner || !isDemoModeAllowed()) return null;

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim()) return;

    setIsSending(true);
    try {
      // 48-Hour message expiration calculation
      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();

      await NotificationService.sendTaskUpdate({
        recipientPhone: '+265991234567',
        channel: 'in_app_push',
        title: `New In-App Message (Expires in 48h)`,
        body: messageText,
      });

      console.log('[RunnerMessageModal] Message sent with 48h expiration:', expiresAt);

      setSentSuccess(true);
      setTimeout(() => {
        setSentSuccess(false);
        setMessageText('');
        onClose();
      }, 2000);
    } catch (err) {
      console.error('[RunnerMessageModal] Message send error:', err);
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="runner-message-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="bg-emerald-800 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative h-12 w-12 rounded-2xl bg-slate-900 overflow-hidden border border-emerald-400/40 shrink-0">
              {runner.avatarUrl ? (
                <img
                  src={runner.avatarUrl}
                  alt={runner.displayName}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center font-black text-emerald-300">
                  {runner.displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
            <div>
              <h3 id="runner-message-modal-title" className="text-base font-extrabold text-white">
                Message {runner.displayName}
              </h3>
              <div className="flex items-center gap-1 text-[11px] font-bold text-emerald-200">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Verified TUMA Runner · {runner.cityHub}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-emerald-700 text-white transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-5">
          {sentSuccess ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto animate-bounce" />
              <h4 className="text-lg font-extrabold text-slate-900">Message Sent Securely!</h4>
              <p className="text-xs text-slate-600">
                In-app messages are automatically deleted after 48 hours for privacy.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSendMessage} className="space-y-4">
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-bold text-emerald-900">
                <Clock className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Privacy Rule: In-app messages are automatically deleted after 48 hours.</span>
              </div>

              <div>
                <label htmlFor="runner-message-text" className="block text-xs font-extrabold text-slate-900 mb-1">
                  Secure In-App Inquiry
                </label>
                <textarea
                  id="runner-message-text"
                  rows={4}
                  required
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder={`Hi ${runner.displayName}, are you available in ${runner.cityHub} for an errand today?`}
                  className="w-full rounded-2xl border border-slate-300 p-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-[11px] text-amber-800 font-medium">
                <AlertCircle className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <span>
                  All communication stays inside TUMA. External contact sharing is restricted to protect customer and runner security.
                </span>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={isSending || !messageText.trim()}
                  className="flex-1 min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Send className="h-4 w-4" />
                  <span>{isSending ? 'Sending…' : `Send In-App Message`}</span>
                </button>

                {onOpenHireModal && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHireModal(runner);
                    }}
                    className="min-h-[48px] rounded-2xl border-2 border-emerald-700 text-emerald-800 hover:bg-emerald-50 font-extrabold text-xs py-3 px-4 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <span>Hire Now</span>
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
