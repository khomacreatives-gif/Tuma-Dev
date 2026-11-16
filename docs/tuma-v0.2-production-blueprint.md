# TUMA V0.2: Production Data, Security, and Pilot Blueprint
> **Planning document — not production implementation.**  
> **Prepared for:** KHOMA Creatives  
> **Project:** TUMA — On-Demand Errand & Delivery Platform (Malawi)  
> **Target Pilot Region:** Lilongwe Urban Corridor (Lilongwe Town / City Centre; Expansion: Areas 47, 15, 43, 17, 9)  
> **Document Revision:** V0.2 Blueprint (Step 13B Lilongwe Pilot Scope Configuration)

---

## Executive Overview

TUMA is an on-demand errand and local logistics platform tailored for Malawi's urban realities—navigating informal landmarks, variable traffic conditions, mobile money ecosystems, and low-connectivity operating environments. 

This document serves as a comprehensive **architectural and operational roadmap** bridging the current front-end interactive prototype (V0.1) to an enterprise-grade, secure, and commercially viable production pilot (V0.2). **No production code, databases, or API integrations are introduced at this phase.** Instead, this blueprint outlines the required data models, state machines, safety standards, security boundaries, and founder-level launch prerequisites required before taking the product into public pilot operations.

---

## 1. Current Prototype Inventory (V0.1 Baseline)

The current TUMA application is a fully client-side, interactive prototype built to stress-test customer flows, runner ergonomics, operational oversight, and safety mechanisms.

### 1.1 Existing Feature Inventory

| Subsystem | Prototype Features (V0.1) |
| :--- | :--- |
| **Customer Booking & Estimate** | 6 errand categories (Shopping/Groceries, Document Pickup, Market Errand, Food Pickup, Queue Standing, Custom Request), interactive pricing estimator with base fare, distance tiers, estimated item budget input, and transparent fee breakdown in MWK. |
| **Tracking & Status** | Milestone-based task progress view displaying assigned runner name, verification badge, current stage timeline, estimated arrival, landmark instructions, and status updates. *(Note: The initial pilot will not provide live GPS tracking unless separately approved and implemented.)* |
| **Runner Portal & Quick Actions** | Runner task dashboard with stage progression toggles (*Heading to Pickup*, *Task in Progress*, *Ready for Handover*, *Complete*), route cues, contact protection, and quick actions. |
| **Handover Protocol** | Customer 4-digit recipient confirmation PIN, 3-attempt safety lockout with 15-minute cooldown, physical handover checklist (item match, condition verified, payment balance cleared), and Operations override path. |
| **Item Spend & Reconciliation** | Optional item budget tracking, actual spend recording, structured item-spend records and optional receipt-reference notes, variance calculation (over-spend / under-spend), and discrepancy warning triggers. |
| **Safe Task Clarifications** | Pre-categorized queries (Location/Landmark, Item Unavailable, Price/Quantity, Access/Gate, Timing, Other Detail), customer response card, Operations review desk, and privacy guards banning phone numbers or financial details. |
| **Offline Handling & Drafts** | Simulated connection toggle, browser local-storage draft persistence (`tumaDraftStorage`), explicit unsent status labels (*"Saved on this device — not sent"*), and intentional manual submit triggers. |
| **Operations (Admin) Desk** | Active tasks monitor, manual runner reassignment, budget reconciliation audit, clarification resolution queue, support escalation dispatch, and pilot metrics dashboard. |

### 1.2 Prototype vs. Production Classification

| Feature Component | Current Front-End Prototype State | Backend & Infrastructure Required for Public Pilot |
| :--- | :--- | :--- |
| **Authentication & Accounts** | Mock state; role switches via UI modals with pre-seeded personas. | Secure Auth Provider (session tokens, salted passwords, MFA for Operations, phone OTP verification). |
| **Pricing Engine** | Client-side calculations in TypeScript functions (`pricingService.ts`). | Authoritative server-side calculation engine; pricing transparency, pricing approval process, pricing-change policy, and clear estimated-fee communication. Prototype estimates and future pilot quotes are not guaranteed in all circumstances. |
| **Handover PIN Verification** | PIN checked in client state; attempt counter stored in memory/localStorage. | Server-side PIN generation, hashed storage (bcrypt/Argon2), server-enforced attempt limits, and tamper-proof rate-limiting. |
| **Data Persistence** | In-memory singleton (`demoTrackingTasks.ts`) and localStorage. | Persistent transactional database with ACID guarantees, multi-region backup, audit logs, and row-level security. |
| **Task State Transitions** | Direct React state updates across shared browser window contexts. | Server-enforced state machine rejecting invalid role transitions; idempotency keys on all mutation endpoints. |
| **Offline Draft Synchronization** | Stored in `localStorage`; requires manual click when reconnecting. | Client SQLite/WatermelonDB storage; strict manual queue review before network transmission; conflict resolution. |
| **Notifications & Messaging** | In-app event bus (`UpdatesRegistry`) updating banner alerts. | Push notification gateway (FCM/APNS), SMS gateway for low-data runners, and structured operational webhooks. |
| **Privacy & PII Protection** | Client UI masks phone numbers and warns against sharing contact info. | Relational database masking; ephemeral proxy numbers or relay services; field-level encryption for sensitive PII. |

---

## 2. Core Production Data Model

To ensure reliability, strict access segregation, and data integrity, all entities in the production database are classified by data sensitivity:
- **Public/Safe:** Visible across relevant customer, runner, and operational interfaces without security risk.
- **Operational:** Restricted to authenticated internal users and active participants in an errand; critical for dispatch, auditing, and routing.
- **Sensitive:** Strictly guarded; restricted by encryption, role-based access control (RBAC), and never exposed in customer or runner payloads.

### 2.1 Customer Account
Represents an individual purchasing errand services on TUMA.
- `customer_id` (Public/Safe): Unique platform identifier (e.g., `CUST-9821`).
- `full_name` (Operational): Customer display name for communication and greetings.
- `phone_number` (Sensitive): Primary contact number for account verification and emergency contact; masked from runner views.
- `email_address` (Sensitive): Optional for receipts and account recovery.
- `account_status` (Operational): Active, Suspended, Flagged for Abuse, Closed.
- `created_at` / `last_active_at` (Operational): Timestamps for auditing.

### 2.2 Runner Account
Represents a vetted independent courier carrying out errands on foot, bicycle, or motorcycle.
- `runner_id` (Public/Safe): Public courier identifier (e.g., `RUN-042`).
- `first_name` / `public_handle` (Public/Safe): First name and initial displayed to customers.
- `phone_number` (Sensitive): Personal telephone number used by Operations only; concealed from customers.
- `verification_tier` (Public/Safe): e.g., "Level 2: ID Verified & Vetted", building trust with customers.
- `national_id_number` (Sensitive): National Registration Bureau (NRB) identity number; encrypted at rest.
- `emergency_contact` (Sensitive): Next of kin name and verified telephone number.
- `active_vehicle_type` (Operational): Foot, Bicycle, Motorbike, Public Minibus transit.
- `runner_status` (Operational): Offline, Available, Assigned, On Errand, Suspended.
- `reliability_score` (Operational): Internal rating based on completed handovers, on-time rate, and escalations.

### 2.3 Operations User
Represents TUMA internal personnel responsible for dispatch, milestone tracking, customer support, and dispute resolution.
- `ops_user_id` (Operational): Internal employee identifier (e.g., `OPS-012`).
- `email` (Operational): Corporate email address used for Single Sign-On (SSO).
- `role_level` (Sensitive): Tier 1 Support, Dispatch Controller, Finance Auditor, Super Admin.
- `is_active` (Operational): Boolean indicating account authorization.
- `mfa_enforced` (Sensitive): Boolean flag verifying multi-factor authentication compliance.

### 2.4 Task
The central transactional record capturing an errand from draft creation through completion.
- `task_id` (Public/Safe): Human-readable reference code (e.g., `TM-8492`).
- `category` (Public/Safe): Errand category (Shopping, Courier, Queue, Market, etc.).
- `customer_id` (Operational): Foreign key referencing Customer Account.
- `assigned_runner_id` (Operational): Foreign key referencing assigned Runner Account (nullable initially).
- `current_state` (Public/Safe): Authoritative state machine status (see Section 4).
- `pricing_rule_version_id` (Operational): Immutable reference to the pricing table applied at booking.
- `base_fee_mwk` (Public/Safe): Quoted runner/service base fee.
- `distance_fee_mwk` (Public/Safe): Quoted distance fee.
- `urgency_fee_mwk` (Public/Safe): Quoted urgency surcharge.
- `total_customer_fee_mwk` (Public/Safe): Final agreed service total estimate.
- `item_budget_authorized_mwk` (Operational): Pre-approved ceiling for item purchases (if applicable).
- `cancellation_reason` (Operational): Structured reason code if cancelled.
- `created_at` / `assigned_at` / `completed_at` (Operational): Lifecycle milestones.

### 2.5 Task Status History
An append-only audit trail logging every state transition, actor, and trigger.
- `history_id` (Operational): Sequential unique record ID.
- `task_id` (Operational): Foreign key referencing Task.
- `from_state` (Operational): Prior state.
- `to_state` (Operational): New state.
- `changed_by_user_id` (Operational): The authenticated actor (Customer, Runner, or Ops User).
- `actor_role` (Operational): Customer, Runner, Operations, or Automated System.
- `notes` (Operational): Contextual log (e.g., "Runner marked arrival at Chichiri Shoprite").
- `recorded_at` (Operational): Microsecond server timestamp.

### 2.6 Landmark & Location Details
Preserves geographic context designed for Malawian urban navigation, where street numbers are rarely utilized.
- `location_id` (Operational): Unique location reference.
- `task_id` (Operational): Foreign key referencing Task.
- `location_type` (Public/Safe): Origin (Pickup) or Destination (Dropoff).
- `primary_landmark` (Public/Safe): High-recognition focal point (e.g., "Behind TotalEnergies Kameza", "Near Limbe Market Clocktower").
- `informal_directions` (Public/Safe): Granular guide text (e.g., "Blue gate opposite the maize mill, ring the bell twice").
- `neighbourhood_zone` (Public/Safe): Municipal zone/township (e.g., Kanjedza, Area 47, Namiwawa).
- `gps_coordinates` (Operational): Latitude and longitude coordinates (used when mobile device location is available, without live GPS tracking).

### 2.7 Pricing Rule Version
A version-controlled repository of tariffs ensuring billing consistency and auditability.
- `rule_version_id` (Operational): Immutable rule key (e.g., `PRICE-2026-Q1-BLZ`).
- `effective_start_date` / `effective_end_date` (Operational): Active date range.
- `pilot_city` (Public/Safe): Targeted city boundary (e.g., Blantyre).
- `base_fare_mwk` (Public/Safe): Base errand starting tariff.
- `per_kilometer_mwk` (Public/Safe): Variable distance rate.
- `heavy_load_surcharge_mwk` (Public/Safe): Surcharge for bulky cargo (>10kg).
- `express_urgency_surcharge_mwk` (Public/Safe): Surcharge for high-priority dispatch.
- `runner_payout_percentage` (Sensitive): Proportion of the platform service fee remitted to the courier.
- `approved_by_ops_id` (Sensitive): Internal manager who signed off on the tariff.

### 2.8 Item Budget and Item-Spend Record
Tracks purchases made by couriers on behalf of customers (e.g., grocery shopping or hardware purchases).
- `spend_record_id` (Operational): Unique record key.
- `task_id` (Operational): Foreign key referencing Task.
- `authorized_budget_mwk` (Operational): Customer's authorized purchase ceiling.
- `actual_spent_mwk` (Operational): Total funds paid at merchant as logged by runner.
- `variance_mwk` (Operational): Computed variance (`actual_spent_mwk` - `authorized_budget_mwk`).
- `reconciliation_status` (Operational): `matched`, `under_spent`, `over_spent_unapproved`, `over_spent_approved`, `rejected`.
- `receipt_reference_note` (Operational): Optional reference note regarding receipt or merchant confirmation. *(Note: For the initial pilot, TUMA will use structured item-spend records and optional receipt-reference notes only. Receipt-image capture may be assessed after the pilot, subject to privacy, storage, and low-data testing.)*
- `merchant_name` (Public/Safe): Store or market vendor name.
- `verified_by_ops_id` (Operational): Staff member verifying spend record during audit.

### 2.9 Handover Confirmation
Guarantees physical custody transfer with proof of receipt.
- `handover_id` (Operational): Unique record identifier.
- `task_id` (Operational): Foreign key referencing Task.
- `pin_hash` (Sensitive): Salted cryptographic hash of the 4-digit recipient verification PIN. **Never stored in plain text. Never exposed in API payloads.**
- `pin_attempts` (Operational): Real-time counter tracking invalid attempts (hard limit: 3).
- `lockout_until` (Operational): UTC timestamp if lockout is active.
- `handover_method` (Operational): Standard PIN, Customer In-App Confirmation, or Ops Manual Override.
- `checklist_item_match` (Operational): Boolean confirming correct item handed over.
- `checklist_condition_verified` (Operational): Boolean confirming undamaged package.
- `checklist_payment_cleared` (Operational): Boolean confirming reimbursement and service payment settled.
- `confirmed_at` (Operational): Server timestamp of validated handover.

### 2.10 Support Ticket
Handles customer escalations, runner safety incidents, and operational blockages.
- `ticket_id` (Public/Safe): Support code visible to customer/runner (e.g., `SUP-3012`).
- `task_id` (Operational): Optional reference to errand.
- `reporter_user_id` (Operational): User who opened the ticket.
- `issue_category` (Operational): `handover_dispute`, `runner_safety`, `merchant_pricing`, `lost_item`, `app_bug`.
- `priority` (Operational): `low`, `normal`, `high`, `urgent`.
- `ticket_status` (Operational): `open`, `in_investigation`, `resolved`, `escalated_to_founder`.
- `internal_investigation_notes` (Sensitive): Confidential Operations analysis and resolution logs.

### 2.11 Clarification Request & Response
Facilitates structured, privacy-safe queries between runners and customers.
- `clarification_id` (Operational): Unique query key.
- `task_id` (Operational): Foreign key referencing Task.
- `category` (Public/Safe): `landmark_help`, `item_unavailable`, `price_variance`, `access_issue`, `timing`, `other_detail`.
- `runner_question_text` (Public/Safe): Predefined text or sanitized runner note.
- `customer_response_text` (Public/Safe): Customer guidance answering the query.
- `status` (Operational): `draft_local`, `awaiting_customer_response`, `customer_responded`, `resolved_by_ops`.
- `created_at` / `responded_at` / `resolved_at` (Operational): Timestamps.

### 2.12 Pilot Configuration
System feature flags and geographical bounding rules for pilot controls.
- `pilot_id` (Operational): Unique pilot campaign identifier.
- `city_name` (Public/Safe): Operating city (e.g., Blantyre).
- `allowed_zones` (Operational): List of serviceable suburbs (e.g., Chichiri, Limbe, Blantyre CBD, Sunnyside, Ndirande).
- `service_hours_start` / `service_hours_end` (Public/Safe): Daily operational hours (e.g., 07:30 to 18:30 CAT).
- `max_active_tasks_per_runner` (Operational): Concurrency cap (recommended default: 1).
- `offline_draft_expiry_hours` (Operational): Expiration TTL for local device drafts (e.g., 24 hours).

### 2.13 Payment Intent & Status (Future Schema Specification)
For future phase integration with mobile money aggregator gateways (e.g., Airtel Money, TNM Mpamba).
- `payment_intent_id` (Operational): Unique internal transaction reference.
- `task_id` (Operational): Foreign key referencing Task.
- `provider` (Operational): `airtel_money`, `tnm_mpamba`, `cash_on_delivery`, `card`.
- `provider_transaction_ref` (Sensitive): External provider transaction ID / USSD reference.
- `amount_mwk` (Public/Safe): Total amount payable.
- `fee_breakdown` (Operational): JSON structure detailing runner cut, platform take, and payment processing fee.
- `payment_status` (Operational): `requires_payment_method`, `processing`, `succeeded`, `failed`, `refunded`.
- `settlement_batch_id` (Sensitive): Internal reconciliation batch for runner disbursements.

### 2.14 Notification Preference (Future Schema Specification)
Captures recipient channels to prevent SMS spam and maintain low data overhead.
- `preference_id` (Operational): Unique preference key.
- `user_id` (Operational): Foreign key referencing User.
- `channel_sms` (Operational): Boolean for transactional SMS notifications.
- `channel_push` (Operational): Boolean for native app push.
- `channel_whatsapp` (Operational): Boolean for opt-in TUMA WhatsApp business notifications.
- `notify_on_stage_change` (Operational): User opt-in for stage progression pings.

---

## 3. Security and Privacy Requirements

To protect customers, runners, and company liability, production TUMA systems must adhere to strict zero-trust security principles.

### 3.1 Authentication & Role-Based Access Control (RBAC)
- **Dedicated Auth Provider:** Passwords and credentials must **never** be stored directly in application databases. Production must utilize a proven authentication provider (e.g., Firebase Auth, Supabase Auth, or Auth0) supporting encrypted password hashing (bcrypt, scrypt, or Argon2) and secure session token issuance (JWT with short TTLs).
- **Strict Role Boundaries:**
  - `Customer Role`: Read/write access strictly restricted to tasks authored by their authenticated `customer_id`.
  - `Runner Role`: Read access restricted to tasks explicitly assigned to their `runner_id`. Access to customer delivery addresses and landmarks is revoked upon task completion.
  - `Operations Role`: Granular permissions partitioned by role: Dispatchers can reassign tasks and view operational notes; only Finance Admins can view bank accounts or adjust pricing rules.
  - `Super Admin`: Required for system-wide configuration, access provisioning, and audit log exports.

### 3.2 Contact Detail & PII Privacy
- **Concealed Contact Info:** Direct customer phone numbers must **never** be transmitted to the runner’s client application. Similarly, the runner's personal phone number must not be exposed to the customer.
- **Relay / Masked Comms:** If live voice communication is required, it must be mediated via an automated voice proxy or through the TUMA Operations Support Desk.
- **Input Sanitization:** Clarification notes, informal delivery directions, and review forms must automatically run through client and server-side privacy filters that detect and flag phone numbers, email addresses, and national identity numbers.

### 3.3 Handover PIN Security
- **Server-Side Generation & Hashing:** The 4-digit recipient verification PIN is generated on the server using a cryptographically secure pseudo-random number generator (CSPRNG).
- **Zero Plaintext Storage:** The PIN is stored in the database exclusively as a salted hash.
- **Zero Visibility to Operations:** Customer service and operations agents must **never** be able to view the customer’s PIN on their consoles. This prevents social engineering and courier collusion.
- **Strict Lockout Enforcement:** The server enforces a maximum of 3 incorrect attempts. Upon the 3rd failed attempt, the task immediately transitions to `handover_lockout`, locks for a minimum of 15 minutes, and alerts the Operations Desk.

### 3.4 Authoritative Server-Side Pricing & Fee Management
- **Zero Client Trust:** Pricing values calculated on mobile clients or web front-ends are treated as estimates only.
- **Server Calculation & Policies:** When a customer submits a request, the backend evaluates the official `Pricing Rule Version`, computes distance matrix legs, applies surcharges, and returns an authoritative quote.
- **Core Pricing Commitments:** Production operations must maintain strict **pricing transparency**, a formalized **pricing approval process**, a documented **pricing-change policy**, and **clear estimated-fee communication**. Neither prototype estimates nor future pilot quotes are guaranteed in all circumstances (e.g., if item prices change at the merchant or route details shift).
- **Tamper Prevention:** Any attempt to manipulate tariff parameters in network payloads results in immediate request rejection.

### 3.5 Payment Integrity
- **Provider-Controlled Verification:** Payment confirmations must rely entirely on verified server-to-server webhooks with cryptographic signature verification (HMAC SHA-256).
- **No Client Payment Claims:** A runner or customer clicking "Payment Made" does not mark the task paid; it changes the status to `payment_verification_pending` until the payment provider webhook or physical cash reconciliation is cryptographically or manually audited.

### 3.6 Comprehensive Operational Audit Logging
- Every sensitive action—including manual runner reassignment, price adjustments, handover overrides, ticket resolutions, and user status suspensions—must generate an immutable log entry storing the actor ID, IP address, user agent, timestamp, before-and-after state, and justification note.

### 3.7 Environment Segregation
- Strict physical and logical segregation must be maintained across three tiers:
  - **Development (Dev):** Synthetic mock data; for feature development.
  - **Staging / Testing (Test):** Production-mirroring architecture; used for automated test suites, QA stress testing, and low-data latency simulation.
  - **Pilot / Production (Prod):** Locked infrastructure with encrypted secrets, restricted VPN/bastion access, automated backup snapshots, and real pilot participant data.

---

## 4. Task State Model & Lifecycle

A clear, unidirectional finite state machine (FSM) prevents race conditions, conflicting expectations, and logistical misunderstandings.

```
       [ Draft ] (Customer local device)
           │
           ▼ (Customer Submits)
     [ Submitted ]
           │
           ▼ (Ops or Auto-Dispatch confirms)
   [ Awaiting Runner ]
           │
           ▼ (Runner Accepts / Assigned)
       [ Assigned ]
           │
           ▼ (Runner begins transit)
 [ Pickup in Progress ]
           │
           ▼ (Runner arrives at pickup/merchant)
  [ Task in Progress ] ◄────────────────────────────────────────┐
           │                                                    │
           ├──► [ Clarification Requested ] (Runner queries)    │
           │           │                                        │
           │           ▼ (Customer responds or Ops assists)     │
           │    [ Clarification Answered ] ─────────────────────┘
           │
           ├──► [ Budget Discrepancy ] (Actual spend > budget)
           │           │
           │           ▼ (Customer approves or Ops reconciles)
           │    [ Discrepancy Resolved ] ───────────────────────┘
           │
           ▼ (Runner arrives at dropoff location)
  [ Ready for Handover ] ◄─────────────────────────────────────┐
           │                                                   │
           ├──► [ Handover Lockout ] (3 invalid PIN attempts)  │
           │           │                                       │
           │           ▼ (15-min cooldown or Ops Override)     │
           │    [ Lockout Cleared ] ───────────────────────────┘
           │
           ▼ (4-Digit PIN verified & checklist confirmed)
      [ Completed ]
```

### 4.1 State Definitions & Transition Authorizations

| State | Definition & Operational Context | Authorized Roles | Next Allowed States |
| :--- | :--- | :--- | :--- |
| **Draft** | Errand being configured locally on customer device. Not visible to backend or runners. | Customer | `Submitted`, `Cancelled` |
| **Submitted** | Request received and validated by backend. Pricing locked; awaiting dispatch check. | Customer, System | `Awaiting Runner`, `Cancelled`, `Needs Operations Review` |
| **Awaiting Runner** | Broadcast to available vetted runners within geographic zone or held in dispatch queue. | Operations, System | `Assigned`, `Cancelled`, `Needs Operations Review` |
| **Assigned** | A vetted runner has accepted or been dispatched to the task. Runner details visible to customer. | Runner, Operations | `Pickup in Progress`, `Assigned` (Reassigned), `Cancelled` |
| **Pickup in Progress** | Runner is traveling toward the merchant, office, or pickup landmark. | Runner | `Task in Progress`, `Needs Operations Review` |
| **Task in Progress** | Runner is on-site purchasing items, queuing, or traveling toward the final destination. | Runner | `Clarification Requested`, `Budget Discrepancy`, `Ready for Handover`, `Needs Operations Review` |
| **Clarification Requested** | Runner requires critical guidance (landmark, item out of stock). Errand timer paused. | Runner | `Clarification Answered`, `Needs Operations Review` |
| **Budget Discrepancy** | Item purchase total exceeded pre-authorized budget; requires approval before purchase. | Runner, System | `Task in Progress`, `Needs Operations Review` |
| **Ready for Handover** | Runner has arrived at customer dropoff landmark; recipient must provide PIN. | Runner | `Completed`, `Handover Lockout`, `Needs Operations Review` |
| **Handover Lockout** | 3 incorrect PIN entries submitted. Verification frozen for 15 minutes to prevent brute forcing. | System | `Ready for Handover`, `Needs Operations Review` |
| **Completed** | Recipient PIN validated server-side, physical checklist cleared, funds accounted for. | System (Validated) | *Terminal State* |
| **Cancellation Requested** | Customer or Runner requests cancellation while errand is active. | Customer, Runner | `Cancelled`, `Needs Operations Review` |
| **Cancelled** | Errand terminated. Any cancellation fees or runner travel compensation logged. | Customer, Operations | *Terminal State* |
| **Needs Operations Review** | Exception triggered (dispute, safety incident, runner unreachable, repeated PIN failure). | Operations (Audit) | `Assigned`, `Task in Progress`, `Ready for Handover`, `Cancelled` |

---

## 5. Offline and Low-Data Policy

Malawi’s mobile networks (Airtel Malawi, TNM) experience frequent micro-outages, congestion, and varying signal quality in high-density markets and peripheral townships. The production platform must be architected for **graceful degradation** under low-bandwidth and offline conditions.

### 5.1 Local Storage and Isolation of Unsent Work
- **Explicit Unsent Status:** When connectivity is lost, any user action (booking an errand, creating a clarification request, answering a clarification, or logging an expense) must be stored in local device storage (IndexedDB / SQLite) with an unambiguous visual state:
  > **“Saved on this device — not sent.”**
- **Zero Auto-Dispatch on Reconnection:** When the device regains network access, the application must **NEVER** silently or automatically submit pending actions. Sudden auto-dispatching leads to duplicate orders, unwanted charges, and desynchronized operational queues.
- **Intentional User Submission:** The user must be presented with a clear banner: *"Connection restored. Review your saved draft and tap Send."* The user maintains explicit control over what leaves their device.

### 5.2 Lightweight Payloads & Zero Media Bloat
- **No Heavy Media in Core Workflows:** Core errand status updates, milestone progression, and dispatching must execute using lightweight JSON payloads without unnecessary media bloat.
- **Receipt Policy:** For the initial pilot, TUMA will use structured item-spend records and optional receipt-reference notes only. Receipt-image capture may be assessed after the pilot, subject to privacy, storage, and low-data testing.
- **Low-Data Performance Evaluation:** KHOMA Creatives will measure page load, task submission, draft recovery, and status-update performance on representative lower-cost Android devices and constrained mobile networks before pilot launch. Performance budgets will be set from those test results.
- **Text-First Communications:** Milestone updates, landmark cues, and task details must default to clean, high-contrast typography and vector icons, avoiding heavy third-party tracking scripts, large web fonts, or embedded video.

### 5.3 Deterministic Offline Handover Fallback
- In the event of total cellular blackout at the delivery location:
  - The customer's 4-digit PIN is accessible on their screen offline (cached securely upon task assignment).
  - The runner's device securely logs the entered PIN, timestamp, and signature offline with a cryptographic hash.
  - Verification is cryptographically reconciled when the runner reaches cellular coverage, backed by Operations verification if a dispute arises.

---

## 6. Future Integration Boundaries

Production integrations must be modularized behind clean abstraction interfaces. Direct provider couplings are strictly prohibited at this stage to prevent vendor lock-in.

```
       ┌─────────────────────────────────────────────────────────┐
       │                   TUMA Core Backend                     │
       └────┬─────────────────┬───────────────────┬───────────┬──┘
            │                 │                   │           │
            ▼                 ▼                   ▼           ▼
      ┌───────────┐    ┌─────────────┐     ┌─────────────┐ ┌──────────────┐
      │  Routing  │    │   Payment   │     │Notification │ │  TUMA Ops    │
      │  Gateway  │    │ Aggregator  │     │   Gateway   │ │ WhatsApp API │
      │ Interface │    │  Interface  │     │  Interface  │ │  Interface   │
      └─────┬─────┘    └──────┬──────┘     └──────┬──────┘ └──────┬───────┘
            │                 │                   │               │
     (Google Maps /     (Airtel / TNM        (Twilio /        (Meta Cloud
      OpenStreetMap)       Mobile Money)     AfricasTalking)    API - Ops)
```

### 6.1 Maps, Landmarks, and Route-Distance Service
- **Role:** Calculate transit distances, estimated walking/riding durations, and resolve major landmarks into geographic zones.
- **Boundary Design:** The core app will call an internal `RoutingGateway` interface. The underlying engine can switch between Google Maps Platform, OpenStreetMap/OSRM, or a custom pre-calibrated Malawi Landmark Graph without changing task dispatch logic. *(Note: The initial pilot will not provide live GPS tracking unless separately approved and implemented.)*
- **Malawi Specifics:** Because many urban addresses lack standard street names, the system must prioritize landmark pairings (e.g., "From: Chichiri Shopping Mall; To: Namiwawa Primary School") supplemented by text directions, rather than relying exclusively on reverse-geocoded road vectors.

### 6.2 Mobile Money & Payment Aggregator Service
- **Role:** Facilitate seamless customer fee payments, escrow holding, runner disbursement payouts, and merchant expense floats.
- **Boundary Design:** All transactions interface through an internal `PaymentAggregator` interface. This abstracts the underlying telecom integrations (Airtel Money OpenAPI, TNM Mpamba Developer API, or an established African payment aggregator such as Paychangu, Flutterwave, or DPO Group).
- **Security Rule:** All callback handlers must be strictly idempotent and verify cryptographic signatures. Cash-on-delivery (COD) workflows remain available as a managed alternative.

### 6.3 Notification Gateway Service
- **Role:** Deliver mission-critical alerts to customers and runners across multiple channels based on network availability.
- **Boundary Design:** An internal `NotificationService` chooses the most reliable delivery mechanism:
  - *Tier 1:* In-app WebSocket/SSE when app is active.
  - *Tier 2:* Push notifications (FCM) when app is backgrounded.
  - *Tier 3:* Transactional SMS (via providers such as Africa's Talking or Twilio) for runners operating in low-bandwidth or offline zones.

### 6.4 Optional TUMA-Owned WhatsApp Business Channel
- **Role:** Centralized, official customer support and runner escalations handled exclusively by the TUMA Operations Desk via the official Meta WhatsApp Business Cloud API.
- **Strict Pilot Boundary:** **Customer-runner direct WhatsApp chat is strictly banned during the pilot.**
  - *Rationale:* Direct external chat breaks the audit trail, exposes private phone numbers, encourages platform bypass (off-platform cash agreements), and removes safety protections. All customer-runner communications must take place within TUMA's structured in-app clarification cards.

---

## 7. Pilot Launch Checklist

A structured, 10-point checklist ensuring all operational, logistical, and legal guardrails are locked before launching the live pilot:

- [x] **1. Pilot City & Phased Corridor Selection (Approved)**
  - **Selected Pilot City:** **Lilongwe** (Approved initial pilot city).
  - **Initial Active Hub/Zone:** **Lilongwe Town / City Centre** (initial active demo pilot area).
  - **Planned Expansion Areas:** **Areas 47, 15, 43, 17, and 9** (sequenced for controlled expansion as dispatch density stabilizes).
- [ ] **2. Runner Recruitment & Manual Vetting**
  - Recruit an initial cohort of 10–15 trusted runners. Conduct in-person onboarding: verify National ID (NRB card), obtain two character references with physical residences, check smartphone compatibility, and issue branded high-visibility gear.
- [x] **3. Operations Hours & Support Ownership (Approved)**
  - **Operating Hours:** Fixed daylight schedule **07:00 to 17:00 CAT (Monday through Saturday)**. Ensures maximum daylight runner safety, aligns with commercial retail opening hours, and guarantees an active Operations controller monitoring the dispatch desk and answering escalation calls throughout all active hours. Evening hours (17:00–20:00) remain strictly inactive for initial pilot safety.
- [x] **4. Initial Service Scope Definition (Approved)**
  - **Approved Initial Categories (3 only):**
    1. *Pickups & Deliveries* (point-to-point courier and packages).
    2. *Shopping & Groceries* (standard retail item procurement with structured item-spend records and receipt references).
    3. *Documents & Office Errands* (business, ministry, embassy, and legal paperwork transit).
  - **Explicitly Deferred Post-Pilot:** Pharmacy (prescription compliance risks), Queue Standing (indeterminate duration and unpredictable wait fees), Personal Errands, and Custom Tasks are deferred until after the pilot.
- [ ] **5. Pricing Validation & Clear Fee Communication**
  - Benchmark base fares (e.g., MWK 2,500 base + MWK 500/km) against local minibus, bicycle-taxi (*kabaza*), and taxi tariffs to ensure customer attractiveness while guaranteeing fair runner earnings. Provide an hourly minimum wage guarantee for pilot runners on shift, coupled with clear estimated-fee communication.
- [ ] **6. Closed Customer & Runner Test Cohort**
  - Seed the pilot with a closed group of 30–50 curated customers (local SME owners, busy professionals, and partner offices) to generate controlled, high-feedback errand volume.
- [ ] **7. Privacy, Terms of Service & Disclaimers Review**
  - Formalize simple, unambiguous terms of service. Explicitly prohibit restricted errand items (cash transport, alcohol/tobacco to minors, illegal substances, high-value non-receipted jewelry). Mandate structured spend records and optional receipt-reference notes for all shopping reimbursements.
- [ ] **8. Pilot Payment Process Decision**
  - Establish whether pilot transactions use manual Airtel Money / TNM Mpamba merchant tills managed by Operations, or managed cash-on-delivery with runner floats. Ensure runner float caps are enforced (e.g., max float MWK 25,000).
- [ ] **9. Incident & Cancellation Procedure**
  - Document a step-by-step incident handbook for: runner accidents, lost/damaged packages, merchant disputes, customer non-availability at dropoff, and 3-attempt PIN lockout resolutions.
- [ ] **10. Pilot Success Metrics Framework**
  - Lock measurable Key Performance Indicators (KPIs) to evaluate pilot performance before expanding to subsequent phases.

---

## 8. Open Founder Decisions

The following key operational and strategic decisions summarize KHOMA Creatives leadership choices and prerequisites prior to commencing live pilot operations:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                             KHOMA CREATIVES — DECISION MATRIX                                    │
├──────┬─────────────────────────────┬──────────────────────────────────────────────┬──────────────┤
│ Priority│ Decision Area            │ Approved Pilot Choice / Recommendation       │ Status       │
├──────┼─────────────────────────────┼──────────────────────────────────────────────┼──────────────┤
│ 1    │ First Pilot City & Hub      │ Lilongwe (Town / City Centre first)          │ APPROVED     │
│ 2    │ Daily Operating Hours       │ 07:00 – 17:00 (Daylight Safety Hours)        │ APPROVED     │
│ 3    │ Initial Errand Scope        │ 3 Services (Pickups, Shopping, Documents)    │ APPROVED     │
│ 4    │ Deferred Services Policy    │ Pharmacy, Queues, Personal, Custom Deferred  │ APPROVED     │
│ 5    │ Controlled Expansion Plan   │ Areas 47, 15, 43, 17, 9 Phased Sequence      │ APPROVED     │
│ 6    │ Runner Verification Process │ In-person NRB ID + Guarantor Verification    │ Pending      │
│ 7    │ Pilot Payment Mechanism     │ Direct Mobile Money Till (Interim)           │ Pending      │
│ 8    │ Customer Support Channel    │ TUMA Ops WhatsApp Line                       │ Pending      │
│ 9    │ Pricing Approval Ownership  │ Operations Lead / Founder Sign-off           │ Pending      │
│ 10   │ Success Criteria for Scale  │ 100 errands, >92% fulfillment, 0 safety loss │ Pending      │
└──────┴─────────────────────────────┴──────────────────────────────────────────────┴──────────────┘
```

### 1. Approved First Pilot City & Phased Coverage Areas
- **Decision:** **Lilongwe** is the approved launch city.
- **Phased Rollout Sequence:**
  - **Phase 1 (Initial Active Zone):** **Lilongwe Town / City Centre**. This compact commercial and administrative core ensures dense errand pairing, short transit times, and immediate proximity to key offices, markets, and retail centers.
  - **Phase 2 (Planned Expansion Areas):** **Area 47, Area 15, Area 43, Area 17, and Area 9**. These prominent residential and institutional corridors remain inactive in the default pilot state, to be enabled intentionally by Operations via the Pilot Launch Settings once courier density and turnaround metrics reach stability.
- **Prototype Representation:** In the front-end prototype, selecting any planned expansion area prompts a clear status notice: *“This area is planned for TUMA’s Lilongwe pilot expansion but is not active in the current prototype setting.”*

### 2. Approved Service Hours (07:00–17:00)
- **Decision:** **07:00 to 17:00 CAT (Monday through Saturday)**.
- **Rationale:** Strict daylight-only operations prioritize courier personal safety, navigate urban corridors during optimal visibility, align with government office and retail opening times, and ensure full dispatcher coverage from the TUMA Operations Desk. Evening hours (17:00–20:00) are explicitly disabled for the initial pilot.

### 3. Approved Initial Service Categories & Deferred Scope
- **Decision:** Restrict the initial pilot strictly to **3 high-predictability categories**:
  1. **Pickups & Deliveries** (point-to-point courier, parcels, retail pickups).
  2. **Shopping & Groceries** (packaged foods, household items, supermarket purchases with structured item-spend records).
  3. **Documents & Office Errands** (business documents, corporate deliveries, administrative transit).
- **Explicitly Deferred Post-Pilot:**
  - *Pharmacy:* Deferred due to prescription verification, cold-chain medication handling, and legal liability.
  - *Queue Standing:* Deferred due to unpredictable waiting durations, variable institution queues, and difficult pricing estimation.
  - *Personal Errands & Custom Tasks:* Deferred to keep runner workflows standardized and minimize operational edge cases during initial validation.

### 4. Runner Verification & Security Process
- **Context:** Establishing customer trust requires high credibility and courier accountability.
- **Recommendation:** Require: (a) Physical inspection of original National Registration Bureau (NRB) Identity Card, (b) Copy of utility bill verifying permanent residence, (c) Two verified personal guarantors, and (d) Attendance at a 2-hour in-person TUMA Handover & Safety workshop.

### 5. Pilot Payment Model
- **Context:** Evaluating integrated automated mobile money APIs versus an interim manual payment model for the first 30 days.
- **Recommendation:** **Interim Operations Mobile Money Till**. Customers send payment to a registered TUMA Airtel Money / TNM Mpamba business till or pay cash on delivery. Operations confirms receipt on the dashboard before releasing runner payouts. This validates demand before investing in complex telecom API contracts.

### 6. Customer Support Channel
- **Context:** Determining how customers and runners contact TUMA when issues arise during an errand.
- **Recommendation:** One official, verified **TUMA Operations WhatsApp Business Line** managed exclusively by the internal dispatch team, backed by an active voice hotline for urgent runner emergencies.

### 7. Pricing Approval Owner & Policy
- **Context:** Preventing unauthorized discounting or tariff fluctuations, establishing pricing transparency, approval processes, and pricing-change policies.
- **Recommendation:** KHOMA Creatives Lead Founder holds sole authorization to sign off on new `Pricing Rule Versions`. Dispatchers may only authorize discretionary fee adjustments up to a hard cap of MWK 2,000 per incident to resolve active customer disputes.

### 8. Pilot Success Criteria
- **Context:** Defining unambiguous performance thresholds required to approve progression from pilot to broader public rollout.
- **Recommended Thresholds (30-Day Pilot):**
  - **Volume:** Minimum 100 successfully completed errands.
  - **Fulfillment Rate:** ≥ 92% of accepted errands completed without cancellation.
  - **Handover Reliability:** 100% adherence to 4-digit PIN verification (zero unverified dropoffs).
  - **Safety Record:** Zero safety incidents or unverified item loss.
  - **Customer Retention:** ≥ 35% repeat errand request rate within the trial cohort.

---

*End of Planning Blueprint — TUMA V0.2 Step 13A (Scope Corrected).*
