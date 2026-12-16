// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockAuth } = vi.hoisted(() => ({
  mockAuth: {
    currentUser: {
      uid: 'cust-1',
      getIdToken: vi.fn().mockResolvedValue('firebase-token-123'),
    } as { uid: string; getIdToken: ReturnType<typeof vi.fn> } | null,
  },
}));

vi.mock('../lib/firebase', () => ({
  auth: mockAuth,
}));

import { PaymentService } from '../services/payment.service';

function extractRequestMeta(call: [unknown, RequestInit?]) {
  const init = call[1] ?? {};
  const headers = (init.headers ?? {}) as Record<string, string>;
  const body = JSON.parse(String(init.body || '{}')) as Record<string, unknown>;
  return {
    headerKey: headers['Idempotency-Key'],
    bodyRequestId: body.requestId as string,
  };
}

describe('PaymentService request-ID persistence and safe rotation', () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    // Reset internal in-memory map between tests
    (PaymentService as unknown as { _lastGeneratedRequestIdMap: Map<string, string> })._lastGeneratedRequestIdMap.clear();
    mockAuth.currentUser = {
      uid: 'cust-1',
      getIdToken: vi.fn().mockResolvedValue('firebase-token-123'),
    };
    assignMock = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { origin: 'https://tumamw.com', assign: assignMock },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    sessionStorage.clear();
  });

  it('reuses the original requestId across network timeouts, lost responses, 500 errors, and repeated clicks', async () => {
    const fetchMock = vi
      .fn()
      // 1. Network timeout / abort
      .mockRejectedValueOnce(new Error('Network timeout'))
      // 2. Lost / non-JSON upstream 502 response
      .mockResolvedValueOnce(new Response('<html>502 Bad Gateway</html>', { status: 502 }))
      // 3. Server 500 error
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: false, message: 'Temporary server error' }), {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        })
      )
      // 4. Successful response
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-TASK-1',
            amountMWK: 7500,
            checkout_url: 'https://checkout.paychangu.com/session-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 5. Repeated click after popup/redirect return
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            replayed: true,
            tx_ref: 'TUMA-TASK-1',
            amountMWK: 7500,
            checkout_url: 'https://checkout.paychangu.com/session-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    const input = {
      taskId: 'TUMA-LL-1001',
      taskReference: 'TUMA-1001',
      customerName: 'Chisomo Banda',
      customerEmail: 'chisomo@example.mw',
      amountMWK: 7500,
    };

    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow('Network timeout');
    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow();
    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow('Temporary server error');

    const res4 = await PaymentService.openPayChanguCheckout(input);
    expect(res4.txRef).toBe('TUMA-TASK-1');

    // Simulate page reload by clearing in-memory map; sessionStorage should still preserve the ID
    (PaymentService as unknown as { _lastGeneratedRequestIdMap: Map<string, string> })._lastGeneratedRequestIdMap.clear();

    const res5 = await PaymentService.openPayChanguCheckout(input);
    expect(res5.txRef).toBe('TUMA-TASK-1');

    expect(fetchMock).toHaveBeenCalledTimes(5);
    const ids = fetchMock.mock.calls.map((c) => extractRequestMeta(c as [unknown, RequestInit]));
    const firstId = ids[0].headerKey;
    expect(firstId).toBeTruthy();
    for (const entry of ids) {
      expect(entry.headerKey).toBe(firstId);
      expect(entry.bodyRequestId).toBe(firstId);
    }
  });

  it('reuses the same requestId when sessionStorage.setItem or getItem throws', async () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Connection dropped'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-TASK-2',
            amountMWK: 5000,
            checkout_url: 'https://checkout.paychangu.com/session-2',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      taskId: 'TUMA-LL-2002',
      taskReference: 'TUMA-2002',
      customerName: 'Thandiwe Phiri',
      customerEmail: 'thandiwe@example.mw',
    };

    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow('Connection dropped');
    await PaymentService.openPayChanguCheckout(input);

    expect(getItemSpy).toHaveBeenCalled();
    expect(setItemSpy).toHaveBeenCalled();

    const first = extractRequestMeta(fetchMock.mock.calls[0] as [unknown, RequestInit]);
    const second = extractRequestMeta(fetchMock.mock.calls[1] as [unknown, RequestInit]);
    expect(first.headerKey).toBe(second.headerKey);
    expect(first.bodyRequestId).toBe(second.bodyRequestId);
  });

  it('preserves the generated requestId even if sessionStorage.setItem fails transiently on first attempt and succeeds on retry', async () => {
    const store = new Map<string, string>();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((k: string) => store.get(k) ?? null);
    let setCalls = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((k: string, v: string) => {
      setCalls++;
      if (setCalls === 1) {
        throw new DOMException('Transient quota failure', 'QuotaExceededError');
      }
      store.set(k, v);
    });

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('Timeout'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-TASK-3',
            amountMWK: 5000,
            checkout_url: 'https://checkout.paychangu.com/session-3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      taskId: 'TUMA-LL-3003',
      taskReference: 'TUMA-3003',
      customerName: 'Kondwani Mwale',
      customerEmail: 'kondwani@example.mw',
    };

    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow('Timeout');
    await PaymentService.openPayChanguCheckout(input);

    const first = extractRequestMeta(fetchMock.mock.calls[0] as [unknown, RequestInit]);
    const second = extractRequestMeta(fetchMock.mock.calls[1] as [unknown, RequestInit]);
    expect(first.headerKey).toBe(second.headerKey);
    expect(store.get('tuma-pay-request:task:cust-1:TUMA-LL-3003')).toBe(first.headerKey);
  });

  it('rotates requestId only when explicitly superseded or already paid, and preserves on in-progress 409', async () => {
    const fetchMock = vi
      .fn()
      // 1. 409 "already in progress" -> MUST NOT rotate
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Payment initialization is already in progress for this request.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 2. 409 explicit supersession -> MUST rotate for next attempt
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: 'INITIALIZATION_SUPERSEDED',
            message: 'This payment initialization was superseded before provider setup completed.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      )
      // 3. Retry after supersession -> gets NEW requestId
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-TASK-4',
            amountMWK: 5000,
            checkout_url: 'https://checkout.paychangu.com/session-4',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    const input = {
      taskId: 'TUMA-LL-4004',
      taskReference: 'TUMA-4004',
      customerName: 'Mphatso Banda',
      customerEmail: 'mphatso@example.mw',
    };

    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow(/already in progress/i);
    await expect(PaymentService.openPayChanguCheckout(input)).rejects.toThrow(/superseded/i);
    await PaymentService.openPayChanguCheckout(input);

    const id1 = extractRequestMeta(fetchMock.mock.calls[0] as [unknown, RequestInit]).headerKey;
    const id2 = extractRequestMeta(fetchMock.mock.calls[1] as [unknown, RequestInit]).headerKey;
    const id3 = extractRequestMeta(fetchMock.mock.calls[2] as [unknown, RequestInit]).headerKey;

    expect(id1).toBe(id2); // in-progress 409 preserved requestId
    expect(id3).not.toBe(id2); // explicit supersession rotated to a new requestId
  });

  it('rotates runner promotion requestId on PROMOTION_INITIALIZATION_SUPERSEDED', async () => {
    mockAuth.currentUser = {
      uid: 'runner-1',
      getIdToken: vi.fn().mockResolvedValue('runner-token-123'),
    };

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: 'PROMOTION_INITIALIZATION_SUPERSEDED',
            message: 'This promotion initialization was superseded before provider setup completed.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            tx_ref: 'TUMA-PROMO-1',
            amountMWK: 7500,
            checkout_url: 'https://checkout.paychangu.com/promo-1',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );

    vi.stubGlobal('fetch', fetchMock);

    await expect(
      PaymentService.startRunnerPromotionCheckout({ planKey: 'weekly' })
    ).rejects.toThrow(/superseded/i);
    await PaymentService.startRunnerPromotionCheckout({ planKey: 'weekly' });

    const id1 = extractRequestMeta(fetchMock.mock.calls[0] as [unknown, RequestInit]).headerKey;
    const id2 = extractRequestMeta(fetchMock.mock.calls[1] as [unknown, RequestInit]).headerKey;
    expect(id1).not.toBe(id2);
  });

  it('isolates task payments from runner-promotion payments and isolates across users, tasks, and plans', async () => {
    const fetchMock = vi.fn(async (_url: unknown, _init?: RequestInit) =>
      new Response(
        JSON.stringify({
          success: true,
          tx_ref: 'TUMA-REF',
          amountMWK: 5000,
          checkout_url: 'https://checkout.paychangu.com/ok',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    // 1. Task payment for cust-1, task-A
    await PaymentService.openPayChanguCheckout({
      taskId: 'task-A',
      taskReference: 'TUMA-A',
      customerName: 'User One',
      customerEmail: 'u1@example.mw',
    });

    // 2. Runner promotion for cust-1, weekly
    await PaymentService.startRunnerPromotionCheckout({ planKey: 'weekly' });

    // 3. Runner promotion for cust-1, daily
    await PaymentService.startRunnerPromotionCheckout({ planKey: 'daily' });

    // 4. Task payment for cust-2, task-A (same taskId, different user)
    mockAuth.currentUser = {
      uid: 'cust-2',
      getIdToken: vi.fn().mockResolvedValue('firebase-token-cust2'),
    };
    await PaymentService.openPayChanguCheckout({
      taskId: 'task-A',
      taskReference: 'TUMA-A',
      customerName: 'User Two',
      customerEmail: 'u2@example.mw',
    });

    const ids = fetchMock.mock.calls.map((c) => extractRequestMeta(c as [unknown, RequestInit]).headerKey);
    expect(new Set(ids).size).toBe(4);
  });
});
