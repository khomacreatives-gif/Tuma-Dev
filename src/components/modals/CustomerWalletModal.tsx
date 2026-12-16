import React, { useState } from 'react';
import { X, Wallet, ArrowUpRight, ArrowDownLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { formatMWK } from '../../lib/utils';
import { isDemoModeAllowed } from '../../lib/workspaceAccess';

interface CustomerWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function CustomerWalletModal({
  isOpen,
  onClose,
}: CustomerWalletModalProps) {
  const [balanceMWK, setBalanceMWK] = useState(25000);
  const [ledgerEntries, setLedgerEntries] = useState([
    { id: 'W-901', type: 'top_up', title: 'Airtel Money Top-Up', amountMWK: 15000, date: 'Today, 10:30 AM' },
    { id: 'W-900', type: 'deduction', title: 'Errand #TUMA-9482 (Shopping)', amountMWK: -7500, date: 'Yesterday, 14:15 PM' },
    { id: 'W-899', type: 'top_up', title: 'TUMA Welcome Credit', amountMWK: 17500, date: 'Nov 12, 2026' },
  ]);

  const [topUpAmount, setTopUpAmount] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Prototype-only: balance/top-ups are local state with no payment
  // backing. Hidden in production until a real wallet service exists.
  if (!isOpen || !isDemoModeAllowed()) return null;

  const handleTopUp = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(topUpAmount);
    if (!amt || amt <= 0) return;

    setBalanceMWK(prev => prev + amt);
    setLedgerEntries(prev => [
      { id: `W-${Date.now()}`, type: 'top_up', title: 'Mobile Money Balance Top-Up', amountMWK: amt, date: 'Just now' },
      ...prev
    ]);
    setTopUpAmount('');
    setSuccessMsg(`Successfully added ${formatMWK(amt)} to your TUMA Wallet.`);
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-wallet-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 text-slate-900">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-900 to-slate-900 text-white p-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-3 rounded-2xl bg-emerald-700 text-white shadow-md">
              <Wallet className="h-6 w-6" />
            </div>
            <div>
              <h3 id="customer-wallet-title" className="text-lg font-extrabold text-white">
                TUMA Digital Wallet
              </h3>
              <p className="text-xs text-emerald-200">
                Secure In-App Balance & 1-Click Errand Checkout
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-white/10 text-white transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Balance Card */}
          <div className="p-6 rounded-3xl bg-emerald-950 text-white space-y-2 shadow-md relative overflow-hidden">
            <div className="absolute top-0 right-0 w-48 h-48 bg-emerald-600/10 rounded-full blur-2xl pointer-events-none" />
            <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider">Available Wallet Balance</div>
            <div className="text-3xl font-black font-heading text-white">{formatMWK(balanceMWK)}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-200 pt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>Ready for 1-click errand checkout</span>
            </div>
          </div>

          {successMsg && (
            <div role="alert" className="flex items-center gap-2 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-bold">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Top-up Form */}
          <form onSubmit={handleTopUp} className="flex gap-2">
            <input
              type="number"
              min="1000"
              step="500"
              required
              value={topUpAmount}
              onChange={(e) => setTopUpAmount(e.target.value)}
              placeholder="Amount in MWK e.g. 5000"
              className="flex-1 rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-slate-50 focus:bg-white focus:border-emerald-600 outline-none"
            />
            <button
              type="submit"
              className="px-5 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs shadow-sm cursor-pointer whitespace-nowrap"
            >
              Top-Up Balance
            </button>
          </form>

          {/* Ledger History */}
          <div className="space-y-3">
            <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">Wallet Ledger History</h4>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden bg-white max-h-48 overflow-y-auto">
              {ledgerEntries.map((entry) => (
                <div key={entry.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-slate-50">
                  <div className="flex items-center gap-2.5">
                    <div className={`p-2 rounded-xl ${entry.type === 'top_up' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                      {entry.type === 'top_up' ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                    </div>
                    <div>
                      <div className="font-bold text-slate-900">{entry.title}</div>
                      <div className="text-[10px] text-slate-400">{entry.date}</div>
                    </div>
                  </div>
                  <div className={`font-black font-heading ${entry.type === 'top_up' ? 'text-emerald-700' : 'text-slate-900'}`}>
                    {entry.type === 'top_up' ? '+' : ''}{formatMWK(entry.amountMWK)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
