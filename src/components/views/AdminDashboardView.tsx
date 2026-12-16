/**
 * TUMA Dedicated Admin Dashboard & Unified Sign-In View (/admin and /login_admin)
 * Uses unified Firebase Authentication, fail-closed Firestore /users/{uid} role verification,
 * and server-side super_admin administrator management.
 */

import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Users,
  Activity,
  Star,
  AlertCircle,
  CheckCircle2,
  LogOut,
  Sliders,
  MessageSquare,
  Send,
  KeyRound,
  RefreshCw,
  UserPlus,
  UserX,
  UserCheck,
  Loader2,
  History,
  Briefcase,
  ExternalLink,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  ADMIN_ASSIGNABLE_ROLES,
  OpsAdminRole,
  resolveAuthorizedOpsActor,
  resolveAuthorizedSuperAdminActor,
} from '../../lib/opsAuthorization';
import {
  AdminAccountRecord,
  AdminAuditLogRecord,
  AdminManagementService,
} from '../../services/adminManagement.service';
import { OnlineServiceService } from '../../services/onlineService.service';
import { OnlineProviderApplicationStatus, OnlineServiceProviderProfile } from '../../types';
import { SharedAuthPanel } from '../auth/SharedAuthPanel';
import { arrayUnion, collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';

interface AdminDashboardViewProps {
  onReturnToHome: () => void;
  /** Opens the existing runner-applications management UI (AdminPortalModal). */
  onOpenRunnerApplications?: () => void;
}

const ROLE_LABELS: Record<OpsAdminRole, string> = {
  operations_admin: 'Operations Admin',
  admin: 'Admin',
  super_admin: 'Super Admin',
  financial_admin: 'Financial Admin',
};

export function AdminDashboardView({ onReturnToHome, onOpenRunnerApplications }: AdminDashboardViewProps) {
  const { user, profile, loading, isAuthenticated, isPrototypeSession, signOut, refreshProfile } =
    useAuth();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'operations' | 'support_chat' | 'quality' | 'online_providers' | 'manage_admins'
  >('overview');

  // Operational records from Firestore
  const [incidentReports, setIncidentReports] = useState<any[]>([]);
  const [ratingAppeals, setRatingAppeals] = useState<any[]>([]);
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [adminReplyText, setAdminReplyText] = useState('');
  const [replyFeedback, setReplyFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Online Provider Applications state
  const [providerApps, setProviderApps] = useState<OnlineServiceProviderProfile[]>([]);
  const [providerNotesByUid, setProviderNotesByUid] = useState<Record<string, string>>({});
  const [mutatingProviderUid, setMutatingProviderUid] = useState<string | null>(null);
  const [providerFeedback, setProviderFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Super Admin Management state (real backend data)
  const [adminUsers, setAdminUsers] = useState<AdminAccountRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogRecord[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(false);
  const [adminsError, setAdminsError] = useState<string | null>(null);

  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<OpsAdminRole>('operations_admin');
  const [sendResetOnAssign, setSendResetOnAssign] = useState(true);
  const [isMutatingAdmin, setIsMutatingAdmin] = useState(false);
  const [adminActionBanner, setAdminActionBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    message: string;
  } | null>(null);

  const opsAuth = resolveAuthorizedOpsActor({
    user,
    profile,
    isAuthenticated,
    isPrototypeSession,
  });

  const superAdminAuth = resolveAuthorizedSuperAdminActor({
    user,
    profile,
    isAuthenticated,
    isPrototypeSession,
  });

  const isAuthorizedAdmin = opsAuth.ok;
  const isSuperAdmin = superAdminAuth.ok;

  useEffect(() => {
    if (!isAuthorizedAdmin) return;

    let active = true;
    const fetchAdminData = async () => {
      try {
        const ticketsQuery = (opsAuth.actor.role as string) === 'financial_admin'
          ? query(collection(db, 'support_tickets'), where('category', '==', 'financial'))
          : collection(db, 'support_tickets');

        const [incidentsSnap, appealsSnap, ticketsSnap, onlineApps] = await Promise.all([
          getDocs(collection(db, 'incident_reports')),
          getDocs(collection(db, 'rating_appeals')),
          getDocs(ticketsQuery),
          OnlineServiceService.listProviderApplications().catch(() => [] as OnlineServiceProviderProfile[]),
        ]);

        if (active) {
          setIncidentReports(incidentsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
          setRatingAppeals(appealsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
          setSupportTickets(ticketsSnap.docs.map((d) => ({ id: d.id, ...d.data() })));
          setProviderApps(onlineApps);
          const initialNotes: Record<string, string> = {};
          onlineApps.forEach((app) => {
            if (app.adminNotes) initialNotes[app.uid] = app.adminNotes;
          });
          setProviderNotesByUid(initialNotes);
        }
      } catch (err) {
        console.warn('[AdminDashboardView] Firestore collections read note:', err);
        if (active) {
          setReplyFeedback({
            type: 'error',
            message: 'Could not load dashboard data. Check your connection and permissions, then reopen this dashboard.',
          });
        }
      }
    };

    fetchAdminData();
    return () => {
      active = false;
    };
  }, [isAuthorizedAdmin]);

  const handleUpdateProviderStatus = async (
    app: OnlineServiceProviderProfile,
    nextStatus: OnlineProviderApplicationStatus
  ) => {
    if (!isAuthorizedAdmin) return;
    setMutatingProviderUid(app.uid);
    setProviderFeedback(null);
    try {
      const note = (providerNotesByUid[app.uid] || '').trim();
      await OnlineServiceService.updateApplicationStatus(app.uid, nextStatus, note);
      setProviderApps((prev) =>
        prev.map((item) =>
          item.uid === app.uid
            ? { ...item, status: nextStatus, adminNotes: note, updatedAt: new Date().toISOString() }
            : item
        )
      );
      setProviderFeedback({
        type: 'success',
        message:
          nextStatus === 'approved'
            ? `Approved ${app.professionalDisplayName} and published their public online provider profile.`
            : `Updated ${app.professionalDisplayName} application status to "${nextStatus.replace('_', ' ')}".`,
      });
    } catch (err: any) {
      setProviderFeedback({
        type: 'error',
        message: err?.message || 'Unable to update online provider application status.',
      });
    } finally {
      setMutatingProviderUid(null);
    }
  };

  const loadAdminDirectory = useCallback(async () => {
    if (!isSuperAdmin) return;
    setAdminsLoading(true);
    setAdminsError(null);
    try {
      const data = await AdminManagementService.listAdmins();
      setAdminUsers(data.admins || []);
      setAuditLogs(data.auditLogs || []);
    } catch (err: any) {
      setAdminsError(err?.message || 'Unable to load administrator accounts from server.');
    } finally {
      setAdminsLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (isSuperAdmin && activeTab === 'manage_admins') {
      loadAdminDirectory();
    }
  }, [isSuperAdmin, activeTab, loadAdminDirectory]);

  useEffect(() => {
    if (!isSuperAdmin && activeTab === 'manage_admins') {
      setActiveTab('overview');
    }
  }, [isSuperAdmin, activeTab]);

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminReplyText.trim() || !selectedTicket || !opsAuth.ok) return;

    setReplyFeedback(null);
    try {
      const replyContent = adminReplyText.trim();
      const newMsg = {
        id: `msg-${Date.now()}`,
        sender: 'admin',
        text: replyContent,
        createdAt: new Date().toISOString(),
      };
      await updateDoc(doc(db, 'support_tickets', selectedTicket.id), {
        status: 'replied',
        adminReply: replyContent,
        repliedByUid: opsAuth.actor.uid,
        repliedByName: opsAuth.actor.fullName,
        repliedAt: serverTimestamp(),
        messages: arrayUnion(newMsg),
      });
      setSupportTickets((prev) =>
        prev.map((t) =>
          t.id === selectedTicket.id
            ? {
                ...t,
                status: 'replied',
                adminReply: replyContent,
                messages: [...(t.messages || []), newMsg],
              }
            : t
        )
      );
      setSelectedTicket((prev: any) =>
        prev
          ? {
              ...prev,
              status: 'replied',
              adminReply: replyContent,
              messages: [...(prev.messages || []), newMsg],
            }
          : prev
      );
      setAdminReplyText('');
      setReplyFeedback({
        type: 'success',
        message: 'Reply saved to support ticket in Firestore.',
      });
    } catch (err: any) {
      setReplyFeedback({
        type: 'error',
        message: err?.message || 'Failed to save support ticket reply.',
      });
    }
  };

  const handleClaimTicket = async (ticket: any) => {
    if (!opsAuth.ok) return;
    setReplyFeedback(null);
    try {
      const token = auth.currentUser ? await auth.currentUser.getIdToken() : '';
      const res = await fetch('/api/claim-support-ticket', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ticketId: ticket.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(typeof data.message === 'string' && data.message ? data.message : 'Failed to claim support ticket.');
      }
      const claimedName = data.claimedByName || opsAuth.actor.fullName;
      setSupportTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? { ...t, claimedByUid: opsAuth.actor.uid, claimedByName: claimedName, status: 'in_progress' }
            : t
        )
      );
      if (selectedTicket?.id === ticket.id) {
        setSelectedTicket((prev: any) =>
          prev ? { ...prev, claimedByUid: opsAuth.actor.uid, claimedByName: claimedName, status: 'in_progress' } : prev
        );
      }
      setReplyFeedback({
        type: 'success',
        message: `Successfully claimed support ticket #${ticket.id.slice(-6)}.`,
      });
    } catch (err: any) {
      setReplyFeedback({
        type: 'error',
        message: err?.message || 'Failed to claim support ticket.',
      });
    }
  };

  const authorizedTickets = supportTickets.filter((ticket) => {
    if (!opsAuth.ok) return false;
    const role = opsAuth.actor.role as string;
    const cat = ticket.category || 'general';
    if (role === 'super_admin') return true;
    if (role === 'financial_admin') return cat === 'financial';
    if (role === 'admin') return ['general', 'operational'].includes(cat);
    if (role === 'operations_admin') return ['general', 'operational', 'runner'].includes(cat);
    return false;
  });

  const handleAssignAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !newAdminEmail.trim()) return;

    setIsMutatingAdmin(true);
    setAdminActionBanner(null);
    try {
      const result = await AdminManagementService.assignAdminRole(
        newAdminEmail.trim(),
        newAdminRole,
        { sendPasswordReset: sendResetOnAssign }
      );
      setNewAdminEmail('');
      await loadAdminDirectory();

      if (sendResetOnAssign) {
        if (result.passwordResetInitiated) {
          setAdminActionBanner({
            type: 'success',
            message: `Assigned ${ROLE_LABELS[result.role]} to ${result.email} and initiated a Firebase password reset email.`,
          });
        } else {
          setAdminActionBanner({
            type: 'warning',
            message: `Assigned ${ROLE_LABELS[result.role]} to ${result.email}, but Firebase password reset email did not complete (${result.passwordResetError || 'check Firebase Auth email configuration'}).`,
          });
        }
      } else {
        setAdminActionBanner({
          type: 'success',
          message: `Assigned ${ROLE_LABELS[result.role]} to ${result.email}.`,
        });
      }
    } catch (err: any) {
      setAdminActionBanner({
        type: 'error',
        message: err?.message || 'Could not assign administrator role.',
      });
    } finally {
      setIsMutatingAdmin(false);
    }
  };

  const handleRoleChange = async (admin: AdminAccountRecord, role: OpsAdminRole) => {
    if (!isSuperAdmin || admin.role === role) return;
    setIsMutatingAdmin(true);
    setAdminActionBanner(null);
    try {
      const result = await AdminManagementService.assignAdminRole(admin.email, role, {
        sendPasswordReset: false,
      });
      await loadAdminDirectory();
      setAdminActionBanner({
        type: 'success',
        message: `Updated ${result.email} to ${ROLE_LABELS[result.role]}.`,
      });
    } catch (err: any) {
      setAdminActionBanner({
        type: 'error',
        message: err?.message || 'Could not update administrator role.',
      });
    } finally {
      setIsMutatingAdmin(false);
    }
  };

  const handleToggleAdminStatus = async (admin: AdminAccountRecord) => {
    if (!isSuperAdmin) return;
    const nextStatus = admin.accountStatus === 'active' ? 'disabled' : 'active';
    setIsMutatingAdmin(true);
    setAdminActionBanner(null);
    try {
      const result = await AdminManagementService.updateAdminStatus(admin.uid, nextStatus, {
        sendPasswordResetOnReactivate: nextStatus === 'active',
      });
      await loadAdminDirectory();

      if (nextStatus === 'active') {
        setAdminActionBanner({
          type: result.passwordResetInitiated ? 'success' : 'warning',
          message: result.passwordResetInitiated
            ? `Reactivated ${admin.email} and initiated a Firebase password reset email.`
            : `Reactivated ${admin.email}. Password reset email was not sent automatically (${result.passwordResetError || 'use Send Password Reset if needed'}).`,
        });
      } else {
        setAdminActionBanner({
          type: 'success',
          message: `Deactivated administrator access for ${admin.email}.`,
        });
      }
    } catch (err: any) {
      setAdminActionBanner({
        type: 'error',
        message: err?.message || 'Could not update administrator status.',
      });
    } finally {
      setIsMutatingAdmin(false);
    }
  };

  const handleSendPasswordReset = async (email: string) => {
    if (!isSuperAdmin || !email) return;
    setIsMutatingAdmin(true);
    setAdminActionBanner(null);
    try {
      const outcome = await AdminManagementService.sendAdminPasswordReset(email);
      if (outcome.initiated) {
        setAdminActionBanner({
          type: 'success',
          message: `Firebase password reset email requested for ${email}.`,
        });
      } else {
        setAdminActionBanner({
          type: 'warning',
          message: outcome.error || `Could not initiate password reset for ${email}.`,
        });
      }
    } finally {
      setIsMutatingAdmin(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-white">
        <div className="flex items-center gap-3 text-sm font-bold text-slate-300">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-400" />
          <span>Verifying TUMA account profile…</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || isPrototypeSession) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
          <div className="bg-emerald-900 text-white p-7 text-center space-y-2">
            <div className="inline-flex h-12 w-12 rounded-2xl bg-emerald-700 text-white items-center justify-center mx-auto shadow-md">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-black tracking-tight text-white font-heading">
              TUMA Admin Portal
            </h1>
            <p className="text-xs text-emerald-200 font-medium">
              Sign in with your authorized TUMA Firebase account
            </p>
          </div>

          <div className="p-6 space-y-4">
            {isPrototypeSession && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium"
              >
                Demo/prototype sessions cannot access the Admin Command Center. Sign in with a verified Firebase administrator account.
              </div>
            )}

            <SharedAuthPanel
              initialMode="login"
              allowRegistration={false}
              submitLabel="Sign In to Admin Portal"
              onSuccess={() => {
                refreshProfile();
              }}
            />

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={onReturnToHome}
                className="text-xs font-bold text-slate-600 hover:text-emerald-700 cursor-pointer"
              >
                ← Return to TUMA Customer Home
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!opsAuth.ok) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 text-slate-100 rounded-3xl p-8 border border-slate-800 shadow-2xl text-center space-y-5">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-400 border border-rose-500/20 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-black text-white font-heading">Access Restricted</h1>
            <p className="text-xs text-slate-300 leading-relaxed">{opsAuth.error}</p>
          </div>
          <div className="p-3.5 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-left space-y-1.5">
            <div className="text-slate-400">
              Account: <strong className="text-slate-100">{user?.email || user?.uid}</strong>
            </div>
            <div className="text-slate-400">
              Profile Role:{' '}
              <span className="font-mono text-amber-400 font-bold uppercase">
                {profile?.role || 'missing'}
              </span>
            </div>
            <div className="text-slate-400">
              Account Status:{' '}
              <span className="font-mono text-rose-400 font-bold uppercase">
                {profile?.accountStatus || 'unknown'}
              </span>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={onReturnToHome}
              className="flex-1 py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-100 cursor-pointer border border-slate-700"
            >
              Return Home
            </button>
            <button
              type="button"
              onClick={() => signOut()}
              className="flex-1 py-2.5 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-xs font-bold text-white cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900">
      <header className="bg-slate-900 text-white px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 shadow-md">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-emerald-600 flex items-center justify-center font-black text-white shrink-0">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                TUMA Admin Command Center
              </span>
              <span className="bg-emerald-950 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase">
                {opsAuth.actor.role.replace('_', ' ')}
              </span>
              <span className="bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold px-2 py-0.5 rounded-full">
                Firebase Authenticated
              </span>
            </div>
            <h2 className="text-lg font-black text-white">
              Welcome, {opsAuth.actor.fullName}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReturnToHome}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition-colors cursor-pointer"
          >
            Customer View
          </button>
          <button
            type="button"
            onClick={() => signOut()}
            className="px-4 py-2 rounded-xl bg-rose-900/40 hover:bg-rose-900 text-xs font-extrabold text-rose-200 transition-colors cursor-pointer flex items-center gap-1.5"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <nav
        className="bg-white border-b border-slate-200 px-6 flex items-center gap-2 overflow-x-auto text-xs font-extrabold"
        aria-label="Admin Sections"
      >
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'overview'
              ? 'border-emerald-600 text-emerald-800 font-black'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="h-4 w-4 text-emerald-600" />
          <span>System Overview</span>
        </button>

        {isAuthorizedAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('operations')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'operations'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="h-4 w-4 text-emerald-600" />
            <span>Operations &amp; Incidents ({incidentReports.length})</span>
          </button>
        )}

        {isAuthorizedAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('support_chat')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'support_chat'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <span>Support Escalations ({supportTickets.length})</span>
          </button>
        )}

        {isAuthorizedAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('quality')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'quality'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Star className="h-4 w-4 text-emerald-600" />
            <span>Rating Appeals ({ratingAppeals.length})</span>
          </button>
        )}

        {isAuthorizedAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('online_providers')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'online_providers'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Briefcase className="h-4 w-4 text-emerald-600" />
            <span>Online Providers ({providerApps.length})</span>
          </button>
        )}

        {isAuthorizedAdmin && onOpenRunnerApplications && (
          <button
            type="button"
            onClick={onOpenRunnerApplications}
            className="py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 border-transparent text-slate-600 hover:text-slate-900"
          >
            <UserCheck className="h-4 w-4 text-emerald-600" />
            <span>Runner Applications</span>
          </button>
        )}

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('manage_admins')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'manage_admins'
                ? 'border-emerald-600 text-emerald-800 font-black'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4 text-emerald-600" />
            <span>Super Admin: Manage Admins</span>
          </button>
        )}
      </nav>

      <main className="flex-1 p-6 max-w-7xl mx-auto w-full space-y-6">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">
                  Active City Hubs
                </span>
                <div className="text-2xl font-black text-slate-900 font-heading">4 Hubs</div>
                <p className="text-[11px] text-emerald-700 font-bold">
                  Lilongwe, Blantyre, Zomba, Mzuzu
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">
                  Incident Reports
                </span>
                <div className="text-2xl font-black text-slate-900 font-heading">
                  {incidentReports.length}
                </div>
                <p className="text-[11px] text-slate-600 font-medium">
                  Loaded live from Firestore
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">
                  Support Escalations
                </span>
                <div className="text-2xl font-black text-slate-900 font-heading">
                  {supportTickets.length}
                </div>
                <p className="text-[11px] text-slate-600 font-medium">
                  Customer &amp; runner inquiries
                </p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">
                  Access Control
                </span>
                <div className="text-lg font-black text-emerald-700 font-heading">
                  Firebase Auth + RBAC
                </div>
                <p className="text-[11px] text-slate-500">
                  {user?.emailVerified
                    ? 'Email verified. Hardware/TOTP MFA requires Identity Platform.'
                    : 'Email not yet verified in Firebase Auth.'}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'operations' && isAuthorizedAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">
                Operations &amp; Incident Triage
              </h3>
              <p className="text-xs text-slate-600">
                Monitor safety incidents and escalations across Lilongwe, Blantyre, Zomba, and Mzuzu.
              </p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h4 className="text-xs font-black uppercase text-slate-700">
                Incident Reports ({incidentReports.length})
              </h4>
              {incidentReports.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-4 text-center">
                  No active safety incidents reported.
                </p>
              ) : (
                <div className="space-y-2">
                  {incidentReports.map((inc) => (
                    <div
                      key={inc.id}
                      className="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-1"
                    >
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>
                          {inc.reporterName} ({inc.reporterRole})
                        </span>
                        <span className="text-rose-700">{inc.incidentType}</span>
                      </div>
                      <p className="text-slate-600">{inc.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'support_chat' && isAuthorizedAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">
                Escalated Support Tickets
              </h3>
              <p className="text-xs text-slate-600">
                Review escalated Ask Tuma conversations and record administrative replies directly on the Firestore ticket.
              </p>
            </div>

            {replyFeedback && (
              <div
                role="alert"
                className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                  replyFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {replyFeedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                )}
                <span>{replyFeedback.message}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50 p-3 space-y-2 max-h-[500px] overflow-y-auto">
                <div className="text-xs font-extrabold text-slate-700 px-2 flex items-center justify-between">
                  <span>Support Inbox ({authorizedTickets.length})</span>
                  <span className="text-[10px] text-slate-400 capitalize">Role: {opsAuth.actor.role.replace('_', ' ')}</span>
                </div>
                {authorizedTickets.length === 0 ? (
                  <p className="text-xs text-slate-400 italic p-4 text-center">
                    No authorized support tickets currently in queue.
                  </p>
                ) : (
                  authorizedTickets.map((ticket) => (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => setSelectedTicket(ticket)}
                      className={`w-full text-left p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                        selectedTicket?.id === ticket.id
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-950 font-bold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold truncate">{ticket.userEmail || 'User'}</span>
                        <span className="text-[9px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-extrabold uppercase">
                          {ticket.category || 'general'}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 uppercase mt-1 flex items-center justify-between">
                        <span>{ticket.userRole} • {ticket.status}</span>
                        <span className={ticket.claimedByUid ? 'text-emerald-700 font-bold' : 'text-amber-600 font-bold'}>
                          {ticket.claimedByUid ? `Claimed (${ticket.claimedByName || 'Admin'})` : 'Unclaimed'}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="md:col-span-2 border border-slate-200 rounded-2xl bg-white p-5 flex flex-col justify-between min-h-[400px]">
                {selectedTicket ? (
                  <div className="space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="border-b border-slate-100 pb-2 flex items-center justify-between text-xs">
                        <span className="font-extrabold text-slate-900">
                          User: {selectedTicket.userEmail} ({selectedTicket.userRole})
                        </span>
                        <div className="flex items-center gap-2">
                          {!selectedTicket.claimedByUid ? (
                            <button
                              type="button"
                              onClick={() => handleClaimTicket(selectedTicket)}
                              className="px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg text-[10px] cursor-pointer shadow-xs"
                            >
                              Claim Ticket
                            </button>
                          ) : (
                            <span className="text-slate-500 font-semibold text-[10px]">
                              Claimed by: {selectedTicket.claimedByName || selectedTicket.claimedByUid}
                            </span>
                          )}
                          <span className="text-emerald-700 font-bold uppercase">
                            {selectedTicket.status}
                          </span>
                        </div>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-2xl text-xs whitespace-pre-line text-slate-700 max-h-60 overflow-y-auto border border-slate-100">
                        {selectedTicket.chatHistory || 'No transcript available.'}
                      </div>
                      {selectedTicket.adminReply && (
                        <div className="p-3 bg-emerald-50 rounded-2xl text-xs text-emerald-950 border border-emerald-200">
                          <span className="font-bold block mb-1">Latest Admin Reply:</span>
                          {selectedTicket.adminReply}
                        </div>
                      )}
                    </div>

                    <form onSubmit={handleSendAdminReply} className="space-y-3 pt-2">
                      <textarea
                        rows={3}
                        required
                        value={adminReplyText}
                        onChange={(e) => setAdminReplyText(e.target.value)}
                        placeholder="Record an administrative reply on this ticket..."
                        className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="submit"
                        className="w-full min-h-[44px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Send className="h-4 w-4" />
                        <span>Save Ticket Reply</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
                    <MessageSquare className="h-10 w-10 text-slate-300" />
                    <p className="text-xs font-bold text-slate-700">
                      Select an escalated support ticket to respond
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'quality' && isAuthorizedAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">
                Ratings, Reviews &amp; Runner Appeals
              </h3>
              <p className="text-xs text-slate-600">
                Review runner rating dispute appeals submitted to Operations.
              </p>
            </div>
            {ratingAppeals.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-4 text-center">
                No runner rating appeals submitted.
              </p>
            ) : (
              <div className="space-y-2">
                {ratingAppeals.map((appeal) => (
                  <div
                    key={appeal.id}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>
                        {appeal.runnerName} • Task {appeal.taskReferenceCode || appeal.taskId}
                      </span>
                      <span className="text-amber-700">
                        {appeal.customerRating} ★ • {appeal.status}
                      </span>
                    </div>
                    <p className="text-slate-600">{appeal.appealReason}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'online_providers' && isAuthorizedAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-slate-900 font-heading">
                  Online Service Provider Applications
                </h3>
                <p className="text-xs text-slate-600">
                  Review digital service provider applications. Public provider profiles are only published once explicitly approved.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  OnlineServiceService.listProviderApplications()
                    .then((apps) => setProviderApps(apps))
                    .catch(() => {});
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer self-start"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {providerFeedback && (
              <div
                role="alert"
                className={`p-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
                  providerFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {providerFeedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
                )}
                <span>{providerFeedback.message}</span>
              </div>
            )}

            {providerApps.length === 0 ? (
              <p className="text-xs text-slate-500 italic py-6 text-center">
                No online service provider applications submitted yet.
              </p>
            ) : (
              <div className="space-y-4">
                {providerApps.map((app) => {
                  const portfolioUrl = app.portfolioSamples?.[0]?.url || '';
                  const safePortfolioUrl =
                    portfolioUrl.startsWith('https://') || portfolioUrl.startsWith('http://')
                      ? portfolioUrl
                      : '';
                  const isBusy = mutatingProviderUid === app.uid;

                  return (
                    <div
                      key={app.uid}
                      className="p-5 rounded-2xl border border-slate-200 bg-slate-50 space-y-4 text-xs"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-slate-900">
                              {app.professionalDisplayName}
                            </span>
                            <span className="text-slate-600 font-medium">({app.fullName})</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                                app.status === 'approved'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : app.status === 'rejected' || app.status === 'suspended'
                                    ? 'bg-rose-100 text-rose-800'
                                    : app.status === 'under_review'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-200 text-slate-800'
                              }`}
                            >
                              {app.status.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="text-slate-500 mt-1">
                            {app.city}, {app.country} • {app.contactEmail} • {app.contactPhone}
                          </div>
                        </div>
                        {safePortfolioUrl && (
                          <a
                            href={safePortfolioUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-emerald-700 font-bold hover:bg-emerald-50 shrink-0"
                          >
                            <span>Portfolio Sample</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>

                      <p className="text-slate-700 leading-relaxed">{app.bio}</p>

                      {app.expertiseAreas?.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {app.expertiseAreas.map((area, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-medium"
                            >
                              {area}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col md:flex-row gap-3 pt-2 border-t border-slate-200">
                        <input
                          type="text"
                          value={providerNotesByUid[app.uid] || ''}
                          onChange={(e) =>
                            setProviderNotesByUid((prev) => ({ ...prev, [app.uid]: e.target.value }))
                          }
                          placeholder="Optional operations review note for applicant..."
                          className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy || app.status === 'under_review'}
                            onClick={() => handleUpdateProviderStatus(app, 'under_review')}
                            className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold cursor-pointer disabled:opacity-50"
                          >
                            Mark Under Review
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || app.status === 'approved'}
                            onClick={() => handleUpdateProviderStatus(app, 'approved')}
                            className="px-3 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Approve &amp; Publish
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || app.status === 'rejected'}
                            onClick={() => handleUpdateProviderStatus(app, 'rejected')}
                            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Reject
                          </button>
                          {app.status === 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleUpdateProviderStatus(app, 'suspended')}
                              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <XCircle className="h-3.5 w-3.5" /> Suspend
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'manage_admins' && isSuperAdmin && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-black text-slate-900 font-heading">
                    Super Admin: Administrator Management
                  </h3>
                  <p className="text-xs text-slate-600">
                    Assign administrator roles to existing registered Firebase users, manage active status, and trigger Firebase password reset emails. All changes are enforced server-side.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadAdminDirectory}
                  disabled={adminsLoading}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${adminsLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh Directory</span>
                </button>
              </div>

              {adminActionBanner && (
                <div
                  role="alert"
                  className={`flex items-start gap-2 p-3.5 rounded-2xl border text-xs font-bold ${
                    adminActionBanner.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : adminActionBanner.type === 'warning'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {adminActionBanner.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <span>{adminActionBanner.message}</span>
                </div>
              )}

              {adminsError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-bold"
                >
                  <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{adminsError}</span>
                </div>
              )}

              <form
                onSubmit={handleAssignAdmin}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <UserPlus className="h-4 w-4 text-emerald-700" />
                  <span>Assign Administrator Role to Existing Firebase User</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="email"
                    required
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    placeholder="existing.user@tumamw.com"
                    className="rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <select
                    value={newAdminRole}
                    onChange={(e) => setNewAdminRole(e.target.value as OpsAdminRole)}
                    aria-label="Administrator role"
                    className="rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {ADMIN_ASSIGNABLE_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]} ({r})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    disabled={isMutatingAdmin}
                    className="px-4 py-3 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer flex items-center justify-center gap-2"
                  >
                    {isMutatingAdmin ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Processing…</span>
                      </>
                    ) : (
                      <span>Assign Role &amp; Activate</span>
                    )}
                  </button>
                </div>
                <label className="flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendResetOnAssign}
                    onChange={(e) => setSendResetOnAssign(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>
                    Automatically send Firebase password setup/reset email after role confirmation
                  </span>
                </label>
              </form>

              <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
                {adminsLoading && adminUsers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Loading administrator directory…
                  </div>
                ) : adminUsers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No administrator profiles loaded.
                  </div>
                ) : (
                  adminUsers.map((adm) => {
                    const isSelf = adm.uid === opsAuth.actor.uid;
                    const isActive = adm.accountStatus === 'active';
                    return (
                      <div
                        key={adm.uid}
                        className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-extrabold text-slate-900">{adm.fullName}</span>
                            {isSelf && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-[10px]">
                                You
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-800'
                                  : 'bg-rose-50 text-rose-700'
                              }`}
                            >
                              {adm.accountStatus}
                            </span>
                          </div>
                          <div className="text-slate-500 font-mono">{adm.email}</div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Role for ${adm.email}`}
                            value={adm.role}
                            disabled={isSelf || isMutatingAdmin}
                            onChange={(e) => handleRoleChange(adm, e.target.value as OpsAdminRole)}
                            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-50"
                          >
                            {ADMIN_ASSIGNABLE_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isMutatingAdmin || !adm.email}
                            onClick={() => handleSendPasswordReset(adm.email)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <KeyRound className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Send Reset</span>
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || isMutatingAdmin}
                            onClick={() => handleToggleAdminStatus(adm)}
                            className={`px-3 py-1.5 rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                              isActive
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                          >
                            {isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                <span>Deactivate</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>Reactivate</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-emerald-700" />
                <h4 className="text-sm font-black text-slate-900 font-heading">
                  Administrator Role &amp; Status Audit Log
                </h4>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-xs text-slate-500 italic">No administrator audit events recorded yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <div>
                        <span className="font-bold text-slate-900 uppercase text-[10px] mr-2 px-1.5 py-0.5 rounded bg-slate-100">
                          {log.action}
                        </span>
                        <span className="font-mono text-slate-700">{log.targetEmail || log.targetUid}</span>
                        {log.newRole && (
                          <span className="text-slate-500 ml-2">
                            ({log.previousRole || 'none'} → {log.newRole})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        by {log.actorEmail || log.actorUid}
                        {log.createdAt ? ` • ${new Date(log.createdAt).toLocaleString()}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
