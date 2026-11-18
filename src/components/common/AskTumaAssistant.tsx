/**
 * TUMA "Ask Tuma" AI Assistant Widget
 * Floats on pages, recognizes user roles, answers system questions, and escalates to admins with direct routing to /login_admin.
 */

import React, { useState } from 'react';
import { MessageSquare, X, Send, Bot, User, ShieldAlert, CheckCircle2, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { EmailService } from '../../services/email.service';

interface Message {
  id: string;
  sender: 'ai' | 'user' | 'admin';
  text: string;
  time: string;
  actionLink?: { label: string; url: string };
}

export function AskTumaAssistant() {
  const { user, profile, isAuthenticated } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'm-1',
      sender: 'ai',
      text: 'Moni! I am Ask Tuma, your intelligent assistant. How can I help you with errands, runner verification, or pricing across Malawi today?',
      time: 'Just now',
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isEscalated, setIsEscalated] = useState(false);
  const [escalationSuccess, setEscalationSuccess] = useState(false);

  const userRole = profile?.role || (isAuthenticated ? 'customer' : 'visitor');
  const roleBadgeLabel = userRole === 'runner' ? 'Runner' : userRole === 'customer' ? 'Customer' : 'Visitor';
  const isAdminUser = userRole === 'admin' || userRole === 'super_admin' || userRole === 'operations_admin' || user?.email?.includes('admin');

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    const userMsg: Message = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    const query = inputText.trim().toLowerCase();
    setInputText('');

    setTimeout(() => {
      let aiReply = 'TUMA connects you with vetted runners across Lilongwe, Blantyre, Zomba, and Mzuzu. You can request a runner starting from K5,000 for shopping, documents, or deliveries!';

      if (query.includes('price') || query.includes('cost') || query.includes('fee')) {
        aiReply = 'TUMA pricing starts from K5,000 (minimum base service fee) depending on the errand category. All fees are clearly displayed in Malawian Kwacha (MWK) before you confirm.';
      } else if (query.includes('runner') || query.includes('apply') || query.includes('verify')) {
        aiReply = 'To become a runner, tap "Become a Runner" on the homepage, complete your registration, submit your National ID for Didit verification, and wait for Operations approval.';
      } else if (query.includes('pin') || query.includes('handover') || query.includes('delivery')) {
        aiReply = 'Packages are secured with a 4-digit handover PIN. Your runner will only release the package when you provide this PIN upon physical delivery.';
      } else if (query.includes('pay') || query.includes('wallet') || query.includes('paychangu')) {
        aiReply = 'TUMA supports secure digital wallet top-ups and PayChangu payments. Funds are kept in escrow until tasks are completed.';
      }

      setMessages([
        ...updatedMessages,
        {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: aiReply,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }, 600);
  };

  const handleEscalateToAdmin = async () => {
    setIsEscalated(true);
    try {
      const chatTranscript = messages.map(m => `${m.sender.toUpperCase()}: ${m.text}`).join('\n');

      await addDoc(collection(db, 'support_tickets'), {
        userId: user?.uid || 'anonymous-visitor',
        userRole,
        userEmail: user?.email || 'visitor@tumamw.com',
        chatHistory: chatTranscript,
        status: 'pending_admin_review',
        createdAt: serverTimestamp(),
      });

      await EmailService.sendTransactionalEmail({
        recipientName: 'TUMA Operations',
        recipientEmail: 'support@tumamw.com',
        subject: `New Bot Escalation from [${roleBadgeLabel}]`,
        title: 'Ask Tuma Bot Escalation',
        message: `An inquiry was escalated from the Ask Tuma AI assistant by a ${roleBadgeLabel} (${user?.email || 'Guest'}).\n\nChat Transcript:\n${chatTranscript}`,
      });

      const escalationReply: Message = {
        id: `msg-${Date.now()}`,
        sender: 'ai',
        text: '✅ Your request has been successfully escalated to TUMA Operations Admin. An administrator will review your transcript and reply via support@tumamw.com.',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        actionLink: {
          label: isAdminUser ? 'Open Admin Command Center' : 'Go to Admin Login Portal (/login_admin)',
          url: '/login_admin',
        },
      };

      setMessages(prev => [...prev, escalationReply]);
      setEscalationSuccess(true);
      setTimeout(() => setEscalationSuccess(false), 5000);

      // Instantly redirect if admin
      if (isAdminUser) {
        setTimeout(() => {
          window.location.href = '/login_admin';
        }, 1200);
      }
    } catch (err) {
      console.error('[AskTumaAssistant] Escalation error:', err);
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
            <div className="text-xs font-black tracking-wide leading-tight">Ask Tuma 🤖</div>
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
                <p className="text-[10px] text-emerald-200">AI System Expert & Escalation Support</p>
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
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl p-3.5 space-y-2 ${
                    m.sender === 'user'
                      ? 'bg-emerald-700 text-white rounded-br-xs'
                      : 'bg-white text-slate-800 border border-slate-200/80 shadow-xs rounded-bl-xs'
                  }`}
                >
                  <p className="leading-relaxed">{m.text}</p>
                  {m.actionLink && (
                    <a
                      href={m.actionLink.url}
                      className="inline-flex items-center gap-1 mt-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white font-extrabold text-[11px] hover:bg-slate-800 transition-colors shadow-xs"
                    >
                      <span>{m.actionLink.label}</span>
                      <ArrowRight className="h-3 w-3" />
                    </a>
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
          </div>

          {/* Escalation Success Notice */}
          {escalationSuccess && (
            <div role="alert" className="mx-4 mb-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Issue escalated! Check support@tumamw.com or /login_admin</span>
            </div>
          )}

          {/* Bottom Action / Input Bar */}
          <div className="p-3 bg-white border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-[11px] px-1">
              <span className="text-slate-500">Need human help?</span>
              <button
                type="button"
                onClick={handleEscalateToAdmin}
                className="text-emerald-700 hover:text-emerald-900 font-bold underline cursor-pointer"
              >
                Escalate to Operations Admin
              </button>
            </div>

            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Ask about pricing, runners, or tasks..."
                className="flex-1 rounded-2xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
              />
              <button
                type="submit"
                disabled={!inputText.trim()}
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
