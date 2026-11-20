/**
 * TUMA Frontend Didit KYC Verification Button
 * Calls Netlify Serverless Function /api/didit-session and launches DiditSdk web modal.
 */

import React, { useState } from 'react';
import { DiditSdk } from "@didit-protocol/sdk-web";
import { ShieldCheck, LoaderCircle, AlertCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { auth } from '../../lib/firebase';

export function VerifyButton() {
  const { user, emailVerified } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function startVerification() {
    if (!user?.uid) {
      setErrorMsg('Sign in required to verify identity.');
      return;
    }
    if (!emailVerified) {
      setErrorMsg('Please verify your email address before starting Didit identity verification.');
      return;
    }

    setIsLoading(true);
    setErrorMsg('');

    try {
      const currentUser = auth.currentUser;
      const token = currentUser ? await currentUser.getIdToken() : '';

      const res = await fetch('/api/didit-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ userId: user.uid }),
      });

      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Could not start verification session.');
      }

      DiditSdk.shared.onComplete = (result) => {
        console.log('Didit flow finished:', result);
      };

      DiditSdk.shared.startVerification({ url: data.url });
    } catch (err: unknown) {
      console.error('[VerifyButton] Error:', err);
      setErrorMsg(err instanceof Error ? err.message : 'Identity verification failed to launch.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={startVerification}
        disabled={isLoading || !emailVerified}
        className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
      >
        {isLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
        <span>{isLoading ? 'Initializing KYC Flow…' : 'Verify my identity with Didit'}</span>
      </button>

      {errorMsg && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 font-medium">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
