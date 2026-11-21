import {
  collection,
  doc,
  getDoc,
  getDocs,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, auth, functions } from '../lib/firebase';

export interface ReconciliationIssue {
  collection: string;
  recordId: string;
  issueType: 'missing_moderation_version' | 'missing_min_valid_version' | 'missing_listing_version' | 'orphaned_active_listing' | 'financial_mismatch';
  description: string;
  currentValues: Record<string, unknown>;
  proposedCorrection?: Record<string, unknown>;
  requiresManualReview: boolean;
}

export interface ReconciliationReport {
  scannedAt: string;
  totalInspected: number;
  compliantCount: number;
  issuesFoundCount: number;
  manualReviewCount: number;
  autoFixableCount: number;
  issues: ReconciliationIssue[];
}

export interface ReconciliationApplyResult {
  success: boolean;
  processedCount: number;
  fixedCount: number;
  failedCount: number;
  errors: Array<{ recordId: string; error: string }>;
}

export class OnlineDataReconciliationService {
  public static async runDryRun(): Promise<ReconciliationReport> {
    const issues: ReconciliationIssue[] = [];
    let totalInspected = 0;
    let compliantCount = 0;
    let manualReviewCount = 0;
    let autoFixableCount = 0;

    // 1. Inspect online_provider_profiles & online_provider_applications
    try {
      const profilesSnap = await getDocs(collection(db, 'online_provider_profiles'));
      for (const d of profilesSnap.docs) {
        totalInspected += 1;
        const data = d.data() || {};
        const issuesForDoc: Array<'missing_moderation_version' | 'missing_min_valid_version'> = [];

        if (typeof data.moderationVersion !== 'number') {
          issuesForDoc.push('missing_moderation_version');
        }
        if (typeof data.minValidListingVersion !== 'number') {
          issuesForDoc.push('missing_min_valid_version');
        }

        if (issuesForDoc.length > 0) {
          autoFixableCount += 1;
          issues.push({
            collection: 'online_provider_profiles',
            recordId: d.id,
            issueType: issuesForDoc[0],
            description: `Provider profile missing moderation epoch fields: ${issuesForDoc.join(', ')}`,
            currentValues: { moderationVersion: data.moderationVersion, minValidListingVersion: data.minValidListingVersion },
            proposedCorrection: {
              moderationVersion: typeof data.moderationVersion === 'number' ? data.moderationVersion : 0,
              minValidListingVersion: typeof data.minValidListingVersion === 'number' ? data.minValidListingVersion : 0,
              updatedAt: new Date().toISOString(),
            },
            requiresManualReview: false,
          });
        } else {
          compliantCount += 1;
        }
      }
    } catch (err) {
      console.error('[Reconciliation] Error inspecting online_provider_profiles:', err);
    }

    // 2. Inspect online_service_listings
    try {
      const listingsSnap = await getDocs(collection(db, 'online_service_listings'));
      const profileCache = new Map<string, Record<string, unknown> | null>();

      for (const d of listingsSnap.docs) {
        totalInspected += 1;
        const data = d.data() || {};
        let hasIssue = false;

        if (typeof data.providerModerationVersion !== 'number') {
          autoFixableCount += 1;
          hasIssue = true;
          issues.push({
            collection: 'online_service_listings',
            recordId: d.id,
            issueType: 'missing_listing_version',
            description: 'Listing is missing providerModerationVersion field.',
            currentValues: { providerModerationVersion: data.providerModerationVersion },
            proposedCorrection: { providerModerationVersion: 0, updatedAt: new Date().toISOString() },
            requiresManualReview: false,
          });
        }

        const providerId = typeof data.providerId === 'string' ? data.providerId : '';
        if (providerId) {
          let providerProfile = profileCache.get(providerId);
          if (!providerProfile) {
            const profSnap = await getDoc(doc(db, 'online_provider_profiles', providerId));
            providerProfile = profSnap.exists() ? (profSnap.data() as Record<string, unknown>) : null;
            profileCache.set(providerId, providerProfile || {});
          }

          const isApprovedProvider = providerProfile && providerProfile.status === 'approved';
          const minValidVersion = typeof providerProfile?.minValidListingVersion === 'number' ? providerProfile.minValidListingVersion : 0;
          const listingVersion = typeof data.providerModerationVersion === 'number' ? data.providerModerationVersion : 0;

          if ((!isApprovedProvider || listingVersion < minValidVersion) && data.status === 'active') {
            manualReviewCount += 1;
            hasIssue = true;
            issues.push({
              collection: 'online_service_listings',
              recordId: d.id,
              issueType: 'orphaned_active_listing',
              description: 'Active listing belongs to a non-approved provider or older invalid epoch.',
              currentValues: { status: data.status, providerStatus: data.providerStatus, providerModerationVersion: listingVersion, providerStatusProfile: providerProfile?.status },
              proposedCorrection: { status: 'suspended', providerStatus: 'suspended', updatedAt: new Date().toISOString() },
              requiresManualReview: true,
            });
          }
        }

        if (!hasIssue) {
          compliantCount += 1;
        }
      }
    } catch (err) {
      console.error('[Reconciliation] Error inspecting online_service_listings:', err);
    }

    // 3. Inspect online_projects & online_quotations
    try {
      const projectsSnap = await getDocs(collection(db, 'online_projects'));
      for (const d of projectsSnap.docs) {
        totalInspected += 1;
        const projectData = d.data() || {};
        const quotationId = typeof projectData.quotationId === 'string' ? projectData.quotationId : '';

        if (quotationId) {
          const qSnap = await getDoc(doc(db, 'online_quotations', quotationId));
          if (qSnap.exists()) {
            const qData = qSnap.data() || {};
            const projFee = Number(projectData.professionalFeeMWK);
            const quotFee = Number(qData.professionalFeeMWK);
            if (Number.isFinite(projFee) && Number.isFinite(quotFee) && projFee !== quotFee) {
              manualReviewCount += 1;
              issues.push({
                collection: 'online_projects',
                recordId: d.id,
                issueType: 'financial_mismatch',
                description: 'Project professional fee does not match linked accepted quotation.',
                currentValues: { projectFee: projFee, quotationFee: quotFee, quotationId },
                requiresManualReview: true,
              });
              continue;
            }
          }
        }
        compliantCount += 1;
      }
    } catch (err) {
      console.error('[Reconciliation] Error inspecting online_projects:', err);
    }

    return {
      scannedAt: new Date().toISOString(),
      totalInspected,
      compliantCount,
      issuesFoundCount: issues.length,
      manualReviewCount,
      autoFixableCount,
      issues,
    };
  }

  public static async applyReconciliation(recordIds: string[]): Promise<ReconciliationApplyResult> {
    const currentUser = auth.currentUser;
    if (!currentUser || currentUser.uid.startsWith('demo-')) {
      throw new Error('A verified Firebase administrator session is required for reconciliation.');
    }

    try {
      const callable = httpsCallable<{ recordIds: string[] }, ReconciliationApplyResult>(
        functions,
        'applyLegacyReconciliation'
      );
      const res = await callable({ recordIds });
      return res.data;
    } catch (err: unknown) {
      throw new Error(err instanceof Error ? err.message : 'Legacy reconciliation apply operation failed.');
    }
  }
}
