/**
 * TUMA "Ask Tuma" AI Assistant Widget
 * Floats on pages, recognizes user roles, queries the server-side Gemini endpoint (/api/ask-tuma),
 * and escalates to Operations via Firestore support_tickets. Supports two-way customer-admin conversation.
 */

import React, { useState, useEffect, useCallback } from 'react';
import { X, Send, Bot, AlertCircle, CheckCircle2, ArrowRight, Loader2, MessageSquare } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isActiveOpsAdminProfile } from '../../lib/opsAuthorization';
import {
  AskTumaChatMessage,
  AskTumaRole,
  AskTumaServiceError,
  SupportTicketRecord,
  escalateAskTumaConversation,
  fetchUserSupportTickets,
  sendCustomerSupportMessage,
  sendAskTumaMessage,
} from '../../services/askTuma.service';

export function AskTumaAssistant() {
  const { user, profile, isAuthenticated, isPrototypeSession, emailVerified } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<AskTumaChatMessage[]>([
    {
      id: 'm-1',
      sender: 'ai',
      text: 'Moni! I am Ask Tuma, your TUMA help assistant. How can I help you with errands, runner verification, or pricing across Malawi today?',
      time: 'Just now',
    },
  ]);
  const [activeTicket, setActiveTicket] = useState<SupportTicketRecord | null>(null);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isEscalating, setIsEscalating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [escalationSuccess, setEscalationSuccess] = useState(false);

  const isAdminUser =
    isAuthenticated && !isPrototypeSession && isActiveOpsAdminProfile(profile);
  const userRole: AskTumaRole = isAdminUser
    ? 'admin'
    : profile?.role === 'runner'
      ? 'runner'
      : isAuthenticated
        ? 'customer'
        : 'visitor';
  const roleBadgeLabel =
    userRole === 'admin'
      ? 'Admin'
      : userRole === 'runner'
        ? 'Runner'
        : userRole === 'customer'
          ? 'Customer'
          : 'Visitor';

  const loadUserTickets = useCallback(async () => {
    if (!isAuthenticated || isPrototypeSession || !user?.uid) return;
    try {
      const tickets = await fetchUserSupportTickets(user.uid);
      const active = tickets.find((t) => t.status !== 'resolved');
      if (active) {
        setActiveTicket(active);
        // Build message stream from ticket
        const thread: AskTumaChatMessage[] = [
          {
            id: 't-init',
            sender: 'ai',
            text: `[Escalated Support Ticket #${active.id.slice(-6)}] — Status: ${active.status.replace(/_/g, ' ')}\n\nOriginal Transcript:\n${active.chatHistory}`,
            time: 'Escalated',
          },
        ];
        if (active.adminReply) {
          thread.push({
            id: 't-admin-reply',
            sender: 'admin',
            text: `Admin (${active.repliedByName || 'Operations'}): ${active.adminReply}`,
            time: 'Admin Reply',
          });
        }
        if (Array.isArray(active.messages)) {
          for (const msg of active.messages) {
            thread.push({
              id: msg.id,
              sender: msg.sender === 'admin' ? 'admin' : 'user',
              text: msg.text,
              time: new Date(msg.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
          }
        }
        setMessages(thread);
      }
    } catch (err) {
      console.warn('[AskTumaAssistant] Failed to load user tickets:', err);
    }
  }, [isAuthenticated, isPrototypeSession, user?.uid]);

  useEffect(() => {
    if (isOpen) {
      loadUserTickets();
    }
  }, [isOpen, loadUserTickets]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isLoading) return;

    setErrorMessage(null);
    const userMsg: AskTumaChatMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    if (activeTicket) {
      // Send message to active support ticket
      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
      setIsLoading(true);
      try {
        await sendCustomerSupportMessage(activeTicket.id, trimmed, user?.uid || '');
        await loadUserTickets();
      } catch (err) {
        const friendly =
          err instanceof AskTumaServiceError
            ? err.message
            : 'Failed to send support message. Please try again.';
        setErrorMessage(friendly);
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Standard AI Chat
    const priorHistory = messages;
    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsLoading(true);

    try {
      const result = await sendAskTumaMessage({
        message: trimmed,
        history: priorHistory,
        userRole,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: result.reply,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          sources: result.sources,
        },
      ]);
    } catch (err) {
      const friendly =
        err instanceof AskTumaServiceError
          ? err.message
          : 'Ask Tuma is currently unavailable. Please try again or escalate to TUMA Operations.';
      setErrorMessage(friendly);
    } finally {
      setIsLoading(false);
    }
  };

  const handleEscalateToAdmin = async () => {
    if (isEscalating || activeTicket) return;
    setErrorMessage(null);

    if (!isAuthenticated || isPrototypeSession || !user?.uid) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          sender: 'ai',
          text: 'Please sign in to your TUMA account to log a support ticket, or email support@tumamw.com directly.',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      return;
    }

    if (!isAdminUser && !emailVerified) {
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${Date.now()}`,
          sender: 'ai',
          text: 'Please verify your email address in your account dialog before logging a support ticket, or email support@tumamw.com directly.',
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      return;
    }

    setIsEscalating(true);
    try {
      const ticketId = await escalateAskTumaConversation({
        isAuthenticated,
        isPrototypeSession,
        emailVerified,
        user,
        userRole,
        messages,
      });

      await loadUserTickets();
      setEscalationSuccess(true);
      setTimeout(() => setEscalationSuccess(false), 5000);
    } catch (err) {
      const friendly =
        err instanceof AskTumaServiceError
          ? err.message
          : 'We could not submit your support ticket right now. Please try again or email support@tumamw.com.';
      setErrorMessage(friendly);
    } finally {
      setIsEscalating(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 font-sans">
      {!isOpen ? (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="group flex items-center gap-2.5 bg-emerald-700 hover:bg-emerald-800 text-white px-5 py-3.5 rounded-full shadow-2xl transition-all duration-200 hover:scale-105 cursor-pointer border border-emerald-500/40"
          aria-label="Open Ask Tuma Assistant"
        >
          <div className="relative">
            <Bot className="h-6 w-6 text-white" />
            <span className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-emerald-400 border-2 border-emerald-800 animate-ping" />
          </div>
          <div className="text-left">
            <div className="text-xs font-black tracking-wide leading-tight">Ask Tuma</div>
            <div className="text-[10px] text-emerald-200 font-medium">AI Assistant & Help</div>
          </div>
        </button>
      ) : (
        <div className="w-[360px] sm:w-[400px] h-[520px] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
          {/* Header */}
          <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 text-white p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-2xl bg-emerald-700 flex items-center justify-center shadow-md">
                <Bot className="h-5 w-5 text-white" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-black text-white font-heading">Ask Tuma</h3>
                  <span className="bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 text-[9px] font-extrabold px-2 py-0.5 rounded-full uppercase">
                    [{roleBadgeLabel}]
                  </span>
                </div>
                <p className="text-[10px] text-emerald-200">
                  {activeTicket ? `Active Support Ticket (#${activeTicket.id.slice(-6)})` : 'AI System Expert & Escalation Support'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-2 rounded-full hover:bg-white/10 text-white transition-colors cursor-pointer"
              aria-label="Close assistant"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages Scroll Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50 text-xs">
            {activeTicket && (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-900 font-semibold text-[11px] flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>Connected to Operations Support. Status: <strong className="uppercase">{activeTicket.status.replace(/_/g, ' ')}</strong></span>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl p-3.5 space-y-2 ${
                    m.sender === 'user'
                      ? 'bg-emerald-700 text-white rounded-br-xs'
                      : m.sender === 'admin'
                        ? 'bg-sky-50 text-sky-950 border border-sky-200 shadow-xs rounded-bl-xs'
                        : 'bg-white text-slate-800 border border-slate-200/80 shadow-xs rounded-bl-xs'
                  }`}
                >
                  <p className="leading-relaxed whitespace-pre-line">{m.text}</p>
                  {m.actionLink && (
                    <a
                      href={m.actionLink.url}
                      className="inline-flex items-center gap-1 mt-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white font-extrabold text-[11px] hover:bg-slate-800 transition-colors shadow-xs"
                    >
                      <span>{m.actionLink.label}</span>
                      <ArrowRight className="h-3 w-3" />
                    </a>
                  )}
                  {m.sources && m.sources.length > 0 && (
                    <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] space-y-1">
                      <span className="font-bold text-slate-400 uppercase tracking-wider block text-[9px]">Verified Sources:</span>
                      <div className="flex flex-wrap gap-1">
                        {m.sources.map((src, i) => (
                          <a
                            key={i}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-800 px-2.5 py-1 rounded-xl border border-slate-200 transition-colors font-medium truncate max-w-[260px]"
                          >
                            <span>🔗</span>
                            <span className="truncate">{src.title}</span>
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  <div
                    className={`text-[9px] text-right ${
                      m.sender === 'user' ? 'text-emerald-200' : 'text-slate-400'
                    }`}
                  >
                    {m.time}
                  </div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="max-w-[82%] rounded-2xl rounded-bl-xs p-3 bg-white text-slate-600 border border-slate-200/80 shadow-xs flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                  <span>{activeTicket ? 'Sending support message...' : 'Ask Tuma is thinking...'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Error Notice */}
          {errorMessage && (
            <div role="alert" className="mx-4 mt-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900 font-semibold flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Escalation Success Notice */}
          {escalationSuccess && (
            <div role="alert" className="mx-4 mt-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Support ticket logged for TUMA Operations review. Email support@tumamw.com if urgent.</span>
            </div>
          )}

          {/* Bottom Action / Input Bar */}
          <div className="p-3 bg-white border-t border-slate-200 space-y-2">
            {!activeTicket && (
              <div className="flex items-center justify-between text-[11px] px-1">
                <span className="text-slate-500">Need human help?</span>
                <button
                  type="button"
                  onClick={handleEscalateToAdmin}
                  disabled={isEscalating}
                  className="text-emerald-700 hover:text-emerald-900 disabled:opacity-50 font-bold underline cursor-pointer"
                >
                  {isEscalating ? 'Logging ticket...' : 'Escalate to Operations Admin'}
                </button>
              </div>
            )}

            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                disabled={isLoading}
                maxLength={1500}
                placeholder={activeTicket ? 'Type a reply to Operations Support...' : 'Ask about pricing, runners, or tasks...'}
                className="flex-1 rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!inputText.trim() || isLoading}
                className="p-2.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white shadow-sm cursor-pointer transition-colors"
                aria-label="Send message"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
