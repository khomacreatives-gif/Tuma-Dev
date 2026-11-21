import { describe, it, expect } from 'vitest';
import { OnlineDataReconciliationService } from '../services/onlineDataReconciliation.service';

describe('TUMA Priority 5: Legacy-Data Reconciliation Service', () => {
  it('exposes calculate and dry-run reporting structures without modifying Firestore', async () => {
    // Dry-run should return structured report format
    const report = await OnlineDataReconciliationService.runDryRun();
    expect(report).toBeDefined();
    expect(typeof report.totalInspected).toBe('number');
    expect(typeof report.compliantCount).toBe('number');
    expect(typeof report.issuesFoundCount).toBe('number');
    expect(typeof report.manualReviewCount).toBe('number');
    expect(typeof report.autoFixableCount).toBe('number');
    expect(Array.isArray(report.issues)).toBe(true);
  });

  it('rejects applyReconciliation when called by unauthenticated or non-admin callers', async () => {
    // Without admin auth, applyReconciliation should throw an error
    await expect(OnlineDataReconciliationService.applyReconciliation(['test-id'])).rejects.toThrow();
  });
});
