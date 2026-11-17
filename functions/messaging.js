/**
 * TUMA MESSAGING SERVICE
 * Phase 8: Runner Profile & Messaging System
 * 
 * Features:
 * - Real-time messaging between runners and customers
 * - 48-hour automatic message expiry
 * - Message status tracking (sent, delivered, read)
 * - Conversation management
 * - Authorization: Users can only message each other
 * 
 * Database Structure:
 * /conversations/{conversationId}
 *   - Stores conversation metadata (participants, last message, etc)
 * /conversations/{conversationId}/messages/{messageId}
 *   - Stores individual messages with expiry timestamp
 */

const admin = require('firebase-admin');
const db = admin.firestore();
const functions = require('firebase-functions');

// ============================================
// MESSAGE OPERATIONS
// ============================================

/**
 * sendMessage: Send a new message in a conversation
 * 
 * Request: {
 *   conversationId: string,
 *   recipientId: string,
 *   content: string,
 *   attachments?: { type: string, url: string }[]
 * }
 * 
 * Returns: {
 *   success: boolean,
 *   messageId: string,
 *   message: Message object
 * }
 */
exports.sendMessage = functions.https.onCall(async (data, context) => {
  // Authorization: Must be authenticated
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated to send messages'
    );
  }

  const { conversationId, recipientId, content, attachments } = data;
  const senderId = context.auth.uid;

  // Validation
  if (!conversationId || !recipientId || !content) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'conversationId, recipientId, and content are required'
    );
  }

  if (content.length === 0 || content.length > 5000) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Message content must be between 1 and 5000 characters'
    );
  }

  try {
    // Verify conversation exists and user is a participant
    const conversationRef = db.collection('conversations').doc(conversationId);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'Conversation not found'
      );
    }

    const conversation = conversationSnap.data();
    const isParticipant =
      (conversation.participant1Id === senderId && conversation.participant2Id === recipientId) ||
      (conversation.participant2Id === senderId && conversation.participant1Id === recipientId);

    if (!isParticipant) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'User is not a participant in this conversation'
      );
    }

    // Create message
    const now = admin.firestore.Timestamp.now();
    const expiresAt = new admin.firestore.Timestamp(
      now.seconds + 48 * 3600, // 48 hours from now
      now.nanoseconds
    );

    const messageRef = db
      .collection('conversations')
      .doc(conversationId)
      .collection('messages')
      .doc();

    const message = {
      id: messageRef.id,
      conversationId,
      senderId,
      senderName: context.auth.token.name || 'Unknown',
      senderAvatarUrl: context.auth.token.picture,
      recipientId,
      content,
      attachments: attachments || [],
      status: 'sent', // sent, delivered, read
      sentAt: now,
      readAt: null,
      expiresAt,
      isExpired: false,
    };

    // Use batch for atomic writes
    const batch = db.batch();

    // Write message
    batch.set(messageRef, message);

    // Update conversation metadata
    batch.update(conversationRef, {
      lastMessage: content.substring(0, 50) + (content.length > 50 ? '...' : ''),
      lastMessageAt: now,
      lastSenderId: senderId,
      updatedAt: now,
      // Update unread count for recipient
      ...(conversation.participant1Id === recipientId && {
        unreadCount1: admin.firestore.FieldValue.increment(1),
      }),
      ...(conversation.participant2Id === recipientId && {
        unreadCount2: admin.firestore.FieldValue.increment(1),
      }),
    });

    // Update sender's unread to 0
    if (conversation.participant1Id === senderId) {
      batch.update(conversationRef, { unreadCount1: 0 });
    } else {
      batch.update(conversationRef, { unreadCount2: 0 });
    }

    await batch.commit();

    return {
      success: true,
      messageId: message.id,
      message,
    };
  } catch (error) {
    console.error('Error sending message:', error);
    if (error.code && error.code.startsWith('invalid-argument') || 
        error.code === 'permission-denied' || 
        error.code === 'not-found') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to send message');
  }
});

/**
 * deleteMessage: Delete a message (only sender can delete)
 * 
 * Request: {
 *   conversationId: string,
 *   messageId: string
 * }
 * 
 * Returns: {
 *   success: boolean
 * }
 */
exports.deleteMessage = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated to delete messages'
    );
  }

  const { conversationId, messageId } = data;
  const userId = context.auth.uid;

  if (!conversationId || !messageId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'conversationId and messageId are required'
    );
  }

  try {
    const messageRef = db
      .collection('conversations')
      .doc(conversationId)
      .collection('messages')
      .doc(messageId);

    const messageSnap = await messageRef.get();

    if (!messageSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'Message not found'
      );
    }

    const message = messageSnap.data();

    // Only sender can delete
    if (message.senderId !== userId) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'Only message sender can delete'
      );
    }

    await messageRef.delete();

    return {
      success: true,
    };
  } catch (error) {
    console.error('Error deleting message:', error);
    if (error.code === 'not-found' || error.code === 'permission-denied') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to delete message');
  }
});

/**
 * markMessageAsRead: Mark a message as read
 * 
 * Request: {
 *   conversationId: string,
 *   messageId: string
 * }
 * 
 * Returns: {
 *   success: boolean
 * }
 */
exports.markMessageAsRead = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { conversationId, messageId } = data;

  if (!conversationId || !messageId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'conversationId and messageId are required'
    );
  }

  try {
    const messageRef = db
      .collection('conversations')
      .doc(conversationId)
      .collection('messages')
      .doc(messageId);

    await messageRef.update({
      status: 'read',
      readAt: admin.firestore.Timestamp.now(),
    });

    return {
      success: true,
    };
  } catch (error) {
    console.error('Error marking message as read:', error);
    throw new functions.https.HttpsError('internal', 'Failed to update message');
  }
});

// ============================================
// CONVERSATION OPERATIONS
// ============================================

/**
 * getConversation: Fetch a specific conversation with messages
 * 
 * Request: {
 *   conversationId: string,
 *   limit?: number (default 50)
 * }
 * 
 * Returns: {
 *   conversation: Conversation object,
 *   messages: Message[]
 * }
 */
exports.getConversation = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { conversationId, limit = 50 } = data;
  const userId = context.auth.uid;

  if (!conversationId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'conversationId is required'
    );
  }

  try {
    const conversationRef = db.collection('conversations').doc(conversationId);
    const conversationSnap = await conversationRef.get();

    if (!conversationSnap.exists) {
      throw new functions.https.HttpsError(
        'not-found',
        'Conversation not found'
      );
    }

    const conversation = conversationSnap.data();

    // Verify user is participant
    if (
      conversation.participant1Id !== userId &&
      conversation.participant2Id !== userId
    ) {
      throw new functions.https.HttpsError(
        'permission-denied',
        'User is not a participant in this conversation'
      );
    }

    // Fetch messages, newest first
    const messagesSnap = await conversationRef
      .collection('messages')
      .orderBy('sentAt', 'desc')
      .limit(limit)
      .get();

    const messages = messagesSnap.docs.map((doc) => {
      const msg = doc.data();
      // Calculate if expired (48 hours from sentAt)
      const nowSeconds = Math.floor(Date.now() / 1000);
      const expiresAtSeconds = msg.expiresAt.seconds;
      return {
        ...msg,
        isExpired: nowSeconds > expiresAtSeconds,
      };
    });

    // Reverse to show oldest first
    messages.reverse();

    // Reset unread count for this user
    const batch = db.batch();
    if (conversation.participant1Id === userId) {
      batch.update(conversationRef, { unreadCount1: 0 });
    } else {
      batch.update(conversationRef, { unreadCount2: 0 });
    }
    await batch.commit();

    return {
      conversation,
      messages,
    };
  } catch (error) {
    console.error('Error fetching conversation:', error);
    if (error.code === 'not-found' || error.code === 'permission-denied') {
      throw error;
    }
    throw new functions.https.HttpsError('internal', 'Failed to fetch conversation');
  }
});

/**
 * listConversations: Fetch all conversations for current user
 * 
 * Request: {}
 * 
 * Returns: {
 *   conversations: Conversation[]
 * }
 */
exports.listConversations = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const userId = context.auth.uid;

  try {
    // Query conversations where user is participant1 or participant2
    const conversations1Snap = await db
      .collection('conversations')
      .where('participant1Id', '==', userId)
      .orderBy('updatedAt', 'desc')
      .get();

    const conversations2Snap = await db
      .collection('conversations')
      .where('participant2Id', '==', userId)
      .orderBy('updatedAt', 'desc')
      .get();

    const conversations = [];
    const seenIds = new Set();

    // Combine and deduplicate
    [...conversations1Snap.docs, ...conversations2Snap.docs].forEach((doc) => {
      if (!seenIds.has(doc.id)) {
        seenIds.add(doc.id);
        conversations.push({
          id: doc.id,
          ...doc.data(),
        });
      }
    });

    // Sort by updatedAt
    conversations.sort(
      (a, b) => b.updatedAt.seconds - a.updatedAt.seconds
    );

    return {
      conversations,
    };
  } catch (error) {
    console.error('Error listing conversations:', error);
    throw new functions.https.HttpsError('internal', 'Failed to list conversations');
  }
});

/**
 * startConversation: Create or get existing conversation between two users
 * 
 * Request: {
 *   otherUserId: string,
 *   taskRelatedId?: string
 * }
 * 
 * Returns: {
 *   conversationId: string,
 *   isNew: boolean
 * }
 */
exports.startConversation = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError(
      'unauthenticated',
      'User must be authenticated'
    );
  }

  const { otherUserId, taskRelatedId } = data;
  const currentUserId = context.auth.uid;

  if (!otherUserId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'otherUserId is required'
    );
  }

  if (currentUserId === otherUserId) {
    throw new functions.https.HttpsError(
      'invalid-argument',
      'Cannot start conversation with yourself'
    );
  }

  try {
    // Normalize participant order for consistent IDs
    const [participant1Id, participant2Id] = 
      currentUserId < otherUserId 
        ? [currentUserId, otherUserId]
        : [otherUserId, currentUserId];

    // Check if conversation already exists
    const existingSnap = await db
      .collection('conversations')
      .where('participant1Id', '==', participant1Id)
      .where('participant2Id', '==', participant2Id)
      .limit(1)
      .get();

    if (!existingSnap.empty) {
      return {
        conversationId: existingSnap.docs[0].id,
        isNew: false,
      };
    }

    // Get participant info for conversation metadata
    const [user1Snap, user2Snap] = await Promise.all([
      admin.auth().getUser(participant1Id),
      admin.auth().getUser(participant2Id),
    ]);

    const now = admin.firestore.Timestamp.now();
    const conversationRef = db.collection('conversations').doc();

    const conversation = {
      participant1Id,
      participant1Name: user1Snap.displayName || 'Unknown',
      participant1AvatarUrl: user1Snap.photoURL,
      participant2Id,
      participant2Name: user2Snap.displayName || 'Unknown',
      participant2AvatarUrl: user2Snap.photoURL,
      lastMessage: null,
      lastMessageAt: null,
      lastSenderId: null,
      unreadCount1: 0,
      unreadCount2: 0,
      taskRelated: taskRelatedId || null,
      createdAt: now,
      updatedAt: now,
    };

    await conversationRef.set(conversation);

    return {
      conversationId: conversationRef.id,
      isNew: true,
    };
  } catch (error) {
    console.error('Error starting conversation:', error);
    throw new functions.https.HttpsError('internal', 'Failed to start conversation');
  }
});

// ============================================
// SCHEDULED CLEANUP FUNCTIONS
// ============================================

/**
 * cleanupExpiredMessages: Scheduled function to delete expired messages
 * Runs every hour
 * 
 * Firestore TTL Policy: Messages are auto-deleted by Firestore TTL
 * This is a backup cleanup function for manual verification
 */
exports.cleanupExpiredMessages = functions.pubsub
  .schedule('every 1 hours')
  .onRun(async (context) => {
    try {
      const now = admin.firestore.Timestamp.now();
      const batch = db.batch();
      let batchCount = 0;
      const BATCH_SIZE = 500; // Firestore batch limit

      // Query all conversations
      const conversationsSnap = await db.collection('conversations').get();

      for (const conversationDoc of conversationsSnap.docs) {
        // Query expired messages in this conversation
        const expiredSnap = await conversationDoc.ref
          .collection('messages')
          .where('expiresAt', '<=', now)
          .where('isExpired', '==', false)
          .limit(BATCH_SIZE)
          .get();

        for (const messageDoc of expiredSnap.docs) {
          batch.update(messageDoc.ref, { isExpired: true });
          batchCount++;

          // Commit batch every 500 writes
          if (batchCount >= BATCH_SIZE) {
            await batch.commit();
            batchCount = 0;
          }
        }
      }

      // Final commit if remaining writes
      if (batchCount > 0) {
        await batch.commit();
      }

      console.log(`Cleanup completed. Marked ${batchCount} messages as expired.`);
      return {
        success: true,
        messagesMarked: batchCount,
      };
    } catch (error) {
      console.error('Error cleaning up expired messages:', error);
      throw error;
    }
  });

// ============================================
// HELPER: Get or create conversation
// ============================================

/**
 * getOrCreateConversation: Internal helper
 */
async function getOrCreateConversation(participant1Id, participant2Id) {
  const [id1, id2] = 
    participant1Id < participant2Id
      ? [participant1Id, participant2Id]
      : [participant2Id, participant1Id];

  const query = db
    .collection('conversations')
    .where('participant1Id', '==', id1)
    .where('participant2Id', '==', id2);

  const snapshot = await query.limit(1).get();

  if (!snapshot.empty) {
    return snapshot.docs[0].ref;
  }

  // Create new conversation
  const [user1, user2] = await Promise.all([
    admin.auth().getUser(id1),
    admin.auth().getUser(id2),
  ]);

  const now = admin.firestore.Timestamp.now();
  const ref = db.collection('conversations').doc();

  await ref.set({
    participant1Id: id1,
    participant1Name: user1.displayName || 'Unknown',
    participant1AvatarUrl: user1.photoURL,
    participant2Id: id2,
    participant2Name: user2.displayName || 'Unknown',
    participant2AvatarUrl: user2.photoURL,
    lastMessage: null,
    lastMessageAt: null,
    unreadCount1: 0,
    unreadCount2: 0,
    taskRelated: null,
    createdAt: now,
    updatedAt: now,
  });

  return ref;
}

module.exports = {
  sendMessage: exports.sendMessage,
  deleteMessage: exports.deleteMessage,
  markMessageAsRead: exports.markMessageAsRead,
  getConversation: exports.getConversation,
  listConversations: exports.listConversations,
  startConversation: exports.startConversation,
  cleanupExpiredMessages: exports.cleanupExpiredMessages,
};
