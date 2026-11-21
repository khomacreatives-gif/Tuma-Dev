# TUMA Legacy-Data Reconciliation Guide (Priority 5)

## 1. Overview & Purpose
As part of the TUMA security and stabilization roadmap (Priority 5), the legacy-data reconciliation utility inspects core Firestore collections (`online_provider_profiles`, `online_provider_applications`, `online_service_listings`, `online_projects`, `online_quotations`, `online_project_requests`) for pre-versioning legacy records, missing moderation epoch fields, orphaned active listings, and financial inconsistencies.

**CRITICAL WARNING:** This tool has **NOT** been authorized to run against production data. Production execution requires explicit administrative authorization and a separate execution environment.

---

## 2. Inspected Collections & Fields
* **`online_provider_profiles` & `online_provider_applications`:**
  * Inspected fields: `moderationVersion`, `minValidListingVersion`, `status`.
  * Detected issues: Missing moderation version fields (defaulted safely to `0`).
* **`online_service_listings`:**
  * Inspected fields: `providerModerationVersion`, `status`, `providerStatus`, `providerId`.
  * Detected issues: Missing `providerModerationVersion`, active listings belonging to suspended/rejected/unapproved providers or older epochs.
* **`online_projects` & `online_quotations`:**
  * Inspected fields: `professionalFeeMWK`, `tumaServiceFeeMWK`, `totalAmountMWK`, `quotationId`, `status`.
  * Detected issues: Financial mismatches between agreed project totals and linked quotations (flagged for **manual review** — never automatically inferred).

---

## 3. Detected Issues & Safe Corrections
1. **`missing_moderation_version` / `missing_min_valid_version` / `missing_listing_version`:**
   * *Meaning:* Legacy profile or listing document created prior to Priority 4 schema updates.
   * *Safe Correction:* Automatically normalized to version `0` during apply mode.
2. **`orphaned_active_listing`:**
   * *Meaning:* Listing is marked `active` or `providerStatus: 'approved'` but its parent provider is suspended, rejected, or missing.
   * *Safe Correction:* Quarantined to `status: 'suspended'`, `providerStatus: 'suspended'`.
3. **`financial_mismatch`:**
   * *Meaning:* Project pricing fields differ from the stored quotation document.
   * *Safe Correction:* **None.** Requires manual financial audit and review.

---

## 4. Execution Modes & Backend Protection

### A. Dry Run (Default)
Executes a read-only scan across all target collections and generates a structured summary report containing:
* Total records inspected.
* Compliant records.
* Records requiring attention / safe normalization.
* Records requiring manual review (e.g., financial mismatches).
* **Security Note:** Dry run is entirely read-only on the client SDK and does not require broad write permissions or audit writes.

### B. Apply Mode (Protected Cloud Function)
* **Architecture Correction:** Privileged reconciliation writes and audit logging are executed exclusively via a protected Firebase Cloud Function (`applyLegacyReconciliation`) using the Firebase Admin SDK.
* **Why Client-Side Writes Prohibited:** Firestore security rules enforce `allow write: if false` on `admin_audit_logs`. Writing audit logs or performing privileged normalizations directly from the browser client SDK is structurally blocked. The Cloud Function executes server-side, bypassing security rules securely while enforcing strict authentication and authorization.
* **Authorized Administrator Roles:** `super_admin`, `admin`, and `operations_admin` with active status. `financial_admin`, customers, runners, providers, and inactive admins are strictly denied.
* **Reliable Audit Logging:** Successful, failed, and partial reconciliation outcomes are recorded securely into `admin_audit_logs` using the Firebase Admin SDK.
* **Partial Failure Handling:** Each record ID is processed in an independent transaction. Failures for individual records are captured in the error array, returning partial success outcomes without misreporting full success.

---

## 5. Recovery & Interrupted Runs
If a reconciliation run is interrupted (e.g., network timeout or batch limit truncation):
* Re-running dry-run inspects current Firestore state and identifies remaining non-compliant records.
* Re-running apply mode is fully idempotent; records already normalized will pass without modification.
