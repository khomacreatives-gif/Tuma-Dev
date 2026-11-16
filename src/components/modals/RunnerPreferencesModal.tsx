import React, { useState, useEffect } from 'react';
import {
  X,
  SlidersHorizontal,
  CheckCircle2,
  Clock,
  MapPin,
  Bike,
  ShieldCheck,
  Coffee,
  Moon,
  Zap,
  Info,
  Car,
  Footprints,
  Bus,
  Sparkles,
  ArrowRight,
  Check
} from 'lucide-react';
import {
  RunnerPreferences,
  RunnerWorkingStatus,
  RunnerTravelRangePreference,
  RunnerWorkingTimePreference,
  RunnerTransportOption,
  MalawiCity,
} from '../../types';
import {
  RUNNER_TASK_TYPE_OPTIONS,
  RUNNER_TRAVEL_RANGE_OPTIONS,
  RUNNER_WORKING_TIME_OPTIONS,
  RUNNER_TRANSPORT_OPTIONS,
  RunnerPreferencesRegistry,
} from '../../data/demoRunnerPreferences';
import { MALAWI_CITIES, BRAND } from '../../data/tumaData';
import { useAuth } from '../../context/AuthContext';
import { AuthService } from '../../services/auth.service';

interface RunnerPreferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPreferencesSaved?: (updated: RunnerPreferences) => void;
}

export function RunnerPreferencesModal({
  isOpen,
  onClose,
  onPreferencesSaved,
}: RunnerPreferencesModalProps) {
  const { user, isAuthenticated, isPrototypeSession, refreshProfile } = useAuth();
  const [preferences, setPreferences] = useState<RunnerPreferences>(() =>
    RunnerPreferencesRegistry.getPreferences()
  );

  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPreferences(RunnerPreferencesRegistry.getPreferences());
      setSavedNotice(false);
      setSaveError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  // Find areas for selected city
  const cityData = MALAWI_CITIES.find((c) => c.city === preferences.cityHub);
  const cityAreas = cityData ? cityData.hubs : [];

  const handleWorkingStatusChange = (status: RunnerWorkingStatus) => {
    setPreferences((prev) => ({
      ...prev,
      workingStatus: status,
    }));
  };

  const handleToggleTaskType = (taskType: string) => {
    setPreferences((prev) => {
      const exists = prev.taskTypes.includes(taskType);
      if (exists) {
        // Keep at least one selected
        if (prev.taskTypes.length <= 1) return prev;
        return {
          ...prev,
          taskTypes: prev.taskTypes.filter((t) => t !== taskType),
        };
      } else {
        return {
          ...prev,
          taskTypes: [...prev.taskTypes, taskType],
        };
      }
    });
  };

  const handleCityChange = (newCity: MalawiCity) => {
    const newCityData = MALAWI_CITIES.find((c) => c.city === newCity);
    const newAreas = newCityData ? newCityData.hubs.slice(0, 3) : [];
    setPreferences((prev) => ({
      ...prev,
      cityHub: newCity,
      preferredAreas: newAreas,
    }));
  };

  const handleToggleArea = (area: string) => {
    setPreferences((prev) => {
      const exists = prev.preferredAreas.includes(area);
      if (exists) {
        return {
          ...prev,
          preferredAreas: prev.preferredAreas.filter((a) => a !== area),
        };
      } else {
        return {
          ...prev,
          preferredAreas: [...prev.preferredAreas, area],
        };
      }
    });
  };

  const handleToggleWorkingTime = (time: RunnerWorkingTimePreference) => {
    setPreferences((prev) => {
      const exists = prev.workingTimes.includes(time);
      if (exists) {
        if (prev.workingTimes.length <= 1) return prev;
        return {
          ...prev,
          workingTimes: prev.workingTimes.filter((t) => t !== time),
        };
      } else {
        return {
          ...prev,
          workingTimes: [...prev.workingTimes, time],
        };
      }
    });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setSaveError('');
    try {
      if (isAuthenticated && !isPrototypeSession && user) {
        await AuthService.updateUserProfile(user.uid, {
          cityHub: preferences.cityHub,
          transportMethod: preferences.transportType,
        });
        await refreshProfile();
      }

      RunnerPreferencesRegistry.savePreferences(preferences);
      setSavedNotice(true);
      if (onPreferencesSaved) {
        onPreferencesSaved(preferences);
      }
      setTimeout(() => {
        setSavedNotice(false);
        onClose();
      }, 1200);
    } catch (error) {
      console.error('[RunnerPreferencesModal] Could not save runner preferences:', error);
      setSaveError('Could not save your runner profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const getTransportIcon = (transport: RunnerTransportOption) => {
    switch (transport) {
      case 'Walking':
        return Footprints;
      case 'Bicycle':
        return Bike;
      case 'Motorbike':
        return Zap;
      case 'Car':
        return Car;
      case 'Public transport':
        return Bus;
      default:
        return Bike;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/75 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div 
        className="bg-white rounded-3xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden my-auto animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-6 bg-slate-900 text-white border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center font-bold">
              <SlidersHorizontal className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-extrabold text-white font-heading tracking-tight">
                  Your runner availability
                </h2>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-emerald-950 text-emerald-300 border border-emerald-800">
                  Settings Prototype
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Set working status, preferred task categories, transport mode, and city coverage
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close availability settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-6 text-slate-800 text-xs sm:text-sm">
          
          {/* Prototype disclaimer banner */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 text-xs text-emerald-900 space-y-1">
            <div className="font-bold flex items-center space-x-1.5 text-emerald-950">
              <Info className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Simulated Prototype Settings</span>
            </div>
            <p className="text-emerald-800/90 leading-relaxed">
              Your availability is simulated in this prototype. In the production version, it would help TUMA show suitable tasks.
            </p>
          </div>

          {/* Section 1: Working Status */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
              1. Current Working Status
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              
              {/* Option: Available for tasks */}
              <button
                type="button"
                onClick={() => handleWorkingStatusChange('available')}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2 ${
                  preferences.workingStatus === 'available'
                    ? 'bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-950 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <Zap className="w-4 h-4" />
                  </div>
                  {preferences.workingStatus === 'available' && (
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm">Available for tasks</div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Ready to receive & review nearby task opportunities
                  </p>
                </div>
              </button>

              {/* Option: Taking a break */}
              <button
                type="button"
                onClick={() => handleWorkingStatusChange('taking_break')}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2 ${
                  preferences.workingStatus === 'taking_break'
                    ? 'bg-amber-50/90 border-amber-500 ring-2 ring-amber-500/20 text-amber-950 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                    <Coffee className="w-4 h-4" />
                  </div>
                  {preferences.workingStatus === 'taking_break' && (
                    <span className="w-5 h-5 rounded-full bg-amber-600 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm">Taking a break</div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Temporarily resting — no new demo tasks suggested
                  </p>
                </div>
              </button>

              {/* Option: Offline */}
              <button
                type="button"
                onClick={() => handleWorkingStatusChange('offline')}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between space-y-2 ${
                  preferences.workingStatus === 'offline'
                    ? 'bg-slate-200/90 border-slate-500 ring-2 ring-slate-400/20 text-slate-950 shadow-xs'
                    : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="w-8 h-8 rounded-xl bg-slate-200 text-slate-700 flex items-center justify-center font-bold">
                    <Moon className="w-4 h-4" />
                  </div>
                  {preferences.workingStatus === 'offline' && (
                    <span className="w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center">
                      <Check className="w-3 h-3" />
                    </span>
                  )}
                </div>
                <div>
                  <div className="font-bold text-xs sm:text-sm">Offline</div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    Not working right now — new task acceptance paused
                  </p>
                </div>
              </button>

            </div>
          </div>

          {/* Section 2: Preferred Task Types */}
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
                2. Preferred Task Types
              </label>
              <span className="text-[11px] text-slate-500">Select one or more</span>
            </div>
            
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {RUNNER_TASK_TYPE_OPTIONS.map((type) => {
                const isSelected = preferences.taskTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleToggleTaskType(type)}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-semibold text-left transition-all cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? 'bg-emerald-50 text-emerald-900 border-emerald-400 font-bold shadow-2xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <span className="truncate mr-1">{type}</span>
                    <span
                      className={`w-4 h-4 rounded-md flex items-center justify-center shrink-0 border text-[10px] ${
                        isSelected
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {isSelected && <Check className="w-3 h-3" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 3: Preferred City Hub & Areas */}
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
              3. Preferred City Hub & Operating Areas
            </label>
            
            {/* City Selection */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {MALAWI_CITIES.map((c) => {
                const isSelected = preferences.cityHub === c.city;
                return (
                  <button
                    key={c.city}
                    type="button"
                    onClick={() => handleCityChange(c.city)}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer flex items-center justify-center space-x-1.5 ${
                      isSelected
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{c.city}</span>
                  </button>
                );
              })}
            </div>

            {/* Selectable demo areas in chosen city */}
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-[11px] font-bold text-slate-700 block">
                Selectable local hubs in {preferences.cityHub}:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {cityAreas.map((area) => {
                  const isAreaSelected = preferences.preferredAreas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => handleToggleArea(area)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
                        isAreaSelected
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-400 font-bold'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border-slate-200'
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 4: Travel Range & Transport Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
            
            {/* Travel Range */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
                4. Max Travel Range
              </label>
              <div className="space-y-1.5">
                {RUNNER_TRAVEL_RANGE_OPTIONS.map((opt) => {
                  const isSelected = preferences.maxTravelRange === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setPreferences((prev) => ({
                          ...prev,
                          maxTravelRange: opt.id,
                        }))
                      }
                      className={`w-full py-2 px-3 rounded-xl border text-xs text-left transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-950 border-emerald-400 font-bold'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Transport Type */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
                5. Transport Mode
              </label>
              <div className="space-y-1.5">
                {RUNNER_TRANSPORT_OPTIONS.map((t) => {
                  const isSelected = preferences.transportType === t;
                  const Icon = getTransportIcon(t);
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() =>
                        setPreferences((prev) => ({
                          ...prev,
                          transportType: t,
                        }))
                      }
                      className={`w-full py-2 px-3 rounded-xl border text-xs text-left transition-all cursor-pointer flex items-center justify-between ${
                        isSelected
                          ? 'bg-emerald-50 text-emerald-950 border-emerald-400 font-bold'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center space-x-2">
                        <Icon className="w-3.5 h-3.5 text-emerald-700" />
                        <span>{t}</span>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                    </button>
                  );
                })}
              </div>
            </div>

          </div>

          {/* Section 5: Preferred Working Times */}
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-900 uppercase tracking-wider">
              6. Preferred Working Times
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {RUNNER_WORKING_TIME_OPTIONS.map((time) => {
                const isSelected = preferences.workingTimes.includes(time);
                return (
                  <button
                    key={time}
                    type="button"
                    onClick={() => handleToggleWorkingTime(time)}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold text-center transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50 text-emerald-950 border-emerald-400 font-bold'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {time}
                  </button>
                );
              })}
            </div>
          </div>

        </div>

        {/* Footer with Save Action and confirmation */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0 text-xs">
          <div>
            {savedNotice ? (
              <div className="text-emerald-700 font-bold flex items-center space-x-1.5 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Runner preferences saved successfully.</span>
              </div>
            ) : saveError ? (
              <span role="alert" className="text-rose-700 font-bold">{saveError}</span>
            ) : (
              <span className="text-slate-500">
                Changes update your runner profile and task preferences.
              </span>
            )}
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-initial px-4 py-2 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-xl font-bold transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isSaving}
              className="flex-1 sm:flex-initial px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold transition-all shadow-xs flex items-center justify-center space-x-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSaving ? 'Saving…' : 'Save preferences'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
