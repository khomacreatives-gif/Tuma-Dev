// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOTSTRAP_OPEN_PILOT_SETTINGS, PilotRegistry } from '../data/demoPilotRegistry';
import { TumaDraftStorage } from '../data/tumaDraftStorage';
import { TaskRepositoryError } from '../services/taskFirestore.service';
import type { TaskCategory } from '../types';

const {
  mockAuthState,
  mockConnectionState,
  mockCreateTask,
  mockGetCustomerHandoverSecret,
  mockSubscribeToTask,
  mockFetchPilotCurrent,
} = vi.hoisted(() => ({
  mockAuthState: {
    user: { uid: 'cust-a', displayName: 'Customer A', email: 'a@example.mw' } as {
      uid: string;
      displayName?: string;
      email?: string;
    } | null,
    profile: {
      uid: 'cust-a',
      role: 'customer',
      fullName: 'Customer A',
      phoneNumber: '+265999111222',
      email: 'a@example.mw',
      accountStatus: 'active',
      emailVerified: true,
    } as Record<string, unknown> | null,
    isAuthenticated: true,
    isPrototypeSession: false,
    emailVerified: true,
  },
  mockConnectionState: {
    isOnline: true,
  },
  mockCreateTask: vi.fn(),
  mockGetCustomerHandoverSecret: vi.fn(),
  mockSubscribeToTask: vi.fn((_taskId?: unknown, _onUpdate?: unknown, _onError?: unknown) => () => {}),
  mockFetchPilotCurrent: vi.fn(),
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../components/common/ConnectionStatusBanner', () => ({
  useConnectionStatus: () => mockConnectionState,
}));

vi.mock('../services/pilotConfig.service', () => ({
  PilotConfigService: {
    subscribe: () => () => {},
    fetchCurrent: (...args: unknown[]) => mockFetchPilotCurrent(...args),
  },
}));

vi.mock('../services/taskFirestore.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/taskFirestore.service')>();
  return {
    ...actual,
    TaskFirestoreService: {
      createTask: (...args: unknown[]) => mockCreateTask(...args),
      getCustomerHandoverSecret: (...args: unknown[]) => mockGetCustomerHandoverSecret(...args),
      subscribeToTask: (taskId: unknown, onUpdate: unknown, onError?: unknown) =>
        mockSubscribeToTask(taskId, onUpdate, onError),
    },
  };
});

import { useHireRunnerWizard, type HireRunnerWizard } from '../components/modals/hireRunner/useHireRunnerWizard';

function makeCanonicalTask(id = 'TUMA-LI-4321-ABCD', customerId = 'cust-a') {
  return {
    id,
    referenceCode: 'TUMA-4321',
    customerId,
    customerName: 'Customer A',
    customerPhone: '+265999111222',
    category: 'pickup_delivery' as TaskCategory,
    categoryTitle: 'Pickups & Deliveries',
    title: 'Original parcel',
    description: 'Original description',
    cityHub: 'Lilongwe' as const,
    pickup: { area: 'Area 47', landmark: 'Gate 2' },
    destination: { area: 'Old Town', landmark: 'Civic Offices' },
    travelDistanceRange: 'short_trip' as const,
    travelDistanceLabel: 'Short trip',
    preferredTime: 'Today, ASAP',
    urgency: 'standard' as const,
    estimatedFareMWK: 7500,
    fareBreakdown: {
      baseServiceFee: 5000,
      travelDistanceFee: 2500,
      urgencyFee: 0,
      complexityAdjustmentFee: 0,
      serviceFeeTotal: 7500,
      runnerEstimatedEarningsMWK: 6000,
      currency: 'MWK' as const,
    },
    paymentPreference: 'mobile_money' as const,
    paymentStatus: 'pending' as const,
    hasItemBudget: false,
    status: 'request_received' as const,
    timeline: [],
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:00:00.000Z',
  };
}

describe('HireRunnerWizard unresolved submission lifecycle (DEF-01)', () => {
  let container: HTMLDivElement;
  let root: Root;
  let latestWizard: HireRunnerWizard;

  function Harness({ isOpen }: { isOpen: boolean }) {
    const wizard = useHireRunnerWizard({
      isOpen,
      onClose: () => {},
      initialCategory: 'pickup_delivery',
    });
    useEffect(() => {
      latestWizard = wizard;
    });
    return null;
  }

  async function renderHarness(isOpen = true) {
    await act(async () => {
      root.render(React.createElement(Harness, { isOpen }));
    });
  }

  async function populateValidForm() {
    await act(async () => {
      latestWizard.setCity('Lilongwe');
      latestWizard.setCategory('pickup_delivery');
      latestWizard.setTitle('Original parcel');
      latestWizard.setDescription('Original description');
      latestWizard.setPickupArea('Area 47');
      latestWizard.setPickupLandmark('Gate 2');
      latestWizard.setDropoffArea('Old Town');
      latestWizard.setDropoffLandmark('Civic Offices');
      latestWizard.setCustomerPhone('+265999111222');
      latestWizard.setNoPurchaseNeeded(true);
    });
  }

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    vi.clearAllMocks();
    PilotRegistry.setCentralSettings(BOOTSTRAP_OPEN_PILOT_SETTINGS, true);
    mockFetchPilotCurrent.mockResolvedValue(BOOTSTRAP_OPEN_PILOT_SETTINGS);
    mockGetCustomerHandoverSecret.mockResolvedValue('4821');
    mockConnectionState.isOnline = true;
    mockAuthState.user = { uid: 'cust-a', displayName: 'Customer A', email: 'a@example.mw' };
    mockAuthState.profile = {
      uid: 'cust-a',
      role: 'customer',
      fullName: 'Customer A',
      phoneNumber: '+265999111222',
      email: 'a@example.mw',
      accountStatus: 'active',
      emailVerified: true,
    };
    mockAuthState.isAuthenticated = true;
    mockAuthState.isPrototypeSession = false;
    mockAuthState.emailVerified = true;

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    PilotRegistry.resetToDefaults();
  });

  it('prevents pending/uncertain submission from being silently replaced by an edited form and retries with original key & snapshot', async () => {
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('UNCERTAIN_SUBMISSION', 'Connection timed out.')
    );

    await renderHarness(true);
    await populateValidForm();

    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    expect(mockCreateTask).toHaveBeenCalledTimes(1);
    const [firstInput, firstOpts] = mockCreateTask.mock.calls[0];
    const originalKey = firstOpts.idempotencyKey;
    expect(originalKey).toMatch(/^[0-9a-f-]{36}$/i);
    expect(latestWizard.unresolvedSubmission?.status).toBe('uncertain');
    expect(latestWizard.isSubmissionLocked).toBe(true);

    // Edit form fields and attempt to submit again
    await act(async () => {
      latestWizard.setDescription('Completely edited description');
      latestWizard.setTitle('Edited title');
    });

    mockCreateTask.mockResolvedValueOnce(makeCanonicalTask('TUMA-LI-4321-ABCD', 'cust-a'));
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    expect(mockCreateTask).toHaveBeenCalledTimes(2);
    const [retryInput, retryOpts] = mockCreateTask.mock.calls[1];
    expect(retryOpts.idempotencyKey).toBe(originalKey);
    expect(retryInput).toEqual(firstInput);
    expect(retryInput.description).toBe('Original description');
  });

  it('prevents uncertain submission from being silently discarded via handleDiscardDraft', async () => {
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('NETWORK_ERROR', 'Network drop.')
    );

    await renderHarness(true);
    await populateValidForm();

    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    const intentBeforeDiscard = TumaDraftStorage.getCustomerSubmissionIntent('cust-a');
    expect(intentBeforeDiscard?.status).toBe('uncertain');

    await act(async () => {
      latestWizard.handleDiscardDraft();
    });

    const intentAfterDiscard = TumaDraftStorage.getCustomerSubmissionIntent('cust-a');
    expect(intentAfterDiscard).toEqual(intentBeforeDiscard);
    expect(latestWizard.unresolvedSubmission?.idempotencyKey).toBe(intentBeforeDiscard?.idempotencyKey);
  });

  it('preserves original submission intent across closing and reopening the wizard', async () => {
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('UNCERTAIN_SUBMISSION', 'Timeout.')
    );

    await renderHarness(true);
    await populateValidForm();
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    const savedKey = latestWizard.unresolvedSubmission?.idempotencyKey;
    expect(savedKey).toBeTruthy();

    // Close wizard and reopen
    await act(async () => {
      latestWizard.handleResetAndClose();
    });
    await renderHarness(false);
    await renderHarness(true);

    expect(latestWizard.unresolvedSubmission?.idempotencyKey).toBe(savedKey);
    expect(latestWizard.step).toBe(3);

    mockCreateTask.mockResolvedValueOnce(makeCanonicalTask('TUMA-LI-4321-ABCD', 'cust-a'));
    await act(async () => {
      await latestWizard.handleRetryUnresolvedSubmission();
    });

    expect(mockCreateTask).toHaveBeenCalledTimes(2);
    expect(mockCreateTask.mock.calls[1][1].idempotencyKey).toBe(savedKey);
    expect(mockCreateTask.mock.calls[1][0].description).toBe('Original description');
  });

  it('isolates unresolved submissions per customer and preserves Customer A intent across logout/account switch', async () => {
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('UNCERTAIN_SUBMISSION', 'Timeout.')
    );

    await renderHarness(true);
    await populateValidForm();
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    const customerAKey = TumaDraftStorage.getCustomerSubmissionIntent('cust-a')?.idempotencyKey;
    expect(customerAKey).toBeTruthy();

    // Customer A logs out
    mockAuthState.user = null;
    mockAuthState.profile = null;
    mockAuthState.isAuthenticated = false;
    await renderHarness(true);
    expect(latestWizard.unresolvedSubmission).toBeNull();
    expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')?.idempotencyKey).toBe(customerAKey);

    // Customer B logs in
    mockAuthState.user = { uid: 'cust-b', displayName: 'Customer B', email: 'b@example.mw' };
    mockAuthState.profile = {
      uid: 'cust-b',
      role: 'customer',
      fullName: 'Customer B',
      phoneNumber: '+265999333444',
      email: 'b@example.mw',
      accountStatus: 'active',
      emailVerified: true,
    };
    mockAuthState.isAuthenticated = true;
    await renderHarness(true);

    expect(latestWizard.unresolvedSubmission).toBeNull();
    expect(latestWizard.isSubmissionLocked).toBe(false);

    // Customer B submits a different task and gets a fresh key
    mockCreateTask.mockResolvedValueOnce(makeCanonicalTask('TUMA-LI-9999-BBBB', 'cust-b'));
    await act(async () => {
      latestWizard.setDescription('Customer B errand');
      latestWizard.setCustomerPhone('+265999333444');
    });
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });
    expect(mockCreateTask.mock.calls[1][1].idempotencyKey).not.toBe(customerAKey);

    // Customer A logs back in -> original intent is still intact
    mockAuthState.user = { uid: 'cust-a', displayName: 'Customer A', email: 'a@example.mw' };
    mockAuthState.profile = {
      uid: 'cust-a',
      role: 'customer',
      fullName: 'Customer A',
      phoneNumber: '+265999111222',
      email: 'a@example.mw',
      accountStatus: 'active',
      emailVerified: true,
    };
    await renderHarness(true);
    expect(latestWizard.unresolvedSubmission?.idempotencyKey).toBe(customerAKey);
  });

  it('clears the unresolved submission intent after a confirmed successful submission', async () => {
    mockCreateTask
      .mockRejectedValueOnce(new TaskRepositoryError('UNCERTAIN_SUBMISSION', 'Timeout.'))
      .mockResolvedValueOnce(makeCanonicalTask('TUMA-LI-4321-ABCD', 'cust-a'));

    await renderHarness(true);
    await populateValidForm();
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });
    expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')).not.toBeNull();

    await act(async () => {
      await latestWizard.handleRetryUnresolvedSubmission();
    });

    expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')).toBeNull();
    expect(latestWizard.unresolvedSubmission).toBeNull();
    expect(latestWizard.step).toBe(4);
  });

  it('treats definitive pre-commit validation failure distinctly from uncertain network failure', async () => {
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('INVALID_ARGUMENT', 'Invalid pickup landmark.')
    );

    await renderHarness(true);
    await populateValidForm();
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')).toBeNull();
    expect(latestWizard.unresolvedSubmission).toBeNull();
    expect(latestWizard.validationError).toBe('Invalid pickup landmark.');

    // Subsequent network failure preserves uncertain intent
    mockCreateTask.mockRejectedValueOnce(
      new TaskRepositoryError('NETWORK_ERROR', 'Offline during request.')
    );
    await act(async () => {
      await latestWizard.handleSubmitErrand();
    });

    expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')?.status).toBe('uncertain');
    expect(latestWizard.unresolvedSubmission?.status).toBe('uncertain');
  });

  it('preserves original intent and key on IDEMPOTENCY_PAYLOAD_CONFLICT, IDEMPOTENCY_CUSTOMER_CONFLICT, and IDEMPOTENCY_REPLAY_ERROR and retries with original key', async () => {
    const conflictCodes = [
      'IDEMPOTENCY_PAYLOAD_CONFLICT',
      'IDEMPOTENCY_CUSTOMER_CONFLICT',
      'IDEMPOTENCY_REPLAY_ERROR',
    ] as const;

    for (const code of conflictCodes) {
      localStorage.clear();
      vi.clearAllMocks();
      mockFetchPilotCurrent.mockResolvedValue(BOOTSTRAP_OPEN_PILOT_SETTINGS);
      mockGetCustomerHandoverSecret.mockResolvedValue('4821');

      mockCreateTask
        .mockRejectedValueOnce(new TaskRepositoryError(code, `Server returned ${code}`))
        .mockResolvedValueOnce(makeCanonicalTask('TUMA-LI-4321-ABCD', 'cust-a'));

      await renderHarness(true);
      await populateValidForm();

      await act(async () => {
        await latestWizard.handleSubmitErrand();
      });

      const storedIntent = TumaDraftStorage.getCustomerSubmissionIntent('cust-a');
      expect(storedIntent).not.toBeNull();
      expect(storedIntent?.status).toBe('uncertain');
      expect(latestWizard.unresolvedSubmission?.idempotencyKey).toBe(storedIntent?.idempotencyKey);
      expect(latestWizard.isSubmissionLocked).toBe(true);

      const originalKey = storedIntent!.idempotencyKey;

      // Retry after conflict -> must reuse the exact same key and original input, then clear on success
      await act(async () => {
        await latestWizard.handleRetryUnresolvedSubmission();
      });

      expect(mockCreateTask).toHaveBeenCalledTimes(2);
      expect(mockCreateTask.mock.calls[1][1].idempotencyKey).toBe(originalKey);
      expect(mockCreateTask.mock.calls[1][0].description).toBe('Original description');
      expect(TumaDraftStorage.getCustomerSubmissionIntent('cust-a')).toBeNull();
      expect(latestWizard.unresolvedSubmission).toBeNull();
      expect(latestWizard.step).toBe(4);
    }
  });
});
