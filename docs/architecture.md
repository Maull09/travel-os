# Architecture and engineering specification

## System architecture

### MVP logical architecture
```mermaid
flowchart LR
  U[Customer / Partner / Admin] --> W[Next.js web]
  W --> B[Go modular monolith]
  B --> P[(PostgreSQL)]
  B --> S[Simulated payment adapter]
  J[Background worker] --> P
  J --> S
  A[Python AI service - later] --> M[MCP adapter]
  M --> B
  W --> A
```

Core modules: identity, catalog, flight inventory, hotel inventory, pricing, trips, booking, payment, notification, audit. Modules own their tables and expose typed interfaces; cross-module changes use explicit application services. One database transaction is preferred when all state is local. External payment operations remain outside DB transactions.

### Target evolution
```mermaid
flowchart TD
  UI[Web / optional mobile] --> GW[API gateway]
  GW --> CORE[Business API]
  GW --> AI[LangGraph agent]
  AI --> MCP[MCP tools]
  MCP --> CORE
  CORE --> DB[(PostgreSQL)]
  CORE --> WF[Temporal workflows]
  WF --> SUP[Supplier / payment adapters]
  DB --> OUT[Outbox relay]
  OUT --> BUS[Kafka or Redpanda]
  BUS --> SEARCH[Search index]
  BUS --> DATA[Analytics / ML]
  BUS --> NOTIF[Notifications]
```

### Boundaries
Business API owns prices, availability, state transitions and authorization. Agent owns interpretation and proposals only. Search indexes are eventually consistent; checkout revalidates authoritative data. Temporal owns durable orchestration, not business invariants. Event bus transports facts; it is not the source of booking truth.

### Stack and evolution gates
MVP: Go (Chi proposed), SQLC or explicit SQL, PostgreSQL, Next.js/TypeScript, Docker Compose. AI: Python/FastAPI, LangGraph, MCP, Ollama or configured hosted provider, OR-Tools. Add Redis only for measured caching needs. Add Temporal for durable multi-step workflows, Kafka/Redpanda for independent consumers, OpenSearch/PostGIS for measured search needs. Kubernetes/Helm/Argo CD/OpenTofu after local correctness. Qdrant, ClickHouse, MLflow and mobile are optional extensions.

Do not split services merely to use gRPC. Split only when isolation, independent scaling or a learning experiment justifies it; document ownership and failure semantics. See [decisions](architecture.md#architecture-decision-records).

---

## Architecture decision records

All entries are proposed baseline decisions for the starter project. Supersede rather than silently edit accepted decisions.

| ADR | Decision | Rationale / trade-off |
|---|---|---|
| 001 | Modular monolith first | Simplifies correctness and debugging; extraction deferred |
| 002 | PostgreSQL authoritative inventory | Atomic transactions and constraints; Redis is not inventory truth |
| 003 | Integer IDR, UTC instants, local hotel dates | Avoid float rounding and timezone ambiguity; multi-currency deferred |
| 004 | Synthetic suppliers and payments | Reproducible, no external cost or real transaction risk |
| 005 | Shared manual and agent business API | Consistent permissions and invariants |
| 006 | Explicit immutable approval | Prevents agent or stale quote from authorizing changed transactions |
| 007 | Transactional outbox, at-least-once consumers | Avoid dual-write inconsistency; deduplication required |
| 008 | Durable saga only when crossing boundaries | Local ACID first; compensation is not atomic rollback |
| 009 | Deterministic optimizer | LLM interprets preferences, solver validates feasibility |
| 010 | Infrastructure added incrementally | Avoid operating unused components; document measurable purpose |
| 011 | Go core, Python AI, TypeScript UI | Learning breadth; increased build and contract complexity |
| 012 | Payment unknown state requires reconciliation | Avoid duplicate capture or premature inventory release |
| 013 | Phase 3 keeps PostgreSQL dispatch and provides a Temporal runner | Exercise durable orchestration with shared business transactions. Defer a broker until independent consumer or lag requirements justify one. |
| 014 | Proposed Phase 4 extension uses local activity inventory with the shared trip and checkout services | Supports one itinerary and atomic flight, hotel and activity holds in PostgreSQL |
| 015 | Keep the planner behind the authenticated web gateway and create a proposed draft atomically in the core | The planner reads scoped MCP offers. The core estimates all selections inside the draft transaction and rolls it back if inventory or the total changes. Checkout owns quotes, consent and booking. |

### ADR template
ID, date, status, context, options, decision, consequences, validation, supersedes. Record unresolved issues as proposed, not accepted.

---

## Domain model

### Aggregates
Identity: User, Role, Partner, Membership. Flight: Airport, Airline, FlightInstance, FareClass, FlightInventory. Hotel: Property, RoomType, RatePlan, RoomNightInventory. Activities extension: Activity, ActivityPackage, ActivitySlot and ActivityInventory. Trip: TripDraft, TripItem, Traveler. Commerce: Quote, QuoteLine, Approval, Booking, BookingItem, ReservationHold, PaymentAttempt, Refund. Operations: OutboxEvent, AuditEvent, ReconciliationCase.

### Invariants
- INV-01: capacity >= held + sold; all quantities nonnegative.
- INV-02: flight inventory keyed by flight instance and fare class; no seat-map assignment in MVP.
- INV-03: hotel inventory keyed by room type and local date; reserve every night in [check-in, checkout) atomically.
- INV-04: confirmed booking requires all items confirmed and payment capture verified.
- INV-05: quote total equals immutable server-calculated lines; currency IDR; no floating point money.
- INV-06: approval belongs to actor, operation, quote digest, expiry and one logical checkout.
- INV-07: retries cannot create duplicate holds, bookings, capture or refunds.
- INV-08: partner and customer resource access is ownership-scoped.
- INV-09: expired or cancelled holds cannot be confirmed; late payment triggers reconciliation.
- INV-10: refund total cannot exceed captured amount.
- INV-11: an activity reservation consumes the validated attendee quantity from an authoritative slot inventory pool. Packages sharing a physical slot consume the same pool. Combined checkout acquires required flight, hotel and activity units in one local transaction.

### Time model
Store flight departure/arrival as UTC instants with airport IANA timezone for display. Hotel dates are local calendar dates. Store activity slot bounds as UTC instants and show the venue IANA timezone, local validity date and check-in or meeting time. Validate date ranges, occupancy and attendee eligibility before quoting. Use an injected clock in tests.

### State ownership
Booking state is separate from reservation and payment states. Never infer payment success from booking status or client callback. See architecture.md#booking-and-payment-engineering for transitions.

---

## Database design

PostgreSQL is the authoritative transactional store. Migrations implement the baseline, identity, partner catalog and rate schedules, and owned trip drafts. The commerce schemas below are proposed.

| Table | Key / important columns |
|---|---|
| users, partners, memberships | UUID user and partner PKs; composite membership PK (user_id, partner_id) |
| sessions | SHA-256 token digest PK; user FK and absolute expiry |
| airports | Unique codes; PostgreSQL-validated IANA timezone |
| catalog_offers | Tenant and partner kind FK, draft/published/archived state, optimistic version |
| flight_instances | airline, origin, destination, departure_at, arrival_at |
| flight_inventory | unique(flight_instance_id, fare_class); capacity, held, sold, version |
| properties, room_types, rate_plans | partner/property FK, timezone, occupancy, optional property introduction and stay hours, room description, bed setup, area, view and room facilities |
| room_night_inventory | unique(room_type_id, stay_date); capacity, held, sold, version |
| catalog_rates | Flight inventory or room FK, non-overlapping local date ranges, integer IDR, optimistic version and archived flag |
| trips, trip_items | owner FK, revision, typed offer reference |
| quotes, quote_lines | trip revision, amount_minor, currency, expires_at, digest |
| approvals | actor, quote, operation, digest, expiry, consumed_by |
| bookings, booking_items | owner, quote, status, version |
| reservation_holds, hold_lines | booking item, expiry, status, inventory reference, quantity |
| payment_attempts | booking, operation, provider_ref, idempotency_key, status, amount |
| refunds | payment FK, amount, status, idempotency_key |
| idempotency_records | unique(actor_id, operation, key), request_hash, response/resource |
| outbox_events, inbox_events | event UUID; consumer/event unique for deduplication |
| audit_events, reconciliation_cases | actor, resource, outcome, timestamps |

### Atomic reservation example
```sql
UPDATE flight_inventory
SET held = held + $2, version = version + 1
WHERE id = $1 AND $2 > 0 AND capacity - held - sold >= $2
RETURNING id;
```
Zero rows means unavailable. Insert hold records in the same transaction. Hotel: lock required nightly rows in deterministic date order, verify every row and capacity, update all or roll back. For multi-item local checkout use one transaction with consistent lock order. Release/confirm only from eligible hold state using conditional updates in the same transaction. Expiry worker claims rows with bounded batches and rechecks state; never release unresolved paid inventory blindly.

### Constraints and indexes
CHECK capacity >= 0 AND held >= 0 AND sold >= 0 AND held + sold <= capacity; positive quantities; nonnegative money; unique provider operation references and idempotency scopes; FKs. Index flight route/departure, room type/date, booking owner/created_at, active hold expiry, outbox unpublished rows. Use EXPLAIN ANALYZE on synthetic workloads before adding indexes. Avoid cross-tenant query leakage.

### Migration policy
Versioned forward migrations, test fresh install and upgrade, use expand/contract for incompatible changes. Backup and restore before destructive operations. No destructive migrations against unknown environments.

---

## REST API contract (proposed)

Prefix `/api/v1`. JSON, UTC ISO-8601 timestamps, YYYY-MM-DD local stay dates, integer IDR amounts. Generate OpenAPI from agreed contracts during implementation. Authenticated identity comes from verified session/token, never request user_id.

| Method and path | Purpose |
|---|---|
| GET /flights | origin, destination, departure_date, adults, cursor |
| GET /hotels | destination, check_in, check_out, guests, cursor |
| GET /offers/{id} | Offer detail and freshness |
| POST /trips | Create draft |
| PATCH /trips/{id} | Edit draft with expected revision |
| POST /trips/{id}/quotes | Immutable quote |
| POST /quotes/{id}/approvals | Explicit authenticated approval via UI |
| POST /bookings | Checkout using quote and approval IDs |
| GET /bookings/{id} | Current booking/payment/recovery status |
| POST /bookings/{id}/cancellations | Approved cancellation request |
| GET /bookings | Own bookings, cursor pagination |
| PUT /partner/inventory/{id} | Tenant-scoped capacity update with version |
| POST /webhooks/payment | Verified simulator event, deduplicated |
| GET /health/live | Process liveness |
| GET /health/ready | Required dependency readiness |

The [marketplace API contract](../services/core/catalog/openapi.yaml) covers implemented catalog and discovery routes. Catalog writes lock and verify the session and partner membership in the same transaction. Draft writes and publish/archive use optimistic versions. Archiving hides the offer from public search while preserving its catalog and inventory rows. Search returns only published offers. Flight dates use the departure airport timezone, and hotel occupancy and availability are checked for every night of the exclusive-checkout range.

The published offer overview includes property house rules and curated sample reviews. Each review sample belongs to one property or airline and has a score from 1 to 5. The demo seed is the only source of these samples. The catalog exposes no public write endpoint for reviews.

Public catalog and search pages return the total count and page rows from one read-only snapshot. Hotel listings can request the cheapest eligible room per property before pagination. Return-flight search applies the selected outbound arrival as an inclusive departure cutoff before counting and paging.

Hotel discovery accepts a destination and returns optional starting nightly prices from available inventory within 30 property-local nights. Use the scheduled rate when present and the base rate otherwise. Discovery and dated search aggregate property review samples for cards. Dated offer and trip pricing continue to use the requested stay.

Partner inventory changes preserve held and sold quantities. PostgreSQL excludes overlapping active rate ranges for the same fare or room. Rates use local start dates and exclusive end dates. Flight search applies the departure-date rate. Hotel search sums the effective rate for each night and displays the lowest nightly rate as a starting price.

Public cabin comparison applies departure-date rates, includes optional baggage allowances, and supplies an estimated party total only for an available quantity. Hotel offer detail returns its effective dated rate for each night per room. The stay total uses those same rates and the validated room count.

Base room rates and cabin inventory can record refund and reschedule eligibility, breakfast or meal inclusion, and included services. The public overview exposes standard room rate details before dates. A dated cabin or room night uses the active scheduled rate terms when present, with base inclusions omitted for that override. Group dated nights by their effective terms and inclusions in the offer UI. Quote, refund and reschedule execution remain governed by their own booking workflows.

Alternative rates in `rate_options` belong to one room type or to one flight and cabin. Each has its own terms and integer IDR adjustment per room-night or seat. The catalog applies that adjustment to each effective dated unit and excludes options outside the supported price range. Packages share the existing room-night or cabin inventory. The trip selection stores the optional `rateOption` ID and the server snapshots the revalidated package and amount using the current stay, cabin and party. Selections with no option ID use the base rate.

The [trip API contract](../services/core/trips/openapi.yaml) captures owned drafts and their revisioned items. Offer selection and traveler-count changes recheck availability with the current catalog and save integer-IDR estimates from the server. Draft edits transact with the parent revision and preserve item snapshots for display. Quotes reprice the selected items. Drafts never create inventory holds.

The [checkout API contract](../services/core/commerce/openapi.yaml) binds the current trip revision, fictional traveler details, IDR line totals, terms and expiry in an immutable quote. Approval is customer-scoped and consumed once by a persisted idempotent booking request. A local hold locks the required inventory rows in a stable order. On verified capture the worker converts a valid hold to sold and confirms the booking in the same PostgreSQL transaction. Expired holds release once. A capture observed after expiry schedules an idempotent refund and leaves the booking expired.

### Example checkout
```json
{"quote_id":"uuid","approval_id":"uuid"}
```
Header `Idempotency-Key` required on transactional POSTs. Same actor/operation/key and same payload returns same logical result; different payload returns 409. Return 202 with booking ID and status URL for pending workflows. Quote includes line items, total_minor, currency, expires_at, trip_revision and digest. Approval is created by authenticated UI, not by an agent tool.

### Errors
```json
{"error":{"code":"INVENTORY_UNAVAILABLE","message":"Selected offer is unavailable","request_id":"uuid","retryable":false}}
```
400 malformed, 401 unauthenticated, 403 forbidden, 404 absent or concealed foreign resource, 409 conflict/stale quote, 422 invalid business constraint, 429 rate limit, 503 dependency unavailable. Do not expose internal traces. Use stable error codes and contract tests.

---

## Booking and payment engineering

### Lifecycle
Booking: DRAFT -> PENDING_RESERVATION -> HELD -> PAYMENT_PENDING -> CONFIRMING -> CONFIRMED -> COMPLETED. Alternative states: EXPIRED, FAILED, RECOVERY_PENDING, CANCEL_PENDING, CANCELLED. Payment: CREATED -> AUTHORIZED -> CAPTURED; alternatives DECLINED, UNKNOWN, VOIDED, REFUND_PENDING, REFUNDED. Hold: ACTIVE -> CONFIRMED or RELEASED/EXPIRED. Terminal transitions are guarded; refunds may be partial and tracked separately.

### Checkout workflow
1. Validate identity, immutable quote, approval, expiry, trip revision and idempotency. Persist booking and consume approval for that logical booking atomically.
2. Revalidate offers and atomically hold all local inventory. If unavailable, fail without charging. Proposed hold TTL: 10 minutes, configurable.
3. Persist payment operation intent and authorize simulated payment using stable provider idempotency key.
4. Queue capture after verified authorization. Keep the local hold active until capture evidence is available or the hold expires. Release holds and void authorization after a definitive failure.
5. On verified capture, confirm the booking and convert the still-valid local hold to sold in one transaction. An expired hold stays released. Schedule a refund for any late capture.
6. Publish outbox events and generate simulated vouchers in their respective roadmap tasks.

### Failure handling
| Failure | Required response |
|---|---|
| Hold fails | Roll back local transaction; release earlier remote holds if distributed |
| Authorization declined | Release holds, mark failed |
| Authorization timeout | Mark unknown; query provider before retry/release |
| Hold expires before confirmation | Do not confirm; void authorization or reconcile capture |
| Confirmation fails | Compensate confirmed items and release remaining holds; void authorization |
| Capture definitively fails | Cancel confirmed inventory and void authorization if possible |
| Capture outcome unknown | Recovery pending. Observe the same durable simulator attempt. Release the hold on expiry and compensate if capture is later verified. |
| Late capture after expiry | Reconcile and refund if no valid reservation; never resurrect expired booking |
| Compensation fails | Durable retry, then manual reconciliation with audit trail |

Cancellation: validate policy, calculate refund deterministically, require approval, cancel inventory according to policy, issue idempotent refund, reconcile unknown result. Do not promise refund until verified. Simulated provider supports decline, timeout-before-effect, timeout-after-effect, duplicate webhook and delayed success.

### Distributed phase
Use Temporal workflow per booking ID, activities idempotent, stable operation keys, bounded retry policies, explicit compensation. Workflow replay must remain deterministic; external I/O belongs in activities. Local database transactions remain the correctness mechanism. Test worker crash after provider effect but before activity completion.

Phase 3 uses an opt-in Temporal runner with the same payment and inventory services as the local runner. PostgreSQL holds the authoritative payment intent and due time. The outbox consumer enables dispatch, and the Temporal runner starts or reuses a workflow for the booking. An activity selects the due attempt and invokes the simulator and evidence reconciliation in separate activities. Repeated activity delivery uses the existing attempt ID. Unknown attempts only reconcile persisted evidence. Hold expiry continues in PostgreSQL when Temporal is unavailable, and outstanding attempts remain discoverable for dispatch.

---

## Activities and combined itinerary (proposed Phase 4 extension)

Extend the Go catalog and trip modules with a typed activity item. Add forward migrations for published activity metadata, packages, scoped slot inventory, attendee-category IDR rates and policy versions. A fixed-date admission slot covers its local visit window. A scheduled package uses a published start/end and meeting time. Several packages may reference one capacity pool for the same occurrence. Price and capacity use authoritative server records. The proposed public API exposes GET /activities and GET /activities/{id} under /api/v1. Define their dated search, detail and selection contracts in OpenAPI before implementation.

Migration 18 adds activity offers, packages, policy versions and physical slot pools. Each slot/package link stores adult and optional child rates and a policy version. `GET /api/v1/activity-slots` returns bounded dated candidates for the planner and supports revalidation by exact package and slot. Combined checkout locks flight seats first, then hotel nights, then activity slots. Each resource group uses a stable ID order. Whole-booking cancellation uses the most restrictive cutoff and calculates fees from the captured quote. Activity percentage fees round up to an integer IDR. A voucher is issued only after confirmed capture and becomes unavailable when cancellation starts.

Persist immutable activity selections in the trip and booking flow using activity, package and slot IDs, participant-category quantities and a separate planned time when applicable. Validate ownership, local dates, participant rules, permitted visit window and relevant schedule conflicts on the server. Use the same quote and approval binding for all three product types. Bind reserved slot, quantities, amount and policy version to quote lines. A changed selection or price requires fresh approval.

Acquire all local holds using a consistent resource and row lock order across flight seats, hotel nights and activity pools. On any unavailable unit, roll back the reservation transaction before payment authorization. Share hold expiry, unknown-payment reconciliation and idempotency with existing bookings. Generate a simulated voucher per confirmed activity item after verified payment capture, with approved validity, venue and redemption instructions. The initial extension uses eligible whole-booking cancellation with per-item policy and fee breakdown. Scope, refunds and any unresolved outcomes follow the shared cancellation workflow.

Seed synthetic venues, fixed-date and timed-slot experiences, shared-capacity packages and deterministic prices/policies. Real provider adapters and separately scoped supplier workspaces remain future decisions.

---

## Events and asynchronous processing

MVP: PostgreSQL transactional outbox plus worker. Later: Kafka or Redpanda if independent consumers justify it. Write event and business change in the same transaction. Relay may publish twice; consumers deduplicate by event_id and consumer name in the same transaction as their side effect where possible.

Booking, hold, and payment facts enter the outbox through database triggers. The relay claims due rows with row locks and commits the checkout inbox receipt and payment dispatch flag together. A rolled-back claim stays eligible for another worker. Unsupported events enter the dead-letter table immediately. Other consumer errors retry with bounded backoff up to five attempts. Inspect failures by event UUID in `outbox_dead_letters`. Event records contain booking and payment attempt references and omit traveler, contact, and payment payloads.

```json
{"event_id":"uuid","type":"booking.confirmed","schema_version":1,"aggregate_id":"uuid","aggregate_version":5,"occurred_at":"2027-01-01T00:00:00Z","correlation_id":"uuid","payload":{"booking_id":"uuid"}}
```

Events: booking.created, reservation.held, reservation.expired, payment.authorized, payment.captured, payment.failed, booking.confirmed, booking.cancelled, refund.completed, inventory.updated, price.changed. Partition by aggregate ID when using a broker; no global ordering guarantee. Consumers reject or reconcile stale aggregate versions. Keep PII out of events. Use bounded retries, dead-letter records, replay tooling and audit. Notification failures do not undo confirmed bookings. Monitor outbox age, consumer lag and retry counts.

---

## Search and synthetic data

### Search evolution
Start with PostgreSQL filters and indexes. Add PostGIS for geographic radius, OpenSearch for faceted/full-text search, optional vector retrieval for semantic descriptions only when justified by benchmark. Apply structured constraints, rank candidates, then revalidate live inventory and prices. Search index is never checkout truth.

### Synthetic generator
Seeded deterministic generator for airports, airlines, flight instances, fare inventory, properties, room types, nightly rates, customers and historical events. Use fictional identities and clearly labeled synthetic offers. Initial development: 30 airports, 10 airlines, 1,000 flights, 500 hotels, 50,000 room-night records; scale 10x/100x only as hardware permits. Validate referential integrity, timezone/date consistency, occupancy, nonnegative capacity and realistic distribution. Generate demand spikes, cancellations, delays, price changes and provider failures. Record seed and generator version.

### Analytics
Consume booking/payment/inventory events into derived tables. Start with PostgreSQL reporting; ClickHouse optional. Track conversion, occupancy, cancellation, revenue and agent usage with defined denominators. External Amadeus, OSM and routing integrations are deferred until access, license and costs are verified.

---

## Infrastructure and delivery

### Environments
Phase 0 runs the web, Go API, PostgreSQL and the migration job in Docker Compose. The web and API bind to loopback on the host. PostgreSQL stays on the Compose network. Later phases add the worker, simulated payment adapter and optional AI profile. Staging uses isolated credentials and data with the same container images. Public demos require explicit approval and security review.

### Target deployment
K3s or Kubernetes with Helm, ingress/TLS, network policies, resource requests/limits, readiness/liveness, persistent volumes and backup. OpenTofu/Terraform for provisioned infrastructure, Argo CD for GitOps, GHCR for images. Start with one cluster; multiple virtual nodes on one host are not physical HA. Managed database or tested PostgreSQL operator is optional. Use external secret manager only when needed; never commit secrets. GPU serving optional, CPU/hosted model acceptable.

### CI/CD
Lint -> unit -> integration with real PostgreSQL -> build -> dependency/container scan -> publish immutable image -> staging deploy -> E2E smoke -> approved promotion. Pin dependencies and image digests where practical. Roll back application images; migrations need compatible rollback strategy. CI must not require paid cloud or live travel API.

### Operational requirements
Document CPU/RAM/disk, dataset and load configuration. Set timeouts and resource budgets for AI separately. Backup PostgreSQL and artifacts, test restoration; record measured RPO/RTO. Infrastructure changes must include teardown instructions and cost estimate before provisioning paid resources. No cloud resources created by this documentation.

---

## Security and privacy

| Threat | Control / test |
|---|---|
| Cross-tenant access | Ownership-scoped queries; negative tests for customer and partner IDs |
| Forged identity | Verified sessions/tokens, secure cookies, CSRF protection where applicable |
| Price tampering | Server quote, immutable digest, revalidation |
| Overselling | DB constraints and atomic holds |
| Duplicate payment | Stable idempotency keys, reconciliation |
| Forged webhook | Signature verification, replay protection and deduplication |
| Prompt injection | Untrusted content isolation, tool allowlist, server authorization |
| Approval replay | Expiry, action/actor/digest binding, one logical operation |
| PII leakage | Synthetic data, redacted logs/traces, minimal model context |
| Secret exposure | Environment/secret manager, secret scanning, no credentials in repo |
| Abuse | Rate limits, bounded input/result sizes, request deadlines |
| Supply chain | Dependency pinning, scanning, least-privilege CI |

Use simulated payment tokens only; never collect real card data. Admin reconciliation requires explicit role and audit. TLS for deployed environments, restricted internal network access, retention/deletion policy for demo data. Audit actor, operation, resource, correlation ID and outcome without sensitive payloads. Document threat model changes before exposing new tools or public endpoints.

Phase 1 identity uses salted PBKDF2-SHA256 with 600,000 iterations and opaque 12-hour sessions. PostgreSQL stores token digests. The host-only cookie is HttpOnly and SameSite Strict, and it is Secure when `WEB_ORIGIN` uses HTTPS. Next.js proxies same-origin account requests. Go validates the configured origin for mutations and reads current roles and memberships from PostgreSQL. The local monolith bounds password work per process. Public exposure would require shared login throttling and expired-session cleanup. See the [identity API contract](../services/core/identity/openapi.yaml).

---

## Observability and reliability

Instrument structured logs, request/correlation IDs, traces across API/worker/agent and metrics. OpenTelemetry, Prometheus, Grafana; Loki/Tempo optional. Never log raw traveler data, tokens, approval secrets or model prompts containing PII.

| Indicator | Proposed lab target |
|---|---|
| Search P95 | <=300 ms |
| Inventory check P95 | <=100 ms |
| Hold P95 | <=500 ms |
| Concurrent hold test | 1,000 attempts |
| Overselling / duplicate capture / unauthorized execution | Zero in test suite |
| Agent first token | <=2 s where streaming supported |
| Agent plan completion | <=30 s |

Targets are hypotheses, not achieved SLOs. Define denominator and workload before measuring. Track booking success excluding expected business rejection, payment unknown age, hold expiry backlog, outbox age, DB pool saturation, tool errors, agent token cost and solver feasibility.

### Runbooks
Payment unknown: inspect operation ID, query simulator, reconcile before retry, preserve inventory until outcome resolved. Inventory discrepancy: stop affected writes, compare holds/sold ledger, repair only with audited action. Outbox backlog: inspect relay/consumer, retry safely, verify deduplication. AI outage: disable planner or use configured fallback; keep manual path. DB failure: restore from tested backup, verify invariants before reopening writes. Record incident timeline, impact, root cause, recovery and follow-up.

---

## Developer workflow

Proposed monorepo layout (create directories only when needed):
```text
travel-os/
  AGENTS.md
  apps/web/              # customer, partner, admin routes
  services/core/         # Go modules and API
  services/worker/       # expiry, outbox, reconciliation
  ai/agent/              # Python, later
  ai/mcp/                # scoped adapter, later
  ai/optimizer/          # deterministic solver
  data/generators/
  infrastructure/compose/
  infrastructure/helm/   # later
  infrastructure/terraform/
  tests/integration/
  tests/e2e/
  tests/load/
  docs/
  .github/workflows/
```

Phase 0 pins Go in `services/core/go.mod` and Node in `.node-version`. See the [README](../README.md#run-locally) for the Compose startup and verification commands. The versioned SQL migrations run in order before the API starts. Identity test fixtures run only against disposable verification stacks. No global installs or destructive resets without approval. Prefer typed contracts, small modules, explicit dependencies and integration tests over generic abstractions.

Commit coherent vertical slices. Keep README setup reproducible from clean checkout. Keep ADRs, benchmark methodology/results and runbooks in this document; do not add standalone Markdown files without approval. Mark synthetic data and demo behavior in UI and README.

---

## Testing and acceptance

Unit tests: price arithmetic, state transitions, dates, policy, optimizer constraints. Integration: real PostgreSQL transactions/migrations, ownership, concurrent holds, idempotency, outbox. Contract: OpenAPI and MCP schemas, payment adapter. E2E: manual search-to-confirmation, partner update, cancellation, AI draft-to-approved checkout. Use injected clock and seeded fixtures.

| Test ID | Scenario | Pass condition |
|---|---|---|
| T01 | 1,000 concurrent attempts for 100 seats | <=100 successful holds; no negative inventory; account for every result |
| T02 | Hotel stay with one unavailable night | No nightly inventory changes |
| T03 | Same checkout key repeated | One booking and logical capture |
| T04 | Same key different payload | Conflict, no new side effect |
| T05 | Expired quote/approval | Reject, no payment |
| T06 | Timeout after capture effect | Reconcile, no duplicate capture |
| T07 | Late webhook after expiry | No resurrection; reconciliation |
| T08 | Worker crash during saga | Resume safely, invariants hold |
| T09 | Duplicate outbox event | One logical consumer effect |
| T10 | Cross-tenant resource access | Denied without data leakage |
| T11 | Agent prompt injection/unauthorized tool | No unauthorized write |
| T12 | Infeasible itinerary | No invalid accepted plan |
| T13 | AI unavailable | Manual checkout remains functional |
| T14 | Backup restore | Verified data and documented recovery time |
| T15 | Cancellation/refund retry | Refund <= captured; no duplicate refund |
| T16 | Last activity capacity contested and combined checkout loses a slot | Capacity never oversells across packages; a rejected trip leaves no flight/hotel hold or charge |
| T17 | Activity overlaps airport timing or fails attendee eligibility | Server and planner identify the conflicting slot using venue-local display and UTC interval checks |
| T18 | Activity slot, quantity or rate changes after review | Old quote/approval fails; customer reviews a fresh combined quote before payment |
| T19 | Confirm or cancel a combined booking | Per-item vouchers follow verified capture; cancellation uses recorded policy and refund remains idempotent |
| T20 | Complete a combined itinerary manually and with the planner | Both flows use identical trip, quote, approval and checkout services; manual flow works during AI outage |

Use Go test, pytest, Testcontainers, Playwright and k6 as phases require. Load test with dataset size, concurrency, duration, hardware, cache state, errors and latency percentiles recorded. Compare correctness before throughput. Chaos experiments only in isolated test environments. No benchmark claims until measured.

## UI contract extensions (proposed)
The expanded design requires authenticated profile/session endpoints, own trip list/delete, partner catalog CRUD/publish/archive/rates and reservation reads, admin scoped booking/audit/reconciliation reads and audited retry, voucher retrieval and cancellation quote/approval. Define exact REST methods, payloads and authorization in OpenAPI before implementing each vertical slice; these are additions to the proposed API table, not existing endpoints. Public search exposes only published offers. No generic admin state mutation. Use existing ownership, revision, idempotency and immutable approval invariants.
