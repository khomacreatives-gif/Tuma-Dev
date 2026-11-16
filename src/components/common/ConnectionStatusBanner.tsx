import React, { useState, useEffect } from 'react';
import { WifiOff, Wifi, RefreshCw } from 'lucide-react';
import { TumaDraftStorage } from '../../data/tumaDraftStorage';

export function useConnectionStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    if (TumaDraftStorage.isSimulatedOffline()) return false;
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => {
      if (!TumaDraftStorage.isSimulatedOffline()) {
        setIsOnline(true);
      }
    };

    const handleOffline = () => {
      setIsOnline(false);
    };

    const handleCustomChange = () => {
      if (TumaDraftStorage.isSimulatedOffline()) {
        setIsOnline(false);
      } else {
        setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('tuma_connection_state_changed', handleCustomChange);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('tuma_connection_state_changed', handleCustomChange);
    };
  }, []);

  const toggleSimulateOffline = () => {
    const current = TumaDraftStorage.isSimulatedOffline();
    TumaDraftStorage.setSimulatedOffline(!current);
  };

  return {
    isOnline,
    isSimulated: TumaDraftStorage.isSimulatedOffline(),
    toggleSimulateOffline,
  };
}

export function ConnectionStatusBanner() {
  const { isOnline, isSimulated, toggleSimulateOffline } = useConnectionStatus();

  // When online, do not show a distracting permanent banner
  if (isOnline) return null;

  return (
    <aside 
      aria-label="Connection Status"
      className="bg-amber-950 text-amber-100 border-b border-amber-800/80 px-4 py-2.5 text-xs z-50 sticky top-0 shadow-sm transition-all duration-300"
    >
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
        <div className="flex items-center space-x-2.5">
          <div className="w-6 h-6 rounded-full bg-amber-800/60 flex items-center justify-center shrink-0 text-amber-300">
            <WifiOff className="w-3.5 h-3.5" />
          </div>
          <p className="font-medium text-amber-100 leading-tight">
            You are offline. Some TUMA prototype actions cannot be sent until you reconnect.
          </p>
        </div>

        <div className="flex items-center space-x-3 text-[11px]">
          <span className="text-amber-300/80 hidden md:inline">
            Drafts saved locally will remain on this device.
          </span>
          <button
            type="button"
            onClick={toggleSimulateOffline}
            className="px-2.5 py-1 rounded-md bg-amber-900 hover:bg-amber-800 text-amber-200 border border-amber-700 text-[11px] font-semibold transition-colors flex items-center space-x-1 cursor-pointer"
            title={isSimulated ? 'Exit simulated offline mode' : 'Simulate offline mode'}
          >
            {isSimulated ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400" />
                <span>Reconnect (Test Online)</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3 h-3" />
                <span>Check Connection</span>
              </>
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
