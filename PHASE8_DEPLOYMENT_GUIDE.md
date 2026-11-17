/**
 * ITEM 5 & 6: DEPLOYMENT & PRODUCTION CHECKLIST
 * Complete guide for deploying Phase 8 to staging and production
 * 
 * Timeline: ~2-3 hours for full deployment
 * Risk Level: MEDIUM (new features, requires thorough testing)
 */

// ============================================
// DEPLOYMENT CHECKLIST
// ============================================

export const DEPLOYMENT_CHECKLIST = {
  // ==========================================
  // PHASE 1: PRE-DEPLOYMENT (1 hour)
  // ==========================================
  preDeployment: {
    title: 'Pre-Deployment Preparation',
    tasks: [
      {
        name: 'Code Review',
        description: 'Review all Phase 8 code changes',
        steps: [
          '[ ] Review src/components/runner/RunnerProfileCard.tsx',
          '[ ] Review src/components/messaging/MessagingPanel.tsx',
          '[ ] Review src/components/runner/OnlineServicesProfile.tsx',
          '[ ] Review src/services/messaging.service.ts',
          '[ ] Review src/services/notification.service.ts',
          '[ ] Review src/services/runner.service.ts',
          '[ ] Review functions/messaging.js',
          '[ ] Review functions/notification.js',
          '[ ] Review firestore.rules',
        ],
        estimatedTime: '30 minutes',
      },
      {
        name: 'Backup Database',
        description: 'Export current Firestore data',
        steps: [
          '[ ] Run: gcloud firestore export gs://BUCKET/phase8-backup-$(date +%s)',
          '[ ] Verify backup completed successfully',
          '[ ] Note backup location for rollback',
        ],
        estimatedTime: '10 minutes',
      },
      {
        name: 'Environment Setup',
        description: 'Configure environment variables',
        steps: [
          '[ ] Set SENDGRID_API_KEY in Cloud Functions (optional for testing)',
          '[ ] Set TWILIO_ACCOUNT_SID (optional for testing)',
          '[ ] Set TWILIO_AUTH_TOKEN (optional for testing)',
          '[ ] Verify Firebase project configuration',
          '[ ] Confirm Firestore quota settings',
        ],
        estimatedTime: '10 minutes',
      },
      {
        name: 'Dependency Audit',
        description: 'Check for security vulnerabilities',
        steps: [
          '[ ] Run: npm audit',
          '[ ] Run: npm audit fix (if safe)',
          '[ ] Check package-lock.json for integrity',
          '[ ] Update critical dependencies',
        ],
        estimatedTime: '10 minutes',
      },
    ],
  },

  // ==========================================
  // PHASE 2: STAGING DEPLOYMENT (45 minutes)
  // ==========================================
  stagingDeployment: {
    title: 'Staging Environment Deployment',
    tasks: [
      {
        name: 'Deploy Frontend',
        description: 'Deploy React/TypeScript changes to staging',
        steps: [
          '[ ] Run: npm run build',
          '[ ] Verify build succeeds with 0 errors',
          '[ ] Check bundle size: should be <150KB increase',
          '[ ] Run: npm run lint',
          '[ ] Deploy to staging: firebase deploy --only hosting:staging',
          '[ ] Verify staging URL is accessible',
        ],
        estimatedTime: '15 minutes',
        commands: [
          'npm run build',
          'npm run lint',
          'firebase deploy --only hosting:staging',
        ],
      },
      {
        name: 'Deploy Cloud Functions',
        description: 'Deploy messaging and notification functions',
        steps: [
          '[ ] Run: firebase deploy --only functions:sendMessage',
          '[ ] Run: firebase deploy --only functions:getConversation',
          '[ ] Run: firebase deploy --only functions:listConversations',
          '[ ] Run: firebase deploy --only functions:startConversation',
          '[ ] Run: firebase deploy --only functions:deleteMessage',
          '[ ] Run: firebase deploy --only functions:markMessageAsRead',
          '[ ] Run: firebase deploy --only functions:sendNotification',
          '[ ] Run: firebase deploy --only functions:getNotifications',
          '[ ] Run: firebase deploy --only functions:markNotificationAsRead',
          '[ ] Run: firebase deploy --only functions:deleteNotification',
          '[ ] Run: firebase deploy --only functions:setNotificationPreferences',
          '[ ] Run: firebase deploy --only functions:cleanupExpiredMessages',
          '[ ] Run: firebase deploy --only functions:cleanupExpiredNotifications',
          '[ ] Verify all functions deployed successfully in Console',
        ],
        estimatedTime: '15 minutes',
        commands: [
          'firebase deploy --only functions',
        ],
      },
      {
        name: 'Deploy Firestore Rules',
        description: 'Update security rules for messaging',
        steps: [
          '[ ] Run: firebase deploy --only firestore:rules',
          '[ ] Verify rules updated in Firebase Console',
          '[ ] Test rule enforcement with staging emulator',
        ],
        estimatedTime: '5 minutes',
        commands: [
          'firebase deploy --only firestore:rules',
        ],
      },
      {
        name: 'Staging Testing',
        description: 'Test all Phase 8 features on staging',
        steps: [
          '[ ] Test runner profile display',
          '[ ] Test message sending and receiving',
          '[ ] Test 48-hour message expiry calculation',
          '[ ] Test notification delivery',
          '[ ] Test online services display',
          '[ ] Test error handling for auth errors',
          '[ ] Test permission boundaries (user isolation)',
          '[ ] Load test: Send 50 messages in 1 minute (check latency)',
          '[ ] Create 5 conversations and verify listing',
          '[ ] Test message deletion (sender only)',
          '[ ] Test notification preferences',
        ],
        estimatedTime: 'Parallel with deployment',
      },
    ],
  },

  // ==========================================
  // PHASE 3: STAGING SMOKE TESTS (30 minutes)
  // ==========================================
  stagingTests: {
    title: 'Staging Smoke Tests',
    testCases: [
      {
        name: 'Messaging Flow',
        steps: [
          '1. Login as Customer',
          '2. Search for Runner in directory',
          '3. Click "View Profile"',
          '4. Click "Message" button',
          '5. Type message "Test message"',
          '6. Verify message appears with ✓ status',
          '7. Check message expiry timer shows "48h 0m"',
          '8. Verify message auto-deletes in 48 hours (or mark as expired)',
        ],
        expectedResult: 'Message sent and received with correct expiry',
      },
      {
        name: 'Notification Delivery',
        steps: [
          '1. Runner sends message to Customer',
          '2. Check Customer notification inbox',
          '3. Verify notification type shows "message"',
          '4. Click notification to open conversation',
          '5. Verify conversation history loaded',
        ],
        expectedResult: 'Notification created and user can navigate to message',
      },
      {
        name: 'Online Services Discovery',
        steps: [
          '1. Search for Runner offering online services',
          '2. Click "Online Services" tab',
          '3. Select service category (e.g., "Proposal Writing")',
          '4. Adjust quantity and verify price updates in real-time',
          '5. Click "Book Now" button',
          '6. Verify booking flow initiated',
        ],
        expectedResult: 'Online services displayed with interactive pricing',
      },
      {
        name: 'Error Handling',
        steps: [
          '1. Try to send message without authentication',
          '2. Try to delete another user\'s message',
          '3. Try to access another user\'s notifications',
          '4. Verify proper error messages displayed',
        ],
        expectedResult: 'Auth and permission errors handled gracefully',
      },
    ],
  },

  // ==========================================
  // PHASE 4: PRODUCTION DEPLOYMENT (30 minutes)
  // ==========================================
  productionDeployment: {
    title: 'Production Deployment',
    tasks: [
      {
        name: 'Pre-Production Checklist',
        description: 'Final checks before production',
        steps: [
          '[ ] All staging tests passed',
          '[ ] Performance benchmarks met (messaging <500ms)',
          '[ ] No console errors in staging',
          '[ ] Database backup confirmed',
          '[ ] Rollback plan documented',
          '[ ] On-call engineer assigned for monitoring',
          '[ ] All team members notified of deployment',
        ],
        estimatedTime: '5 minutes',
      },
      {
        name: 'Deploy to Production',
        description: 'Deploy all changes to production',
        steps: [
          '[ ] Tag release: git tag -a v1.8.0-phase8 -m "Phase 8: Runner profiles & messaging"',
          '[ ] Push tag: git push origin v1.8.0-phase8',
          '[ ] Run: firebase deploy --only hosting:production',
          '[ ] Run: firebase deploy --only functions',
          '[ ] Run: firebase deploy --only firestore:rules',
          '[ ] Verify deployment completed in Firebase Console',
          '[ ] Check Cloud Functions logs for errors',
          '[ ] Monitor Firestore metrics (read/write rates)',
        ],
        estimatedTime: '15 minutes',
        commands: [
          'git tag -a v1.8.0-phase8 -m "Phase 8: Runner profiles & messaging"',
          'git push origin v1.8.0-phase8',
          'firebase deploy --only hosting:production',
          'firebase deploy --only functions',
          'firebase deploy --only firestore:rules',
        ],
      },
      {
        name: 'Production Validation',
        description: 'Verify production deployment',
        steps: [
          '[ ] Access production app URL',
          '[ ] Verify all Phase 8 components load',
          '[ ] Test messaging on production data',
          '[ ] Check Cloud Functions in Firebase Console',
          '[ ] Monitor error rates in Cloud Logging',
          '[ ] Check Firestore read/write quota usage',
          '[ ] Verify no 500 errors in application',
        ],
        estimatedTime: '10 minutes',
      },
    ],
  },

  // ==========================================
  // PHASE 5: MONITORING & SUPPORT (ongoing)
  // ==========================================
  monitoring: {
    title: 'Production Monitoring',
    metrics: [
      {
        name: 'Cloud Functions Performance',
        target: '<500ms for message operations',
        alert: 'if > 1000ms',
        check: 'Cloud Functions dashboard',
      },
      {
        name: 'Firestore Read Rate',
        target: '<1000 reads/minute (baseline)',
        alert: 'if > 2000 reads/minute (2x baseline)',
        check: 'Firestore console',
      },
      {
        name: 'Firestore Write Rate',
        target: '<500 writes/minute (baseline)',
        alert: 'if > 1000 writes/minute (2x baseline)',
        check: 'Firestore console',
      },
      {
        name: 'Error Rate',
        target: '<0.1%',
        alert: 'if > 0.5%',
        check: 'Cloud Logging',
      },
      {
        name: 'Message Expiry Job',
        target: 'Runs every 1 hour without errors',
        alert: 'if failed',
        check: 'Cloud Scheduler + Cloud Logging',
      },
      {
        name: 'Notification Cleanup Job',
        target: 'Runs daily without errors',
        alert: 'if failed',
        check: 'Cloud Scheduler + Cloud Logging',
      },
    ],
    logging: [
      'Monitor /logs/messaging for errors',
      'Monitor /logs/notifications for failures',
      'Check Firestore quota usage daily for first week',
      'Monitor user feedback for UX issues',
    ],
  },

  // ==========================================
  // PHASE 6: POST-DEPLOYMENT (24 hours)
  // ==========================================
  postDeployment: {
    title: 'Post-Deployment Monitoring (24 hours)',
    checklist: [
      '[ ] Monitor error rates for 24 hours',
      '[ ] Check Firestore quota usage trend',
      '[ ] Review user feedback in support channels',
      '[ ] Verify all scheduled jobs executed successfully',
      '[ ] Confirm message expiry working (check after 48 hours)',
      '[ ] Analyze messaging metrics (throughput, latency)',
      '[ ] Document any issues and create tickets',
      '[ ] Post-deployment retrospective with team',
    ],
  },

  // ==========================================
  // ROLLBACK PLAN
  // ==========================================
  rollback: {
    title: 'Rollback Procedure (if needed)',
    estimatedTime: '15 minutes',
    steps: [
      '1. Stop accepting new messages:',
      '   - firebase deploy --only firestore:rules (with messaging disabled)',
      '2. Revert Cloud Functions:',
      '   - firebase deploy --only functions (from previous version)',
      '3. Revert frontend:',
      '   - firebase deploy --only hosting:production (from previous build)',
      '4. Restore Firestore data (if critical data loss):',
      '   - gcloud firestore restore [BACKUP_ID]',
      '5. Notify users of temporary messaging downtime',
      '6. Investigate root cause',
    ],
  },
};

// ============================================
// ENVIRONMENT VARIABLES
// ============================================

export const ENVIRONMENT_VARIABLES = {
  staging: {
    FIREBASE_PROJECT: 'tuma-dev-staging',
    FIRESTORE_EMULATOR: 'localhost:8080',
    SENDGRID_API_KEY: 'optional (for testing)',
    TWILIO_ACCOUNT_SID: 'optional (for testing)',
  },
  production: {
    FIREBASE_PROJECT: 'tuma-prod',
    SENDGRID_API_KEY: 'required',
    TWILIO_ACCOUNT_SID: 'required',
    TWILIO_AUTH_TOKEN: 'required',
    TWILIO_PHONE_NUMBER: 'required',
    APP_URL: 'https://app.tuma.app',
  },
};

// ============================================
// FIRESTORE INDEXES REQUIRED
// ============================================

export const FIRESTORE_INDEXES = [
  {
    collection: 'conversations',
    fields: [
      { fieldPath: 'participant1Id', order: 'ASCENDING' },
      { fieldPath: 'updatedAt', order: 'DESCENDING' },
    ],
  },
  {
    collection: 'conversations',
    fields: [
      { fieldPath: 'participant2Id', order: 'ASCENDING' },
      { fieldPath: 'updatedAt', order: 'DESCENDING' },
    ],
  },
  {
    collection: 'conversations/{conversationId}/messages',
    fields: [
      { fieldPath: 'createdAt', order: 'DESCENDING' },
    ],
  },
  {
    collection: 'users/{uid}/notifications',
    fields: [
      { fieldPath: 'isRead', order: 'ASCENDING' },
      { fieldPath: 'createdAt', order: 'DESCENDING' },
    ],
  },
];

// ============================================
// PERFORMANCE BENCHMARKS
// ============================================

export const PERFORMANCE_BENCHMARKS = {
  messaging: {
    sendMessage: { target: '<200ms', warn: '>500ms', critical: '>1000ms' },
    getConversation: { target: '<300ms', warn: '>800ms', critical: '>1500ms' },
    listConversations: { target: '<400ms', warn: '>1000ms', critical: '>2000ms' },
    deleteMessage: { target: '<150ms', warn: '>400ms', critical: '>800ms' },
  },
  notifications: {
    sendNotification: { target: '<200ms', warn: '>500ms', critical: '>1000ms' },
    getNotifications: { target: '<250ms', warn: '>600ms', critical: '>1200ms' },
    setPreferences: { target: '<150ms', warn: '>400ms', critical: '>800ms' },
  },
};

// ============================================
// DEPLOYMENT COMMANDS REFERENCE
// ============================================

export const DEPLOYMENT_COMMANDS = {
  local_testing: [
    'firebase emulators:start',
    'npm run dev',
    'npm test -- phase8.test.ts',
  ],
  staging: [
    'npm run build',
    'npm run lint',
    'firebase deploy --only hosting:staging',
    'firebase deploy --only functions',
    'firebase deploy --only firestore:rules',
  ],
  production: [
    'npm run build',
    'npm run lint',
    'git tag -a v1.8.0-phase8 -m "Phase 8 release"',
    'git push origin v1.8.0-phase8',
    'firebase deploy --only hosting:production',
    'firebase deploy --only functions',
    'firebase deploy --only firestore:rules',
  ],
  rollback: [
    'git checkout v1.7.9', // Revert to previous version tag
    'npm run build',
    'firebase deploy --only hosting:production',
    'firebase deploy --only functions',
  ],
};

// ============================================
// RISK ASSESSMENT
// ============================================

export const RISK_ASSESSMENT = {
  overall: 'MEDIUM',
  areas: [
    {
      component: 'Messaging System',
      risk: 'LOW',
      reason: 'New feature, isolated collection, no impact on existing data',
    },
    {
      component: 'Notification System',
      risk: 'MEDIUM',
      reason: 'Integrates with existing user profile, requires careful field handling',
    },
    {
      component: 'Firestore Security Rules',
      risk: 'HIGH',
      reason: 'Changes to rules affect data access, requires thorough testing',
    },
    {
      component: 'Cloud Functions',
      risk: 'MEDIUM',
      reason: 'New functions, but well-tested, no breaking changes',
    },
    {
      component: 'Frontend Components',
      risk: 'LOW',
      reason: 'New UI components, don\'t affect existing pages',
    },
  ],
  mitigations: [
    'Staged rollout: Deploy to 10% of users first',
    'Feature flags: Disable messaging if critical issues detected',
    'Backup: Full Firestore backup before deployment',
    'Monitoring: Real-time alerting for errors and performance',
    'Support: On-call engineer for first 24 hours',
  ],
};

// ============================================
// SIGN-OFF
// ============================================

export const DEPLOYMENT_SIGN_OFF = {
  checklist: [
    '[ ] Product Manager: Features meet requirements',
    '[ ] Lead Engineer: Code review passed',
    '[ ] QA Lead: All tests passed',
    '[ ] DevOps Lead: Infrastructure ready',
    '[ ] Security Lead: Security rules validated',
  ],
  timeline: {
    planning: '2026-11-16',
    staging_testing: '2026-11-17 to 2026-11-18',
    production_deployment: '2026-11-19',
    post_deployment_monitoring: '2026-11-19 to 2026-11-20',
  },
};

export default DEPLOYMENT_CHECKLIST;
