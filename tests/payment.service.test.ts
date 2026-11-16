import { describe, expect, it } from 'vitest';

import { buildPayChanguCheckoutPayload } from '../src/services/payment.service';

describe('PayChangu checkout payload', () => {
  it('uses the service-fee amount and task metadata without secret credentials', () => {
    const payload = buildPayChanguCheckoutPayload(
      {
        taskId: 'TUMA-LL-1042',
        taskReference: 'TUMA-1042',
        amountMWK: 7500,
        customerName: 'Thandiwe Phiri',
        customerEmail: 'thandiwe@example.com',
      },
      {
        publicKey: 'pub-test-key',
        callbackUrl: 'https://api.example.com/webhooks/paychangu',
        returnUrl: 'https://tuma.example.com',
      },
      'TUMA-LL-1042-attempt-1'
    );

    expect(payload.amount).toBe(7500);
    expect(payload.currency).toBe('MWK');
    expect(payload.tx_ref).toBe('TUMA-LL-1042-attempt-1');
    expect(payload.meta.uuid).toBe('TUMA-LL-1042');
    expect(payload.meta.response).toBe('TUMA-1042');
    expect(payload.customer.first_name).toBe('Thandiwe');
    expect(payload.customer.last_name).toBe('Phiri');
    expect(payload).not.toHaveProperty('secret_key');
    expect(payload).not.toHaveProperty('secretKey');
  });

  it('rejects invalid MWK amounts and missing customer email', () => {
    const config = {
      publicKey: 'pub-test-key',
      callbackUrl: 'https://api.example.com/webhooks/paychangu',
      returnUrl: 'https://tuma.example.com',
    };
    const input = {
      taskId: 'TUMA-LL-1042',
      taskReference: 'TUMA-1042',
      amountMWK: 0,
      customerName: 'Thandiwe Phiri',
      customerEmail: 'thandiwe@example.com',
    };

    expect(() => buildPayChanguCheckoutPayload(input, config, 'tx-ref')).toThrow(/positive whole amount/);
    expect(() => buildPayChanguCheckoutPayload(
      { ...input, amountMWK: 7500, customerEmail: '' },
      config,
      'tx-ref'
    )).toThrow(/customer email/);
  });
});
