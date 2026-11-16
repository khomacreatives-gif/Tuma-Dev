# TUMA Task Lifecycle Specification
**Platform:** TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)  
**Document Version:** 1.0 (Task Domain Foundation)  
**Parent Entity:** KHOMA Creatives  

---

## 1. Lifecycle Overview

The TUMA Task lifecycle coordinates the physical movement of people, goods, documents, and funds across Malawian urban centers. It ensures mutual trust through upfront transparent pricing (MWK), structured in-flight clarifications, receipt spend reconciliation, and two-sided physical PIN handover verification.

```
                      [Customer Submits Task]
                                 │
                                 ▼
                     ┌───────────────────────┐
                     │   request_received    │
                     └───────────┬───────────┘
                                 │ Runner claims or Ops dispatches
                                 ▼
                     ┌───────────────────────┐
                     │    runner_assigned    │
                     └───────────┬───────────┘
                                 │ Runner departs for pickup point
                                 ▼
                     ┌───────────────────────┐
                     │   heading_to_pickup   │
                     └───────────┬───────────┘
                                 │ Runner arrives at pickup/merchant
                                 ▼
                     ┌───────────────────────┐ ◄── Clarifications & Spend Log
                     │      in_progress      │
                     └───────────┬───────────┘
                                 │ Runner arrives at drop-off point
                                 ▼
                     ┌───────────────────────┐ ◄── Customer inspects items
                     │  ready_for_handover   │     and reveals 4-digit PIN
                     └───────────┬───────────┘
                                 │ PIN validated (attempts < 3)
                                 ▼
                     ┌───────────────────────┐
                     │       completed       │ ◄── Payout unlocked, rating submitted
                     └───────────────────────┘

   [EXCEPTION & SUPPORT PATHS]
   • Customer requests cancellation ──► cancellation_requested ──► cancelled (Ops approves)
   • 3 Incorrect PIN attempts       ──► handoverStatus: needs_ops_review (Locked)
   • Actual Spend > Budget          ──► reconciliationStatus: budget_issue_reported
   • Unclear instructions           ──► clarificationStatus: awaiting_customer_response
```

---

## 2. Core Lifecycle Stages & Role Authorizations

### Stage 1: `request_received`
- **Trigger:** Customer fills out the Hire Runner form and submits the errand.
- **Actor:** **Customer**
- **State Changes:**
  - `status`: `'request_received'`
  - `handoverStatus`: `'awaiting_customer_review'`
  - `reconciliationStatus`: If `hasItemBudget == true`, set to `'awaiting_runner_record'`, else `'not_required'`.
  - `timeline`: First checkpoint marked as completed.
- **System Actions:** Errand broadcast to verified runners registered in the matching `cityHub`.

---

### Stage 2: `runner_assigned`
- **Trigger:** A verified runner accepts the task from their city errand feed, or an Operations Admin manually dispatches a runner.
- **Actor:** **Runner** (or **Operations Admin**)
- **Validation Rules:**
  - Runner must be active and verified in the task's `cityHub`.
  - Runner cannot already have more than the maximum permitted concurrent active tasks.
- **State Changes:**
  - `status`: `'runner_assigned'`
  - `assignedRunnerId`: Runner UID
  - `assignedRunnerName`: Runner display name
  - `assignedRunnerPhone`: Runner phone number
  - `assignedRunnerTransport`: Runner vehicle/transport mode
  - `acceptedAt`: Server timestamp
  - `timeline`: Checkpoint 2 marked as current/completed.

---

### Stage 3: `heading_to_pickup`
- **Trigger:** Runner taps "Depart for Pickup" / "On My Way" in the Runner Portal.
- **Actor:** **Assigned Runner**
- **Validation Rules:**
  - Can only be triggered by the runner whose `assignedRunnerId` matches `request.auth.uid`.
- **State Changes:**
  - `status`: `'heading_to_pickup'`
  - `timeline`: Updated with runner departure notice.

---

### Stage 4: `in_progress`
- **Trigger:** Runner arrives at the merchant, open market (e.g., Tsoka, Area 3, Limbe), pharmacy, or pickup sender location.
- **Actor:** **Assigned Runner**
- **Activities During this Stage:**
  - **Item Purchasing:** Runner negotiates or buys specified items.
  - **Receipt & Spend Logging:** Runner records actual spend (`actualSpendMWK`), market stall/store area, and receipt note.
  - **Clarifications:** Runner asks structured questions if items are out of stock or landmarks are ambiguous.
- **State Changes:**
  - `status`: `'in_progress'`
  - `timeline`: Checkpoint 4 active.

---

### Stage 5: `ready_for_handover`
- **Trigger:** Runner arrives at the customer's delivery destination.
- **Actor:** **Assigned Runner**
- **Validation Rules:**
  - If `hasItemBudget == true`, runner **must** have submitted an `itemSpendRecord` before advancing to this stage.
- **State Changes:**
  - `status`: `'ready_for_handover'`
  - `handoverStatus`: `'awaiting_customer_review'`
  - `timeline`: Checkpoint 5 active.
- **Customer UI State:** Customer receives alert that runner has arrived, reviews store receipt/spend record, inspects physical items, and views their secret 4-digit handover PIN to give to the runner.

---

### Stage 6: `completed`
- **Trigger:** Runner requests PIN from recipient, enters the 4 digits, and system verifies PIN.
- **Actor:** **Assigned Runner** (via PIN entry) & **Recipient** (via PIN disclosure)
- **Validation Rules:**
  - `failedPinAttempts < 3`.
  - PIN entered by runner matches the stored secret.
- **State Changes:**
  - `status`: `'completed'`
  - `handoverStatus`: `'handover_confirmed'`
  - `completedAt`: Server timestamp
  - `reconciliationStatus`: `'reconciled'` (if spend was confirmed)
  - `timeline`: All checkpoints marked completed.
- **Financial Actions:** Runner's estimated earnings (`runnerEstimatedEarningsMWK`) unlocked for payout; customer prompted for 1-5 star rating and review.

---

## 3. Exception Flows & Dispute Management

### 1. Two-Sided PIN Failure & Lockout Flow
- **Purpose:** Protects customers and runners against fraudulent task completion without physical delivery.
- **Mechanism:**
  - Runner enters 4-digit PIN provided by recipient.
  - **Match:** Errand instantly transitions to `completed`.
  - **Mismatch:** `failedPinAttempts` increments by 1. System logs a `HandoverEvent`: `"Incorrect PIN attempt (N/3)"`.
  - **3rd Consecutive Failure:**
    - `handoverStatus` automatically changes to `'needs_ops_review'`.
    - Errand entry input is frozen.
    - System automatically flags the task for TUMA Operations Desk intervention (`supportRequested = true`).
    - Operations Admin calls customer and runner to verify delivery manually before performing an admin override.

---

### 2. Item Shopping Spend Discrepancy Flow
- **Scenario:** The actual purchase price in the market exceeds the approved `itemBudgetMWK`.
- **Actor:** **Runner**
- **Resolution Path:**
  1. Runner notes price difference before purchasing and opens a **Clarification** (`category: 'item_alternative'`).
  2. Customer approves the higher amount or requests quantity adjustment.
  3. If runner purchases and records spend exceeding budget:
     - `reconciliationStatus` set to `'budget_issue_reported'`.
     - `budgetIssueReported` set to `true`.
     - Customer is presented with "Review Budget Difference" dialog in tracking UI.
     - Customer can either approve the excess spend or escalate to Operations Support.

---

### 3. In-Flight Structured Clarification Flow
- **Problem:** Unclear landmarks in informal settlements or out-of-stock brands at supermarkets (Sana, Shoprite, Chipiku).
- **Actors:** **Runner** (initiates) & **Customer** (responds)
- **Workflow:**
  1. **Runner Opens Clarification:** Selects a standardized category (`confirm_pickup_landmark`, `clarify_delivery_landmark`, `item_alternative`, `clarify_item_quantity_brand`, `confirm_delivery_time`) and provides detail.
  2. **State:** `clarificationStatus` becomes `'awaiting_customer_response'`.
  3. **Customer Alert:** Tracking screen displays interactive clarification card with quick options and text input.
  4. **Customer Responds:** Sets `clarificationStatus` to `'customer_responded'`.
  5. **Resolution:** Runner reviews customer answer and taps "Accept & Proceed", setting `clarificationStatus` to `'resolved'`.
  6. **Fallback:** If customer does not respond within 10 minutes, runner can escalate to Operations Desk.

---

### 4. Cancellation Flow

#### Customer-Initiated Cancellation Request
- **Workflow:** Customer can request cancellation prior to `ready_for_handover`.
  - `status`: Changes to `'cancellation_requested'`.
  - `cancellationReason`: Saved with timestamp `cancellationRequestedAt`.

#### Controlled Operations Task Cancellation (Phase 7C-1)
- **Authority:** Exclusively restricted to `operations_admin`, `super_admin`, and legacy `admin`.
- **Preconditions:**
  - Errand must NOT already be in a terminal state (`completed` or `cancelled`).
  - Request must execute inside an atomic Firestore transaction (`TaskFirestoreService.cancelTaskByOperations`).
- **Structured Categories:**
  - `customer_request`: Customer requested cancellation via operational support channels.
  - `runner_unavailable`: Assigned courier is unresponsive or unable to execute errand.
  - `duplicate_request`: Duplicate booking detected for the same errand.
  - `safety_operational_issue`: Safety or logistical disruption prevents errand fulfillment.
  - `unable_to_fulfill`: Required items, store inventory, or delivery route unavailable.
  - `other`: Other operational exception (requires mandatory explanatory note, minimum 10 characters).
- **Execution & Audit Trail:**
  - `status`: Transitioned atomically to `'cancelled'`.
  - `cancellationAudit`: Written once with immutable metadata:
    - `action`: `'operations_cancellation'`
    - `cancelledByUid`, `cancelledByName`, `cancelledByRole`
    - `cancelledAt`: Server timestamp
    - `previousStatus`: Status prior to cancellation
    - `category`: Selected structured category
    - `reason`: Authoritative reason summary (minimum 5 characters)
    - `note`: Optional explanatory note (mandatory for `other`)
    - `assignedRunnerId`, `assignedRunnerName`: Preserved if runner was assigned
- **In-Flight Preservation Principle:**
  - If a runner was assigned, their assignment details are retained on the document for audit traceability.
  - No automatic reassignment, penalty deduction, or payout execution occurs during this cancellation phase.

#### Controlled Operations Runner Reassignment (Phase 7C-2)
- **Authority:** Exclusively restricted to `operations_admin`, `super_admin`, and legacy `admin`.
- **Preconditions & Status Policy:**
  - Errand must currently be assigned to a runner (`assignedRunnerId` must be present).
  - Status must be in an active pre-delivery state: specifically `'runner_assigned'` or `'heading_to_pickup'`.
  - Reassignment is strictly rejected if errand status has progressed to `'in_progress'`, `'ready_for_handover'`, `'completed'`, or `'cancelled'`.
  - Target replacement runner must exist in `users/{runnerUid}`, have role `'runner'`, have `accountStatus == 'active'`, and their `cityHub` must strictly match the task's `cityHub`.
  - Reassignment to the currently assigned runner is rejected as a no-op.
- **Execution & Invariant Preservation:**
  - Executed inside an atomic Firestore transaction (`TaskFirestoreService.reassignTaskToRunner`).
  - Replaces `assignedRunnerId`, `assignedRunnerName`, `assignedRunnerPhone`, `assignedRunnerTransport`.
  - Resets `status` to `'runner_assigned'` if it was in `'heading_to_pickup'`.
  - Financial invariants: Fares (`estimatedFareMWK`), payment states, and runner earnings estimates are strictly untouched.
- **Append-Only Assignment Audit Trail:**
  - Each reassignment appends an entry to the `assignmentHistory` array:
    - `action`: `'operations_reassignment'`
    - `timestamp`: Server ISO timestamp
    - `actorUid`, `actorName`, `actorRole`: Operations credentials
    - `previousRunnerId`, `previousRunnerName`: Identity of replaced courier
    - `newRunnerId`, `newRunnerName`: Identity of assigned replacement courier
    - `cityHub`: Urban hub code
    - `category`: Structured reassignment category (`runner_unavailable`, `runner_declined`, `runner_transport_issue`, `operational_rebalancing`, `customer_request`, `safety_operational_issue`, `other`)
    - `reason`: Authoritative reason string (minimum 5 characters)
    - `note`: Explanatory note (mandatory for `other`)
  - Enforced as append-only by Firestore security rules (`request.resource.data.assignmentHistory.size() == resource.data.assignmentHistory.size() + 1`).

#### Controlled Operations Handover Lockout Override & Deadlock Resolution (Phase 7C-3)
- **Authority:** Exclusively restricted to `operations_admin`, `super_admin`, and legacy `admin`.
- **Preconditions & Status Policy:**
  - Errand must be in lifecycle state `status == 'ready_for_handover'`.
  - Handover status must be in deadlocked state: `handoverStatus == 'needs_ops_review'`.
  - Failed PIN entry counter must satisfy `failedPinAttempts >= 3`.
  - Any task in any other state (`request_received`, `runner_assigned`, `heading_to_pickup`, `in_progress`, `completed`, `cancelled`) is strictly rejected.
- **Controlled Actions:**
  1. `override_complete`:
     - Authorized Operations manually completes an errand after independent physical or verbal delivery verification.
     - Mandatory verification method: `verbal_recipient_confirmation`, `physical_dropoff_verified`, or `emergency_customer_bypass`.
     - Mandatory explicit customer confirmation (`customerConfirmed == true`).
     - Mandatory operational reason (10 to 300 characters).
     - Transitions: `status = 'completed'`, `statusLabel = 'Completed (Ops Override)'`, `handoverStatus = 'handover_confirmed'`, `completedAt = nowIso`.
     - Appends append-only `handoverOverrideAudit` and `handoverEvents` entries.
     - Advances customer milestone timeline to completed.
  2. `reset_attempts`:
     - Resets the PIN attempt lockout so runner and recipient can retry entering the correct 4-digit PIN.
     - Mandatory operational reason (10 to 300 characters).
     - Transitions: `failedPinAttempts = 0`, `handoverStatus = 'awaiting_runner_pin'`, `statusLabel = 'Ready for handover'`.
     - Preserves `status == 'ready_for_handover'`.
     - Appends append-only `handoverOverrideAudit` and `handoverEvents` entries.
- **Append-Only Handover Override Audit Trail:**
  - Recorded in `handoverOverrideAudit` array:
    - `action`: `'override_complete'` | `'reset_attempts'`
    - `actorUid`, `actorName`, `actorRole`: Operations personnel credentials
    - `verificationMethod`: Method used (only for `override_complete`)
    - `customerConfirmed`: Boolean flag (true for `override_complete`)
    - `reason`: Mandatory operational reason (10–300 chars)
    - `timestamp`: Server ISO timestamp
- **Invariant & Security Boundary Protection:**
  - Core identities (`customerId`, `referenceCode`, `createdAt`), route (`pickup`, `destination`), financial fields (`estimatedFareMWK`, `fareBreakdown`, `paymentStatus`), courier assignments (`assignedRunnerId`), and cryptographic secrets (`securityPinHash`) are strictly immutable during resolution.
  - Plaintext PIN is never accessed, copied, or exposed.
  - Executed inside an atomic Firestore transaction (`TaskFirestoreService.resolveHandoverLockout`).

#### Controlled Operations Clarification Mediation & Customer Response (Phase 7C-4)
- **Problem Solved:** When a courier submits an in-flight clarification question, customer response must be recorded directly into Firestore in production rather than in-memory storage. Additionally, if the customer is unreachable in-app, Operations staff must be able to contact the customer via phone/WhatsApp and mediate the clarification or dismiss an obsolete inquiry without deadlock.
- **Clarification as a Sub-State:**
  - The canonical task status (`TaskOperationalStatus`) is strictly preserved in its current active stage (`heading_to_pickup` or `in_progress`). It NEVER gains `awaiting_customer_response` as a root lifecycle state.
  - Sub-state tracking is maintained via `task.clarification` and `task.clarificationStatus` (`'pending'` | `'resolved'`).
- **Production Customer Response Flow:**
  - Authenticated customer submits their answer via `TaskFirestoreService.respondClarification(taskId, answer, customerUid)`.
  - Executed inside a Firestore transaction.
  - Rules enforce that the customer can ONLY modify `['clarification', 'clarificationStatus', 'updatedAt']` and only when `clarificationStatus` is pending on an active task.
  - Prototype sessions remain segregated and use `TrackingRegistry`.
- **Operations Clarification Mediation (`resolveClarificationAsOps` & `dismissClarificationAsOps`):**
  - Authority: Exclusively restricted to `operations_admin`, `super_admin`, and `admin`.
  - Preconditions: Errand must be in `heading_to_pickup` or `in_progress`, clarification must be pending, and a courier must be assigned.
  - Operations Resolution: Records verified customer instructions gathered via phone/WhatsApp, sets `clarificationStatus = 'resolved'`, and appends an `ops_resolution` entry to `clarificationAudit`.
  - Operations Dismissal: Marks the query resolved without fabricating a customer response, unblocking the courier, and appends an `ops_dismissal` entry to `clarificationAudit`.
- **Append-Only Clarification Audit Trail:**
  - Documented in `task.clarificationAudit: TaskClarificationAuditEntry[]`:
    - `action`: `'customer_response'` | `'ops_resolution'` | `'ops_dismissal'`
    - `actorUid`, `actorName`, `actorRole`: Authoritative credentials
    - `channel`: `'phone_call'` | `'whatsapp'` | `'radio'` | `'in_app'`
    - `notes`: Operational audit notes (10–500 chars)
    - `answer`: Customer instruction answer (1–500 chars)
    - `timestamp`: Server ISO timestamp
  - Enforced as append-only under Firestore security rules.
- **Invariant Protection:** Pricing, earnings, payment status, runner assignments, handover fields, and canonical lifecycle status remain strictly immutable.

---

## 4. Summary of Role Responsibilities

| Lifecycle Action | Customer | Runner | Operations Admin | System / Rules |
| :--- | :---: | :---: | :---: | :---: |
| **Create Task & Set Budget** | Primary | — | Backup (Phone) | Validates base fare |
| **Claim / Accept Task** | — | Primary | Reassignment | City hub match check |
| **Update Transit Milestones** | — | Primary | Backup Override | State progression check |
| **Log Store Spend & Receipt** | — | Primary | Audit | Budget comparison |
| **Raise Clarification** | — | Primary | Help Desk | Notification dispatch |
| **Answer Clarification** | Primary | — | Proxy Call | Audit logging |
| **Inspect Delivered Items** | Primary | — | Dispute Inspection | Verification gate |
| **Disclose 4-Digit PIN** | Primary | — | Emergency PIN | Zero public exposure |
| **Submit Handover PIN** | — | Primary | Admin Verification | 3-attempt lockout |
| **Request Cancellation** | Primary | Flag only | Adjudicate & Settle | Transition check |
| **Resolve Lockout / Dispute** | — | — | Primary Authority | Support ticket link |
| **Submit Star Rating & Review**| Primary | Reciprocal | Audit reviews | Settled only |
