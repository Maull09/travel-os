# Product requirements

## Vision
A travel marketplace that works without AI and supports the same operations through an authorized AI travel planner. The learning focus is time-dependent inventory, multi-product transactions, optimization and reliable infrastructure.

## Scope
MVP: synthetic round-trip or one-way flights, hotel room types, date-based availability, trip drafts, quotes, holds, simulated payment, confirmation, cancellation, customer and partner interfaces. Admin can inspect and reconcile failed workflows. Phase 3 adds durable workflows; phase 4 adds AI planning. Later: activities, transport, packages, recommendations, analytics, mobile and real supplier adapters (only after separate approval).

## Roles
| Role | Allowed operations |
|---|---|
| Customer | Search, manage own trips, approve booking/payment/cancellation |
| Airline partner | Manage own schedules, fare inventory and reservations |
| Hotel partner | Manage own property, rates and daily inventory |
| Admin | Inspect incidents and audit records; scoped reconciliation |
| Agent | Delegated customer permissions only |

## Requirements
- PR-01: search by origin, destination, dates, party size and price; return only matching offers.
- PR-02: combine flight and hotel into a trip; validate traveler count and date compatibility.
- PR-03: quote total, line items, currency, expiry and cancellation rules; reprice only with fresh approval.
- PR-04: reserve all required inventory without overselling; release expired holds.
- PR-05: simulate payment authorization/capture/refund and reconcile unknown outcomes.
- PR-06: generate confirmation and voucher only after confirmed inventory and captured payment.
- PR-07: partner updates are tenant-scoped and cannot reduce capacity below held plus sold units.
- PR-08: agent proposes feasible plans and cannot bypass authorization.
- PR-09: conventional UI remains usable if AI is unavailable.
- PR-10: expose booking status and recovery state without leaking other users' data.

Non-goals: real travel sales, real card handling, live airline ticket issuance, production SLA, regulatory certification, unrestricted agent execution.


## Detailed capability and permission matrix
The following expands PR-01–10. Public browsing is a proposed UX decision; authentication is mandatory for persistent drafts and transactions. Deny by default; enforce on the server, not only through hidden controls.

| Capability | Guest | Customer | Airline partner | Hotel partner | Admin | Agent |
|---|---|---|---|---|---|---|
| Browse published offers | Yes | Yes | Yes | Yes | Yes | Delegated read |
| Save/edit trip | No | Own | No | No | No | Own customer draft |
| Quote and approve checkout | No | Own | No | No | No | Quote only |
| Execute approved checkout | No | Own | No | No | No | Bound approval only |
| View booking/voucher | No | Own | Own flight items | Own hotel items | Scoped support | Own customer read |
| Cancel booking | No | Own, policy eligible | No | No | Reconciliation only | Bound approval only |
| Manage flight schedules/fares | No | No | Own tenant | No | Read for support | No |
| Manage hotel rooms/rates | No | No | No | Own tenant | Read for support | No |
| Change capacity | No | No | Own tenant | Own tenant | No | No |
| Inspect audit/recovery | No | No | Own operational records only | Own operational records only | Scoped | No |
| Retry reconciliation | No | No | No | No | Scoped, audited | No |

Partner accounts are seeded or provisioned by an operator in MVP; no public partner onboarding or self-assigned roles. Multi-role accounts switch workspace only when membership permits. Admin is not a universal impersonation role. Partner sees minimum fulfillment data, not customer payment details or other suppliers' items.

## Feature behavior and scope
| Feature | Required behavior | Phase |
|---|---|---|
| Discovery | Search flights one-way/round-trip and hotels independently; combine selected offers in a draft | 1 |
| Offer detail | Show fare/room terms, occupancy, local times, price basis and freshness | 1 |
| Partner catalog | Create/edit own draft offers, publish valid offers, archive from future search without deleting bookings | 1 |
| Trip management | Create, list, rename, edit, remove items; revision conflicts explicit | 1 |
| Checkout | Collect minimum fictional traveler data, review quote and terms, explicit approval, shared workflow | 2 |
| Booking management | Status, itemized confirmation, simulated voucher, policy-based cancellation/refund | 2 |
| Operations | Search failed workflows, inspect attempts, retry reconciliation safely | 2 |
| AI planner | Persistent conversation if implemented, structured preferences, alternatives, editable draft, shared checkout | 4 |
| Activities/transport/mobile | Not in MVP; no dead navigation or pretend booking | Deferred |

## Product acceptance scenarios
- Guest searches a route, opens an offer, signs in, and returns to the selected offer without losing search parameters.
- Customer combines outbound/return flights and a hotel; mismatched dates or occupancy block quote creation with actionable feedback.
- Two customers compete for the final unit; only one succeeds, and the other is not charged.
- A price changes after review; old approval is invalidated and the new total requires confirmation.
- Payment timeout remains processing until reconciliation; refreshing does not duplicate checkout.
- Partner cannot reduce capacity below held plus sold, access another tenant, or modify historical confirmed prices.
- Customer cancels an eligible booking only after reviewing the refund quote; unknown refund remains pending.
- AI cannot approve its own transaction; manual search and booking remain available during AI outage.

## Success criteria
A complete manual flight+hotel booking and cancellation is demonstrable using seeded data. All published UI actions work or are explicitly disabled with a reason. No real money, real tickets, fabricated availability or unsupported metrics. Phase 4 adds a comparable agent-assisted journey without duplicating transaction logic.
