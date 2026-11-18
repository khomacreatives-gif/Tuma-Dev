import { describe, it, expect } from 'vitest';
import { EmailService } from '../src/services/email.service';

describe('EmailService (Stage 8)', () => {
  it('generates valid HTML email markup with metadata and action buttons', () => {
    const html = EmailService.generateHtmlTemplate({
      recipientName: 'Chikondi Banda',
      recipientEmail: 'chikondi@example.com',
      subject: 'Task Confirmation #TUMA-12345',
      title: 'Errand Confirmed',
      message: 'Your errand has been successfully submitted and is awaiting runner assignment.',
      metaDetails: {
        'Reference Code': 'TUMA-12345',
        'Service Fee': 'MWK 7,500',
        'City Hub': 'Lilongwe',
      },
      actionUrl: 'https://www.tumamw.com/customer',
      actionText: 'View Errand Status',
    });

    expect(html).toContain('Chikondi Banda');
    expect(html).toContain('TUMA-12345');
    expect(html).toContain('MWK 7,500');
    expect(html).toContain('View Errand Status');
    expect(html).toContain('Lilongwe');
  });

  it('dispatches transactional email successfully', async () => {
    const result = await EmailService.sendTransactionalEmail({
      recipientName: 'Test User',
      recipientEmail: 'test@tumamw.com',
      subject: 'Test Subject',
      title: 'Test Title',
      message: 'Test Message',
    });

    expect(result.success).toBe(true);
    expect(typeof result.dispatchedAt).toBe('string');
  });
});
