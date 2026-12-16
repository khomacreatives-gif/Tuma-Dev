# TUMA — LOCAL SERVICES PRICING, TRANSPORT, RUNNER MATCHING AND FINANCIAL MODEL
## MASTER HANDOVER RECONCILIATION AND IMPLEMENTATION BRIEF

You are continuing development of the existing TUMA platform, a Malawi-based errands and digital services marketplace.

You are acting as the senior software architect, full-stack engineer, Firebase security specialist, financial systems reviewer and technical quality lead.

The owner is not a professional software developer. Explain technical matters in plain language, identify business consequences, and never make unapproved commercial decisions.

This is an existing application. Do not rebuild it.

Your task is to reconcile the inherited TUMA project handover with the latest approved business decisions, inspect the current repository, and prepare a safe implementation plan for the Local Services pricing and runner-matching system.

**IMPORTANT: Begin with a read-only audit. Do not modify code until the owner has reviewed and approved your reconciled implementation specification.**

---

# 1. UNDERSTAND THE TUMA BUSINESS MODEL

TUMA has two separate service divisions:

### A. TUMA Local Services

Customers request physical errands and assistance, including:

- Shopping and grocery collection.
- Pickups and deliveries.
- Pharmacy collections.
- Document and office errands.
- Queue assistance.
- Personal errands.
- Other approved physical tasks.

Independent runners register, complete the required verification and operational approval, and accept suitable customer requests.

### B. TUMA Online Services

Customers purchase remote digital services, including document preparation, design, business support and other approved digital work.

Online Services has its own provider, quotation, project and delivery workflow.

**Do not combine the Local Services and Online Services pricing engines, task lifecycles, commissions or financial records.**

This project concerns Local Services only.

---

# 2. LATEST APPROVED LOCAL SERVICES PRICING DECISIONS

These decisions supersede conflicting pricing information in older project documents.

## 2.1 Service fee

The minimum TUMA Local Services service fee is:

**MWK 5,000.**

This is a minimum, not a fixed price.

The service fee can increase according to:

- Task complexity.
- Amount of work required.
- Time and effort involved.
- Number of activities.
- Number of stops.
- Special requirements.
- Other approved service-related factors.

The distance travelled must primarily influence transport pricing, not arbitrarily inflate the labour/service fee.

The system must support configurable service fees and category-specific pricing factors.

Do not hardcode a fixed K5,000 total price for every task.

Do not turn the K5,000 minimum service fee into a K25,000 minimum customer charge.

## 2.2 Revenue-sharing arrangement

The approved commissionable revenue consists of:

1. Service fee.
2. Express fee.
3. Transport fee.

These three components are combined for the revenue-sharing calculation.

The approved allocation is:

- Runner: 80%.
- TUMA: 20%.

Formula:

```ts
commissionableRevenueMWK =
  serviceFeeMWK +
  expressFeeMWK +
  transportFeeMWK;

runnerEarningsMWK = Math.round(
  commissionableRevenueMWK * 0.80
);

tumaCommissionMWK =
  commissionableRevenueMWK - runnerEarningsMWK;
```

The financial records must reconcile exactly.

The 80/20 split applies to the combined service fee, express fee and transport fee. Do not assume that transport is 100% payable to the runner.

Do not apply the old 70/30 arrangement or the old 12% commission.

Do not implement an additional K5,000 TUMA commission on top of the 20% calculation.

The K5,000 minimum applies to the service fee component itself.

## 2.3 Excluded amounts

The following must remain outside the commissionable revenue:

- Customer shopping budgets.
- Grocery and medicine purchase amounts.
- Money collected for purchasing customer-requested items.
- Separately approved third-party expenses reimbursed at cost.
- Other funds collected on behalf of third parties.

Keep authorised purchasing budgets, actual expenditure, unused balances and refunds separately identifiable.

Do not distribute customer purchasing budgets through the 80/20 model.

---

# 3. DYNAMIC TRANSPORT PRICING — LILONGWE EXAMPLES

Transport must be calculated according to the actual journey and reasonable local transport costs.

The owner's examples are:

| Journey example | Public transport, one way | Boda boda, one way |
|---|---:|---:|
| Area 22 to Lilongwe Town | MWK 2,000 | MWK 5,000 |
| Area 25 to Lilongwe Town | MWK 5,000 | MWK 15,000 |

These are business reference examples, not universal fixed fares.

The system must support different transport costs according to:

- Starting location.
- Pickup location.
- Destination.
- Actual distance.
- Number of journey legs.
- Available transport modes.
- Reasonable local transport fares.
- Whether the runner must travel to the pickup point before serving the customer.
- Whether additional stops are required.

Possible modes include:

- Walking.
- Bicycle.
- Minibus/public transport.
- Boda boda.
- Motorcycle.
- Car.
- Other approved transport methods.

Do not assume that a runner's personal vehicle determines the customer transport charge.

A runner who uses public transport and a runner who uses a boda boda may have different reasonable transport costs for the same route.

## 3.1 Two-part transport journey

The intended transport model must account for:

**Journey A: Runner approach journey**

The runner travels from their current location to the customer's pickup or task starting location.

**Journey B: Customer task journey**

The runner travels from pickup to destination and completes the requested journey.

The customer contributes toward the reasonable approach journey and pays for the required delivery/task journey.

Calculate and display the relevant journey components separately.

Avoid charging for a journey that was not required or performed.

Do not automatically charge the runner's entire home-to-pickup journey if the runner was already elsewhere or the approach journey was not actually undertaken.

The calculation should use the best available verified location and journey information.

## 3.2 Transport tariff configuration

Create an administrator-controlled transport tariff model.

It should support:

- City.
- Area or locality.
- Origin and destination zones.
- Distance bands.
- Transport mode.
- One-way fares.
- Return fares where applicable.
- Approach journey allowances.
- Customer task journey allowances.
- Additional stops.
- Effective dates.
- Tariff version.
- Source or reason for the configured fare.
- Last administrator update.

Do not use the old K650/km pricing rule.

Do not reuse old demo distance bands or old hardcoded category prices.

Do not invent new transport fares.

Where the available route, distance or fare information is insufficient, provide a manual or administrator-approved estimate rather than pretending that the amount is accurate.

The customer must receive a clear transport estimate before accepting the task.

---

# 4. FIVE-KILOMETRE RUNNER DISCOVERY PRIORITY

The matching system must prioritise runners who are physically near the task.

When a customer submits a task:

1. Identify the task's relevant pickup or starting location.
2. Find eligible runners within a 5 km radius.
3. Prioritise these runners for the first task offer.
4. Give them a configurable opportunity to accept.
5. If nobody accepts within the configured response period, expand the search radius.
6. Continue expanding in controlled stages until a suitable runner is found or operational assistance is required.

The exact expansion intervals and response periods must be administrator-configurable.

Do not hardcode arbitrary expansion times or radii without documenting them as proposed defaults for approval.

## 4.1 Runner eligibility

Only consider runners who:

- Have an active account.
- Have completed the required identity verification and operational approval.
- Are not suspended.
- Are available for work.
- Have the relevant approved service skills.
- Are within the eligible city or operating area.
- Have no conflicting active task.
- Have sufficiently recent location information.
- Meet any applicable task capacity restrictions.

Preserve the existing one-active-task-per-runner restriction and enforce it transactionally on the backend.

## 4.2 Location privacy

Runner location is sensitive information.

Requirements:

- Do not publicly expose live runner coordinates.
- Do not expose runner location history to customers.
- Share only the information necessary to select or match a suitable runner.
- Do not consider stale location data reliable.
- Allow runners to control availability and location-sharing permissions where appropriate.
- Restrict exact location access to authorised operational purposes.
- Define a reasonable location update and retention policy.

## 4.3 Matching experience

The intended customer experience is:

1. Customer enters the pickup location.
2. Customer selects the service and supplies task details.
3. TUMA finds suitable nearby runners.
4. Customer can select a suitable runner or choose automatic matching, where supported.
5. The runner receives an offer and must accept.
6. Assignment is confirmed only after successful runner acceptance.
7. If the runner declines or does not respond, another suitable runner can be offered.

Use the existing canonical task architecture.

Do not create a second competing task or assignment system.

---

# 5. EXPRESS FEE

Express or urgent service must be a separate configurable charge.

It should depend on factors such as:

- Requested completion time.
- Operational urgency.
- Time of day, if applicable.
- Runner availability.
- Whether the requested deadline is realistically achievable.

An express request must not be accepted as guaranteed unless a suitable runner and operational capacity are available.

The express fee is included in commissionable revenue and follows the 80/20 allocation.

Do not invent express rates.

Allow authorised administrators to configure express pricing and availability.

---

# 6. WAITING CHARGES

Waiting charges are required for situations where a runner must wait at a shop, pharmacy, office, customer location, collection point or other relevant location.

Examples include:

- Queues.
- Delayed preparation of goods.
- Unavailable recipients.
- Customer delays.
- Delayed document collection.

The system must record:

- Waiting start time.
- Waiting end time.
- Waiting duration.
- Waiting reason.
- Related task or stop.
- Runner identity.
- Customer notification.
- Customer approval where required.
- Final waiting amount.
- Relevant audit events.

Prevent fabricated waiting times, overlapping sessions and waiting charges after task cancellation or completion.

The runner should not be able to arbitrarily enter a number of hours without supporting timestamps and validation.

## Important unresolved waiting-pricing decision

An older project handover contains the following schedule:

- First 45 minutes included.
- Additional 30-minute block: MWK 1,500.
- Older allocation: 80% runner / 20% TUMA.

The owner has subsequently requested a waiting charge per hour.

Do not silently assume that the older schedule remains current.

Present the older schedule for confirmation and recommend a configurable hourly rate, grace period and billing increment.

Do not invent the new waiting rate.

Do not silently include waiting charges in the 80/20 commissionable base until the owner confirms whether waiting is treated as part of the service fee or as a separate additional charge.

Preserve the waiting charge as a separately identifiable financial component so that its eventual treatment can be configured correctly.

---

# 7. HANDLING AND ADDITIONAL STOPS

An older handover contains proposed handling rates:

- Ordinary items below 5 kg: no additional charge.
- 5–15 kg: MWK 2,500.
- 15–30 kg: MWK 6,250.
- Fragile care: MWK 2,500.
- Each additional stop: MWK 3,750.
- Above 30 kg: individual assessment.

However, these amounts and their application rules have unresolved questions.

Do not automatically implement them as approved prices.

Inspect the current implementation and present them for confirmation.

The system should support configurable handling charges, weight brackets, fragile-item surcharges, additional stops and manual assessment.

Do not double-charge the same handling requirement.

Do not treat purchasing costs as handling revenue.

---

# 8. CENTRAL AUTHORITATIVE PRICING ENGINE

Inspect every existing pricing implementation.

The previous audit identified possible conflicts:

- `pricing.service.ts` used an old K3,000 base, K650/km and 12% share.
- A demonstration pricing registry contained older category prices and different commission assumptions.
- Some demo configuration was stored in sessionStorage.

These are not approved current pricing rules.

Locate every occurrence of old pricing calculations and identify all interfaces and services using them.

The goal is one authoritative Local Services pricing engine.

It must calculate and separately record:

```ts
interface LocalServiceFinancialBreakdown {
  serviceFeeMWK: number;
  expressFeeMWK: number;

  approachTransportFeeMWK: number;
  taskTransportFeeMWK: number;
  additionalTransportFeeMWK: number;
  transportFeeMWK: number;

  waitingChargeMWK: number;
  handlingChargeMWK: number;
  otherApprovedChargesMWK: number;

  commissionableRevenueMWK: number;

  runnerEarningsMWK: number;
  tumaCommissionMWK: number;

  customerPurchasingBudgetMWK: number;
  actualPurchasingExpenseMWK: number;
  approvedThirdPartyExpensesMWK: number;

  customerTotalPayableMWK: number;

  pricingConfigurationVersion: string;
  calculatedAt: unknown;
}
```

Adapt this to the existing canonical task model. Do not create duplicate or conflicting financial schemas.

The approved core calculation is:

```ts
commissionableRevenueMWK =
  serviceFeeMWK +
  expressFeeMWK +
  transportFeeMWK;

runnerEarningsMWK = Math.round(
  commissionableRevenueMWK * 0.80
);

tumaCommissionMWK =
  commissionableRevenueMWK - runnerEarningsMWK;
```

The service fee must be at least MWK 5,000.

Waiting, handling and other charges must remain separately identifiable until their commission treatment has been approved.

The customer total must account for all applicable charges and separately authorised purchasing or third-party expenses without double-counting.

All amounts must be stored as whole MWK values, with a consistent documented rounding policy.

---

# 9. BACKEND AND FINANCIAL SECURITY

Inspect where existing calculations execute.

A TypeScript service used by the browser is not automatically trusted server-side code.

Implement final financial calculations through trusted backend functions or the existing secure backend architecture.

Never trust the browser to determine:

- Final service fee.
- Express fee.
- Transport fare.
- Commission.
- Runner earnings.
- Waiting charges.
- Approved expenses.
- Pricing configuration.
- Customer total payable.

The backend must independently validate submitted task details and retrieve approved pricing configuration.

Prevent customers and runners from directly modifying protected financial records.

Use Firestore transactions or concurrency-safe operations for financial changes, task assignment and task acceptance.

Preserve financial snapshots and pricing configuration versions.

Accepted task prices must not change silently when administrators update future tariffs.

Any price increase after acceptance requires the appropriate customer approval and an auditable record.

Do not weaken existing Firestore security rules.

---

# 10. ADMINISTRATION AND FINANCIAL CONTROLS

Extend the existing protected `/admin` portal only where required.

Create or extend appropriate Local Services pricing configuration for authorised finance administrators and super administrators.

Support configuration of:

- Service fee rules.
- Service categories.
- Express pricing.
- Transport tariffs.
- Location zones.
- Distance bands.
- Transport modes.
- Approach and task journey allowances.
- Waiting rates.
- Waiting grace periods.
- Waiting billing increments.
- Handling rates.
- Additional stop charges.
- Operational matching radius.
- Matching expansion stages.
- Runner offer response periods.

Every change must record:

- Administrator UID.
- Previous value.
- New value.
- Timestamp.
- Reason.
- Configuration version.

Use least-privilege permissions.

Operations administrators must not automatically receive permission to modify financial pricing.

Preserve the existing separation of duties:

- Finance prepares financial actions.
- Super Admin approves payouts and refunds.
- Finance executes approved transactions.
- Nobody approves their own transaction.

Do not implement real payouts or live payment settlement in this stage.

---

# 11. CUSTOMER BOOKING INTERFACE

Inspect the existing TUMA Errand Request interface.

Remove obsolete fixed category price labels, including the old values such as K3,000, K3,200, K3,500 and K4,500 where they are being used as unsupported fixed prices.

Do not replace them with a single K25,000 price.

The customer should see language such as:

- Price calculated from task details.
- Transport calculated according to the journey.
- Express service available subject to runner availability.
- Waiting charges explained before they apply.
- Estimate provided before confirmation.

The booking interface should collect relevant information and request an authoritative backend estimate.

Display a transparent breakdown showing:

- Service fee.
- Express fee, if applicable.
- Approach transport.
- Task journey transport.
- Waiting charge, where applicable.
- Handling or approved additional charges.
- Purchasing budget separately.
- Estimated customer total.

The customer must be able to review and accept the estimate before confirming the task.

Do not show unsupported or fabricated estimates.

Maintain the existing mobile-first design and the current three-step booking structure unless the audit demonstrates a genuine need to change it.

---

# 12. RUNNER DASHBOARD

Runners should be able to:

- Set availability.
- View eligible task offers.
- Accept or decline task offers.
- See task locations and necessary operational details.
- Record valid waiting sessions.
- See approved additional charges.
- View their own earnings breakdown.
- View the service fee, express fee and transport components used in their earnings calculation.

Runners must not be able to alter commission percentages or approved tariff configuration.

Preserve the one-active-task rule and existing task status protections.

---

# 13. PAYMENT AND PAYOUT PREPARATION

The inherited business direction is that customers pay TUMA through its designated business payment arrangement, and TUMA pays runners.

The intended model is not direct customer-to-runner payment.

However, the existing payment service was previously identified as simulated.

Do not present simulated payment success or runner payout success as real.

Do not implement PayChangu or activate real payment processing as part of this task.

Prepare the financial data model so that a future payment stage can reliably use:

- Authoritative task pricing.
- Unique payment references.
- Payment status separate from task status.
- Verified payment records.
- Runner payable balances.
- TUMA commission.
- Refund and reversal records.
- Reconciliation and audit history.

Real payment activation requires its own approved implementation stage and regulatory/provider checks.

---

# 14. IMPORTANT INHERITED TECHNICAL RISKS TO VERIFY

The previous handover identified the following areas requiring a fresh audit:

- Customer-facing runner marketplace may be incomplete.
- Identity verification integration may be incomplete or placeholder-based.
- City Coordinator permissions and area-level operations may be incomplete.
- Customer contact information may be exposed too broadly to assigned runners.
- Task messaging and backend contact screening may be incomplete.
- Support ticket rules may permit excessive owner updates.
- An unauthenticated health-check path may have excessive permissions.
- Private task data retention and deletion may be incomplete.
- Storage rules and Firestore indexes may need review.
- Existing payment functionality may be simulated.
- Documentation may be stale or inconsistent.

Treat these as audit leads, not proven current defects.

Inspect the current repository and report evidence before proposing changes.

Do not make broad unrelated security modifications during this pricing project.

Flag critical security issues separately for owner review.

---

# 15. REQUIRED TESTING PLAN

Prepare tests for:

### Pricing
- Minimum K5,000 service fee.
- Service fee above K5,000.
- Service, express and transport combination.
- Exact 80/20 allocation.
- Correct rounding.
- Separation of customer purchase budgets.
- Separation of third-party expenses.
- Pricing configuration versioning.
- No old K3,000 or K650/km fallback.

### Transport
- Area 22 to Town public transport reference.
- Area 22 to Town boda boda reference.
- Area 25 to Town public transport reference.
- Area 25 to Town boda boda reference.
- Approach journey calculation.
- Pickup-to-destination calculation.
- Additional stops.
- Different transport modes.
- Missing route information.
- Invalid or stale runner location.
- No duplicate transport charge.

The reference fares must be tested as reference tariff data only when approved and configured. Do not treat them as universal route calculations.

### Runner matching
- Suitable runner inside 5 km.
- No eligible runner inside 5 km.
- Expansion to a larger radius.
- Runner declines.
- Runner does not respond.
- Suspended runner excluded.
- Unavailable runner excluded.
- Runner with an active task excluded.
- Stale location excluded.
- Concurrent task acceptance.

### Waiting
- Zero waiting.
- Grace period.
- Waiting beyond grace period.
- Valid timestamps.
- Overlapping sessions.
- Customer approval.
- Cancellation and completion restrictions.
- Missing rate configuration.
- No fabricated waiting charges.

### Security
- Customer cannot alter final prices.
- Runner cannot change their earnings percentage.
- Customer cannot modify transport tariffs.
- Unauthorized administrator cannot modify pricing.
- Historical accepted prices remain unchanged.
- Direct Firestore writes cannot bypass backend validation.

### Regression
- Existing Local Services task creation.
- Existing runner assignment.
- Existing tracking.
- Existing cancellation.
- Existing task completion.
- Existing admin authorisation.
- Online Services quotation and project workflows remain unchanged.

Run TypeScript, lint, build, unit, Firebase Emulator and relevant integration tests where available.

Clearly report any tests that cannot be executed and why.

---

# 16. REQUIRED FIRST RESPONSE — DO NOT CODE YET

Before making changes, provide a detailed read-only report in this order.

### A. Understanding

Summarise TUMA's business model and the new Local Services pricing and runner matching requirements.

### B. Business decision reconciliation

Create a table separating:

- Latest approved decisions.
- Older decisions superseded by the owner.
- Provisional or inherited proposals.
- Unresolved decisions requiring owner approval.

Explicitly identify the waiting-charge treatment and handling-charge uncertainties.

### C. Repository audit

Inspect and report:

- Existing pricing engines.
- Existing commission calculations.
- Existing task financial records.
- Existing transport logic.
- Existing location and geospatial support.
- Existing runner matching.
- Existing task acceptance and concurrency controls.
- Existing waiting-time functionality.
- Existing customer and runner screens.
- Existing admin pricing controls.
- Firestore rules and Cloud Functions.

Provide file paths and relevant implementation evidence.

### D. Architecture recommendations

Explain how to extend the existing architecture without creating duplicate systems.

### E. Proposed implementation phases

Recommend a safe sequence, for example:

1. Pricing and business-rule reconciliation.
2. Central authoritative Local Services pricing engine.
3. Transport tariffs and distance-aware calculations.
4. Five-kilometre runner matching and controlled expansion.
5. Waiting and additional charge handling after approval.
6. Customer and runner interface updates.
7. Financial and security regression testing.

Adjust this sequence where the audit reveals dependencies.

### F. Questions for the owner

List only decisions that genuinely require owner approval.

For every question, explain the business consequence of the possible choices.

### G. Wait for approval

Do not edit code, modify Firestore rules, change Firebase configuration, alter production data or deploy anything.

Wait for the owner to review the reconciliation and approve the next implementation phase.

---

# 17. NON-NEGOTIABLE DEVELOPMENT RULES

- Preserve the existing application architecture.
- Audit before coding.
- Work one approved stage at a time.
- No unnecessary rewrites.
- No second authentication system.
- No second task system.
- No second pricing engine.
- No weakening Firebase security.
- No invented transport fares.
- No invented waiting rates.
- No fake payment or payout functionality.
- No unapproved paid services.
- No unapproved production changes.
- No production deployment.
- No PayChangu implementation in this stage.
- Preserve the separate Online Services workflow.
- Maintain clear documentation and a decision register.
- Distinguish reported implementation from independently verified functionality.

The objective is a secure and commercially sustainable TUMA platform, not merely a screen that looks complete.

**Start with the read-only audit and business decision reconciliation. Wait for owner approval before coding.**