# TUMA Architecture & Data Flow

**Platform:** TUMA Malawi (Lilongwe, Blantyre, Zomba, Mzuzu)  
**Parent Entity:** KHOMA Creatives  
**Target Backend:** Google Cloud Firestore & Firebase Authentication  
**Document Version:** Phase 2 (Task Firestore Repository)

---

## 1. High-Level System Architecture

TUMA operates with a clean separation between client-side user experience, domain modeling, and cloud persistence.

```
┌─────────────────────────────────────────────────────────┐
│                 Client Application Layer                │
│ (Landing, HireRunnerModal, CustomerPortal, RunnerPortal)│
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│            Firebase Authentication & Session            │
│                 (AuthContext & UserProfile)             │
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│            Canonical TumaTask Domain Model              │
│       (Domain Types, Statuses, Lifecycle & Rules)       │
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│               TaskFirestoreService Layer                │
│    (CRUD, Subscriptions, Mutability Checks, Crypto)    │
└────────────────────────────┬────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────┐
│             Google Cloud Firestore Storage              │
│          /tasks/{taskId} & /tasks/{taskId}/secrets      │
└─────────────────────────────────────────────────────────┘
```

---

## 2. Production vs. Prototype / Demo Separation

A core architectural principle of TUMA is **strict separation between demo and production states**:

1. **Authenticated Production Mode:**
   - Backed by Firebase Authentication and Firestore database (`db`).
   - All tasks are written to `/tasks/{taskId}` via `TaskFirestoreService`.
   - Security PIN secrets are saved in isolated subcollections.
   - Real-time updates utilize Firestore `onSnapshot` listeners.

2. **Prototype / Demo Preview Mode:**
   - Operates for unauthenticated or ephemeral test sessions using `demoTrackingTasks.ts` and `TrackingRegistry` in browser storage.
   - Allows prospective users and operators to test the interface without creating cloud accounts.

3. **Zero Silent Fallbacks:**
   - **`TaskFirestoreService` does NOT silently fall back to localStorage or sessionStorage upon encountering errors.**
   - If a network error, missing document, or permission failure occurs in production mode, the service raises a structured `TaskRepositoryError` with appropriate error codes (`NOT_FOUND`, `PERMISSION_DENIED`, `NETWORK_ERROR`, `INDEX_REQUIRED`, `FIRESTORE_ERROR`).
   - The UI is responsible for displaying meaningful error states rather than generating counterfeit local documents.

---

## 3. Data Flow & Layer Responsibilities

### Layer 1: Firebase Authentication & AuthContext
- Manages user lifecycle via Firebase Auth SDK (`signInWithPopup`, `createUserWithEmailAndPassword`, `signOut`).
- Provides `AuthContext` with current Firebase `user`, `profile` from `/users/{uid}`, and authentication state.
- Identifies whether a session is authenticated or prototype-only via `isPrototypeSession`.

### Layer 2: Canonical TumaTask Domain Model (`src/types/task.ts`)
- Serves as the single source of truth for an errand in the TUMA ecosystem.
- Enforces strong TypeScript typing, location modeling (landmark-based for Malawian urban hubs), and transparent MWK fare calculations.
- Defines operational status progressions (`request_received` → `runner_assigned` → `heading_to_pickup` → `in_progress` → `ready_for_handover` → `completed`).
- Delineates between creation inputs (`TaskCreationInput`), immutable fields (`IMMUTABLE_TASK_FIELDS`), and lifecycle updates (`TaskUpdateInput`).

### Layer 3: Legacy Adapters (`src/services/taskAdapters.ts`)
- Preserves backwards compatibility with legacy UI modals without compromising the canonical model:
  - `toCustomerTrackingTask()`: Formats canonical task for tracking views.
  - `toRunnerDashboardTask()`: Formats canonical task for runner errand boards.
  - `toOpsActiveTask()`: Formats canonical task for operations monitoring.
  - `toOpsCustomerRequest()`: Formats canonical task for dispatch queues.

### Layer 4: Firestore Task Repository (`src/services/taskFirestore.service.ts`)
- Encapsulates all Firestore queries, document references, and transactions for `/tasks/{taskId}`.
- Sanitizes incoming payloads to prevent Firestore `undefined` errors.
- Serializes `serverTimestamp()` on writes, deserializes Firestore `Timestamp` instances to ISO 8601 strings on reads.
- Restricts updates to permitted lifecycle fields, rejecting attempts to mutate creation-only fields.
- Isolates physical handover PIN secrets to `/tasks/{taskId}/secrets/handover`, computing a one-way SHA-256 hash for public verification.

---

## 4. Query Specifications & Firestore Indexes

| Query Type | Collection | Filter Constraints | Sort Order | Index Requirement |
| :--- | :--- | :--- | :--- | :--- |
| **Customer Tasks** | `tasks` | `customerId == <uid>` | `createdAt DESC` | Single-field index (automatic) |
| **Filtered Customer Tasks**| `tasks` | `customerId == <uid>`, `status in [...]` | `createdAt DESC` | Composite index (`customerId ASC, status ASC, createdAt DESC`) |
| **Runner Tasks** | `tasks` | `assignedRunnerId == <uid>` | `createdAt DESC` | Single-field index (automatic) |
| **Filtered Runner Tasks** | `tasks` | `assignedRunnerId == <uid>`, `status in [...]` | `createdAt DESC` | Composite index (`assignedRunnerId ASC, status ASC, createdAt DESC`) |
| **Available Errand Pool** | `tasks` | `cityHub == <city>`, `status == 'request_received'` | `createdAt DESC` | Composite index (`cityHub ASC, status ASC, createdAt DESC`) |

---

## 5. Security & Isolation Architecture

1. **No Plaintext PIN Exposure:**
   - The canonical `TumaTask` document at `/tasks/{taskId}` NEVER contains the plaintext 4-digit verification PIN.
   - The PIN is stored in `/tasks/{taskId}/secrets/handover`, protected by Firestore rules permitting access only to the customer who created the task and operations admins.
   - Runners only receive confirmation through hash verification or server-side functions.

2. **Immutable Field Guarding:**
   - Creation fields (`customerId`, `referenceCode`, `category`, `pickup`, `destination`, `fareBreakdown`, `createdAt`) are protected in the repository layer and will be reinforced by Firestore Security Rules.

3. **Controlled Handover Lockout Override (Phase 7C-3):**
   - Resolves deadlocks when 3+ failed PIN attempts lock runner keypad (`handoverStatus == 'needs_ops_review'`).
   - Tightly scoped to `override_complete` (with required customer/recipient verification) or `reset_attempts` (restoring keypad attempts to 0 while keeping status `ready_for_handover`).
   - Plaintext PIN is never touched or exposed.
   - Enforced by atomic Firestore transaction and append-only `handoverOverrideAudit` verification in security rules.

4. **Controlled Clarification Mediation & Production Customer Response (Phase 7C-4):**
   - Ensures in-flight courier questions are resolved through Firestore transactions without altering the canonical task status (`TaskOperationalStatus`).
   - Production customer responses are persisted directly to Firestore via `respondClarification()`, gated by `isCustomerClarificationResponse()` rules (affecting only `clarification`, `clarificationStatus`, and `updatedAt`).
   - Operations command center provides phone/WhatsApp mediation via `resolveClarificationAsOps()` and `dismissClarificationAsOps()`, appending immutable audit records to `clarificationAudit`.
   - Strict production/demo segregation: authenticated production tasks use Firestore transactions with zero silent fallback to local storage.
