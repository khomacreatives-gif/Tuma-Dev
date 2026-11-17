import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Trash2,
  Clock,
  AlertCircle,
  Paperclip,
  Smile,
  ChevronDown,
  User,
  MessageCircle,
} from 'lucide-react';
import { Message, Conversation, MessageStatus } from '../../types';
import { formatMWK } from '../../lib/utils';

interface MessagingPanelProps {
  conversation: Conversation;
  messages: Message[];
  currentUserId: string;
  onSendMessage: (content: string) => void;
  onDeleteMessage?: (messageId: string) => void;
  className?: string;
}

export function MessagingPanel({
  conversation,
  messages,
  currentUserId,
  onSendMessage,
  onDeleteMessage,
  className = '',
}: MessagingPanelProps) {
  const [messageText, setMessageText] = useState('');
  const [showExpiredWarning, setShowExpiredWarning] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [expiringMessagesCount, setExpiringMessagesCount] = useState(0);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Check for messages expiring soon (within 1 hour)
  useEffect(() => {
    const expiringSoon = messages.filter((msg) => {
      if (msg.isExpired) return false;
      const expiresIn = new Date(msg.expiresAt).getTime() - Date.now();
      return expiresIn > 0 && expiresIn < 60 * 60 * 1000; // Less than 1 hour
    }).length;

    setExpiringMessagesCount(expiringSoon);
  }, [messages]);

  const handleSend = () => {
    if (messageText.trim()) {
      onSendMessage(messageText);
      setMessageText('');
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const otherParticipant =
    currentUserId === conversation.participant1Id
      ? {
          name: conversation.participant2Name,
          avatar: conversation.participant2AvatarUrl,
        }
      : {
          name: conversation.participant1Name,
          avatar: conversation.participant1AvatarUrl,
        };

  const formatTimeRemaining = (expiresAt: any) => {
    const expiresTime = new Date(expiresAt).getTime();
    const now = Date.now();
    const remaining = expiresTime - now;

    if (remaining <= 0) return 'Expired';

    const hours = Math.floor(remaining / (1000 * 60 * 60));
    const minutes = Math.floor((remaining % (1000 * 60 * 60)) / (1000 * 60));

    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };

  const getMessageStatusIcon = (status: MessageStatus) => {
    switch (status) {
      case 'sent':
        return '✓';
      case 'delivered':
        return '✓✓';
      case 'read':
        return '✓✓';
      case 'expired':
        return '⏰';
      default:
        return '...';
    }
  };

  return (
    <div
      className={`flex flex-col h-screen bg-gradient-to-b from-slate-50 to-white ${className}`}
    >
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sticky top-0 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold overflow-hidden">
              {otherParticipant.avatar ? (
                <img
                  src={otherParticipant.avatar}
                  alt={otherParticipant.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                otherParticipant.name[0]
              )}
            </div>
            <div>
              <h3 className="font-bold text-slate-900">{otherParticipant.name}</h3>
              <p className="text-xs text-slate-500">Active now</p>
            </div>
          </div>

          {expiringMessagesCount > 0 && (
            <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-100 border border-amber-300 rounded-full">
              <Clock className="w-4 h-4 text-amber-600" />
              <span className="text-xs font-bold text-amber-700">
                {expiringMessagesCount} expiring soon
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center">
              <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center mx-auto mb-4">
                <MessageCircle className="w-8 h-8 text-slate-400" />
              </div>
              <h4 className="font-bold text-slate-900 mb-1">Start a conversation</h4>
              <p className="text-sm text-slate-600">
                Messages disappear after 48 hours
              </p>
            </div>
          </div>
        ) : (
          messages.map((message) => {
            const isOwn = message.senderId === currentUserId;
            const timeRemaining = formatTimeRemaining(message.expiresAt);
            const isExpired = message.isExpired || timeRemaining === 'Expired';

            return (
              <div
                key={message.id}
                className={`flex gap-3 ${isOwn ? 'flex-row-reverse' : 'flex-row'}`}
              >
                {/* Avatar */}
                {!isOwn && (
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white text-xs font-bold shrink-0 overflow-hidden">
                    {message.senderAvatarUrl ? (
                      <img
                        src={message.senderAvatarUrl}
                        alt={message.senderName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      message.senderName[0]
                    )}
                  </div>
                )}

                {/* Message Content */}
                <div
                  className={`flex flex-col gap-1 ${isOwn ? 'items-end' : 'items-start'} flex-1 max-w-xs sm:max-w-md`}
                >
                  {/* Name (for other user) */}
                  {!isOwn && (
                    <p className="text-xs font-bold text-slate-600 px-3">
                      {message.senderName}
                    </p>
                  )}

                  {/* Message Bubble */}
                  <div
                    className={`group relative rounded-2xl px-4 py-2.5 transition-all ${
                      isOwn
                        ? isExpired
                          ? 'bg-slate-300 text-slate-600'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500 text-white shadow-md'
                        : isExpired
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-white border border-slate-200 text-slate-900 shadow-sm'
                    } ${isExpired ? 'line-through opacity-60' : ''}`}
                  >
                    <p className="text-sm leading-relaxed break-words">
                      {isExpired ? '(Message expired)' : message.content}
                    </p>

                    {/* Delete Button (hover) */}
                    {isOwn && !isExpired && (
                      <button
                        onClick={() => onDeleteMessage?.(message.id)}
                        className="absolute -top-8 right-0 opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-red-100 rounded"
                        title="Delete message"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                      </button>
                    )}
                  </div>

                  {/* Time & Status */}
                  <div
                    className={`flex items-center gap-2 text-xs mt-1 ${
                      isOwn ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <span className="text-slate-500">
                      {new Date(message.sentAt).toLocaleTimeString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>

                    {/* Expiry Timer */}
                    {!isExpired && (
                      <div className="flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full font-bold">
                        <Clock className="w-3 h-3" />
                        {timeRemaining}
                      </div>
                    )}

                    {/* Status Indicator (for sent messages) */}
                    {isOwn && (
                      <span
                        className={`font-bold ${
                          message.status === 'read'
                            ? 'text-emerald-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {getMessageStatusIcon(message.status)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}

        {/* Scroll anchor */}
        <div ref={messagesEndRef} />
      </div>

      {/* Expiry Notice */}
      {messages.length > 0 && (
        <div className="px-4 sm:px-6 py-3 bg-amber-50 border-t border-amber-200 flex items-center gap-2 text-xs text-amber-800">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>
            💬 All messages disappear after 48 hours for your privacy and security.
          </span>
        </div>
      )}

      {/* Input Area */}
      <div className="bg-white border-t border-slate-200 px-4 sm:px-6 py-4 space-y-3">
        {/* Character count & tips */}
        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>Keep it respectful and safe</span>
          <span>{messageText.length}/500 chars</span>
        </div>

        {/* Message Input */}
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <textarea
              value={messageText}
              onChange={(e) => setMessageText(e.target.value.slice(0, 500))}
              onKeyPress={handleKeyPress}
              placeholder="Type your message... (Shift+Enter for new line)"
              className="w-full px-4 py-3 bg-slate-100 hover:bg-slate-200 focus:bg-white border border-slate-300 focus:border-emerald-500 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/20 transition-all resize-none text-sm"
              rows={2}
            />

            {/* Attachment Button (placeholder) */}
            <button
              className="absolute right-3 bottom-3 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-lg transition-all"
              title="Add attachment"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          </div>

          {/* Send Button */}
          <button
            onClick={handleSend}
            disabled={!messageText.trim()}
            className="self-end px-4 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 disabled:from-slate-300 disabled:to-slate-300 text-white font-bold rounded-xl transition-all flex items-center justify-center gap-2 shadow-md hover:shadow-lg disabled:shadow-none"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>

        {/* Fun tip */}
        <p className="text-xs text-slate-500 text-center">
          💡 Tip: React with emojis to make conversations more fun!
        </p>
      </div>
    </div>
  );
}

// Export a smaller conversation list component
interface ConversationListProps {
  conversations: Conversation[];
  currentUserId: string;
  onSelectConversation: (conversationId: string) => void;
  selectedConversationId?: string;
}

export function ConversationList({
  conversations,
  currentUserId,
  onSelectConversation,
  selectedConversationId,
}: ConversationListProps) {
  return (
    <div className="space-y-2">
      {conversations.map((conv) => {
        const otherParticipant =
          currentUserId === conv.participant1Id
            ? {
                name: conv.participant2Name,
                avatar: conv.participant2AvatarUrl,
                unreadCount: conv.unreadCount1,
              }
            : {
                name: conv.participant1Name,
                avatar: conv.participant1AvatarUrl,
                unreadCount: conv.unreadCount2,
              };

        return (
          <button
            key={conv.id}
            onClick={() => onSelectConversation(conv.id)}
            className={`w-full flex gap-3 p-3 rounded-xl transition-all ${
              selectedConversationId === conv.id
                ? 'bg-emerald-100 border border-emerald-300'
                : 'bg-white border border-slate-200 hover:border-slate-300'
            }`}
          >
            {/* Avatar */}
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-emerald-400 to-teal-500 flex items-center justify-center text-white font-bold shrink-0 overflow-hidden">
              {otherParticipant.avatar ? (
                <img
                  src={otherParticipant.avatar}
                  alt={otherParticipant.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                otherParticipant.name[0]
              )}
            </div>

            {/* Content */}
            <div className="flex-1 min-w-0 text-left">
              <div className="flex items-center justify-between gap-2">
                <h4 className="font-bold text-slate-900 truncate">
                  {otherParticipant.name}
                </h4>
                {otherParticipant.unreadCount > 0 && (
                  <span className="px-2 py-1 bg-emerald-500 text-white text-xs font-bold rounded-full">
                    {otherParticipant.unreadCount}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-600 truncate">
                {conv.lastMessage || 'No messages yet'}
              </p>
              {conv.lastMessageAt && (
                <p className="text-xs text-slate-500 mt-1">
                  {new Date(conv.lastMessageAt).toLocaleDateString()}
                </p>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
