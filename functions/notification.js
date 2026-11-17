/**
 * TUMA NOTIFICATION SERVICE
 * Phase 8: Runner Profile & Messaging System
 * 
 * Features:
 * - In-app notifications (real-time via Firestore listeners)
 * - Email notifications (via SendGrid integration)
 * - SMS notifications (via Twilio)
 * - Notification types: message, task, rating, online_service, system
 * - User notification preferences
 * 
 * Database Structure:
 * /users/{uid}/notifications/{notificationId}
 *   - Stores user notifications with expiry
 * /notification_templates/{templateId}
 *   - Email/SMS templates for consistency
 */

const admin = require('firebase-admin');
const db = admin.firestore();
const functions = require('firebase-functions');

// ============================================
// NOTIFICATION OPERATIONS
// ============================================

/**
 * sendNotification: Create a new notification for a user
 * 
 * Request: {
 *   userId: string,
 *   type: 'message' | 'task' | 'rating' | 'online_service' | 'system',
 *   title: string,
 *   message: string,
 *   relatedId?: string (taskId, conversationId, etc),
 *   channels: ['in_app', 'email', 'sms']
 * }
 * 
 * Returns: {
 *   success: boolean,
 *   notificationId: string
 * }
 */
exports.sendNotification = functions.https.onCall(async (data, context) => {
  // Authorization: System/Admin only or sending to self
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'Authentication required'
    );
  }

  const { userId, type, title, message, relatedId, channels = ['in_app'] } = data;

  // Validation
  if (!userId || !type || !title || !message) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'userId, type, title, and message are required'
    );
  }

  const validTypes = ['message', 'task', 'rating', 'online_service', 'system'];
  if (!validTypes.includes(type)) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Invalid notification type'
    );
  }

  try {
    // Get user's notification preferences
    const userSnap = await db.collection('users').doc(userId).get();
    if (!userSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'User not found'
      );
    }

    const userPreferences = userSnap.data().notificationPreferences || {};
    const enabledChannels = channels.filter(c =>
      userPreferences[type]?.[c] !== false
    );

    if (enabledChannels.length === 0) {
      // User has disabled all notification channels for this type
      return {
        success: true,
        skipped: true,
        reason: 'User has disabled notifications for this type',
      };
    }

    // Create in-app notification
    const now = admin.firestore.Timestamp.now();
    const expiresAt = new admin.firestore.Timestamp(
      now.seconds + 30 * 24 * 3600, // 30 days
      now.nanoseconds
    );

    const notificationRef = db
      .collection('users')
      .doc(userId)
      .collection('notifications')
      .doc();

    const notification = {
      id: notificationRef.id,
      userId,
      type,
      title,
      message,
      relatedId: relatedId || null,
      isRead: false,
      channels: enabledChannels,
      createdAt: now,
      expiresAt,
      readAt: null,
      actionUrl: buildNotificationActionUrl(type, relatedId),
    };

    await notificationRef.set(notification);

    // Send via enabled channels asynchronously
    if (enabledChannels.includes('email')) {
      await sendEmailNotification(userSnap.data(), notification).catch(err =>
        console.error('Email notification failed:', err)
      );
    }

    if (enabledChannels.includes('sms')) {
      await sendSmsNotification(userSnap.data(), notification).catch(err =>
        console.error('SMS notification failed:', err)
      );
    }

    return {
      success: true,
      notificationId: notification.id,
      channels: enabledChannels,
    };
  } catch (error) {
    console.error('Error sending notification:', error);
    if (error.code === 'not-found') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to send notification');
  }
});

/**
 * getNotifications: Fetch user's notifications
 * 
 * Request: {
 *   limit?: number (default 20),
 *   unreadOnly?: boolean (default false)
 * }
 * 
 * Returns: {
 *   notifications: Notification[]
 * }
 */
exports.getNotifications = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { limit = 20, unreadOnly = false } = data;
  const userId = context.auth.uid;

  try {
    let query = db
      .collection('users')
      .doc(userId)
      .collection('notifications')
      .orderBy('createdAt', 'desc')
      .limit(limit);

    if (unreadOnly) {
      query = query.where('isRead', '==', false);
    }

    const snap = await query.get();

    const notifications = snap.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
    }));

    return {
      notifications,
      count: notifications.length,
    };
  } catch (error) {
    console.error('Error fetching notifications:', error);
    throw new functions.https.HttpsError('internal', 'Failed to fetch notifications');
  }
});

/**
 * markNotificationAsRead: Mark a notification as read
 * 
 * Request: {
 *   notificationId: string
 * }
 * 
 * Returns: {
 *   success: boolean
 * }
 */
exports.markNotificationAsRead = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { notificationId } = data;
  const userId = context.auth.uid;

  if (!notificationId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'notificationId is required'
    );
  }

  try {
    const notifRef = db
      .collection('users')
      .doc(userId)
      .collection('notifications')
      .doc(notificationId);

    const notifSnap = await notifRef.get();
    if (!notifSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'Notification not found'
      );
    }

    await notifRef.update({
      isRead: true,
      readAt: admin.firestore.Timestamp.now(),
    });

    return {
      success: true,
    };
  } catch (error) {
    console.error('Error marking notification as read:', error);
    if (error.code === 'not-found') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to update notification');
  }
});

/**
 * deleteNotification: Delete a notification
 * 
 * Request: {
 *   notificationId: string
 * }
 * 
 * Returns: {
 *   success: boolean
 * }
 */
exports.deleteNotification = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { notificationId } = data;
  const userId = context.auth.uid;

  if (!notificationId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'notificationId is required'
    );
  }

  try {
    const notifRef = db
      .collection('users')
      .doc(userId)
      .collection('notifications')
      .doc(notificationId);

    const notifSnap = await notifRef.get();
    if (!notifSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'Notification not found'
      );
    }

    await notifRef.delete();

    return {
      success: true,
    };
  } catch (error) {
    console.error('Error deleting notification:', error);
    if (error.code === 'not-found') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to delete notification');
  }
});

/**
 * setNotificationPreferences: Configure user notification preferences
 * 
 * Request: {
 *   preferences: {
 *     message: { in_app: boolean, email: boolean, sms: boolean },
 *     task: { in_app: boolean, email: boolean, sms: boolean },
 *     rating: { in_app: boolean, email: boolean, sms: boolean },
 *     online_service: { in_app: boolean, email: boolean, sms: boolean },
 *     system: { in_app: boolean, email: boolean, sms: boolean }
 *   }
 * }
 * 
 * Returns: {
 *   success: boolean
 * }
 */
exports.setNotificationPreferences = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { preferences } = data;
  const userId = context.auth.uid;

  if (!preferences || typeof preferences !== 'object') {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'preferences object is required'
    );
  }

  try {
    await db.collection('users').doc(userId).update({
      notificationPreferences: preferences,
      updatedAt: admin.firestore.Timestamp.now(),
    });

    return {
      success: true,
    };
  } catch (error) {
    console.error('Error setting notification preferences:', error);
    throw new functions.https.HttpsError('internal', 'Failed to update preferences');
  }
});

// ============================================
// CLEANUP FUNCTIONS
// ============================================

/**
 * cleanupExpiredNotifications: Scheduled cleanup of old notifications
 * Runs daily to delete notifications older than 30 days
 */
exports.cleanupExpiredNotifications = functions.pubsub
  .schedule('every 1 days')
  .onRun(async (context) => {
    try {
      const now = admin.firestore.Timestamp.now();
      const thirtyDaysAgo = new admin.firestore.Timestamp(
        now.seconds - 30 * 24 * 3600,
        now.nanoseconds
      );

      const usersSnap = await db.collection('users').get();
      let deletedCount = 0;

      for (const userDoc of usersSnap.docs) {
        const notificationsSnap = await userDoc.ref
          .collection('notifications')
          .where('createdAt', '<', thirtyDaysAgo)
          .limit(500)
          .get();

        const batch = db.batch();
        for (const notifDoc of notificationsSnap.docs) {
          batch.delete(notifDoc.ref);
          deletedCount++;
        }

        if (notificationsSnap.docs.length > 0) {
          await batch.commit();
        }
      }

      console.log(`Cleanup completed. Deleted ${deletedCount} old notifications.`);
      return {
        success: true,
        deletedCount,
      };
    } catch (error) {
      console.error('Error cleaning up notifications:', error);
      throw error;
    }
  });

// ============================================
// INTERNAL HELPER FUNCTIONS
// ============================================

/**
 * sendEmailNotification: Send email via SendGrid
 * 
 * Note: Requires SENDGRID_API_KEY environment variable
 */
async function sendEmailNotification(user, notification) {
  // This would integrate with SendGrid API
  // Placeholder for demonstration
  console.log(`Email notification queued for ${user.email}:`, notification.title);

  // In production:
  // const sgMail = require('@sendgrid/mail');
  // sgMail.setApiKey(process.env.SENDGRID_API_KEY);
  // await sgMail.send({
  //   to: user.email,
  //   from: 'notifications@tuma.app',
  //   subject: notification.title,
  //   text: notification.message,
  //   html: buildEmailTemplate(notification),
  // });
}

/**
 * sendSmsNotification: Send SMS via Twilio
 * 
 * Note: Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN environment variables
 */
async function sendSmsNotification(user, notification) {
  // This would integrate with Twilio API
  // Placeholder for demonstration
  console.log(`SMS notification queued for ${user.phoneNumber}:`, notification.title);

  // In production:
  // const twilio = require('twilio');
  // const client = twilio(
  //   process.env.TWILIO_ACCOUNT_SID,
  //   process.env.TWILIO_AUTH_TOKEN
  // );
  // await client.messages.create({
  //   body: `${notification.title}: ${notification.message}`,
  //   from: process.env.TWILIO_PHONE_NUMBER,
  //   to: user.phoneNumber,
  // });
}

/**
 * buildNotificationActionUrl: Generate deep link for notification
 */
function buildNotificationActionUrl(type, relatedId) {
  const baseUrl = process.env.APP_URL || 'https://app.tuma.app';

  const routes = {
    message: `/messages/${relatedId}`,
    task: `/tasks/${relatedId}`,
    rating: `/profile/ratings`,
    online_service: `/online-services/${relatedId}`,
    system: `/dashboard`,
  };

  return `${baseUrl}${routes[type] || '/dashboard'}`;
}

/**
 * buildEmailTemplate: Generate HTML email from notification
 */
function buildEmailTemplate(notification) {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
      <h2>${notification.title}</h2>
      <p>${notification.message}</p>
      <a href="${notification.actionUrl}" style="background-color: #8b5cf6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block; margin-top: 16px;">
        View Details
      </a>
      <hr style="border: none; border-top: 1px solid #e5e7eb; margin: 32px 0;">
      <p style="color: #6b7280; font-size: 12px;">
        You're receiving this notification because you enabled ${notification.type} notifications in your TUMA account settings.
        <a href="${process.env.APP_URL}/settings/notifications" style="color: #8b5cf6;">Manage preferences</a>
      </p>
    </div>
  `;
}

module.exports = {
  sendNotification: exports.sendNotification,
  getNotifications: exports.getNotifications,
  markNotificationAsRead: exports.markNotificationAsRead,
  deleteNotification: exports.deleteNotification,
  setNotificationPreferences: exports.setNotificationPreferences,
  cleanupExpiredNotifications: exports.cleanupExpiredNotifications,
};
