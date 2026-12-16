import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetDoc, mockSetDoc, mockDoc, mockAuth } = vi.hoisted(() => ({
  mockGetDoc: vi.fn((..._args: unknown[]) => Promise.resolve(undefined as unknown)),
  mockSetDoc: vi.fn((..._args: unknown[]) => Promise.resolve(undefined as unknown)),
  mockDoc: vi.fn((_db: unknown, ...segments: string[]) => ({ path: segments.join('/') })),
  mockAuth: {
    currentUser: null as { uid: string; getIdToken: ReturnType<typeof vi.fn> } | null,
  },
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    doc: (...args: unknown[]) => mockDoc(args[0], ...(args.slice(1) as string[])),
    getDoc: (...args: unknown[]) => mockGetDoc(...args),
    setDoc: (...args: unknown[]) => mockSetDoc(...args),
  };
});

vi.mock('../lib/firebase', () => ({
  db: {},
  auth: mockAuth,
  functions: {},
}));

import { PilotConfigService } from '../services/pilotConfig.service';
import { TaskFirestoreService } from '../services/taskFirestore.service';
import { BOOTSTRAP_OPEN_PILOT_SETTINGS, PilotRegistry } from '../data/demoPilotRegistry';

describe('PilotConfigService & TaskFirestoreService.createTask Fail-Closed Client Behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    PilotRegistry.resetToDefaults();
    mockAuth.currentUser = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    PilotRegistry.resetToDefaults();
  });

  it('fails closed when /pilotConfigurations/current is missing and clears any stale open cache', async () => {
    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);
    expect(PilotRegistry.getStatusMeta().state).toBe('loaded');
    expect(PilotRegistry.getSettings().status).toBe('open');

    mockGetDoc.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    });

    const settings = await PilotConfigService.fetchCurrent(1000);
    expect(settings.status).toBe('paused');
    expect(settings.capacity).toBe('paused');
    expect(settings.activeCities).toEqual([]);
    expect(PilotRegistry.getStatusMeta().state).toBe('missing');
    expect(PilotRegistry.evaluateRequest({
      city: 'Lilongwe',
      pickupArea: 'Area 47',
      dropoffArea: 'Old Town',
      category: 'grocery_market',
    }).allowed).toBe(false);
  });

  it('fails closed when /pilotConfigurations/current read fails (permission/network error) or times out', async () => {
    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);
    expect(PilotRegistry.getSettings().status).toBe('open');

    mockGetDoc.mockRejectedValueOnce(new Error('Missing or insufficient permissions.'));
    const errorSettings = await PilotConfigService.fetchCurrent(1000);
    expect(errorSettings.status).toBe('paused');
    expect(PilotRegistry.getStatusMeta().state).toBe('error');

    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);
    mockGetDoc.mockImplementationOnce(() => new Promise(() => {}));
    const timedOutSettings = await PilotConfigService.fetchCurrent(25);
    expect(timedOutSettings.status).toBe('paused');
    expect(PilotRegistry.getStatusMeta().state).toBe('error');
  });

  it('fails closed when /pilotConfigurations/current is malformed', async () => {
    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        ...BOOTSTRAP_OPEN_PILOT_SETTINGS,
        activeAreasByCity: {
          ...BOOTSTRAP_OPEN_PILOT_SETTINGS.activeAreasByCity,
          Lilongwe: ['Area 15'],
        },
      }),
    });

    const malformedSettings = await PilotConfigService.fetchCurrent(1000);
    expect(malformedSettings.status).toBe('paused');
    expect(PilotRegistry.getStatusMeta().state).toBe('malformed');
    expect(PilotRegistry.getStatusMeta().errorCode).toBe('PILOT_CONFIG_MALFORMED');
  });

  it('returns an uncertain-submission timeout without clearing the idempotency key', async () => {
    mockAuth.currentUser = {
      uid: 'cust-verified-1',
      getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
    };
    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => BOOTSTRAP_OPEN_PILOT_SETTINGS,
    });

    vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
        );
      })
    ));

    await expect(
      TaskFirestoreService.createTask(
        {
          customerId: 'cust-verified-1',
          customerName: 'Kondwani Mwale',
          customerPhone: '+265 999 123 456',
          category: 'pickup_delivery',
          title: 'Timeout test errand',
          description: 'Verify uncertain submission handling',
          cityHub: 'Lilongwe',
          pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
          destination: { area: 'Old Town', landmark: 'Civic Offices' },
          travelDistanceRange: 'short_trip',
          preferredTime: 'Today, ASAP',
          urgency: 'standard',
          paymentPreference: 'mobile_money',
          hasItemBudget: false,
        },
        {
          idempotencyKey: '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab325',
          timeoutMs: 10,
        }
      )
    ).rejects.toMatchObject({ code: 'UNCERTAIN_SUBMISSION' });
  });

  it('routes TaskFirestoreService.createTask strictly through POST /api/tasks-create with Bearer token and never calls Firestore setDoc', async () => {
    mockAuth.currentUser = {
      uid: 'cust-verified-1',
      getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
    };

    mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => BOOTSTRAP_OPEN_PILOT_SETTINGS,
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          task: {
            id: 'TUMA-LI-4321-ABCD',
            referenceCode: 'TUMA-4321',
            customerId: 'cust-verified-1',
            customerName: 'Kondwani Mwale',
            customerPhone: '+265 999 123 456',
            category: 'pickup_delivery',
            categoryTitle: 'Pickups & Deliveries',
            title: 'Deliver sealed parcel',
            description: 'Collect parcel from Gate 2',
            cityHub: 'Lilongwe',
            pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
            destination: { area: 'Old Town', landmark: 'Main Post Office' },
            travelDistanceRange: 'short_trip',
            travelDistanceLabel: 'Short trip — 3 to 5 km',
            preferredTime: 'Today, ASAP',
            urgency: 'standard',
            estimatedFareMWK: 7500,
            fareBreakdown: {
              baseServiceFee: 5000,
              travelDistanceFee: 2500,
              urgencyFee: 0,
              complexityAdjustmentFee: 0,
              serviceFeeTotal: 7500,
              runnerEstimatedEarningsMWK: 6000,
              currency: 'MWK',
            },
            paymentPreference: 'mobile_money',
            paymentStatus: 'pending',
            hasItemBudget: false,
            status: 'request_received',
            statusLabel: 'Request received',
            createdAt: '2026-11-22T08:00:00.000Z',
            updatedAt: '2026-11-22T08:00:00.000Z',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      )
    );
    vi.stubGlobal('fetch', fetchMock);

    const created = await TaskFirestoreService.createTask({
      customerId: 'cust-verified-1',
      customerName: 'Kondwani Mwale',
      customerPhone: '+265 999 123 456',
      category: 'pickup_delivery',
      title: 'Deliver sealed parcel',
      description: 'Collect parcel from Gate 2',
      cityHub: 'Lilongwe',
      pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
      destination: { area: 'Old Town', landmark: 'Main Post Office' },
      travelDistanceRange: 'short_trip',
      preferredTime: 'Today, ASAP',
      urgency: 'standard',
      paymentPreference: 'mobile_money',
      hasItemBudget: false,
      estimatedFareMWK: 100, // Client tamper must NOT be forwarded
      securityPin: '9999', // Client PIN must NOT be forwarded
    });

    expect(mockSetDoc).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/tasks-create');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer mock-firebase-id-token');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    );
    const sentBody = JSON.parse(String(init.body));
    expect(sentBody.estimatedFareMWK).toBeUndefined();
    expect(sentBody.securityPin).toBeUndefined();
    expect(created.id).toBe('TUMA-LI-4321-ABCD');
    expect(created.estimatedFareMWK).toBe(7500);
  });

  it('preserves IDEMPOTENCY_PAYLOAD_CONFLICT, IDEMPOTENCY_CUSTOMER_CONFLICT, IDEMPOTENCY_REPLAY_ERROR, and standard 400/401/403 codes', async () => {
    const validInput = {
      customerId: 'cust-verified-1',
      customerName: 'Kondwani Mwale',
      customerPhone: '+265 999 123 456',
      category: 'pickup_delivery' as const,
      title: 'Classification test errand',
      description: 'Verify server error code preservation',
      cityHub: 'Lilongwe' as const,
      pickup: { area: 'Area 47', landmark: 'Near Gate 2' },
      destination: { area: 'Old Town', landmark: 'Civic Offices' },
      travelDistanceRange: 'short_trip' as const,
      preferredTime: 'Today, ASAP',
      urgency: 'standard' as const,
      paymentPreference: 'mobile_money' as const,
      hasItemBudget: false,
    };

    const cases: Array<{ status: number; error: string; expectedCode: string }> = [
      { status: 409, error: 'IDEMPOTENCY_PAYLOAD_CONFLICT', expectedCode: 'IDEMPOTENCY_PAYLOAD_CONFLICT' },
      { status: 409, error: 'IDEMPOTENCY_CUSTOMER_CONFLICT', expectedCode: 'IDEMPOTENCY_CUSTOMER_CONFLICT' },
      { status: 500, error: 'IDEMPOTENCY_REPLAY_ERROR', expectedCode: 'IDEMPOTENCY_REPLAY_ERROR' },
      { status: 400, error: 'INVALID_DESCRIPTION', expectedCode: 'INVALID_ARGUMENT' },
      { status: 401, error: 'unauthenticated', expectedCode: 'UNAUTHENTICATED' },
      { status: 403, error: 'FORBIDDEN_CUSTOMER_MISMATCH', expectedCode: 'PERMISSION_DENIED' },
    ];

    for (const c of cases) {
      mockAuth.currentUser = {
        uid: 'cust-verified-1',
        getIdToken: vi.fn().mockResolvedValue('mock-firebase-id-token'),
      };
      mockGetDoc.mockResolvedValueOnce({
        exists: () => true,
        data: () => BOOTSTRAP_OPEN_PILOT_SETTINGS,
      });
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValueOnce(
          new Response(
            JSON.stringify({ success: false, error: c.error, message: `Server error ${c.error}` }),
            { status: c.status, headers: { 'Content-Type': 'application/json' } }
          )
        )
      );

      await expect(
        TaskFirestoreService.createTask(validInput, {
          idempotencyKey: '6e7ad2e3-5144-4fbd-a9ae-1ad3170ab325',
        })
      ).rejects.toMatchObject({ code: c.expectedCode });
    }
  });
});
