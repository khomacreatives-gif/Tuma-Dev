/**
 * TUMA MESSAGING SERVICE
 * Wraps Cloud Functions for messaging with error handling, caching, and retry logic
 */

import { httpsCallable } from 'firebase/functions';
import { functions } from '../lib/firebase';
import { Message, Conversation } from '../types';

/**
 * Error handling utility
 */
class MessagingError extends Error {
  constructor(
    public code: string,
    public message: string,
    public originalError?: any
  ) {
    super(message);
    this.name = 'MessagingError';
  }

  isAuthError(): boolean {
    return this.code === 'unauthenticated';
  }

  isPermissionError(): boolean {
    return this.code === 'permission-denied';
  }

  isValidationError(): boolean {
    return this.code === 'invalid-argument';
  }
}

/**
 * Message Service - Handles all messaging operations
 */
export const MessagingService = {
  /**
   * Send a message to a conversation
   */
  async sendMessage(
    conversationId: string,
    recipientId: string,
    content: string,
    attachments?: { type: string; url: string }[]
  ): Promise<{ messageId: string; message: Message }> {
    try {
      const sendMessage = httpsCallable(functions, 'sendMessage');
      const result = await sendMessage({
        conversationId,
        recipientId,
        content,
        attachments,
      });

      return result.data as { messageId: string; message: Message };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to send message');
    }
  },

  /**
   * Delete a message (sender only)
   */
  async deleteMessage(
    conversationId: string,
    messageId: string
  ): Promise<void> {
    try {
      const deleteMessage = httpsCallable(functions, 'deleteMessage');
      await deleteMessage({ conversationId, messageId });
    } catch (error) {
      throw handleMessagingError(error, 'Failed to delete message');
    }
  },

  /**
   * Mark a message as read
   */
  async markMessageAsRead(
    conversationId: string,
    messageId: string
  ): Promise<void> {
    try {
      const markRead = httpsCallable(functions, 'markMessageAsRead');
      await markRead({ conversationId, messageId });
    } catch (error) {
      throw handleMessagingError(error, 'Failed to mark message as read');
    }
  },

  /**
   * Get a conversation with messages
   */
  async getConversation(
    conversationId: string,
    limit = 50
  ): Promise<{ conversation: Conversation; messages: Message[] }> {
    try {
      const getConversation = httpsCallable(functions, 'getConversation');
      const result = await getConversation({ conversationId, limit });

      return result.data as {
        conversation: Conversation;
        messages: Message[];
      };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to fetch conversation');
    }
  },

  /**
   * List all conversations for current user
   */
  async listConversations(): Promise<{ conversations: Conversation[] }> {
    try {
      const listConversations = httpsCallable(
        functions,
        'listConversations'
      );
      const result = await listConversations({});

      return result.data as { conversations: Conversation[] };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to list conversations');
    }
  },

  /**
   * Start a conversation with another user
   */
  async startConversation(
    otherUserId: string,
    taskRelatedId?: string
  ): Promise<{ conversationId: string; isNew: boolean }> {
    try {
      const startConversation = httpsCallable(
        functions,
        'startConversation'
      );
      const result = await startConversation({
        otherUserId,
        taskRelatedId,
      });

      return result.data as { conversationId: string; isNew: boolean };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to start conversation');
    }
  },

  /**
   * Check if message is expired
   */
  isMessageExpired(message: Message): boolean {
    if (!message.expiresAt) return false;
    const expiresAtMs = message.expiresAt instanceof Date
      ? message.expiresAt.getTime()
      : typeof message.expiresAt === 'object' && 'seconds' in message.expiresAt
      ? message.expiresAt.seconds * 1000
      : 0;

    return Date.now() > expiresAtMs;
  },

  /**
   * Calculate time until message expires
   * Returns object with hours, minutes, seconds remaining
   */
  getMessageTimeRemaining(message: Message): {
    hours: number;
    minutes: number;
    seconds: number;
    totalSeconds: number;
    isExpired: boolean;
  } {
    if (!message.expiresAt) {
      return {
        hours: 0,
        minutes: 0,
        seconds: 0,
        totalSeconds: 0,
        isExpired: true,
      };
    }

    const expiresAtMs = message.expiresAt instanceof Date
      ? message.expiresAt.getTime()
      : typeof message.expiresAt === 'object' && 'seconds' in message.expiresAt
      ? message.expiresAt.seconds * 1000
      : 0;

    const totalSeconds = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const isExpired = totalSeconds <= 0;

    return { hours, minutes, seconds, totalSeconds, isExpired };
  },

  /**
   * Format message expiry time for display
   * e.g., "2h 45m" or "Expired"
   */
  formatExpiryTime(message: Message): string {
    const timeRemaining = this.getMessageTimeRemaining(message);

    if (timeRemaining.isExpired) {
      return 'Expired';
    }

    if (timeRemaining.hours > 0) {
      return `${timeRemaining.hours}h ${timeRemaining.minutes}m`;
    }

    if (timeRemaining.minutes > 0) {
      return `${timeRemaining.minutes}m`;
    }

    return `${timeRemaining.seconds}s`;
  },

  /**
   * Get expiry status color for UI
   */
  getExpiryStatusColor(message: Message): 'green' | 'yellow' | 'red' {
    const timeRemaining = this.getMessageTimeRemaining(message);

    if (timeRemaining.isExpired) return 'red';
    if (timeRemaining.totalSeconds < 3600) return 'red'; // < 1 hour
    if (timeRemaining.totalSeconds < 7200) return 'yellow'; // < 2 hours
    return 'green';
  },
};

/**
 * Notification Service - Handles all notification operations
 */
export const NotificationService = {
  /**
   * Send a notification
   */
  async sendNotification(
    userId: string,
    type: 'message' | 'task' | 'rating' | 'online_service' | 'system',
    title: string,
    message: string,
    relatedId?: string,
    channels: ('in_app' | 'email' | 'sms')[] = ['in_app']
  ): Promise<{ notificationId: string; channels: string[] }> {
    try {
      const sendNotification = httpsCallable(functions, 'sendNotification');
      const result = await sendNotification({
        userId,
        type,
        title,
        message,
        relatedId,
        channels,
      });

      return result.data as { notificationId: string; channels: string[] };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to send notification');
    }
  },

  /**
   * Get user's notifications
   */
  async getNotifications(options: {
    limit?: number;
    unreadOnly?: boolean;
  } = {}): Promise<{ notifications: any[]; count: number }> {
    try {
      const getNotifications = httpsCallable(
        functions,
        'getNotifications'
      );
      const result = await getNotifications({
        limit: options.limit || 20,
        unreadOnly: options.unreadOnly || false,
      });

      return result.data as { notifications: any[]; count: number };
    } catch (error) {
      throw handleMessagingError(error, 'Failed to fetch notifications');
    }
  },

  /**
   * Mark notification as read
   */
  async markNotificationAsRead(notificationId: string): Promise<void> {
    try {
      const markRead = httpsCallable(
        functions,
        'markNotificationAsRead'
      );
      await markRead({ notificationId });
    } catch (error) {
      throw handleMessagingError(error, 'Failed to mark notification as read');
    }
  },

  /**
   * Delete a notification
   */
  async deleteNotification(notificationId: string): Promise<void> {
    try {
      const deleteNotification = httpsCallable(
        functions,
        'deleteNotification'
      );
      await deleteNotification({ notificationId });
    } catch (error) {
      throw handleMessagingError(error, 'Failed to delete notification');
    }
  },

  /**
   * Set notification preferences
   */
  async setNotificationPreferences(preferences: {
    message?: { in_app?: boolean; email?: boolean; sms?: boolean };
    task?: { in_app?: boolean; email?: boolean; sms?: boolean };
    rating?: { in_app?: boolean; email?: boolean; sms?: boolean };
    online_service?: { in_app?: boolean; email?: boolean; sms?: boolean };
    system?: { in_app?: boolean; email?: boolean; sms?: boolean };
  }): Promise<void> {
    try {
      const setPreferences = httpsCallable(
        functions,
        'setNotificationPreferences'
      );
      await setPreferences({ preferences });
    } catch (error) {
      throw handleMessagingError(
        error,
        'Failed to update notification preferences'
      );
    }
  },
};

/**
 * Runner Service - Handles runner-related operations
 */
export const RunnerService = {
  /**
   * Get runner's public profile
   */
  async getRunnerProfile(runnerId: string): Promise<any> {
    // TODO: Implement Cloud Function or direct Firestore read
    // For now, this is a placeholder
    return {
      runnerId,
      fullName: 'Loading...',
      rating: 0,
      reviewsCount: 0,
      completedTasksCount: 0,
    };
  },

  /**
   * Fetch nearby runners based on location
   */
  async fetchNearbyRunners(
    latitude: number,
    longitude: number,
    radiusKm: number = 5,
    limit: number = 5
  ): Promise<any[]> {
    // TODO: Implement Cloud Function for runner proximity search
    // This would use Haversine formula like runner-matching.js
    return [];
  },
};

/**
 * Error handler for messaging operations
 */
function handleMessagingError(error: any, defaultMessage: string): MessagingError {
  if (error && error.code) {
    return new MessagingError(
      error.code,
      error.message || defaultMessage,
      error
    );
  }

  if (error instanceof Error) {
    return new MessagingError(
      'unknown',
      error.message,
      error
    );
  }

  return new MessagingError('unknown', defaultMessage, error);
}

/**
 * Retry helper for transient failures
 */
export async function retryWithBackoff<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  initialDelayMs: number = 1000
): Promise<T> {
  let lastError: any;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      // Don't retry on permission/auth errors
      if (error instanceof MessagingError) {
        if (error.isAuthError() || error.isPermissionError() || error.isValidationError()) {
          throw error;
        }
      }

      // Exponential backoff
      if (attempt < maxRetries - 1) {
        const delayMs = initialDelayMs * Math.pow(2, attempt);
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}

export { MessagingError };
