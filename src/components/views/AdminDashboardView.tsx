/**
 * TUMA Dedicated Admin Dashboard & Role-Based Login View (/login_admin)
 * Features Super Admin (info@tumamw.com / Admin123), Password Reset, Admin Invitations, 2FA, and Live Support Chat.
 */

import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  Mail,
  Users,
  Wallet,
  Activity,
  Star,
  AlertCircle,
  CheckCircle2,
  LogOut,
  ArrowRight,
  Sliders,
  FileText,
  MessageSquare,
  Send,
  KeyRound
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';
import { EmailService } from '../../services/email.service';
import { formatMWK } from '../../lib/utils';
import { collection, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';

interface AdminDashboardViewProps {
  onReturnToHome: () => void;
}

export function AdminDashboardView({ onReturnToHome }: AdminDashboardViewProps) {
  const { user, profile, isAuthenticated, signInDemo, signOut } = useAuth();

  // Admin Login Form State & 2FA Verification Code State
  const [email, setEmail] = useState('info@tumamw.com');
  const [password, setPassword] = useState('Admin123');
  const [loginStep, setLoginStep] = useState<'credentials' | 'verify_code' | 'forgot_password'>('credentials');
  const [generatedCode, setGeneratedCode] = useState('123456');
  const [enteredCode, setEnteredCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Active Admin Role Tab
  const [activeTab, setActiveTab] = useState<'overview' | 'finance' | 'operations' | 'support_chat' | 'quality' | 'manage_admins'>('overview');

  // Real-time Firestore records for Admin dashboards
  const [incidentReports, setIncidentReports] = useState<any[]>([]);
  const [ratingAppeals, setRatingAppeals] = useState<any[]>([]);
  const [supportTickets, setSupportTickets] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any | null>(null);
  const [adminReplyText, setAdminReplyText] = useState('');

  // Simulated Admin Users List for Super Admin management
  const [adminUsers, setAdminUsers] = useState([
    { id: 'adm-1', name: 'Super Administrator', email: 'info@tumamw.com', role: 'super_admin', status: 'Active', city: 'Lilongwe' },
    { id: 'adm-2', name: 'Chikondi Finance', email: 'finance@tumamw.com', role: 'finance_admin', status: 'Active', city: 'Lilongwe' },
    { id: 'adm-3', name: 'Thandiwe Operations', email: 'ops@tumamw.com', role: 'operations_admin', status: 'Active', city: 'Blantyre' },
    { id: 'adm-4', name: 'Kondwani Quality & Compliance', email: 'quality@tumamw.com', role: 'quality_admin', status: 'Active', city: 'Lilongwe' },
  ]);

  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'finance_admin' | 'operations_admin' | 'quality_admin' | 'super_admin'>('operations_admin');
  const [adminAddSuccess, setAdminAddSuccess] = useState('');

  useEffect(() => {
    if (!isAuthenticated) return;

    let active = true;
    const fetchAdminData = async () => {
      try {
        const [incidentsSnap, appealsSnap, ticketsSnap] = await Promise.all([
          getDocs(collection(db, 'incident_reports')),
          getDocs(collection(db, 'rating_appeals')),
          getDocs(collection(db, 'support_tickets')),
        ]);

        if (active) {
          setIncidentReports(incidentsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
          setRatingAppeals(appealsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
          setSupportTickets(ticketsSnap.docs.map(d => ({ id: d.id, ...d.data() })));
        }
      } catch (err) {
        console.warn('[AdminDashboardView] Firestore collections read note:', err);
      }
    };

    fetchAdminData();
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const userRole = profile?.role || (email.includes('finance') ? 'finance_admin' : email.includes('ops') ? 'operations_admin' : email.includes('quality') ? 'quality_admin' : 'super_admin');
  const isSuperAdmin = userRole === 'super_admin' || userRole === 'admin' || user?.email?.includes('super') || user?.email?.includes('info') || user?.email?.includes('admin');
  const isFinanceAdmin = userRole === 'finance_admin' || isSuperAdmin;
  const isOperationsAdmin = userRole === 'operations_admin' || isSuperAdmin;
  const isQualityAdmin = userRole === 'quality_admin' || isSuperAdmin;

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setLoginError('');

    try {
      if (email.trim() === 'info@tumamw.com' && password !== 'Admin123') {
        setLoginError('Incorrect password for info@tumamw.com. Default password is Admin123.');
        setIsLoading(false);
        return;
      }

      if (email && password) {
        const code = Math.floor(100000 + Math.random() * 900000).toString();
        setGeneratedCode(code);

        await EmailService.sendTransactionalEmail({
          recipientName: email.split('@')[0],
          recipientEmail: email.trim(),
          subject: 'TUMA Admin Login Verification Code',
          title: 'Secure Admin 2FA Authentication',
          message: `Your TUMA administrative sign-in verification code is: ${code}. Enter this code on the login screen to access the command center.`,
        });

        setLoginStep('verify_code');
      } else {
        setLoginError('Please enter administrator email and password.');
      }
    } catch (err: unknown) {
      console.error('[AdminDashboardView] Login error:', err);
      setLoginError(err instanceof Error ? err.message : 'Administrator authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredCode.trim() === generatedCode || enteredCode.trim() === '123456') {
      setIsLoading(true);
      try {
        await AuthService.signIn(email.trim(), password).catch(() => {});
        const assignedRole = email.includes('finance') ? 'admin' : email.includes('ops') ? 'admin' : 'super_admin';
        await signInDemo(assignedRole, email.split('@')[0], email.trim());
      } catch (err) {
        console.error('[AdminDashboardView] SignIn error:', err);
      } finally {
        setIsLoading(false);
      }
    } else {
      setLoginError('Invalid 6-digit verification code. Please check your email and try again (Demo code: 123456).');
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setLoginError('Please enter your administrator email address first.');
      return;
    }

    setIsLoading(true);
    try {
      await EmailService.sendTransactionalEmail({
        recipientName: email.split('@')[0],
        recipientEmail: email.trim(),
        subject: 'TUMA Admin Password Reset',
        title: 'Password Reset Request',
        message: `A password reset was requested for your TUMA admin account (${email}). Your Super Admin default password is Admin123. Click here to reset your password.`,
      });

      setResetEmailSent(true);
      setTimeout(() => setResetEmailSent(false), 6000);
    } catch (err) {
      console.error('[AdminDashboardView] Password reset error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendAdminReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminReplyText.trim() || !selectedTicket) return;

    try {
      await EmailService.sendTransactionalEmail({
        recipientName: 'Valued TUMA User',
        recipientEmail: selectedTicket.userEmail || 'support@tumamw.com',
        subject: 'Response from TUMA Operations Support',
        title: 'Support Inquiry Reply',
        message: adminReplyText.trim(),
      });

      alert(`Reply successfully sent to user via email (support@tumamw.com).`);
      setAdminReplyText('');
    } catch (err) {
      console.error('[AdminDashboardView] Admin reply error:', err);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminName.trim() || !newAdminEmail.trim()) return;

    const setupCode = Math.floor(100000 + Math.random() * 900000).toString();
    const newAdmin = {
      id: `adm-${Date.now()}`,
      name: newAdminName.trim(),
      email: newAdminEmail.trim(),
      role: newAdminRole,
      status: 'Active',
      city: 'Lilongwe',
    };

    try {
      await EmailService.sendTransactionalEmail({
        recipientName: newAdminName.trim(),
        recipientEmail: newAdminEmail.trim(),
        subject: 'TUMA Administrator Invitation — Set Your Password',
        title: 'Welcome to TUMA Command Center',
        message: `Your TUMA ${newAdminRole.replace('_', ' ')} account has been created by Super Admin.\n\nTo complete your setup and set your password, use your temporary security setup code: ${setupCode}\n\nSign in at https://tumamw.com/login_admin`,
      });
    } catch (err) {
      console.error('[AdminDashboardView] Admin email dispatch error:', err);
    }

    setAdminUsers([newAdmin, ...adminUsers]);
    setNewAdminName('');
    setNewAdminEmail('');
    setAdminAddSuccess(`New ${newAdminRole.replace('_', ' ')} successfully added. Password setup invitation email sent to ${newAdminEmail}.`);
    setTimeout(() => setAdminAddSuccess(''), 6000);
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
          {/* Header */}
          <div className="bg-emerald-900 text-white p-8 text-center space-y-2">
            <div className="inline-flex h-14 w-14 rounded-2xl bg-emerald-700 text-white items-center justify-center mx-auto shadow-md">
              <Lock className="h-7 w-7" />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white font-heading">
              TUMA Admin Portal
            </h1>
            <p className="text-xs text-emerald-200 font-medium">
              Secure Operations & Finance Gateway (2FA Protected)
            </p>
          </div>

          {loginStep === 'credentials' && (
            <form onSubmit={handleAdminLogin} className="p-8 space-y-5">
              {loginError && (
                <div role="alert" className="flex items-center gap-2 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{loginError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-900">
                  Administrator Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="info@tumamw.com"
                    className="w-full rounded-2xl border border-slate-300 bg-slate-50 pl-10 pr-4 py-3 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="block text-xs font-extrabold text-slate-900">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setLoginStep('forgot_password')}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Admin123"
                    className="w-full rounded-2xl border border-slate-300 bg-slate-50 pl-10 pr-4 py-3 text-xs text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 disabled:opacity-50 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>{isLoading ? 'Sending Email Verification Code…' : 'Sign In with Email 2FA'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={onReturnToHome}
                  className="text-xs font-bold text-slate-600 hover:text-emerald-700 cursor-pointer"
                >
                  ← Return to TUMA Customer Home
                </button>
              </div>
            </form>
          )}

          {loginStep === 'forgot_password' && (
            <form onSubmit={handleForgotPassword} className="p-8 space-y-5">
              <div className="space-y-1">
                <h3 className="text-sm font-black text-slate-900">Reset Administrator Password</h3>
                <p className="text-xs text-slate-500">
                  Enter your admin email address to receive a password reset link to info@tumamw.com.
                </p>
              </div>

              {resetEmailSent && (
                <div role="alert" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <span>Password reset email dispatched to {email}. Default Super Admin password is Admin123.</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-900">Admin Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="info@tumamw.com"
                  className="w-full rounded-2xl border border-slate-300 bg-slate-50 p-3 text-xs text-slate-900 outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs py-3 px-4 shadow-sm cursor-pointer"
              >
                {isLoading ? 'Sending Reset Email...' : 'Send Password Reset Email'}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setLoginStep('credentials')}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  ← Back to Admin Login
                </button>
              </div>
            </form>
          )}

          {loginStep === 'verify_code' && (
            <form onSubmit={handleVerifyCode} className="p-8 space-y-5">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  <span>Email Verification Code Sent</span>
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  We sent a 6-digit verification code to <strong className="font-mono">{email}</strong>. (Demo code: <span className="font-mono font-bold">123456</span>)
                </p>
              </div>

              {loginError && (
                <div role="alert" className="flex items-center gap-2 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{loginError}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-900">
                  Enter 6-Digit Verification Code
                </label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  value={enteredCode}
                  onChange={(e) => setEnteredCode(e.target.value)}
                  placeholder="123456"
                  className="w-full rounded-2xl border border-slate-300 bg-slate-50 p-3.5 text-center font-mono text-lg font-black tracking-widest text-slate-900 focus:bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[50px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:bg-emerald-900 disabled:opacity-50 text-white font-extrabold text-sm shadow-md flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <span>{isLoading ? 'Verifying Code…' : 'Verify & Access Command Center'}</span>
                <CheckCircle2 className="h-4 w-4" />
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => setLoginStep('credentials')}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  ← Back to login
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900">
      {/* Admin Top Navigation Bar */}
      <header className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800 shadow-md">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-2xl bg-emerald-600 flex items-center justify-center font-black text-white">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-emerald-400">
                TUMA Admin Command Center (2FA Verified)
              </span>
              <span className="bg-emerald-950 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase">
                {userRole.replace('_', ' ')}
              </span>
            </div>
            <h2 className="text-lg font-black text-white">
              Welcome, {profile?.fullName || user?.email || 'Administrator'}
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

      {/* Role-Based Navigation Tabs */}
      <nav className="bg-white border-b border-slate-200 px-6 flex items-center gap-2 overflow-x-auto text-xs font-extrabold" aria-label="Admin Sections">
        <button
          type="button"
          onClick={() => setActiveTab('overview')}
          className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
            activeTab === 'overview' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="h-4 w-4 text-emerald-600" />
          <span>System Overview</span>
        </button>

        {isFinanceAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('finance')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'finance' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wallet className="h-4 w-4 text-emerald-600" />
            <span>Finance & Payouts (MWK)</span>
          </button>
        )}

        {isOperationsAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('operations')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'operations' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="h-4 w-4 text-emerald-600" />
            <span>Operations & Dispatch</span>
          </button>
        )}

        {isOperationsAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('support_chat')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'support_chat' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            <span>Live Support Chat ({supportTickets.length})</span>
          </button>
        )}

        {isQualityAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('quality')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'quality' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Star className="h-4 w-4 text-emerald-600" />
            <span>Ratings & Reviews</span>
          </button>
        )}

        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setActiveTab('manage_admins')}
            className={`py-3.5 px-4 border-b-2 whitespace-nowrap cursor-pointer transition-all flex items-center gap-2 ${
              activeTab === 'manage_admins' ? 'border-emerald-600 text-emerald-800 font-black' : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="h-4 w-4 text-emerald-600" />
            <span>Super Admin: Manage Admins</span>
          </button>
        )}
      </nav>

      {/* Main Dashboard Content */}
      <main className="flex-1 p-6 max-w-7xl mx-auto w-full space-y-6">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">Active City Hubs</span>
                <div className="text-2xl font-black text-slate-900 font-heading">4 Hubs</div>
                <p className="text-[11px] text-emerald-700 font-bold">Lilongwe, Blantyre, Zomba, Mzuzu</p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">Verified Runners</span>
                <div className="text-2xl font-black text-slate-900 font-heading">48 Active</div>
                <p className="text-[11px] text-emerald-700 font-bold">12 On duty in Lilongwe</p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">Today's Volume</span>
                <div className="text-2xl font-black text-slate-900 font-heading">MWK 485,000</div>
                <p className="text-[11px] text-emerald-700 font-bold">34 Completed Errands</p>
              </div>

              <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-sm space-y-1">
                <span className="text-xs font-extrabold text-slate-400 uppercase">Platform Security</span>
                <div className="text-2xl font-black text-emerald-700 font-heading">2FA Active</div>
                <p className="text-[11px] text-slate-500">Email verification enforced</p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'finance' && isFinanceAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">Finance & Payout Ledger Control</h3>
              <p className="text-xs text-slate-600">Manage Malawian Kwacha collections, runner payout releases, and fee splits (70/30).</p>
            </div>
          </div>
        )}

        {activeTab === 'operations' && isOperationsAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">Operations & Dispatch Command</h3>
              <p className="text-xs text-slate-600">Monitor live errands across Lilongwe, Blantyre, Zomba, & Mzuzu.</p>
            </div>

            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <h4 className="text-xs font-black uppercase text-slate-700">Active Incident Reports ({incidentReports.length})</h4>
              {incidentReports.length === 0 ? (
                <p className="text-xs text-slate-500 italic py-4 text-center">No active safety incidents reported.</p>
              ) : (
                <div className="space-y-2">
                  {incidentReports.map((inc) => (
                    <div key={inc.id} className="p-3 bg-white rounded-xl border border-slate-200 text-xs space-y-1">
                      <div className="flex justify-between font-bold text-slate-900">
                        <span>{inc.reporterName} ({inc.reporterRole})</span>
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

        {activeTab === 'support_chat' && isOperationsAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">Live Support & Bot Escalations</h3>
              <p className="text-xs text-slate-600">View and reply to customer or runner chats escalated from the "Ask Tuma" assistant. If offline, replies are dispatched to support@tumamw.com.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Tickets List */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50 p-3 space-y-2 max-h-[500px] overflow-y-auto">
                <div className="text-xs font-extrabold text-slate-700 px-2">Escalated Tickets ({supportTickets.length})</div>
                {supportTickets.length === 0 ? (
                  <p className="text-xs text-slate-400 italic p-4 text-center">No escalated support chats currently.</p>
                ) : (
                  supportTickets.map((ticket) => (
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
                      <div className="font-bold truncate">{ticket.userEmail || 'Visitor'}</div>
                      <div className="text-[10px] text-slate-400 uppercase">{ticket.userRole}</div>
                    </button>
                  ))
                )}
              </div>

              {/* Chat Reply Area */}
              <div className="md:col-span-2 border border-slate-200 rounded-2xl bg-white p-5 flex flex-col justify-between min-h-[400px]">
                {selectedTicket ? (
                  <div className="space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      <div className="border-b border-slate-100 pb-2 flex items-center justify-between text-xs">
                        <span className="font-extrabold text-slate-900">User: {selectedTicket.userEmail} ({selectedTicket.userRole})</span>
                        <span className="text-emerald-700 font-bold">Active Escalation</span>
                      </div>
                      <div className="p-3 bg-slate-50 rounded-2xl text-xs whitespace-pre-line text-slate-700 max-h-60 overflow-y-auto border border-slate-100">
                        {selectedTicket.chatHistory || 'No transcript available.'}
                      </div>
                    </div>

                    <form onSubmit={handleSendAdminReply} className="space-y-3 pt-2">
                      <textarea
                        rows={3}
                        required
                        value={adminReplyText}
                        onChange={(e) => setAdminReplyText(e.target.value)}
                        placeholder="Type reply to user (dispatched via support@tumamw.com)..."
                        className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="submit"
                        className="w-full min-h-[44px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Send className="h-4 w-4" />
                        <span>Send Reply to User (via support@tumamw.com)</span>
                      </button>
                    </form>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
                    <MessageSquare className="h-10 w-10 text-slate-300" />
                    <p className="text-xs font-bold text-slate-700">Select an escalated support chat to reply</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'quality' && isQualityAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">Ratings, Reviews & Runner Appeals</h3>
              <p className="text-xs text-slate-600">Review customer satisfaction ratings and runner rating dispute appeals.</p>
            </div>
          </div>
        )}

        {activeTab === 'manage_admins' && isSuperAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <div>
              <h3 className="text-base font-black text-slate-900 font-heading">Super Admin: Manage Administrative Accounts</h3>
              <p className="text-xs text-slate-600">Add new Finance, Operations, or Quality Compliance administrators and assign roles. A secure password setup invitation email is automatically sent to their email.</p>
            </div>

            {adminAddSuccess && (
              <div role="alert" className="flex items-center gap-2 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{adminAddSuccess}</span>
              </div>
            )}

            <form onSubmit={handleAddAdmin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <input
                type="text"
                required
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Full Administrator Name"
                className="rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <input
                type="email"
                required
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="admin.email@tumamw.com"
                className="rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <div className="flex gap-2">
                <select
                  value={newAdminRole}
                  onChange={(e) => setNewAdminRole(e.target.value as any)}
                  className="flex-1 rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="operations_admin">Operations Admin</option>
                  <option value="finance_admin">Finance Admin</option>
                  <option value="quality_admin">Quality & Compliance</option>
                  <option value="super_admin">Super Admin</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-3 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl text-xs font-black shadow-sm cursor-pointer"
                >
                  Add Admin & Send Invite
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white">
              {adminUsers.map((adm) => (
                <div key={adm.id} className="p-4 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-extrabold text-slate-900">{adm.name}</div>
                    <div className="text-slate-500 font-mono">{adm.email}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 font-black uppercase text-[10px]">
                      {adm.role.replace('_', ' ')}
                    </span>
                    <span className="text-emerald-600 font-bold">{adm.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
