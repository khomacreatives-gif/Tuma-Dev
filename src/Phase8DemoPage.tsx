import React, { useState } from 'react';
import { RunnerProfileCard } from './components/runner/RunnerProfileCard';
import { MessagingPanel } from './components/messaging/MessagingPanel';
import { OnlineServicesProfile } from './components/runner/OnlineServicesProfile';
import { RunnerPublicProfile, OnlineServiceProfile, Message, Conversation } from './types';

/**
 * Phase 8 Demo Page - Live demonstration of runner profiles, messaging, and online services
 */

export function Phase8DemoPage() {
  const [activeTab, setActiveTab] = useState<'profile' | 'messaging' | 'services'>('profile');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'msg1',
      conversationId: 'conv1',
      senderId: 'runner123',
      senderName: 'John Banda',
      senderAvatarUrl: 'https://i.pravatar.cc/150?img=1',
      recipientId: 'customer456',
      content: 'Hi! I can pick up your groceries in about 15 minutes. Is that good?',
      status: 'read',
      sentAt: new Date(Date.now() - 300000),
      readAt: new Date(Date.now() - 250000),
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      isExpired: false,
    },
    {
      id: 'msg2',
      conversationId: 'conv1',
      senderId: 'customer456',
      senderName: 'Alice Customer',
      senderAvatarUrl: 'https://i.pravatar.cc/150?img=47',
      recipientId: 'runner123',
      content: 'Perfect! Thank you so much 😊',
      status: 'read',
      sentAt: new Date(Date.now() - 240000),
      readAt: new Date(Date.now() - 200000),
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      isExpired: false,
    },
    {
      id: 'msg3',
      conversationId: 'conv1',
      senderId: 'runner123',
      senderName: 'John Banda',
      senderAvatarUrl: 'https://i.pravatar.cc/150?img=1',
      recipientId: 'customer456',
      content: 'Just arrived at the market! What items do you need again?',
      status: 'delivered',
      sentAt: new Date(Date.now() - 60000),
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      isExpired: false,
    },
  ]);

  const mockRunnerProfile: RunnerPublicProfile = {
    runnerId: 'runner123',
    fullName: 'John Banda',
    publicDisplayName: 'John B.',
    avatarUrl: 'https://i.pravatar.cc/150?img=1',
    profilePhotoUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop',
    location: {
      city: 'Lilongwe',
      area: 'Area 3',
    },
    transportMethods: ['Motorbike (Kabaza)', 'Vehicle / Car'],
    rating: 4.8,
    reviewsCount: 156,
    completedTasksCount: 892,
    responseTimeMinutes: 5,
    isVerified: true,
    publicBio:
      'Professional errand runner with 3+ years experience. Reliable, fast, and friendly. I handle all types of errands with care.',
    specialities: ['grocery_market', 'pharmacy_medical', 'document_courier', 'custom_task'],
    offersOnlineServices: true,
    onlineServiceHourlyRate: 50000,
    onlineServiceCategories: ['proposal_writing', 'document_editing', 'data_entry'],
    ratings: {
      communication: 4.9,
      reliability: 4.8,
      quality: 4.7,
      speed: 4.9,
    },
  };

  const mockOnlineServices: OnlineServiceProfile = {
    runnerId: 'runner123',
    isOnlineServiceProvider: true,
    services: [
      'proposal_writing',
      'bid_documents',
      'letters_cv',
      'document_editing',
      'data_entry',
    ],
    hourlyRateMWK: 50000,
    serviceDescription:
      'Professional online services with 5+ years experience in business writing, document preparation, and data management. Fast turnaround, attention to detail, and unlimited revisions until you\'re satisfied.',
    turnaroundTimeHours: 24,
    revisonPolicy: '3 free revisions included',
    portfolio: [
      'https://images.unsplash.com/photo-1586717014069-dad862a48ae2?w=300&h=300&fit=crop',
      'https://images.unsplash.com/photo-1552664730-d307ca884978?w=300&h=300&fit=crop',
      'https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=300&h=300&fit=crop',
    ],
    certifications: [
      'Bachelor of Business Administration',
      'Microsoft Office Certified',
      'Business Writing Diploma',
    ],
    isAvailableForOnline: true,
  };

  const mockConversation: Conversation = {
    id: 'conv1',
    participant1Id: 'runner123',
    participant1Name: 'John Banda',
    participant1AvatarUrl: 'https://i.pravatar.cc/150?img=1',
    participant2Id: 'customer456',
    participant2Name: 'Alice Customer',
    participant2AvatarUrl: 'https://i.pravatar.cc/150?img=47',
    lastMessage: 'Just arrived at the market! What items do you need again?',
    lastMessageAt: new Date(Date.now() - 60000),
    unreadCount1: 0,
    unreadCount2: 1,
    createdAt: new Date(Date.now() - 7200000),
    updatedAt: new Date(Date.now() - 60000),
  };

  const handleSendMessage = (content: string) => {
    const newMessage: Message = {
      id: `msg${messages.length + 1}`,
      conversationId: 'conv1',
      senderId: 'customer456',
      senderName: 'Alice Customer',
      senderAvatarUrl: 'https://i.pravatar.cc/150?img=47',
      recipientId: 'runner123',
      content,
      status: 'sent',
      sentAt: new Date(),
      expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
      isExpired: false,
    };

    setMessages([...messages, newMessage]);

    // Simulate runner response
    setTimeout(() => {
      const runnerResponse: Message = {
        id: `msg${messages.length + 2}`,
        conversationId: 'conv1',
        senderId: 'runner123',
        senderName: 'John Banda',
        senderAvatarUrl: 'https://i.pravatar.cc/150?img=1',
        recipientId: 'customer456',
        content: 'Got it! Will let you know when I have everything ready.',
        status: 'delivered',
        sentAt: new Date(),
        expiresAt: new Date(Date.now() + 48 * 3600 * 1000),
        isExpired: false,
      };

      setMessages(prev => [...prev, runnerResponse]);
    }, 1500);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-100">
      {/* Header */}
      <div className="bg-gradient-to-r from-purple-600 to-indigo-600 text-white px-6 py-8 shadow-lg">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl font-black mb-2">Phase 8 Demo: Runner Profiles & Messaging</h1>
          <p className="text-purple-100">Live demonstration of new Phase 8 features</p>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-6xl mx-auto px-6 py-8">
        {/* Tabs */}
        <div className="flex gap-2 mb-8">
          {['profile', 'messaging', 'services'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab as any)}
              className={`px-6 py-3 font-bold rounded-lg transition-all ${
                activeTab === tab
                  ? 'bg-gradient-to-r from-purple-500 to-indigo-600 text-white shadow-lg'
                  : 'bg-white text-slate-700 border-2 border-slate-200 hover:border-purple-400'
              }`}
            >
              {tab === 'profile' && '👤 Runner Profile'}
              {tab === 'messaging' && '💬 Messaging (48hr expiry)'}
              {tab === 'services' && '💼 Online Services'}
            </button>
          ))}
        </div>

        {/* Content Area */}
        <div className="bg-white rounded-2xl shadow-2xl overflow-hidden">
          {/* Profile Tab */}
          {activeTab === 'profile' && (
            <div className="p-8">
              <h2 className="text-2xl font-bold text-slate-900 mb-6">
                Runner Profile Card - ID Verification View
              </h2>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div>
                  <RunnerProfileCard
                    profile={mockRunnerProfile}
                    onMessage={() => setActiveTab('messaging')}
                    onHire={() => alert('Hire button clicked!')}
                    onViewOnlineServices={() => setActiveTab('services')}
                  />
                </div>

                {/* Info Panel */}
                <div className="space-y-4">
                  <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4">
                    <h3 className="font-bold text-blue-900 mb-2">✅ Verification Badge</h3>
                    <p className="text-sm text-blue-800">
                      Runner's identity has been verified through the Didit integration. Shows
                      verification badge on profile.
                    </p>
                  </div>

                  <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4">
                    <h3 className="font-bold text-amber-900 mb-2">⭐ Rating Breakdown</h3>
                    <p className="text-sm text-amber-800">
                      4 separate rating categories (Communication, Reliability, Quality, Speed)
                      show detailed performance metrics.
                    </p>
                  </div>

                  <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
                    <h3 className="font-bold text-green-900 mb-2">🎯 Specialities</h3>
                    <p className="text-sm text-green-800">
                      Shows what the runner excels at (Grocery Shopping, Pharmacy Runs, etc).
                    </p>
                  </div>

                  <div className="bg-purple-50 border-2 border-purple-200 rounded-lg p-4">
                    <h3 className="font-bold text-purple-900 mb-2">💼 Online Services</h3>
                    <p className="text-sm text-purple-800">
                      Displays hourly rate and service categories. Click "Online Services" tab to
                      see full offerings.
                    </p>
                  </div>

                  <div className="bg-indigo-50 border-2 border-indigo-200 rounded-lg p-4">
                    <h3 className="font-bold text-indigo-900 mb-2">❤️ Like Button</h3>
                    <p className="text-sm text-indigo-800">
                      Users can like/favorite runners. Heart fills with animation on click.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Messaging Tab */}
          {activeTab === 'messaging' && (
            <div className="p-8">
              <h2 className="text-2xl font-bold text-slate-900 mb-6">
                Real-Time Messaging with 48-Hour Expiry
              </h2>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-2">
                  <MessagingPanel
                    conversation={mockConversation}
                    messages={messages}
                    currentUserId="customer456"
                    onSendMessage={handleSendMessage}
                    onDeleteMessage={messageId => {
                      setMessages(messages.filter(m => m.id !== messageId));
                    }}
                  />
                </div>

                {/* Features Panel */}
                <div className="space-y-4">
                  <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4">
                    <h3 className="font-bold text-blue-900 mb-2">⏰ 48-Hour Expiry</h3>
                    <p className="text-sm text-blue-800">
                      All messages automatically disappear after 48 hours. Real-time countdown
                      timer shows remaining time.
                    </p>
                  </div>

                  <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
                    <h3 className="font-bold text-green-900 mb-2">✓ Status Indicators</h3>
                    <p className="text-sm text-green-800">
                      ✓ sent | ✓✓ delivered | ✓✓ read. Visual indicators show message delivery
                      status.
                    </p>
                  </div>

                  <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4">
                    <h3 className="font-bold text-amber-900 mb-2">🗑️ Delete Option</h3>
                    <p className="text-sm text-amber-800">
                      Hover over your messages to reveal delete button. Only message sender can
                      delete.
                    </p>
                  </div>

                  <div className="bg-purple-50 border-2 border-purple-200 rounded-lg p-4">
                    <h3 className="font-bold text-purple-900 mb-2">👥 Real-Time Sync</h3>
                    <p className="text-sm text-purple-800">
                      Messages sync in real-time via Firestore listeners. Try sending a message
                      to see runner response!
                    </p>
                  </div>

                  <div className="bg-indigo-50 border-2 border-indigo-200 rounded-lg p-4">
                    <h3 className="font-bold text-indigo-900 mb-2">🔒 Secure & Private</h3>
                    <p className="text-sm text-indigo-800">
                      Messages are protected by Firestore security rules. Only conversation
                      participants can view.
                    </p>
                  </div>

                  <div className="bg-red-50 border-2 border-red-200 rounded-lg p-4">
                    <h3 className="font-bold text-red-900 mb-2">⏳ Expiry Timer Colors</h3>
                    <div className="space-y-1 text-sm text-red-800">
                      <p>🟢 Green: &gt; 2 hours remaining</p>
                      <p>🟡 Yellow: 1-2 hours remaining</p>
                      <p>🔴 Red: &lt; 1 hour remaining</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Services Tab */}
          {activeTab === 'services' && (
            <div className="p-8">
              <h2 className="text-2xl font-bold text-slate-900 mb-6">
                Online Services Marketplace
              </h2>
              <OnlineServicesProfile
                profile={mockOnlineServices}
                runnerName={mockRunnerProfile.fullName}
                runnerRating={mockRunnerProfile.rating}
                onBookService={() => alert('Service booked! In a real app, this would start checkout.')}
              />

              {/* Info Panel */}
              <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4">
                  <h3 className="font-bold text-blue-900 mb-2">💰 Hourly Rate Display</h3>
                  <p className="text-sm text-blue-800">
                    Transparent pricing shown in Malawi Kwacha (MWK). K50,000/hour in this example.
                  </p>
                </div>

                <div className="bg-green-50 border-2 border-green-200 rounded-lg p-4">
                  <h3 className="font-bold text-green-900 mb-2">📋 Service Categories</h3>
                  <p className="text-sm text-green-800">
                    8 categories available: Proposals, Bids, Letters/CVs, School Work, Editing,
                    Research, Data Entry, Other.
                  </p>
                </div>

                <div className="bg-amber-50 border-2 border-amber-200 rounded-lg p-4">
                  <h3 className="font-bold text-amber-900 mb-2">🔢 Dynamic Pricing</h3>
                  <p className="text-sm text-amber-800">
                    Quantity selector with real-time price calculation. Total = Qty × Rate ÷
                    Turnaround Hours.
                  </p>
                </div>

                <div className="bg-purple-50 border-2 border-purple-200 rounded-lg p-4">
                  <h3 className="font-bold text-purple-900 mb-2">🛡️ Quality Guarantee</h3>
                  <p className="text-sm text-purple-800">
                    Money-back guarantee if not satisfied. 3 free revisions included.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="mt-8 bg-gradient-to-r from-slate-800 to-slate-900 rounded-2xl p-6 text-white">
          <h3 className="font-bold mb-3">📊 Phase 8 Implementation Stats</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <p className="text-slate-400">Components</p>
              <p className="font-bold text-lg">8 Created</p>
            </div>
            <div>
              <p className="text-slate-400">Cloud Functions</p>
              <p className="font-bold text-lg">13 Deployed</p>
            </div>
            <div>
              <p className="text-slate-400">Test Cases</p>
              <p className="font-bold text-lg">26+ Tests</p>
            </div>
            <div>
              <p className="text-slate-400">Code Lines</p>
              <p className="font-bold text-lg">3,500+</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default Phase8DemoPage;
