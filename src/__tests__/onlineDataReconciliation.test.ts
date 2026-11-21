import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCurrentUser: { uid: string } | null = null;
let authState: { currentUser: { uid: string } | null } = { currentUser: mockCurrentUser };

const mockCollections: Record<string, Array<{ id: string; data: Record<string, unknown> }>> = {};
const mockDocs: Record<string, Record<string, unknown>> = {};
const mockCallableFn = vi.fn(async (payload: { recordIds: string[] }) => ({
  data: {
    success: true,
    processedCount: payload.recordIds.length,
    fixedCount: payload.recordIds.length,
    failedCount: 0,
    errors: [],
  },
}));
const mockHttpsCallable = vi.fn((..._args: unknown[]) => mockCallableFn);

vi.mock('../lib/firebase', () => ({
  auth: {
    get currentUser() {
      return authState.currentUser;
    },
  },
  db: { __mockDb: true },
  functions: { __mockFunctions: true },
}));

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ __collection: name }),
  doc: (_db: unknown, col: string, id: string) => ({ __docPath: `${col}/${id}` }),
  getDocs: async (colRef: { __collection: string }) => {
    const entries = mockCollections[colRef.__collection] || [];
    return {
      docs: entries.map((entry) => ({
        id: entry.id,
        data: () => entry.data,
      })),
    };
  },
  getDoc: async (docRef: { __docPath: string }) => {
    const data = mockDocs[docRef.__docPath];
    return {
      exists: () => data !== undefined,
      data: () => data,
    };
  },
}));

vi.mock('firebase/functions', () => ({
  httpsCallable: (...args: unknown[]) => mockHttpsCallable(...args),
}));

import { OnlineDataReconciliationService } from '../services/onlineDataReconciliation.service';

describe('TUMA Priority 5: Legacy-Data Reconciliation Service', () => {
  beforeEach(() => {
    authState = { currentUser: null };
    mockCallableFn.mockClear();
    mockHttpsCallable.mockClear();
    for (const key of Object.keys(mockCollections)) delete mockCollections[key];
    for (const key of Object.keys(mockDocs)) delete mockDocs[key];

    mockCollections.online_provider_profiles = [
      { id: 'prov-ok', data: { status: 'approved', moderationVersion: 1, minValidListingVersion: 1 } },
      { id: 'prov-legacy', data: { status: 'approved' } },
    ];
    mockCollections.online_service_listings = [
      {
        id: 'list-ok',
        data: { providerId: 'prov-ok', status: 'active', providerStatus: 'approved', providerModerationVersion: 1 },
      },
      {
        id: 'list-orphaned',
        data: { providerId: 'prov-suspended', status: 'active', providerStatus: 'approved' },
      },
    ];
    mockCollections.online_projects = [
      { id: 'proj-mismatch', data: { quotationId: 'quot-1', professionalFeeMWK: 25000 } },
    ];

    mockDocs['online_provider_profiles/prov-ok'] = {
      status: 'approved',
      moderationVersion: 1,
      minValidListingVersion: 1,
    };
    mockDocs['online_provider_profiles/prov-suspended'] = {
      status: 'suspended',
      moderationVersion: 2,
      minValidListingVersion: 2,
    };
    mockDocs['online_quotations/quot-1'] = {
      professionalFeeMWK: 15000,
    };
  });

  it('exposes calculate and dry-run reporting structures without modifying Firestore', async () => {
    const report = await OnlineDataReconciliationService.runDryRun();
    expect(report).toBeDefined();
    expect(report.totalInspected).toBe(5);
    expect(report.compliantCount).toBe(2);
    expect(report.issuesFoundCount).toBe(4);
    expect(report.autoFixableCount).toBe(2);
    expect(report.manualReviewCount).toBe(2);
    expect(report.issues.map((i) => i.issueType)).toEqual([
      'missing_moderation_version',
      'missing_listing_version',
      'orphaned_active_listing',
      'financial_mismatch',
    ]);
  });

  it('rejects applyReconciliation when called by unauthenticated or demo callers', async () => {
    await expect(OnlineDataReconciliationService.applyReconciliation(['test-id'])).rejects.toThrow(
      'verified Firebase administrator session'
    );

    authState = { currentUser: { uid: 'demo-admin' } };
    await expect(OnlineDataReconciliationService.applyReconciliation(['test-id'])).rejects.toThrow(
      'verified Firebase administrator session'
    );
    expect(mockHttpsCallable).not.toHaveBeenCalled();
  });

  it('invokes applyLegacyReconciliation callable for authenticated admin sessions', async () => {
    authState = { currentUser: { uid: 'admin-uid-1' } };
    const result = await OnlineDataReconciliationService.applyReconciliation(['prov-legacy']);
    expect(mockHttpsCallable).toHaveBeenCalledWith(expect.anything(), 'applyLegacyReconciliation');
    expect(mockCallableFn).toHaveBeenCalledWith({ recordIds: ['prov-legacy'] });
    expect(result).toEqual({
      success: true,
      processedCount: 1,
      fixedCount: 1,
      failedCount: 0,
      errors: [],
    });
  });
});

