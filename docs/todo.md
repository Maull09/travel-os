# Roadmap and implementation backlog

## Delivery roadmap

Indicative 16-24 weeks part-time for a bounded implementation, not a commitment. Full optional scope may take longer. Advance by exit gates, not calendar.

| Phase | Deliverable | Exit gate |
|---|---|---|
| 0 | Repository/bootstrap | Clean local startup and CI smoke |
| 1 | Flight/hotel marketplace | Search, partner inventory, owned trip draft |
| 2 | Transaction engine | Quote, approval, atomic holds, simulated payment, cancellation; T01-T07/T10/T15 |
| 3 | Durable workflows/events | Recovery and deduplication; T08-T09 |
| 4 | Agent and optimizer | Grounded plan, shared checkout, T11-T13 |
| 4 extension | Activities and day-by-day itinerary | Manual and AI-assisted combined flight, hotel and activity booking, with vouchers and cancellation, T16-T20 |
| 5 | Search/data/ML | Measured search baseline, reproducible optional ML |
| 6 | Infrastructure/SRE | Staging deployment, load tests, restore T14, documented results |

MVP ends at Phase 2. The core portfolio target covers Phases 0–4 plus basic container deployment, observability and tests. The planned Phase 4 extension has a separate combined itinerary acceptance gate. Transfers, mobile, real supplier APIs, multi-cluster and advanced ML remain later scope.

---

## Implementation backlog

Each checkbox is an independent implementation task. Work on dependency-ready tasks; phase headings organize delivery, not task hierarchy. Optional experiments may be deferred explicitly. Read relevant specifications before implementation. Hide or explicitly disable controls whose dependencies are unfinished.


### Definition of done

- Scope: implement only the named behavior and its required contracts; preserve existing functionality.
- UI: follow design.md page specification including all named controls, validation, loading/empty/error/success/disabled states, keyboard focus and responsive layout. Verify at desktop and mobile widths when applicable.
- Backend: validate input, authorization, ownership, transaction boundaries and idempotency as applicable; use authoritative records.
- Verification: run focused unit/integration checks and browser E2E for user journeys; record actual commands/results. If a gate cannot run, keep task pending and record blocker.
- Update only affected source-of-truth documents; check off a task only after its acceptance checks pass.

## Phase 0: Foundation

- [x] **TSK-001: Inspect repository, toolchains and existing changes**
  - Depends on: None.
  - Acceptance and verification: Record actual versions and conflicts; no invented setup.
  - Verified: Go 1.27.4, Node.js 22.23.5 and Next.js 16.5.1 were used to recheck baseline `51bf152` in isolation.
- [x] **TSK-002: Create Go core and Next.js workspace skeleton**
  - Depends on: TSK-001.
  - Acceptance and verification: Both build from clean checkout; documented commands work.
  - Verified: `npm ci --prefix apps/web` and `make build` passed from a clean copy of the baseline.
- [x] **TSK-003: Compose PostgreSQL and environment template**
  - Depends on: TSK-001, TSK-002.
  - Acceptance and verification: Database starts; secrets excluded; readiness reflects DB.
  - Verified: Compose started a fresh PostgreSQL database. The tracked environment template leaves the password blank, and `.env` is ignored.
- [x] **TSK-004: Migration runner and API health endpoints**
  - Depends on: TSK-003.
  - Acceptance and verification: Clean migration and restart pass; liveness/readiness distinct.
  - Verified: `make test-integration` and `make smoke` passed. During the PostgreSQL restart test, liveness stayed at HTTP 200 while readiness changed from HTTP 200 to 503 and recovered to 200.
- [x] **TSK-005: Lint, unit and integration CI gates**
  - Depends on: TSK-003, TSK-004.
  - Acceptance and verification: CI runs actual checks and fails on test failure.
  - Verified: `make lint test build`, TypeScript, PostgreSQL integration and Compose smoke passed locally. A deliberate failing test propagated a nonzero exit in the isolated verification copy. [GitHub Actions passed for baseline 51bf152](https://github.com/Maull09/travel-os/actions/runs/48021722477).

## Phase 1: Marketplace

- [x] **TSK-006: Identity schema, sessions and password handling**
  - Depends on: TSK-003, TSK-004, TSK-005.
  - Acceptance and verification: Session expiry, invalid credentials and logout tested.
  - Verified: PostgreSQL integration rejects expired and logged-out sessions and returns the same error for an unknown email and a wrong password.
- [x] **TSK-007: Role and tenant authorization middleware**
  - Depends on: TSK-006.
  - Acceptance and verification: Direct URL/API access denied across roles and tenants.
  - Verified: Integration tests verified partner and admin route guards, cross-tenant API denial, and tenant ownership on catalog mutations.
- [x] **TSK-008: /register**
  - Depends on: TSK-007.
  - Acceptance and verification: Email/password, show password, create account, switch form; reject role injection and unsafe duplicate disclosure.
  - Verified: Browser registration and password visibility passed. API tests verified identical registration acknowledgments and rejection of injected roles.
- [x] **TSK-009: /login**
  - Depends on: TSK-007.
  - Acceptance and verification: Sign in, show password, switch form; safe return path preserves search; generic credential error.
  - Verified: Browser login returned to the exact hotel search URL. Integration tests verified generic errors and rejection of an external return destination.
- [x] **TSK-010: /account**
  - Depends on: TSK-009.
  - Acceptance and verification: Profile save, workspace switch, sign out; only authorized memberships; session expiry redirects.
  - Verified: Browser verified profile save, authorized workspace navigation, and sign-out. An expired session redirected to login in integration testing.
- [x] **TSK-011: Flight catalog and fare inventory schema**
  - Depends on: TSK-006, TSK-007, TSK-008, TSK-009, TSK-010.
  - Acceptance and verification: Valid schedule/timezone and capacity constraints; invalid rows rejected.
  - Verified: PostgreSQL tests accepted a valid schedule and fare, and rejected invalid timezones, arrival times, and oversold capacity.
- [x] **TSK-012: Hotel property, room, rate and nightly inventory schema**
  - Depends on: TSK-011.
  - Acceptance and verification: Occupancy and local-date constraints tested.
  - Verified: PostgreSQL tests accepted valid nightly inventory and rejected invalid occupancy, non-finite stay dates, and oversold capacity.
- [x] **TSK-013: Tenant catalog, publish/archive and versioned mutation APIs**
  - Depends on: TSK-012.
  - Acceptance and verification: Only valid offers publish; archive preserves confirmed records; foreign tenant denied.
  - Verified: Integration verified validation, membership and version checks, publish visibility, and archive preserving catalog and inventory rows.
- [x] **TSK-014: Deterministic synthetic seed generator**
  - Depends on: TSK-011, TSK-012, TSK-013.
  - Acceptance and verification: Repeatable dataset with documented seed; no real PII.
  - Verified: A fresh PostgreSQL database accepted dataset v1. Repeating the same date inserted zero additional records.
- [x] **TSK-015: Flight search and offer detail API**
  - Depends on: TSK-014.
  - Acceptance and verification: Dates, route, cabin, stops, price, sort and pagination validated.
  - Verified: Integration covered invalid dates and routes, departure-window and cabin filters, fare sort and pagination, and revalidation of offer capacity.
- [x] **TSK-016: Hotel search and offer detail API**
  - Depends on: TSK-014.
  - Acceptance and verification: All-night availability, occupancy, filters, sort and pagination validated.
  - Verified: Integration verified price totals, amenities, occupancy, pagination, and rejection when a requested night has no inventory.
- [x] **TSK-017: Shared application shell and design tokens**
  - Depends on: TSK-014, TSK-015, TSK-016, TSK-006, TSK-007, TSK-008, TSK-009, TSK-010.
  - Acceptance and verification: Burgundy/Champagne, Playfair/Manrope, responsive nav, keyboard focus and role guards.
  - Verified: Desktop and 320px browser flows passed. Integration verified guards for private account and workspace routes.
- [x] **TSK-018: /**
  - Depends on: TSK-017.
  - Acceptance and verification: Flight/hotel tabs, search forms, destination prefill, sign in; invalid dates blocked; empty seed hides cards.
  - Verified: Browser verified seeded destination prefill and invalid-search handling. A fresh startup hid destination cards before seeding.
- [x] **TSK-019: /flights**
  - Depends on: TSK-018.
  - Acceptance and verification: Swap airports, search, filters, sort, pagination, outbound/return selection; URL state and stale selection tested.
  - Verified: Browser verified airport swap, progressive results, outbound and return selection, and stale fare handling. API tests verified filtering and sorting.
- [x] **TSK-020: /hotels**
  - Depends on: TSK-018.
  - Acceptance and verification: Search dates/guests/rooms, filters, sort, view rooms, numbered pages and page size; nightly/total price and empty state tested.
  - Verified: Browser checks cover numbered navigation, page sizes and resetting to page one after filtering. API tests cover nightly and stay totals, date validation, all-night availability and unique property counts across pages.
- [x] **TSK-021: /offers/[id]**
  - Depends on: TSK-019, TSK-020.
  - Acceptance and verification: Flight timeline or hotel rooms, terms, select fare/room, back, sign in; unavailable offer cannot add; draft action enabled by TSK-031.
  - Verified: Browser and API verified flight and hotel details, fare and room selection, unavailable states, and sign-in return with the search context.
- [x] **TSK-022: /partner/catalog**
  - Depends on: TSK-017, TSK-011, TSK-012, TSK-013.
  - Acceptance and verification: Own offers, search/filter, create/edit links, publish/archive confirmation; foreign tenant denied.
  - Verified: Partner browser verified catalog navigation, filtering, publish and archive confirmations. Integration rejected foreign catalog access.
- [x] **TSK-023: /partner/catalog/new**
  - Depends on: TSK-022.
  - Acceptance and verification: Flight/hotel forms, save draft, validate, publish, cancel; invalid capacity/time/price rejected.
  - Verified: Browser verified airline and hotel forms, including local schedule validation and save/publish. PostgreSQL and API validation rejected invalid values.
- [x] **TSK-024: /partner/catalog/[id]**
  - Depends on: TSK-023.
  - Acceptance and verification: Edit, save, publish, archive, unsaved changes warning; stale version reload.
  - Verified: Browser verified editing and the discard warning. Integration rejected stale versions and checked archive visibility.
- [x] **TSK-025: /partner/availability**
  - Depends on: TSK-024.
  - Acceptance and verification: Date navigation, select row, edit capacity, save/cancel; reject below held+sold; local dates and conflict tested.
  - Verified: Browser saved capacity for a selected local date. Integration rejected a reduction below held plus sold, stale writes, and foreign inventory.
- [x] **TSK-026: /partner/rates**
  - Depends on: TSK-024.
  - Acceptance and verification: Create/edit/save/archive future rate, filter; integer IDR, overlap validation, historical quote unchanged.
  - Verified: Browser verified future rate creation, edit and archive. Integration verified overlap rejection, per-night seasonal prices, and preservation of saved trip estimates. Quote issuance belongs to Phase 2.
- [x] **TSK-027: /partner**
  - Depends on: TSK-025, TSK-026.
  - Acceptance and verification: Tenant-scoped offer/availability overview and navigation; reservation link enabled by TSK-048; no fabricated counts.
  - Verified: Browser verified the authorized overview and links to catalog, calendar and rates. The overview reads published offers, calendar inventory and recent catalog updates.
- [x] **TSK-028: Owned trip CRUD and revision API**
  - Depends on: TSK-017, TSK-018, TSK-019, TSK-020, TSK-021, TSK-022, TSK-023, TSK-024, TSK-025, TSK-026, TSK-027.
  - Acceptance and verification: Create/list/rename/delete and item mutation; foreign owner denied; stale revision rejected.
  - Verified: PostgreSQL integration verified owned draft and item mutations and rejected foreign access, stale revisions, and client-supplied prices.
- [x] **TSK-029: /trips**
  - Depends on: TSK-028.
  - Acceptance and verification: New/open/rename/delete with confirmation; empty state; delete does not cancel booking.
  - Verified: Browser verified opening and renaming a draft, deletion confirmation, and the resulting empty state. Draft deletion only removes draft data.
- [x] **TSK-030: /trips/[id]**
  - Depends on: TSK-029.
  - Acceptance and verification: Title, traveler count, timeline, add/replace/remove/save, estimate and conflicts; incomplete draft cannot checkout.
  - Verified: Browser verified traveler edits, timeline, add/replace/remove and an itemized estimate at 320px. Checkout remains disabled until its implementation task.
- [x] **TSK-031: Offer-to-trip integration**
  - Depends on: TSK-030.
  - Acceptance and verification: Existing/new draft selector, guest login return, availability recheck; no hold created.
  - Verified: Browser added flight and hotel offers to new and existing drafts after sign-in. Integration verified availability rechecks, atomic failure and unchanged inventory hold counts.

## Phase 2: Transactional MVP

- [x] **TSK-032: Server pricing and immutable quote**
  - Depends on: TSK-028, TSK-029, TSK-030, TSK-031.
  - Acceptance and verification: Integer IDR line totals, expiry and terms; reject tampering and incompatible dates.
  - Verified: PostgreSQL checkout tests repriced a combined trip and rejected client totals, incompatible dates and changed prices. Reading an earlier quote preserved its digest and amount.
- [x] **TSK-033: Approval contract**
  - Depends on: TSK-032.
  - Acceptance and verification: Bind actor/action/digest/expiry; material edit invalidates approval; replay rejected.
  - Verified: Rejected foreign access, incorrect digest, changed trip revision, expired approval and reuse under a new operation key.
- [x] **TSK-034: Atomic flight hold**
  - Depends on: TSK-032, TSK-033.
  - Acceptance and verification: Concurrent last-seat test T01; no oversell.
  - Verified: T01 accounted for all 1,000 PostgreSQL attempts, with 100 successful seat holds and 900 capacity conflicts.
- [x] **TSK-035: Atomic multi-night hotel and combined hold**
  - Depends on: TSK-034.
  - Acceptance and verification: T02; all-or-nothing across required inventory.
  - Verified: T02 rolled back an earlier flight and room night when a later night sold out. Combined checkout converted all successful hold lines to sold.
- [x] **TSK-036: Booking state machine and idempotency**
  - Depends on: TSK-034, TSK-035.
  - Acceptance and verification: T03/T04; same key same outcome, different payload conflict.
  - Verified: Identical retries returned the original booking, altered inputs conflicted, and only one successful capture was recorded.
- [x] **TSK-037: Hold expiry worker and approval revalidation**
  - Depends on: TSK-036.
  - Acceptance and verification: T05; release exactly once; expired hold never resurrects.
  - Verified: T05 rejected an expired approved quote before creating a booking. Expired inventory was released and stayed released after settlement.
- [x] **TSK-038: Simulated authorize/capture adapter**
  - Depends on: TSK-036, TSK-037.
  - Acceptance and verification: Persist intent; deterministic failure injection; no real card data.
  - Verified: Persisted intents recovered through the simulator ledger. The PostgreSQL suite checked successful capture, decline, and timeout before effect.
- [x] **TSK-039: Unknown payment and webhook reconciliation**
  - Depends on: TSK-038.
  - Acceptance and verification: T06/T07; late capture compensated; no duplicate charge.
  - Verified: T06 recovered capture after a timeout with one provider effect. T07 used a signed late webhook to refund an expired booking and rejected conflicting replay.
- [x] **TSK-040: /trips/[id]/checkout quote review**
  - Depends on: TSK-038, TSK-039.
  - Acceptance and verification: Traveler fields, quote lines, terms, edit trip, refresh quote, countdown; expired quote disables approval.
  - Verified: Browser requested a quote with fictional traveler details, checked the countdown and expiry, refreshed the quote and approved it at tested widths of 320, 768 and 1440 px.
- [x] **TSK-041: Checkout submission and status handoff**
  - Depends on: TSK-040.
  - Acceptance and verification: Explicit consent, stable operation key, double click disabled, timeout looks up status.
- [x] **TSK-042: /bookings**
  - Depends on: TSK-041.
  - Acceptance and verification: All/upcoming/past/cancelled filters, load more, view, start trip; pending/recovery visible.
- [x] **TSK-043: /bookings/[id]**
  - Depends on: TSK-042.
  - Acceptance and verification: Reference, payment/hold status, timeline, refresh and bounded polling; terminal polling stops.
- [x] **TSK-044: Voucher generation/download**
  - Depends on: TSK-043.
  - Acceptance and verification: Only confirmed inventory plus captured payment; owner check; simulated voucher.
- [x] **TSK-045: Cancellation eligibility, refund quote and workflow**
  - Depends on: TSK-040, TSK-041, TSK-042, TSK-043, TSK-044.
  - Acceptance and verification: Policy and explicit approval; refund <= capture; T15 retry safety.
- [x] **TSK-046: Booking detail cancellation UI**
  - Depends on: TSK-045.
  - Acceptance and verification: Review refund, confirm, pending/unknown refund, ineligible action hidden; no false success.
- [x] **TSK-047: Partner fulfillment read API**
  - Depends on: TSK-045.
  - Acceptance and verification: Only own items and minimum traveler data; no payment data.
- [x] **TSK-048: /partner/reservations**
  - Depends on: TSK-047.
  - Acceptance and verification: Filter, open detail, refresh; own items only; enable partner overview link.
- [x] **TSK-049: /partner/reservations/[id]**
  - Depends on: TSK-048.
  - Acceptance and verification: Read-only fulfillment detail, refresh/back; no cancellation/payment controls.
- [x] **TSK-050: Scoped admin read and reconciliation APIs**
  - Depends on: TSK-045.
  - Acceptance and verification: Mask PII; audited eligible retry with reason and stable key; no force-confirm.
- [x] **TSK-051: /admin/bookings**
  - Depends on: TSK-050.
  - Acceptance and verification: Reference/status/date filters, open detail; pagination and authorization.
- [x] **TSK-052: /admin/bookings/[id]**
  - Depends on: TSK-051.
  - Acceptance and verification: State history, holds, attempts, request IDs, refresh, linked case; no direct state edit.
- [x] **TSK-053: /admin/reconciliation**
  - Depends on: TSK-050.
  - Acceptance and verification: Queue age/reason/status/attempts, filter and inspect; actual records only.
- [x] **TSK-054: /admin/reconciliation/[id]**
  - Depends on: TSK-053.
  - Acceptance and verification: Provider evidence, refresh, eligible retry confirmation/reason; pending disabled and audit verified.
- [x] **TSK-055: /admin/audit**
  - Depends on: TSK-050.
  - Acceptance and verification: Paginated actor/action/resource/outcome, filter, details, copy request ID; redact secrets; read-only.
- [x] **TSK-056: /admin/incidents**
  - Depends on: TSK-054.
  - Acceptance and verification: Group by reason/age, filter, refresh, linked case; unresolved remains visible.
- [x] **TSK-057: /admin**
  - Depends on: TSK-052, TSK-054, TSK-055, TSK-056.
  - Acceptance and verification: Actual pending/recovery/unknown counts and links to all operations pages.
- [x] **TSK-058: Manual customer E2E journey**
  - Depends on: TSK-045, TSK-046, TSK-047, TSK-048, TSK-049, TSK-050, TSK-051, TSK-052, TSK-053, TSK-054, TSK-055, TSK-056, TSK-057.
  - Acceptance and verification: Guest search through sign-in, trip, checkout, voucher, cancellation; failure and refresh paths.
  - Verified in Chromium with seeded offers. The browser recovered the booking after the submit response was dropped, downloaded the voucher, and showed cancellation after refresh.
- [x] **TSK-059: Partner and admin E2E journeys**
  - Depends on: TSK-045, TSK-046, TSK-047, TSK-048, TSK-049, TSK-050, TSK-051, TSK-052, TSK-053, TSK-054, TSK-055, TSK-056, TSK-057.
  - Acceptance and verification: Publish, capacity/rate edit, fulfillment, reconciliation and cross-tenant denial.
  - The catalog and trip integration suites verified publishing and capacity/rate changes. Chromium verified partner fulfillment and admin navigation. PostgreSQL integration tests verified denied access, delayed evidence, and audited retry replay.
- [x] **TSK-060: MVP regression, accessibility and security gate**
  - Depends on: TSK-058, TSK-059.
  - Acceptance and verification: T01â€“T07/T10/T15; keyboard, mobile, error/empty/loading states; report actual results.

  - PostgreSQL regression cases T01 through T07, T10 and T15 passed. Chromium verified keyboard activation and focus, 390px layouts, and loading, error recovery and empty states. Go tests and vet, web lint, type checking and the production build passed. The production npm dependency audit reported zero vulnerabilities.

## Phase 3: Distributed workflows

- [x] **TSK-061: Transactional outbox schema and publisher**
  - Depends on: TSK-058, TSK-059, TSK-060.
  - Acceptance and verification: Business write and event atomic; retry after crash.
  - Verified on PostgreSQL. Rolling back a payment intent also rolls back its event, and a fresh relay can deliver an event after an interrupted consumer transaction.
- [x] **TSK-062: Deduplicated consumer and dead-letter handling**
  - Depends on: TSK-061.
  - Acceptance and verification: T09; duplicate event has no duplicate effect.
  - T09 verified that redelivery retains one inbox receipt and leaves the consumer effect unchanged. An unsupported schema version produced a dead-letter record.
- [x] **TSK-063: Temporal workflow and idempotent activities**
  - Depends on: TSK-061, TSK-062.
  - Acceptance and verification: Shared business services; T08 crash recovery.
  - T08 passed against a Temporal server and PostgreSQL. The test withheld completion after the simulator committed, replaced the worker, and verified redelivery with exactly one capture effect.
- [x] **TSK-064: Timeout, compensation and reconciliation integration**
  - Depends on: TSK-063.
  - Acceptance and verification: Unknown outcomes recovered without blind retries.
  - Both runners passed delayed capture, late capture after expiry, unknown-attempt evidence checks, and cancellation/refund replay.
- [ ] **TSK-065: Optional broker experiment**
  - Depends on: TSK-063, TSK-064.
  - Acceptance and verification: Measured need, replay and lag evidence or documented deferral.
  - Deferred. The checkout consumer and its durable work queue share PostgreSQL. Revisit a broker when an independent consumer needs replay or measured outbox lag exceeds the agreed workload target.

Phase 3 security verification found five reachable advisories in the pinned Go 1.27.4 standard library after updating the new Temporal transport dependencies. The advisory database lists Go 1.27.5 as the fix.

## Phase 4: AI engineering

- [x] **TSK-066: Scoped MCP read tools**
  - Depends on: TSK-058, TSK-059, TSK-060.
  - Acceptance and verification: Typed search/detail/availability/booking/policy tools; reject foreign IDs.
  - Verified with the MCP HTTP transport and PostgreSQL. Published search works, foreign booking IDs are rejected, and responses omit traveler and contact data.
- [x] **TSK-067: MCP draft and quote tools**
  - Depends on: TSK-066.
  - Acceptance and verification: Create/update draft and calculate quote via shared API; revision checks.
  - PostgreSQL integration tests verified draft creation, an edit with revision advancement, stale and foreign edit rejection, and immutable quote preview pricing. The checkout approval endpoint rejected the price-only preview.
- [x] **TSK-068: MCP approved booking/cancellation tools**
  - Depends on: TSK-067.
  - Acceptance and verification: Bound approval only; no approval creation or raw payment primitives.
  - PostgreSQL verified approved checkout and cancellation replay, rejection of foreign and stale approval, expiry, quote replacement, and changed cancellation keys, with one logical refund.
- [x] **TSK-069: Planner preferences and clarification**
  - Depends on: TSK-066, TSK-067, TSK-068.
  - Acceptance and verification: Structured constraints; missing requirements clarified; bounded execution.
- [x] **TSK-070: Grounded search and proposal orchestration**
  - Depends on: TSK-069.
  - Acceptance and verification: Only authoritative offer IDs; tool errors and budgets handled.
- [x] **TSK-071: Deterministic itinerary solver**
  - Depends on: TSK-069, TSK-070.
  - Acceptance and verification: T12; hard constraints, infeasible/unknown distinction, revalidation.
- [x] **TSK-072: /planner shell and conversation**
  - Depends on: TSK-071, TSK-063, TSK-064.
  - Acceptance and verification: New conversation, send, preference summary, responsive chat; persistence only if implemented.
- [x] **TSK-073: Planner progress and stop/retry**
  - Depends on: TSK-072.
  - Acceptance and verification: Tool progress, stop planning, retry failed search; stop never cancels booking.
- [x] **TSK-074: Proposal cards and alternatives**
  - Depends on: TSK-073.
  - Acceptance and verification: Compare, edit preferences, infeasible feedback; no silent constraint relaxation.
- [x] **TSK-075: Apply proposal and shared checkout handoff**
  - Depends on: TSK-074.
  - Acceptance and verification: Editable draft, revalidate offers, review checkout; no automatic purchase.
- [x] **TSK-076: AI failure and authorization E2E**
  - Depends on: TSK-075.
  - Acceptance and verification: T11/T13; injection blocked, stale approval rejected, manual flow works during outage.
- [x] **TSK-077: Versioned evaluation dataset**
  - Depends on: TSK-072, TSK-073, TSK-074, TSK-075, TSK-076.
  - Acceptance and verification: Grounded cases, adversarial inputs, deterministic checks and reproducible fixtures.
- [x] **TSK-078: Evaluation runner and tracing**
  - Depends on: TSK-077.
  - Acceptance and verification: Report actual metrics, model/config and baseline comparison.

TSK-069–078 were verified with the versioned 34-case planner evaluation, focused Python workflow tests, and the seeded integration stack. The integration test exercised the shared checkout handoff, draft rollback on mismatched price or unavailable selections, stale approval rejection, and a confirmed manual booking with the planner stopped. Browser checks exercised conversation, proposal comparison and checkout at 320px and 1280px. The measured baseline and model limitations are in [AI evaluation](ai.md#evaluation).

### Phase 4 extension: Activities and combined itinerary

Deliver the seeded catalog and manual workflow before enabling bookable activities in planner proposals.

- [x] **TSK-090: Activity catalog, packages and slot inventory**
  - Depends on: TSK-060.
  - Acceptance and verification: Proposed OpenAPI contract reviewed before coding. Versioned schema and demo fixtures cover fixed-date and timed experiences, IANA timezones, attendee categories, policies and packages sharing one physical capacity pool.
- [x] **TSK-091: Activities catalog and detail pages**
  - Depends on: TSK-090.
  - Acceptance and verification: Browse seeded offers before selecting dates. Verify destination/category filters, licensed imagery, package inclusions, venue and meeting information, eligibility, slot and party pricing, and sold-out/retry states at mobile and desktop widths.
- [x] **TSK-092: Activity items and day-by-day trip editor**
  - Depends on: TSK-091, TSK-029, TSK-030.
  - Acceptance and verification: Add, edit, replace and remove an activity in an owned draft. Preserve other selections and per-day local order. Validate attendance, timing, transfer evidence and conflicts with arrival, departure and check-in/out. T17 covers conflicting or ineligible selections.
- [x] **TSK-093: Shared quote and combined booking for activity slots**
  - Depends on: TSK-092, TSK-045, TSK-063.
  - Acceptance and verification: Immutable line IDs, participant quantities, prices and policy versions; one approval, atomic holds and simulated capture. T16 and T18 cover last-slot races, rollback of flight/hotel holds and stale or changed approval.
- [x] **TSK-094: Activity documents and eligible combined cancellation**
  - Depends on: TSK-093, TSK-046.
  - Acceptance and verification: Simulated voucher per confirmed activity item after verified capture, with slot, venue, validity and redemption. Show per-item policy and fee breakdown for eligible combined cancellation. T19 verifies pending outcomes and idempotent refunds.
- [x] **TSK-095: Activity discovery and schedule validation in the AI planner**
  - Depends on: TSK-094, TSK-076.
  - Acceptance and verification: Scoped read tools, interests and attendee constraints, grounded alternatives, local day-by-day itinerary, explicit replacement and shared draft/checkout handoff. Cover schedule failure, missing travel-time facts and unavailable candidates.
- [x] **TSK-096: Combined itinerary end-to-end acceptance**
  - Depends on: TSK-094, TSK-095, TSK-078.
  - Acceptance and verification: T16–T20 pass with seeded data. Complete the same flight, stay and activity journey manually and through the planner, inspect all documents, and verify cancellation, AI outage, races and payment recovery.

T16–T20 passed on the seeded local stack. PostgreSQL tests exercised the last-slot race and rolled back related holds. Browser checks covered discovery and detail at 320px and 1280px. Integration checks booked identical selections manually and through the planner, recovered an unconfirmed capture, verified combined and activity vouchers, applied the per-item cancellation fee once, and confirmed a separate manual combined booking with the planner stopped.

## Phase 5: Optional search, data and ML

- [ ] **TSK-079: Search baseline and index experiment**
  - Depends on: TSK-061, TSK-062.
  - Acceptance and verification: Document dataset, workload, hardware, latency and correctness; justify index.
- [ ] **TSK-080: Optional analytics/recommendation/forecast baseline**
  - Depends on: TSK-079.
  - Acceptance and verification: Chronological split, reproducibility, synthetic disclaimer or deferral.

## Phase 6: Infrastructure and reliability

- [ ] **TSK-081: Container builds and deployment smoke**
  - Depends on: TSK-058, TSK-059, TSK-060.
  - Acceptance and verification: Repeatable images, health checks and CI scans.
- [ ] **TSK-082: Basic telemetry and dashboards**
  - Depends on: TSK-081.
  - Acceptance and verification: Actual request/booking metrics and correlation IDs; no invented values.
- [ ] **TSK-083: Kubernetes/Helm staging**
  - Depends on: TSK-081, TSK-082.
  - Acceptance and verification: Readiness, resource limits, secrets, private services and rollback.
- [ ] **TSK-084: GitOps and infrastructure experiment**
  - Depends on: TSK-083.
  - Acceptance and verification: Reproducible configuration, cost and teardown documented.
- [ ] **TSK-085: Load and concurrency experiments**
  - Depends on: TSK-083, TSK-084, TSK-072, TSK-073, TSK-074, TSK-075, TSK-076.
  - Acceptance and verification: Record workload/hardware, latency and zero oversell/duplicate checks.
- [ ] **TSK-086: Failure injection experiments**
  - Depends on: TSK-085.
  - Acceptance and verification: Worker crash, payment timeout, dependency outage; recovery evidence.
- [ ] **TSK-087: Backup and restore drill**
  - Depends on: TSK-085, TSK-086.
  - Acceptance and verification: T14; restore verified against expected records.
- [ ] **TSK-088: Operational runbooks**
  - Depends on: TSK-087.
  - Acceptance and verification: Recovery, rollback, alerts and teardown instructions verified.
- [ ] **TSK-089: Portfolio demo and case study**
  - Depends on: TSK-087, TSK-088, TSK-077, TSK-078.
  - Acceptance and verification: Actual manual/AI journeys and measured evidence; no unsupported claims.

## Screen coverage index

This index is derived from design.md. Screen readiness is tracked by the owning task checkbox above, not by duplicate checkboxes. Cross-screen integrations may require later tasks.

| Route | Owning task |
|---|---|
| `/register` | TSK-008 |
| `/login` | TSK-009 |
| `/account` | TSK-010 |
| `/` | TSK-018 |
| `/flights` | TSK-019 |
| `/hotels` | TSK-020 |
| `/activities` | TSK-091 |
| `/activities/[id]` | TSK-091 |
| `/offers/[id]` | TSK-021 |
| `/offers/[id]/rooms/[roomId]` | TSK-021 |
| `/partner/catalog` | TSK-022 |
| `/partner/catalog/new` | TSK-023 |
| `/partner/catalog/[id]` | TSK-024 |
| `/partner/availability` | TSK-025 |
| `/partner/rates` | TSK-026 |
| `/partner` | TSK-027 |
| `/trips` | TSK-029 |
| `/trips/[id]` | TSK-030 |
| `/trips/[id]/checkout` | TSK-040 |
| `/bookings` | TSK-042 |
| `/bookings/[id]` | TSK-043 |
| `/partner/reservations` | TSK-048 |
| `/partner/reservations/[id]` | TSK-049 |
| `/admin/bookings` | TSK-051 |
| `/admin/bookings/[id]` | TSK-052 |
| `/admin/reconciliation` | TSK-053 |
| `/admin/reconciliation/[id]` | TSK-054 |
| `/admin/audit` | TSK-055 |
| `/admin/incidents` | TSK-056 |
| `/admin` | TSK-057 |
| `/planner` | TSK-072 |

## Progress recording

Record actual verification and limitations for each completed task. Do not invent dates or results. Optional experiments may be deferred explicitly; deferral is not implementation.

Transfers, mobile, live supplier integrations, multi-currency, multi-cluster, GPU serving and advanced ML require separate scope decisions. See [roadmap](todo.md#delivery-roadmap).
