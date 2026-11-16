import React, { useState } from 'react';
import { 
  Bell, 
  CheckCheck, 
  Trash2, 
  Info, 
  Clock, 
  Tag, 
  ExternalLink, 
  CheckCircle2, 
  AlertTriangle, 
  Sparkles, 
  ShieldAlert, 
  Filter, 
  Search, 
  X,
  Coffee,
  Moon,
  ChevronRight,
  ArrowRight
} from 'lucide-react';
import { DemoUpdate, DemoUpdateRole, DemoUpdateCategory } from '../../types';
import { UpdatesRegistry, UPDATES_DISCLAIMER_TEXT } from '../../data/demoUpdatesRegistry';

interface UpdatesCentreViewProps {
  role: DemoUpdateRole;
  updates: DemoUpdate[];
  onSelectTaskRef?: (taskRef: string) => void;
  onNavigateTab?: (tab: string) => void;
  isRunnerOffline?: boolean;
  runnerWorkingStatus?: 'available' | 'taking_break' | 'offline';
  compact?: boolean;
  filterTaskRef?: string; // Optional: filter for only a specific task in customer tracker
}

export function UpdatesCentreView({
  role,
  updates,
  onSelectTaskRef,
  onNavigateTab,
  isRunnerOffline = false,
  runnerWorkingStatus = 'available',
  compact = false,
  filterTaskRef,
}: UpdatesCentreViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // Filter updates based on role, category, search, and optional taskRef filter
  const roleUpdates = updates.filter((u) => u.role === role);
  
  const filteredUpdates = roleUpdates.filter((item) => {
    if (filterTaskRef && item.relatedTaskRef && item.relatedTaskRef.toUpperCase() !== filterTaskRef.toUpperCase()) {
      return false;
    }
    if (selectedCategory !== 'all') {
      if (item.category !== selectedCategory) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = item.title.toLowerCase().includes(q);
      const matchMsg = item.message.toLowerCase().includes(q);
      const matchRef = item.relatedTaskRef ? item.relatedTaskRef.toLowerCase().includes(q) : false;
      if (!matchTitle && !matchMsg && !matchRef) return false;
    }
    return true;
  });

  const unreadCount = filteredUpdates.filter((u) => !u.read).length;
  const totalUnreadForRole = roleUpdates.filter((u) => !u.read).length;

  const handleMarkAllRead = () => {
    UpdatesRegistry.markAllAsRead(role);
  };

  const handleMarkSingleRead = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    UpdatesRegistry.markAsRead(id);
  };

  const handleConfirmClear = () => {
    UpdatesRegistry.clearRoleUpdates(role);
    setShowClearConfirm(false);
  };

  const getCategoryBadgeClass = (category: DemoUpdateCategory) => {
    switch (category) {
      case 'requests':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'runners':
        return 'bg-blue-100 text-blue-800 border-blue-200';
      case 'support':
        return 'bg-amber-100 text-amber-800 border-amber-200';
      case 'pilot':
        return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'tasks':
      default:
        return 'bg-slate-100 text-slate-800 border-slate-200';
    }
  };

  const getCategoryLabel = (category: DemoUpdateCategory) => {
    switch (category) {
      case 'requests': return 'Request';
      case 'runners': return 'Runner';
      case 'support': return 'Support';
      case 'pilot': return 'Pilot';
      case 'tasks': return 'Task';
      default: return 'General';
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h4 className="text-sm sm:text-base font-bold text-slate-900 font-heading">
                {role === 'customer' ? 'Task & Errand Updates' : role === 'runner' ? 'Runner In-App Updates' : 'Operations Activity & Updates'}
              </h4>
              {totalUnreadForRole > 0 && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white shadow-xs">
                  {totalUnreadForRole} UNREAD
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              {role === 'customer'
                ? 'Session activity feed for your errand requests'
                : role === 'runner'
                ? 'Simulated order dispatch & preferences notices for current prototype session'
                : 'Internal activity log for customer requests, runners, and support'}
            </p>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center space-x-2 self-end sm:self-center">
          {totalUnreadForRole > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors flex items-center space-x-1.5 cursor-pointer"
              title="Mark all updates as read"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark all read</span>
            </button>
          )}

          {roleUpdates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 transition-colors flex items-center space-x-1.5 cursor-pointer"
              title="Clear notification list"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Clear feed</span>
            </button>
          )}
        </div>
      </div>

      {/* Role-Specific Filter Tabs */}
      {role === 'ops' && (
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100/80 p-1.5 rounded-xl border border-slate-200 text-xs">
          {[
            { id: 'all', label: 'All Updates' },
            { id: 'requests', label: 'Requests' },
            { id: 'runners', label: 'Runners' },
            { id: 'support', label: 'Support' },
            { id: 'pilot', label: 'Pilot' },
          ].map((cat) => {
            const count = cat.id === 'all' 
              ? roleUpdates.length 
              : roleUpdates.filter(u => u.category === cat.id).length;
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer flex items-center space-x-1.5 ${
                  isSelected
                    ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                }`}
              >
                <span>{cat.label}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isSelected ? 'bg-slate-900 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Runner Offline Warning Alert */}
      {role === 'runner' && runnerWorkingStatus !== 'available' && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-start space-x-2.5 text-xs text-amber-900 animate-in fade-in">
          {runnerWorkingStatus === 'taking_break' ? (
            <Coffee className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          ) : (
            <Moon className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          )}
          <div>
            <span className="font-bold block">
              Runner is currently {runnerWorkingStatus === 'taking_break' ? 'Taking a break' : 'Offline'}
            </span>
            <span className="text-amber-800 text-[11px]">
              New-task notifications cannot be accepted while in {runnerWorkingStatus === 'taking_break' ? 'break' : 'offline'} mode. Switch your status to <strong>Available</strong> in Preferences to accept errands.
            </span>
          </div>
        </div>
      )}

      {/* Simulated Disclaimer Banner */}
      <div className="px-3 py-2 bg-emerald-50/70 border border-emerald-100 rounded-xl flex items-start space-x-2 text-[11px] text-emerald-900">
        <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
        <span>{UPDATES_DISCLAIMER_TEXT}</span>
      </div>

      {/* Notification Items List */}
      <div className="space-y-2.5">
        {filteredUpdates.length === 0 ? (
          <div className="text-center py-10 bg-slate-50 rounded-2xl border border-dashed border-slate-200 p-6 space-y-2">
            <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Bell className="w-5 h-5" />
            </div>
            <h5 className="text-sm font-bold text-slate-700">No new demo updates</h5>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {filterTaskRef
                ? `No updates recorded for task ${filterTaskRef}. New status changes will appear here.`
                : 'Session notifications will appear automatically when you submit errands, update tasks, or make preference changes.'}
            </p>
          </div>
        ) : (
          filteredUpdates.map((item) => {
            const isUnread = !item.read;
            return (
              <div
                key={item.id}
                className={`p-3.5 sm:p-4 rounded-2xl border transition-all relative ${
                  isUnread
                    ? 'bg-white border-emerald-300 shadow-xs ring-1 ring-emerald-500/20'
                    : 'bg-slate-50/60 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex-1 space-y-1.5">
                    {/* Badges & Meta Row */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Explicit Read/Unread Badge */}
                      {isUnread ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-emerald-600 text-white tracking-wider shadow-xs">
                          ● NEW
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-slate-600 bg-slate-200/80 border border-slate-300 uppercase tracking-wider">
                          ✓ READ
                        </span>
                      )}

                      {/* Category Tag */}
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${getCategoryBadgeClass(item.category)}`}>
                        {getCategoryLabel(item.category)}
                      </span>

                      {/* Related Task Reference */}
                      {item.relatedTaskRef && (
                        <button
                          type="button"
                          onClick={() => onSelectTaskRef && onSelectTaskRef(item.relatedTaskRef!)}
                          className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-900 text-emerald-300 hover:bg-slate-800 transition-colors cursor-pointer"
                          title="View related task"
                        >
                          <span>{item.relatedTaskRef}</span>
                          <ExternalLink className="w-2.5 h-2.5 opacity-70" />
                        </button>
                      )}

                      {/* Relative Timestamp */}
                      <span className="inline-flex items-center text-[10px] text-slate-600 ml-auto space-x-1">
                        <Clock className="w-3 h-3 text-slate-500" />
                        <span>{item.timestamp}</span>
                      </span>
                    </div>

                    {/* Notification Title */}
                    <h5 className={`text-sm ${isUnread ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>
                      {item.title}
                    </h5>

                    {/* Plain Language Message */}
                    <p className={`text-xs ${isUnread ? 'text-slate-700' : 'text-slate-600'} leading-relaxed`}>
                      {item.message}
                    </p>

                    {/* Offline Note for Runner New Tasks */}
                    {role === 'runner' && isRunnerOffline && item.category === 'tasks' && item.title.toLowerCase().includes('available') && (
                      <div className="mt-2 p-2 bg-amber-50/80 border border-amber-200/80 rounded-lg text-[11px] text-amber-900 flex items-center space-x-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>Action disabled while offline or on break. Set status to Available to accept.</span>
                      </div>
                    )}
                  </div>

                  {/* Actions Column */}
                  <div className="flex flex-col items-end space-y-2 shrink-0 pt-0.5">
                    {isUnread && (
                      <button
                        type="button"
                        onClick={(e) => handleMarkSingleRead(item.id, e)}
                        className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer flex items-center space-x-1"
                        title="Mark this update as read"
                      >
                        <CheckCheck className="w-3 h-3" />
                        <span className="hidden sm:inline">Mark read</span>
                      </button>
                    )}

                    {item.actionTab && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(item.actionTab!)}
                        className="px-2 py-1 rounded-lg text-[11px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors flex items-center space-x-1 cursor-pointer"
                      >
                        <span>View</span>
                        <ChevronRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Clear Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 my-auto animate-in zoom-in-95">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5" />
            </div>

            <div className="text-center space-y-1.5">
              <h4 className="text-base font-bold text-slate-900 font-heading">
                Clear demo notifications?
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                This will only clear the simulated notification list for your current session. All related tasks, runner profiles, and support tickets will remain completely intact.
              </p>
            </div>

            <div className="flex items-center space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setShowClearConfirm(false)}
                className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="flex-1 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition-colors shadow-xs cursor-pointer"
              >
                Yes, clear notifications
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
