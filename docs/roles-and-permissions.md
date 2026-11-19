# TUMA Role-Based Access Control (RBAC) & Security Specification

**Version:** 1.0 (Phase 3 Hardened Backend)  
**Parent Entity:** KHOMA Creatives  
**Target Market:** Malawi (MWK, +265)  
**Status:** Authoritative Rules Active (`firestore.rules`)

---

## 1. Role Model & Identity Determination

TUMA determines user roles **strictly via authoritative Firestore documents** located at:
```
/users/{uid}
```

### Discovered Canonical Roles
| Role String | Description | Access Tier |
|---|---|---|
| `customer` | Standard errand requester requesting logistics/shopping tasks | Tier 1 (Customer Domain) |
| `runner` | Vetted field courier executing pickups, shopping, and deliveries | Tier 2 (Runner Operations) |
| `admin` / `operations_admin` | Hub manager / dispatcher handling customer support and disputes | Tier 3 (Operations Admin) |
| `super_admin` | System administrator with global management privileges | Tier 3 (Super Admin) |

### Role Resolution Principles
1. **Single Source of Truth:** All security decisions resolve identity via:
   ```javascript
   function getUserData() {
     return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
   }
   ```
2. **Zero Client-Side Trust:** Rules **never** trust client parameters, React state, or custom token claims.
3. **Privilege Escalation Prevention:** In `/users/{userId}`, users can update their profile information (such as `fullName` or `phoneNumber`), but rules strictly prohibit users from modifying `role` or `accountStatus`:
   ```javascript
   request.resource.data.role == resource.data.role &&
   request.resource.data.accountStatus == resource.data.accountStatus
   ```

---

## 2. Customer Permissions Matrix

A verified Customer (`role == 'customer'` or matching `task.customerId == request.auth.uid`) has strictly partitioned boundaries.

### Permitted Actions
- **Create Own Errand:** Allowed when `request.resource.data.customerId == request.auth.uid`, `status == 'request_received'`, `assignedRunnerId == null`, and required fields are populated.
- **Read Own Tasks:** Allowed for single document (`get`) and list queries (`list`) where `resource.data.customerId == request.auth.uid`.
- **Cancel Unassigned Errand:** Customer can cancel their request if `resource.data.status == 'request_received'`, updating only `['status', 'cancelledAt', 'cancellationReason', 'cancellationRequestedAt', 'updatedAt']`.
- **Request In-Flight Cancellation:** Customer can submit a cancellation reason (`cancellationReason`, `cancellationRequestedAt`) while preserving overall status for operations review.
- **Collaborate In-Flight (Phase 7C-4):** Customer can respond to runner clarifications (`clarification`, `clarificationStatus`) during active transit stages (`heading_to_pickup`, `in_progress`) via strictly scoped `isCustomerClarificationResponse()` rules that only permit updating `['clarification', 'clarificationStatus', 'updatedAt']` with `clarificationStatus == 'resolved'`.
- **Review Spend & Change:** Customer can approve/reject receipt overages (`customerReviewedSpend`, `customerReviewedChange`, `budgetIssueReported`, `budgetIssueNote`).
- **Handover Confirmation:** Customer can confirm receipt (`handoverCustomerConfirmed`, `handoverStatus`).
- **Feedback & Rating:** Customer can submit review data (`rating`, `feedbackText`, `feedbackSubmitted`).
- **Handover Secret Retrieval:** Customer can read their isolated secret at `/tasks/{taskId}/secrets/handover`.

### Prohibited Customer Actions (Rule Enforced)
- **NO identity spoofing:** Cannot set or alter `customerId`, `customerName`, or `customerPhone`.
- **NO runner tampering:** Cannot set or alter `assignedRunnerId`, `assignedRunnerName`, or runner operational metadata.
- **NO financial tampering:** Cannot alter `estimatedFareMWK`, `fareBreakdown`, `paymentStatus`, or runner earnings.
- **NO state shortcutting:** Cannot mark an active task `completed`.
- **NO secret tampering:** Cannot write plaintext PINs to the main `/tasks/{taskId}` document, and cannot alter `securityPinHash`.

---

## 3. Runner Permissions Matrix

A verified Runner (`role == 'runner'`, `accountStatus == 'active'`) operates under restricted operational boundaries.

### Permitted Actions
- **Task Discovery (City-Hub Enforced):** Active vetted runners (`role == 'runner'`, `accountStatus == 'active'`) may query available errands in status `request_received` strictly within their registered `cityHub`:
  ```typescript
  query(
    collection(db, 'tasks'),
    where('cityHub', '==', runnerProfile.cityHub),
    where('status', '==', 'request_received'),
    orderBy('createdAt', 'desc')
  )
  ```
  The security rule evaluates `isRunnerForCity(resource.data.cityHub)` which verifies `resource.data.cityHub == getUserData().cityHub`. Any query attempting to query a different city hub or omitting the `cityHub` filter is rejected by Firestore with `PERMISSION_DENIED`.
- **Read Assigned Errands:** May read single documents and query tasks where `resource.data.assignedRunnerId == request.auth.uid`.
- **Progress Lifecycle Milestones:** May update operational state through sequential statuses:
  `runner_assigned` → `heading_to_pickup` → `in_progress` → `ready_for_handover` → `completed`
  Permitted fields: `status`, `statusLabel`, `timeline`, `acceptedAt`, `completedAt`, `updatedAt`.
- **Log Expense Records:** May attach receipt item spend data (`itemSpendRecord`, `reconciliationStatus`).
- **Inquire with Customer:** May set clarification queries (`clarification`, `clarificationStatus`).
- **Submit Handover Proof:** May log verification attempts and events (`handoverStatus`, `handoverEvents`, `failedPinAttempts`).

### Prohibited Runner Actions (Rule Enforced)
- **NO Handover Secret Access:** Runners are **strictly forbidden** from reading `/tasks/{taskId}/secrets/handover` or modifying `securityPinHash`. Handover requires physical presentation of the PIN from customer to runner.
- **NO Self-Reassignment:** Runners cannot change `assignedRunnerId` to another runner.
- **NO Identity Alteration:** Cannot alter customer identity (`customerId`, `customerName`, `customerPhone`).
- **NO Financial Tampering:** Cannot modify `estimatedFareMWK`, `fareBreakdown`, `paymentStatus`, or item budget caps.
- **NO Tampering with Other Runners' Tasks:** Cannot update any task where `assignedRunnerId != request.auth.uid`.

---

## 4. Operations Admin Permissions Matrix

Users with `role in ['admin', 'operations_admin', 'super_admin']` provide human-in-the-loop oversight and dispute handling.

### Permitted Actions
- **Global Read:** Can read any task document or query all operational tasks across hubs.
- **Dispatch & Assignment (Phase 7B):** Can assign runners (`assignedRunnerId`, `assignedRunnerName`, `assignedRunnerPhone`, `assignedRunnerTransport`) with mandatory immutable `assignmentAudit` record.
- **Controlled Operations Task Cancellation (Phase 7C-1):** Can atomically cancel non-terminal errands across lifecycle stages, recording structured reason categories and write-once `cancellationAudit` records.
- **Controlled Operations Runner Reassignment (Phase 7C-2):** Can atomically reassign active errands (`runner_assigned`, `heading_to_pickup`) to verified runners in the matching city hub, maintaining an append-only `assignmentHistory` audit trail.
- **Controlled Operations Handover Lockout Override (Phase 7C-3):** Can resolve locked handover deadlocks (`status == 'ready_for_handover'`, `handoverStatus == 'needs_ops_review'`, `failedPinAttempts >= 3`) via `override_complete` (with recipient/customer delivery verification) or `reset_attempts` (restoring keypad for courier), maintaining an append-only `handoverOverrideAudit` trail.
- **Controlled Operations Clarification Mediation (Phase 7C-4):** Can resolve or dismiss pending runner clarification requests on active errands (`heading_to_pickup`, `in_progress`) after phone/WhatsApp contact with customer, maintaining an append-only `clarificationAudit` trail without altering canonical task status or core financials.
- **Lifecycle Interventions:** Can update operational status, milestone timestamps, and audit timeline entries.
- **Dispute & Support Resolution:** Can handle support tickets, manage customer cancellation requests, and override `reconciliationStatus`.
- **Delegated Task Creation:** Can create errands on behalf of customers for phone-in bookings.
- **Audit Secret Inspection:** Can inspect `/tasks/{taskId}/secrets/handover` to resolve physical handover deadlocks.

### Prohibited Admin Actions (Rule Enforced)
- **Creation-Invariants Protected:** Rules enforce that even administrators cannot modify creation immutables (`customerId`, `referenceCode`, `createdAt`, `pickup`, `destination`, `category`, `securityPinHash`) through standard task update pipelines, guarding data integrity.
- **Write-Once Audit Immutability:** Once written, `cancellationAudit` and `assignmentAudit` objects cannot be modified or overwritten by anyone:
  ```javascript
  (!('cancellationAudit' in resource.data) || request.resource.data.cancellationAudit == resource.data.cancellationAudit) &&
  (!('assignmentAudit' in resource.data) || request.resource.data.assignmentAudit == resource.data.assignmentAudit)
  ```
- **Append-Only Handover Audit Protection:** Handover overrides cannot alter assigned runner identities, pricing, customer identity, or task route. Once written, entries in `handoverOverrideAudit` cannot be rewritten or removed.
- **No Scope Expansion:** Operations cancellation in Phase 7C-1 explicitly does not alter runner payout, execute mobile-money transactions, or perform automated reassignment.

---

## 5. Immutable Field Protection

The following fields are strictly write-once upon document creation:

```javascript
function immutableTaskFieldsUnchanged() {
  return request.resource.data.id == resource.data.id &&
         request.resource.data.referenceCode == resource.data.referenceCode &&
         request.resource.data.customerId == resource.data.customerId &&
         request.resource.data.createdAt == resource.data.createdAt &&
         request.resource.data.category == resource.data.category &&
         request.resource.data.cityHub == resource.data.cityHub &&
         request.resource.data.pickup == resource.data.pickup &&
         request.resource.data.destination == resource.data.destination &&
         request.resource.data.estimatedFareMWK == resource.data.estimatedFareMWK &&
         request.resource.data.fareBreakdown == resource.data.fareBreakdown &&
         request.resource.data.hasItemBudget == resource.data.hasItemBudget &&
         (!('itemBudgetMWK' in resource.data) || request.resource.data.itemBudgetMWK == resource.data.itemBudgetMWK) &&
         (!('securityPinHash' in resource.data) || request.resource.data.securityPinHash == resource.data.securityPinHash) &&
         !('securityPin' in request.resource.data);
}
```

Any update containing changes to these fields is immediately rejected with `PERMISSION_DENIED`.

---

## 6. Financial Data Protection

Authoritative financial attributes are isolated from client-side manipulation:
1. `estimatedFareMWK`: Locked on task creation via immutable rules.
2. `fareBreakdown`: Locked on task creation via immutable rules.
3. `itemBudgetMWK`: Locked on task creation via immutable rules.
4. `paymentStatus`: Excluded from allowed customer and runner `affectedKeys()` sets.
5. `reconciliationStatus`: Restricted to runner expense submissions and admin oversight.

**Future Architecture Note:** Authoritative payment reconciliation (e.g. Airtel Money, TNM Mpamba, PayChangu webhook verifications) will be processed exclusively through trusted server-side Cloud Run / Firebase Cloud Functions.

---

## 7. Handover Secret Isolation

### Separation of Concerns
- **Public Task Document (`/tasks/{taskId}`):**
  - Contains **only** the one-way cryptographic hash: `securityPinHash` (SHA-256).
  - Contains zero plaintext PIN data.
  - Creation rules reject any task document containing a `securityPin` field: `!('securityPin' in request.resource.data)`.
- **Private Subcollection (`/tasks/{taskId}/secrets/handover`):**
  - Stores `{ taskId, securityPin, securityPinHash, createdAt, updatedAt }`.
  - Accessible **only** by the parent task creator (`customerId == request.auth.uid`) and Operations Admin.
  - **Runners are completely denied access** to this subcollection.

---

## 8. Task Query & Discovery Compatibility

### Rule Enforcer vs. Client Filters
Firestore Security Rules are **not filters**. If a query could potentially return documents that the rule forbids, Firestore rejects the entire query before evaluating individual documents.

### Supported Query Formats

1. **Customer Querying Own Errands:**
   ```typescript
   query(
     collection(db, 'tasks'),
     where('customerId', '==', auth.currentUser.uid),
     orderBy('createdAt', 'desc')
   )
   ```
   *Rule Evaluation:* Statically proves every document satisfies `resource.data.customerId == request.auth.uid`. **ALLOWED.**

2. **Runner Querying Assigned Errands:**
   ```typescript
   query(
     collection(db, 'tasks'),
     where('assignedRunnerId', '==', auth.currentUser.uid),
     orderBy('createdAt', 'desc')
   )
   ```
   *Rule Evaluation:* Statically proves every document satisfies `resource.data.assignedRunnerId == request.auth.uid`. **ALLOWED.**

3. **Runner Querying Available Errands (City-Hub Enforced):**
   ```typescript
   query(
     collection(db, 'tasks'),
     where('cityHub', '==', runnerProfile.cityHub),
     where('status', '==', 'request_received'),
     orderBy('createdAt', 'desc')
   )
   ```
   *Rule Evaluation:* The rule requires:
   ```javascript
   resource.data.status == 'request_received' &&
   isRunnerForCity(resource.data.cityHub)
   ```
   Where `isRunnerForCity(city)` verifies `getUserData().cityHub == city` against the runner's profile doc (`/users/$(request.auth.uid)`).
   Because the query specifies `where('cityHub', '==', runnerProfile.cityHub)` and `where('status', '==', 'request_received')`, Firestore statically verifies that every document returned matches `status == 'request_received'` and `cityHub == getUserData().cityHub`. **ALLOWED.**

4. **Why Client-Side Filtering Alone Is Insufficient:**
   - Client-side filtering relies on the runner client to voluntarily append `where('cityHub', '==', hub)` or filter records in memory.
   - If security rules allowed any query with `where('status', '==', 'request_received')` without enforcing `cityHub`, a runner in Blantyre could modify their client code to query `where('cityHub', '==', 'Lilongwe')` or query all available tasks nationwide, inspecting pickup addresses, recipient notes, and item budgets in other hubs.
   - By enforcing `isRunnerForCity(resource.data.cityHub)` at the rule layer, Firestore guarantees that runners can ONLY discover errands belonging to their own registered and verified `cityHub`.

5. **Cross-City / Unfiltered Scrape Prevention:**
   ```typescript
   query(collection(db, 'tasks'), where('status', '==', 'request_received')) // No cityHub filter
   ```
   *Rule Evaluation:* Query does not guarantee that `cityHub == getUserData().cityHub` for all matched tasks. **REJECTED (PERMISSION_DENIED).**

---

## 9. Handover Trust Boundaries & Roadmap to Server Functions

### 1. Handover Secret Isolation & Current Trust Boundary
- **Zero Plaintext Storage in Public Doc:** The public task document `/tasks/{taskId}` contains ONLY the one-way SHA-256 hash `securityPinHash`. Plaintext PINs on the main document are rejected by security rules on creation and updates.
- **Strict Subcollection Isolation:** The plaintext PIN resides solely in `/tasks/{taskId}/secrets/handover`. Only the task owner (`customerId == request.auth.uid`) and operations admins can read this document. **Runners are completely denied access at the rule layer.**
- **Current Operational Trust Boundary:** Currently, the runner inputs the PIN spoken/shown by the customer into the runner UI. The client hashes the candidate PIN and compares it locally with `task.securityPinHash` to advance `status` to `completed`.
- **Limitation & Non-Authoritative State:** While this prevents a runner from learning the customer's PIN ahead of time, a compromised runner client could theoretically write `status: 'completed'` without physically receiving the PIN. Therefore, **client-side PIN comparison is an operational UX milestone, NOT an authoritative financial clearance.**

### 2. Roadmap to Server-Authoritative Backend Services
1. **Serverless Callable Handover Endpoint (`verifyHandoverPin`):**
   - In the upcoming backend phase, runners will submit candidate PINs to a trusted Cloud Function / Cloud Run endpoint.
   - The backend service will compare the candidate against `/tasks/{taskId}/secrets/handover` and verify failure attempt limits (`failedPinAttempts <= 3`).
   - If valid, the backend marks the task `completed` and transitions the escrow hold.
2. **Escrow Release & Wallet Crediting:**
   - Runner wallet credits and mobile money disbursement (Airtel Money / TNM Mpamba) will execute exclusively via server-side webhooks and backend services, completely isolated from client write privileges.

---

## 10. Super Administrator Governance & Server-Side Role Assignment

1. **Client-Side Role/Status Immutability (`/users/{userId}`):**
   - `firestore.rules` permits account creation strictly for `'customer'` (active) and `'runner'` (pending approval). Any client attempt to create `'admin'`, `'operations_admin'`, or `'super_admin'` profiles is rejected.
   - Client `update` calls on `/users/{userId}` strictly prohibit changing `role`, `accountStatus`, `contactVerificationStatus`, `identityVerificationStatus`, or `operationalApprovalStatus`. Even an active `super_admin` cannot mutate another user's role or status from the browser Firestore SDK.

2. **Server-Side Administrator Management (`super_admin` Only):**
   - Only verified, non-demo users with `/users/{uid}.role == 'super_admin'` and `accountStatus == 'active'` may invoke `listAdminAccounts`, `assignAdminRole`, or `updateAdminAccountStatus` (via Firebase Cloud Functions or `/api/admin-management`).
   - Allowed admin roles are strictly `'admin'`, `'operations_admin'`, and `'super_admin'`.
   - Only pre-existing registered Firebase Authentication accounts can be promoted by email (`authAdmin.getUserByEmail`).
   - **Self-Protection & Last-Admin Invariants:**
     - A `super_admin` cannot modify their own role or deactivate/suspend their own account.
     - Atomic Firestore transactions forbid demoting or deactivating the last remaining active `super_admin`.
     - Deactivating or suspending an admin triggers `authAdmin.revokeRefreshTokens(targetUid)` and immediately blocks console access on next check.

3. **Immutable Audit Trail (`/admin_audit_logs/{logId}`):**
   - Every bootstrap, role assignment, role change, deactivation, and reactivation writes an append-only audit entry from Admin SDK.
   - `firestore.rules` permits `read` access **only** to active `super_admin` accounts and sets `allow write: if false` for all clients.

