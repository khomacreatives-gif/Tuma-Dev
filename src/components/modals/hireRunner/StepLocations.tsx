import React from 'react';
import {
  MapPin,
  Plus,
  X,
  ArrowLeft,
  ArrowRight,
  Save,
  Phone,
} from 'lucide-react';
import { APPROVED_PILOT_CITIES, PILOT_CITY_AREAS } from '../../../data/demoPilotRegistry';
import { TRAVEL_DISTANCE_OPTIONS, formatMWK } from '../../../lib/utils';
import type { MalawiCity, TaskUrgency } from '../../../types';
import type { HireRunnerWizard } from './useHireRunnerWizard';

export interface AreaSuggestionsProps {
  city: MalawiCity;
  selectedArea: string;
  onSelect: (area: string) => void;
  keyPrefix: string;
  activeCities: readonly string[];
  activeAreasByCity?: Partial<Record<MalawiCity, string[]>>;
}

export function AreaSuggestions({
  city,
  selectedArea,
  onSelect,
  keyPrefix,
  activeCities,
  activeAreasByCity,
}: AreaSuggestionsProps) {
  return (
    <div className="pt-1 flex flex-wrap gap-1.5 items-center">
      <span className="text-[10px] text-slate-500 font-semibold">Approved areas in {city}:</span>
      {(PILOT_CITY_AREAS[city] || []).map((ar) => {
        const activeAreasForCity =
          city !== 'Other' ? activeAreasByCity?.[city] || [] : [];
        const isAreaOpen = activeCities.includes(city as MalawiCity) && activeAreasForCity.includes(ar);
        return (
          <button
            key={`${keyPrefix}-${ar}`}
            type="button"
            disabled={!isAreaOpen}
            onClick={() => onSelect(ar)}
            title={isAreaOpen ? `Select ${ar}` : `${ar} is currently paused`}
            className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors ${isAreaOpen
                ? selectedArea === ar
                  ? 'bg-emerald-600 text-white border-emerald-600 cursor-pointer font-semibold'
                  : 'bg-white hover:bg-emerald-50 hover:text-emerald-800 border-slate-200 text-slate-700 cursor-pointer'
                : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
              }`}
          >
            {ar}
          </button>
        );
      })}
    </div>
  );
}

export interface StepLocationsProps {
  wizard: HireRunnerWizard;
}

export function StepLocations({ wizard }: StepLocationsProps) {
  const {
    city,
    setCity,
    setValidationError,
    pickupArea,
    setPickupArea,
    pickupLandmark,
    setPickupLandmark,
    pickupNote,
    setPickupNote,
    showPickupNote,
    setShowPickupNote,
    dropoffArea,
    setDropoffArea,
    dropoffLandmark,
    setDropoffLandmark,
    dropoffNote,
    setDropoffNote,
    showDropoffNote,
    setShowDropoffNote,
    travelDistance,
    setTravelDistance,
    urgency,
    setUrgency,
    isScheduled,
    setIsScheduled,
    preferredDate,
    setPreferredDate,
    preferredTime,
    setPreferredTime,
    customerName,
    setCustomerName,
    customerPhone,
    setCustomerPhone,
    pilotSettings,
    selectedCategoryDef,
    handleProceedToReview,
    handleSaveDraft,
  } = wizard;

  return (
    <form onSubmit={handleProceedToReview} className="space-y-5 animate-in fade-in">
      {/* Category Breadcrumb */}
      <div className="flex items-center justify-between bg-emerald-50/80 px-3.5 py-2 rounded-xl border border-emerald-100 text-xs">
        <div className="flex items-center space-x-2">
          <span className="text-emerald-800 font-bold">Category:</span>
          <span className="text-slate-800 font-semibold">{selectedCategoryDef.title}</span>
        </div>
        <button
          type="button"
          onClick={() => wizard.setStep(1)}
          className="text-emerald-700 font-bold hover:underline cursor-pointer"
        >
          Change
        </button>
      </div>

      {/* Two Distinct Location Cards */}
      <div className="space-y-4">
        {/* 1. Pickup Card */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
              <div className="w-6 h-6 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
                <MapPin className="w-3.5 h-3.5" />
              </div>
              <span>Pickup Location</span>
            </div>

            {/* City Selector (Approved TUMA Cities Only) */}
            <div className="flex items-center space-x-1 text-[11px] text-slate-600">
              <span>City:</span>
              <select
                value={city}
                onChange={(e) => {
                  setCity(e.target.value as MalawiCity);
                  setPickupArea('');
                  setDropoffArea('');
                  setValidationError('');
                }}
                className="bg-white border border-slate-300 rounded-lg px-2 py-0.5 text-xs font-bold text-slate-800 focus:outline-hidden"
              >
                {APPROVED_PILOT_CITIES.map((cityName) => {
                  const isCityActive = pilotSettings.activeCities.includes(cityName);
                  return (
                    <option key={cityName} value={cityName}>
                      {cityName} {isCityActive ? '(Active)' : '(Closed)'}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                Pickup Area / Neighbourhood *
              </label>
              <input
                type="text"
                required
                value={pickupArea}
                onChange={(e) => setPickupArea(e.target.value)}
                placeholder="e.g. Area 47 Sector 3, City Centre"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                Recognizable Landmark *
              </label>
              <input
                type="text"
                required
                value={pickupLandmark}
                onChange={(e) => setPickupLandmark(e.target.value)}
                placeholder="e.g. Near Area 18 Puma, Opposite Gateway Mall"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Expandable Location Note */}
          {!showPickupNote && !pickupNote ? (
            <button
              type="button"
              onClick={() => setShowPickupNote(true)}
              className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold flex items-center space-x-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add gate, building, or specific pickup note</span>
            </button>
          ) : (
            <div>
              <input
                type="text"
                value={pickupNote}
                onChange={(e) => setPickupNote(e.target.value)}
                placeholder="e.g. Blue gate, 2nd floor office reception, stall #12..."
                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          )}

          {/* Approved Area Quick Suggestions for Selected City */}
          <AreaSuggestions
            city={city}
            selectedArea={pickupArea}
            onSelect={(ar) => {
              setPickupArea(ar);
              setValidationError('');
            }}
            keyPrefix="pickup-sugg"
            activeCities={pilotSettings.activeCities}
            activeAreasByCity={pilotSettings.activeAreasByCity}
          />
        </div>

        {/* 2. Destination Card */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
            <div className="w-6 h-6 rounded-lg bg-slate-800 text-white flex items-center justify-center">
              <MapPin className="w-3.5 h-3.5" />
            </div>
            <span>Delivery Destination</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                Destination Area / Neighbourhood *
              </label>
              <input
                type="text"
                required
                value={dropoffArea}
                onChange={(e) => setDropoffArea(e.target.value)}
                placeholder="e.g. Area 10, Area 3, Biwi"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                Recognizable Landmark *
              </label>
              <input
                type="text"
                required
                value={dropoffLandmark}
                onChange={(e) => setDropoffLandmark(e.target.value)}
                placeholder="e.g. Next to Area 10 Total, Behind Civic Offices"
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          </div>

          {/* Expandable Location Note */}
          {!showDropoffNote && !dropoffNote ? (
            <button
              type="button"
              onClick={() => setShowDropoffNote(true)}
              className="text-[11px] text-emerald-700 hover:text-emerald-800 font-semibold flex items-center space-x-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add gate, building, or specific delivery note</span>
            </button>
          ) : (
            <div>
              <input
                type="text"
                value={dropoffNote}
                onChange={(e) => setDropoffNote(e.target.value)}
                placeholder="e.g. Red roof house, ask for Chimwemwe..."
                className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-hidden focus:border-emerald-600"
              />
            </div>
          )}

          {/* Approved Area Quick Suggestions for Selected City */}
          <AreaSuggestions
            city={city}
            selectedArea={dropoffArea}
            onSelect={(ar) => {
              setDropoffArea(ar);
              setValidationError('');
            }}
            keyPrefix="dropoff-sugg"
            activeCities={pilotSettings.activeCities}
            activeAreasByCity={pilotSettings.activeAreasByCity}
          />
        </div>
      </div>

      {/* Travel Distance Range */}
      <div className="space-y-2">
        <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider">
          Estimated Trip Distance
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {TRAVEL_DISTANCE_OPTIONS.map((opt) => {
            const isSelected = travelDistance === opt.id;
            const isNotSure = opt.id === 'not_sure';
            return (
              <button
                type="button"
                key={opt.id}
                onClick={() => setTravelDistance(opt.id)}
                className={`p-2.5 rounded-xl border text-left text-xs transition-all cursor-pointer ${isNotSure ? 'col-span-2 sm:col-span-4 flex items-center justify-between' : ''
                  } ${isSelected
                    ? 'border-emerald-600 bg-emerald-50 text-slate-900 font-bold ring-1 ring-emerald-600'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
              >
                <div>
                  <span className="block text-xs font-bold">
                    {isNotSure ? 'I am not sure — approximately 4 km default' : opt.label}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {opt.distanceDesc}
                  </span>
                </div>
                <span className={`text-[11px] font-bold text-emerald-700 ${isNotSure ? '' : 'mt-1 block'}`}>
                  +{formatMWK(opt.feeMWK)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Urgency & Timing */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
            Urgency
          </label>
          <select
            value={urgency}
            onChange={(e) => setUrgency(e.target.value as TaskUrgency)}
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-hidden focus:border-emerald-600"
          >
            <option value="standard">Standard (1-2 Hours) (+K0)</option>
            <option value="express">Express (&lt; 45 Mins) (+K2,500)</option>
            <option value="same_day">Urgent Same-Day (+K1,000)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-800 uppercase tracking-wider mb-1">
            Timing
          </label>
          {!isScheduled ? (
            <div className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs">
              <span className="font-semibold text-slate-700">Today, as soon as possible</span>
              <button
                type="button"
                onClick={() => {
                  setIsScheduled(true);
                  if (!preferredTime || preferredTime === 'As soon as possible') {
                    setPreferredTime('10:00');
                  }
                }}
                className="text-[11px] text-emerald-700 font-bold hover:underline cursor-pointer"
              >
                Schedule for later
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <div className="flex items-center space-x-2">
                <input
                  type="date"
                  required
                  min={new Date().toISOString().split('T')[0]}
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="flex-1 px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
                <input
                  type="text"
                  required
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  placeholder="e.g. 10:00"
                  className="w-28 px-2.5 py-1.5 bg-white border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => {
                    setIsScheduled(false);
                    setPreferredTime('As soon as possible');
                  }}
                  className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                  title="Reset to ASAP"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="text-[10px] text-slate-500 block">
                Enter a future date and time (e.g. 09:30 or 14:00) within active operating hours.
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Customer Contact Details */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl">
        <div>
          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
            Your Name
          </label>
          <input
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g. Chimwemwe Banda"
            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600"
          />
        </div>

        <div>
          <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1 flex items-center space-x-1">
            <Phone className="w-3 h-3 text-emerald-600" />
            <span>Malawi Phone (+265) *</span>
          </label>
          <input
            type="tel"
            required
            value={customerPhone}
            onChange={(e) => setCustomerPhone(e.target.value)}
            placeholder="+265 999 123 456"
            className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-emerald-600 font-mono"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="pt-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => wizard.setStep(1)}
          className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 flex items-center space-x-1 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </button>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-slate-500" />
            <span>Save draft</span>
          </button>

          <button
            type="submit"
            className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer shadow-xs"
          >
            <span>Continue to Review</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </form>
  );
}
