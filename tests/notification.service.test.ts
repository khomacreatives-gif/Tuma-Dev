import { describe, it, expect } from 'vitest';
import { NotificationService } from '../src/services/notification.service';

describe('NotificationService (Stages 8 & 9)', () => {
  it('sends task updates across channels successfully', async () => {
    const result = await NotificationService.sendTaskUpdate({
      recipientPhone: '+265991234567',
      channel: 'whatsapp',
      title: 'Errand Update',
      body: 'Your runner is heading to pickup.',
      taskId: 'task-123',
    });

    expect(result.success).toBe(true);
    expect(typeof result.dispatchedAt).toBe('string');
  });

  it('sends email notifications successfully', async () => {
    const result = await NotificationService.sendEmailNotification({
      recipientEmail: 'customer@tumamw.com',
      subject: 'Payment Confirmed',
      htmlBody: '<p>Paid</p>',
      plainTextBody: 'Paid',
    });

    expect(result.success).toBe(true);
    expect(typeof result.dispatchedAt).toBe('string');
  });
});
