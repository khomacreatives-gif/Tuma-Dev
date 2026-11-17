/**
 * PHASE 8 INTEGRATION HELPER COMPONENT
 * Reusable wrapper for integrating runner profiles, messaging, and online services
 * across different modals and screens
 */

import React, { useState, useEffect } from 'react';
import { X, MessageCircle, Heart, Share2, ChevronRight } from 'lucide-react';
import { RunnerPublicProfile, OnlineServiceProfile } from '../../types';
import { RunnerProfileCard } from './RunnerProfileCard';
import { MessagingPanel } from '../messaging/MessagingPanel';
import { OnlineServicesProfile } from './OnlineServicesProfile';
import { MessagingService } from '../../services/messaging.service';

interface Phase8IntegrationProps {
  // Runner context
  runnerId: string;
  runnerProfile?: RunnerPublicProfile;
  onlineServiceProfile?: OnlineServiceProfile;

  // UI state
  defaultView?: 'profile' | 'messaging' | 'online_services';
  showMessaging?: boolean;
  showOnlineServices?: boolean;

  // Callbacks
  onClose?: () => void;
  onMessage?: (conversationId: string) => void;
  onHire?: () => void;
  onBookService?: () => void;

  // Customization
  compact?: boolean;
  className?: string;
}

/**
 * Phase 8 Unified Integration Component
 * Can be used in overlays, sidebars, or fullscreen
 */
export function Phase8Integration({
  runnerId,
  runnerProfile,
  onlineServiceProfile,
  defaultView = 'profile',
  showMessaging = true,
  showOnlineServices = true,
  onClose,
  onMessage,
  onHire,
  onBookService,
  compact = false,
  className = '',
}: Phase8IntegrationProps) {
  const [currentView, setCurrentView] = useState<'profile' | 'messaging' | 'online_services'>(
    defaultView
  );
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /**
   * Handle message button click - start or switch to messaging
   */
  const handleMessage = async () => {
    if (loading) return;

    try {
      setLoading(true);

      // Start conversation with runner
      const { conversationId: convId } = await MessagingService.startConversation(runnerId);

      setConversationId(convId);
      setCurrentView('messaging');

      if (onMessage) {
        onMessage(convId);
      }
    } catch (error) {
      console.error('Failed to start conversation:', error);
      alert('Could not start messaging. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  /**
   * Render profile view
   */
  const renderProfileView = () => {
    if (!runnerProfile) {
      return (
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <p className="text-slate-500">Loading runner profile...</p>
          </div>
        </div>
      );
    }

    return (
      <div className={compact ? 'space-y-3' : 'space-y-6'}>
        <RunnerProfileCard
          profile={runnerProfile}
          onMessage={showMessaging ? handleMessage : undefined}
          onHire={onHire}
          onViewOnlineServices={
            showOnlineServices && onlineServiceProfile
              ? () => setCurrentView('online_services')
              : undefined
          }
          className={compact ? 'scale-95 origin-top-left' : ''}
        />

        {/* Quick action buttons */}
        <div className={`flex gap-2 ${compact ? 'flex-col' : 'flex-row'}`}>
          {showMessaging && (
            <button
              onClick={handleMessage}
              disabled={loading}
              className="flex-1 px-4 py-2.5 bg-blue-500 hover:bg-blue-600 disabled:bg-slate-300 text-white font-bold rounded-lg transition-all flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-4 h-4" />
              <span>{loading ? 'Starting...' : 'Message'}</span>
            </button>
          )}

          {showOnlineServices && onlineServiceProfile && (
            <button
              onClick={() => setCurrentView('online_services')}
              className="flex-1 px-4 py-2.5 bg-purple-500 hover:bg-purple-600 text-white font-bold rounded-lg transition-all flex items-center justify-center gap-2"
            >
              <span>Online Services</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    );
  };

  /**
   * Render messaging view
   */
  const renderMessagingView = () => {
    if (!conversationId) {
      return (
        <div className="flex items-center justify-center h-96">
          <p className="text-slate-500">No conversation selected</p>
        </div>
      );
    }

    return (
      <MessagingPanel
        conversation={{
          id: conversationId,
          participant1Id: runnerId,
          participant1Name: runnerProfile?.fullName || 'Runner',
          participant1AvatarUrl: runnerProfile?.avatarUrl,
          participant2Id: '', // Current user ID would be set by caller
          participant2Name: '', // Current user name
          lastMessage: undefined,
          lastMessageAt: undefined,
          unreadCount1: 0,
          unreadCount2: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        }}
        messages={[]}
        currentUserId="" // Should be set by caller
        onSendMessage={(content) => {
          console.log('Sending message:', content);
          // Handle message sending
        }}
        onDeleteMessage={(messageId) => {
          console.log('Deleting message:', messageId);
          // Handle message deletion
        }}
      />
    );
  };

  /**
   * Render online services view
   */
  const renderOnlineServicesView = () => {
    if (!onlineServiceProfile) {
      return (
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <p className="text-slate-500 mb-2">No online services available</p>
            <p className="text-xs text-slate-400">
              {runnerProfile?.fullName} is not offering online services at this time.
            </p>
          </div>
        </div>
      );
    }

    return (
      <OnlineServicesProfile
        profile={onlineServiceProfile}
        runnerName={runnerProfile?.fullName || 'Runner'}
        runnerRating={runnerProfile?.rating || 0}
        onBookService={onBookService}
      />
    );
  };

  /**
   * Render navigation tabs
   */
  const renderNavigation = () => {
    if (compact) return null;

    const tabs = [
      { id: 'profile' as const, label: 'Profile', show: true },
      { id: 'messaging' as const, label: 'Messages', show: showMessaging },
      {
        id: 'online_services' as const,
        label: 'Services',
        show: showOnlineServices && !!onlineServiceProfile,
      },
    ];

    const visibleTabs = tabs.filter(t => t.show);

    if (visibleTabs.length <= 1) return null;

    return (
      <div className="flex border-b border-slate-200">
        {visibleTabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setCurrentView(tab.id)}
            className={`flex-1 py-3 px-4 font-bold text-sm transition-all border-b-2 ${
              currentView === tab.id
                ? 'border-purple-500 text-purple-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className={`bg-white rounded-lg overflow-hidden ${className}`}>
      {/* Header */}
      {!compact && (
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-xl font-bold text-slate-900">
            {currentView === 'profile' && 'Runner Profile'}
            {currentView === 'messaging' && 'Messages'}
            {currentView === 'online_services' && 'Online Services'}
          </h2>

          {onClose && (
            <button
              onClick={onClose}
              className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="w-5 h-5 text-slate-600" />
            </button>
          )}
        </div>
      )}

      {/* Navigation tabs */}
      {renderNavigation()}

      {/* Content */}
      <div className={compact ? 'p-3' : 'p-6'}>
        {currentView === 'profile' && renderProfileView()}
        {currentView === 'messaging' && renderMessagingView()}
        {currentView === 'online_services' && renderOnlineServicesView()}
      </div>
    </div>
  );
}

/**
 * Modal wrapper for Phase 8 Integration
 * Use this to display runner profiles in a modal overlay
 */
export function Phase8IntegrationModal({
  isOpen,
  onClose,
  ...props
}: Phase8IntegrationProps & { isOpen: boolean }) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <Phase8Integration {...props} onClose={onClose} />
      </div>
    </div>
  );
}

/**
 * Sidebar wrapper for Phase 8 Integration
 * Use this to display runner profiles in a sidebar
 */
export function Phase8IntegrationSidebar({
  isOpen,
  onClose,
  ...props
}: Phase8IntegrationProps & { isOpen: boolean }) {
  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 lg:hidden"
        onClick={onClose}
      />

      {/* Sidebar */}
      <div className="fixed inset-y-0 right-0 w-full max-w-md bg-white shadow-xl z-40 transform transition-transform duration-300 overflow-y-auto">
        <Phase8Integration {...props} onClose={onClose} />
      </div>
    </>
  );
}

/**
 * Compact runner card for use in listings
 * Shows preview of runner with minimal info
 */
export function Phase8CompactCard({
  runnerId,
  runnerProfile,
  onViewProfile,
  onMessage,
  className = '',
}: {
  runnerId: string;
  runnerProfile?: RunnerPublicProfile;
  onViewProfile?: () => void;
  onMessage?: () => void;
  className?: string;
}) {
  if (!runnerProfile) return null;

  return (
    <div
      className={`bg-white border border-slate-200 rounded-lg p-4 hover:shadow-md transition-all cursor-pointer ${className}`}
      onClick={onViewProfile}
    >
      {/* Header */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-slate-900">{runnerProfile.fullName}</h3>
            {runnerProfile.isVerified && (
              <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                ✓ Verified
              </span>
            )}
          </div>

          <p className="text-sm text-slate-600 mt-1">
            {runnerProfile.location.area} • {runnerProfile.location.city}
          </p>
        </div>

        {/* Rating */}
        <div className="text-right">
          <div className="text-lg font-bold text-yellow-500">⭐ {runnerProfile.rating.toFixed(1)}</div>
          <p className="text-xs text-slate-500">{runnerProfile.reviewsCount} reviews</p>
        </div>
      </div>

      {/* Bio preview */}
      <p className="text-sm text-slate-700 line-clamp-2 mb-3">{runnerProfile.publicBio}</p>

      {/* Transport methods */}
      <div className="flex flex-wrap gap-1 mb-3">
        {runnerProfile.transportMethods.slice(0, 3).map((method, idx) => (
          <span key={idx} className="text-xs bg-slate-100 text-slate-700 px-2 py-1 rounded">
            {method}
          </span>
        ))}
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-3 border-t border-slate-100">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onViewProfile?.();
          }}
          className="flex-1 py-1.5 text-sm font-bold text-purple-600 hover:bg-purple-50 rounded transition-colors"
        >
          View Profile
        </button>

        {onMessage && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onMessage();
            }}
            className="px-3 py-1.5 text-sm font-bold bg-blue-500 text-white hover:bg-blue-600 rounded transition-colors flex items-center gap-1"
          >
            <MessageCircle className="w-4 h-4" />
            Message
          </button>
        )}
      </div>
    </div>
  );
}

export default Phase8Integration;
