# TUMA Database Schema Specification
**Platform:** TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)  
**Document Version:** 1.0 (Task Domain Foundation)  
**Parent Entity:** KHOMA Creatives  
**Target Backend:** Google Cloud Firestore  

---

## 1. Overview & Architecture Strategy

The TUMA platform orchestrates peer-to-peer and business-to-consumer errands in Malawi. The operational core is the canonical **Task** domain model, mapped to the Firestore collection:

```
/tasks/{taskId}
```

### Architectural Principles
1. **Single Canonical Source of Truth:** Replaces disparate view models (`CustomerTrackingTask`, `RunnerDashboardTask`, `OpsActiveTask`) with a unified document structure. UI portals consume this structure via domain adapters.
2. **Immutable vs. Lifecycle Mutable Boundaries:** Initial creation parameters (locations, distance range, base pricing breakdown, requester identity) are strictly write-once. Subsequent status advances, spend reconciliation, handover audits, and clarifications are tracked with explicit access controls.
3. **Protection of Sensitive Data (Zero Plaintext PIN Exposure):** The 4-digit security PIN used for physical handover verification must **never** be stored in plaintext within the readable `/tasks/{taskId}` document. Plaintext PINs are isolated to a restricted subcollection document `/tasks/{taskId}/secrets/handover` readable only by the task creator and operations admins. Verification is handled via hash checks or server-side functions.
4. **Offline & Serializability Resilience:** All attributes use JSON-serializable primitives and Firestore `Timestamp`-compatible types. No browser-only class instances or DOM objects are stored.

---

## 2. Collection: `/tasks/{taskId}`

### Document Schema Definition

| Field Path | Type | Mutability | Purpose / Business Logic |
| :--- | :--- | :--- | :--- |
| **`id`** | `string` | **Immutable** | Canonical task identifier (e.g., `TUMA-LL-1042`). Primary key. |
| **`referenceCode`** | `string` | **Immutable** | Short human-readable code (e.g., `TUMA-1042` or `1042`) used on SMS and support calls. |
| **`customerId`** | `string` | **Immutable** | Firebase Auth UID of the customer (`users/{uid}`). Used in security rules (`request.auth.uid == resource.data.customerId`). |
| **`customerName`** | `string` | **Immutable** | Requester display name for runner greeting. |
| **`customerPhone`** | `string` | **Immutable** | Direct phone number (+265...) for coordination. |
| **`category`** | `string` | **Immutable** | Standardized category identifier (`grocery_market`, `pickup_delivery`, `pharmacy_medical`, etc.). |
| **`categoryTitle`** | `string` | **Immutable** | Formatted display title (e.g., "Prepaid Grocery Pickup"). |
| **`title`** | `string` | **Immutable** | Short customer summary of the errand. |
| **`description`** | `string` | **Immutable** | Comprehensive customer errand notes, item list, or courier instructions. |
| **`cityHub`** | `string` | **Immutable** | Malawi urban hub: `Lilongwe`, `Blantyre`, `Zomba`, `Mzuzu`. Determines runner dispatch pool. |
| **`pickup`** | `map` (`TaskLocation`) | **Immutable** | Origin location: `{ area, landmark?, note?, specificAddress?, contactPhone? }`. |
| **`destination`** | `map` (`TaskLocation`) | **Immutable** | Destination location: `{ area, landmark?, note?, specificAddress?, contactPhone? }`. |
| **`travelDistanceRange`**| `string` | **Immutable** | Distance band: `same_area` (≤2km), `short_trip` (3-5km), `medium_trip` (6-10km), `longer_trip` (11-20km). |
| **`travelDistanceLabel`**| `string` | **Immutable** | User-friendly distance description (e.g., "Short trip (3 - 5 km)"). |
| **`preferredTime`** | `string` | **Immutable** | Target fulfillment window (e.g., "Today, ASAP", "Today, 14:00"). |
| **`urgency`** | `string` | **Immutable** | Urgency multiplier tier: `standard`, `express`, `same_day`, `scheduled`. |
| **`estimatedFareMWK`** | `number` | **Immutable Base** | Upfront service fee calculated by TUMA transparent pricing engine in Malawi Kwacha. |
| **`fareBreakdown`** | `map` (`TaskFareBreakdown`)| **Immutable Base** | Itemized breakdown: `baseServiceFee`, `travelDistanceFee`, `urgencyFee`, `complexityAdjustmentFee`, `runnerEstimatedEarningsMWK`. |
| **`paymentPreference`** | `string` | **Mutable (Settlement)**| Customer method: `mobile_money`, `cash_on_completion`, `payment_link`. |
| **`paymentStatus`** | `string` | **Mutable (Settlement)**| `pending`, `escrow_held`, `released`, `refunded`. |
| **`hasItemBudget`** | `boolean` | **Immutable** | True if errand requires purchasing goods at a market or shop. |
| **`itemBudgetMWK`** | `number` \| `null` | **Immutable (Customer)**| Maximum authorized outlay for store purchases in MWK. |
| **`itemBudgetNote`** | `string` \| `null` | **Immutable (Customer)**| Customer guidance on acceptable brands, substitutions, and receipt requirements. |
| **`itemSpendRecord`** | `map` (`ItemSpendRecord`) \| `null` | **Mutable (Runner)** | Actual store spend recorded by runner: `{ actualSpendMWK, storeOrMarketArea, receiptReferenceNote, recordedAt, budgetRemainingMWK, budgetUsedPercent }`. |
| **`reconciliationStatus`**| `string` | **Mutable (Lifecycle)** | `not_required`, `awaiting_runner_record`, `awaiting_customer_review`, `reconciled`, `budget_issue_reported`. |
| **`customerReviewedSpend`**| `boolean` | **Mutable (Customer)**| Customer confirmed store receipt matches the recorded spend. |
| **`customerReviewedChange`**| `boolean`| **Mutable (Customer)**| Customer confirmed physical cash change was handed back. |
| **`budgetIssueReported`**| `boolean` | **Mutable (Dispute)** | Flag set if actual purchase cost exceeded authorized budget. |
| **`budgetIssueNote`** | `string` \| `null` | **Mutable (Dispute)** | Details regarding budget discrepancy or store price surge. |
| **`assignedRunnerId`** | `string` \| `null` | **Mutable (Dispatch)**| Firebase Auth UID of assigned runner (`users/{uid}`). |
| **`assignedRunnerName`**| `string` \| `null` | **Mutable (Dispatch)**| Display name of assigned runner. |
| **`assignedRunnerPhone`**| `string` \| `null`| **Mutable (Dispatch)**| Contact phone number of assigned runner. |
| **`assignedRunnerTransport`**|`string` \| `null`| **Mutable (Dispatch)**| `Motorbike (Kabaza)`, `Bicycle`, `Walking`, `Vehicle / Car`. |
| **`status`** | `string` | **Mutable (Lifecycle)** | Canonical operational stage: `request_received`, `runner_assigned`, `heading_to_pickup`, `in_progress`, `ready_for_handover`, `completed`, `cancellation_requested`, `cancelled`. |
| **`statusLabel`** | `string` | **Mutable (Lifecycle)** | Human-readable badge text (e.g., "Ready for handover"). |
| **`timeline`** | `array<map>` | **Mutable (Lifecycle)** | Checkpoint progress items with labels, timestamps, descriptions, and completion flags. |
| **`handoverStatus`** | `string` | **Mutable (Handover)** | `awaiting_customer_review`, `awaiting_runner_pin`, `handover_confirmed`, `needs_ops_review`. |
| **`handoverEvents`** | `array<map>` | **Mutable (Handover)** | Audit log of handover verification actions: `[{ time, label, actor, detail }]`. |
| **`handoverCustomerConfirmed`**|`boolean`| **Mutable (Customer)**| Customer marked goods/documents as inspected. |
| **`failedPinAttempts`** | `number` | **Mutable (System/Runner)**| Failed PIN entry counter. Reaching 3 locks task and flags for Ops review. |
| **`securityPinHash`** | `string` \| `null` | **Immutable (Secret)**| One-way cryptographic hash (SHA-256) of the 4-digit handover PIN. Allows verification without exposing plaintext. |
| **`securityPinVerificationMode`**|`string`| **Immutable** | Verification strategy: `hash_check`, `server_function`, or `demo_local`. |
| **`clarification`** | `map` (`TaskClarification`) \| `null` | **Mutable (In-Flight)**| Active interactive Q&A between runner and customer (e.g., store substitutions). |
| **`clarificationStatus`**| `string` | **Mutable (In-Flight)**| `none`, `pending`, `awaiting_customer_response`, `customer_responded`, `resolved`. |
| **`clarificationAudit`** | `array` (`TaskClarificationAuditEntry[]`) \| `null` | **Append-Only (Operations Audit)** | Lineage of Operations clarification mediation and responses: `[{ action, actorUid, actorName, actorRole, channel, notes, answer, timestamp }]`. Enforced as append-only under Firestore rules (Phase 7C-4). |
| **`supportRequested`** | `boolean` | **Mutable (Support)** | Flag indicating escalation to TUMA Operations Desk. |
| **`supportTicketId`** | `string` \| `null` | **Mutable (Support)** | Reference link to `/support_tickets/{ticketId}`. |
| **`cancellationReason`**| `string` \| `null` | **Mutable (Cancellation)**| Customer explanation for errand cancellation. |
| **`cancellationRequestedAt`**|`timestamp` \| `null`| **Mutable (Cancellation)**| Timestamp when cancellation was requested. |
| **`cancelledAt`** | `timestamp` \| `null` | **Mutable (Cancellation)**| Timestamp when cancellation was finalized. |
| **`assignmentAudit`** | `map` (`TaskAssignmentAudit`) \| `null` | **Write-Once (Operations Audit)** | Dispatch audit metadata: `{ action, assignedByUid, assignedByName, assignedByRole, assignedAt, previousRunnerId, previousStatus, note }`. Write-once immutable under Firestore rules. |
| **`cancellationAudit`**| `map` (`TaskCancellationAudit`) \| `null`| **Write-Once (Operations Audit)** | Cancellation audit metadata: `{ action, cancelledByUid, cancelledByName, cancelledByRole, cancelledAt, previousStatus, category, reason, note, assignedRunnerId, assignedRunnerName }`. Write-once immutable under Firestore rules. |
| **`assignmentHistory`**| `array` (`TaskAssignmentHistoryEntry[]`) \| `null` | **Append-Only (Operations Audit)** | Lineage of runner assignments and reassignments: `[{ action, timestamp, actorUid, actorName, actorRole, previousRunnerId, previousRunnerName, newRunnerId, newRunnerName, cityHub, category, reason, note }]`. Enforced as append-only under Firestore rules. |
| **`handoverOverrideAudit`**| `array` (`TaskHandoverOverrideAuditEntry[]`) \| `null` | **Append-Only (Operations Audit)** | Lineage of Operations handover lockout overrides and attempt resets: `[{ action, actorUid, actorName, actorRole, verificationMethod, customerConfirmed, reason, timestamp }]`. Enforced as append-only under Firestore rules. |
| **`rating`** | `number` \| `null` | **Mutable (Settled)** | Customer star rating (1 to 5). |
| **`feedbackText`** | `string` \| `null` | **Mutable (Settled)** | Customer qualitative feedback. |
| **`feedbackSubmitted`**| `boolean` | **Mutable (Settled)** | Whether feedback has been submitted. |
| **`createdAt`** | `timestamp` | **Immutable** | Server timestamp when the task was initially created. |
| **`updatedAt`** | `timestamp` | **Mutable (System)** | Server timestamp of the latest document modification. |
| **`acceptedAt`** | `timestamp` \| `null` | **Mutable (Dispatch)**| Timestamp when runner claimed the task. |
| **`completedAt`** | `timestamp` \| `null` | **Mutable (Handover)** | Timestamp when PIN verification succeeded and task closed. |

---

## 3. Sensitive Fields & Future Document Isolation

### Security PIN Separation
- **Vulnerability in Prototype:** In early prototypes, `CustomerTrackingTask.pin` contained the plaintext 4-digit PIN directly in the task payload. If migrated directly to Firestore, any runner querying tasks in their city could view the PIN and complete errands without physical handover.
- **Production Architecture:**
  1. **Public/Runner View (`/tasks/{taskId}`):** Stores only `securityPinHash` (optional client hash check) or relies on a Cloud Function. **No plaintext PIN**.
  2. **Isolated Secrets Document (`/tasks/{taskId}/secrets/handover`):**
     ```json
     {
       "taskId": "TUMA-LL-1042",
       "securityPin": "4821",
       "createdAt": "2026-09-18T10:00:00Z"
     }
     ```
     **Security Rule:** Read access to `/tasks/{taskId}/secrets/handover` is granted **exclusively** to `request.auth.uid == task.customerId` and `request.auth.token.role == 'operations_admin'`. Runners are **never** granted read access to this path.

### Phone Number Privacy
- In future production hardening, `customerPhone` and recipient phone numbers should be masked until `assignedRunnerId == request.auth.uid`, preventing unassigned couriers from scraping contact lists.

---

## 4. Supporting Subcollections & Related Collections

### 1. `/tasks/{taskId}/secrets/handover` (Private Subcollection)
- **Document ID:** `handover`
- **Fields:** `taskId`, `securityPin`, `createdAt`, `updatedAt`
- **Access:** Customer & Operations Admin ONLY.

### 2. `/support_tickets/{ticketId}` (Root Collection)
- Linked via `task.supportTicketId`.
- Created automatically when `failedPinAttempts >= 3`, when `budgetIssueReported == true`, or when customer/runner clicks "Request Support".

### 3. `/users/{uid}/payouts/{payoutId}` (Runner Ledger)
- Credited with `task.fareBreakdown.runnerEstimatedEarningsMWK` upon transition to `completed`.

---

## 5. Firestore Indexing Requirements

### Composite Indexes
```json
{
  "indexes": [
    {
      "collectionGroup": "tasks",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "customerId", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "tasks",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "cityHub", "order": "ASCENDING" },
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    },
    {
      "collectionGroup": "tasks",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "assignedRunnerId", "order": "ASCENDING" },
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ]
}
```

---

## 6. Repository Layer & Data Access (`TaskFirestoreService`)

Data access for `/tasks/{taskId}` is encapsulated within `src/services/taskFirestore.service.ts`.

### Architecture & Data Flow
```
Client Caller (Authenticated)
        ↓
TaskFirestoreService.createTask(input) / updateTask(id, updates)
        ↓
Sanitization & Timestamp Serialization (serverTimestamp())
        ↓
Firestore Document: /tasks/{taskId}
        ↓
fromFirestoreDoc() (Timestamp → ISO 8601 Strings)
        ↓
Canonical TumaTask
```

### Key Behaviors & Guarantees
1. **Timestamp Handling:**
   - On write: `createdAt` and `updatedAt` are injected using Firestore `serverTimestamp()`.
   - On read: Document snapshots convert Firestore `Timestamp` objects into standard ISO 8601 strings (`toISOString()`) on the `TumaTask` instance.
2. **Immutable Field Guarding:**
   - Updates via `updateTask(taskId, updates)` validate against `IMMUTABLE_TASK_FIELDS`. Any attempt to modify creation-only fields (`customerId`, `referenceCode`, `createdAt`, `pickup`, `destination`, `fareBreakdown`, etc.) immediately throws a typed `TaskRepositoryError` (`IMMUTABLE_FIELD_VIOLATION`).
3. **Sensitive Field Isolation:**
   - `createTask()` computes a cryptographic SHA-256 hash `securityPinHash` to place on `/tasks/{taskId}`.
   - The plaintext PIN is stored strictly in the isolated subcollection `/tasks/{taskId}/secrets/handover`.
   - The public task document NEVER exposes plaintext security PINs.
4. **Zero Silent Fallbacks:**
   - `TaskFirestoreService` connects exclusively to real Firestore instances.
   - It does NOT fall back to `localStorage` or `sessionStorage` upon failure; instead, it raises structured `TaskRepositoryError` codes (`NOT_FOUND`, `PERMISSION_DENIED`, `NETWORK_ERROR`, `INDEX_REQUIRED`, `FIRESTORE_ERROR`).

---

## 7. Firestore Security Rules & Enforcement Boundaries

While `TaskFirestoreService` enforces client-side structural validation and clean error handling, **Firestore Security Rules** provide the authoritative, zero-trust boundary against unauthorized read/write attempts.

### Security Perimeter Matrix
| Path | Operation | Customer | Assigned Runner | Unassigned Runner | Operations Admin |
|---|---|---|---|---|---|
| `/tasks/{taskId}` | `create` | **ALLOW** (own `customerId`, `status: request_received`, unassigned) | **DENY** | **DENY** | **ALLOW** (delegated creation) |
| `/tasks/{taskId}` | `get` / `list` | **ALLOW** (own tasks) | **ALLOW** (assigned tasks) | **ALLOW** (`request_received` discovery in runner's registered `cityHub` only; other hubs **DENY**) | **ALLOW** (all tasks) |
| `/tasks/{taskId}` | `update` | **ALLOW** (customer actions: clarifications, spend reviews, cancel unassigned) | **ALLOW** (runner actions: progress, spend, clarification, handover audit) | **DENY** | **ALLOW** (dispatch, interventions, disputes) |
| `/tasks/{taskId}` | `delete` | **DENY** | **DENY** | **DENY** | **ALLOW** |
| `/tasks/{taskId}/secrets/{secretId}` | `create` / `read` | **ALLOW** (task owner) | **DENY** (strictly forbidden) | **DENY** | **ALLOW** |
| `/tasks/{taskId}/secrets/{secretId}` | `update` / `delete` | **DENY** | **DENY** | **DENY** | **ALLOW** |
| `/users/{userId}` | `read` | **ALLOW** (self) | **ALLOW** (self) | **ALLOW** (self) | **ALLOW** (all) |
| `/users/{userId}` | `update` | **ALLOW** (profile only, role/status immutable) | **ALLOW** (profile only, role/status immutable) | **ALLOW** (profile only, role/status immutable) | **ALLOW** |

### Authoritative Invariants
- **Immutable Fields:** Changes to `customerId`, `referenceCode`, `createdAt`, `pickup`, `destination`, `category`, `cityHub`, `estimatedFareMWK`, `fareBreakdown`, `hasItemBudget`, `itemBudgetMWK`, and `securityPinHash` are blocked at the rule level via `diff().affectedKeys()`.
- **Global Default Deny:** The prototype catch-all (`match /{document=**} { allow read, write: if isAuthenticated(); }`) has been removed. All unmapped paths are rejected by default.

