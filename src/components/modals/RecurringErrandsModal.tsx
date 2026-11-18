import React, { useState } from 'react';
import { X, Calendar, Repeat, CheckCircle2, PlusCircle, ArrowRight } from 'lucide-react';

interface RecurringErrandsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHireModal: () => void;
}

export function RecurringErrandsModal({
  isOpen,
  onClose,
  onOpenHireModal,
}: RecurringErrandsModalProps) {
  const [taskTitle, setTaskTitle] = useState('Weekly Office Stationery & Document Run');
  const [frequency, setFrequency] = useState<'weekly' | 'biweekly' | 'monthly'>('weekly');
  const [preferredDay, setPreferredDay] = useState('Monday');
  const [cityHub, setCityHub] = useState('Lilongwe');
  const [isSaved, setIsSaved] = useState(false);

  if (!isOpen) return null;

  const handleSaveRecurring = (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaved(true);
    setTimeout(() => {
      setIsSaved(false);
      onClose();
      onOpenHireModal();
    }, 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recurring-errands-title"
    >
      <div className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200 text-slate-900">
        {/* Header */}
        <div className="bg-emerald-900 text-white p-5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-700 text-white">
              <Repeat className="h-5 w-5" />
            </div>
            <div>
              <h3 id="recurring-errands-title" className="text-base font-extrabold text-white">
                Schedule Recurring Errand
              </h3>
              <p className="text-[11px] text-emerald-200">
                Automate weekly or monthly tasks across Malawi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-emerald-800 text-slate-200 transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 space-y-4">
          {isSaved ? (
            <div className="py-8 text-center space-y-3">
              <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto animate-bounce" />
              <h4 className="text-lg font-extrabold text-slate-900">Recurring Schedule Saved!</h4>
              <p className="text-xs text-slate-600">
                Your schedule has been registered. Opening booking to dispatch your first run...
              </p>
            </div>
          ) : (
            <form onSubmit={handleSaveRecurring} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-900">
                  Errand Description / Title
                </label>
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Weekly office grocery & document pickup"
                  className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-slate-900">
                    Frequency
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as any)}
                    className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="biweekly">Bi-weekly (Every 2 weeks)</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-extrabold text-slate-900">
                    Preferred Day
                  </label>
                  <select
                    value={preferredDay}
                    onChange={(e) => setPreferredDay(e.target.value)}
                    className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                  >
                    <option value="Monday">Monday</option>
                    <option value="Tuesday">Tuesday</option>
                    <option value="Wednesday">Wednesday</option>
                    <option value="Thursday">Thursday</option>
                    <option value="Friday">Friday</option>
                    <option value="Saturday">Saturday</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-900">
                  City Hub
                </label>
                <select
                  value={cityHub}
                  onChange={(e) => setCityHub(e.target.value)}
                  className="w-full rounded-2xl border border-slate-300 p-3 text-xs text-slate-900 bg-white focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 outline-none"
                >
                  <option value="Lilongwe">Lilongwe</option>
                  <option value="Blantyre">Blantyre</option>
                  <option value="Zomba">Zomba</option>
                  <option value="Mzuzu">Mzuzu</option>
                </select>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <Calendar className="h-4 w-4 text-emerald-700" />
                  <span>Automated Scheduling Benefits</span>
                </div>
                <p className="text-[11px] text-emerald-800">
                  Recurring tasks automatically match with your favorite verified runner in {cityHub} on your chosen schedule.
                </p>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold text-xs py-3 px-4 shadow-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>Save Recurring Schedule & Book Now</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
