# Product requirements

## Vision
A travel marketplace that works manually and through an authorized AI planner. Travelers can build a day-by-day itinerary, compare flights, stays and activities, and take the selected items through one booking flow. The learning focus is time-dependent inventory, multi-product transactions, optimization and reliable infrastructure.

## Scope
The Phase 2 MVP includes synthetic flights and hotels, trip drafts, quotes, holds, simulated payment, confirmation, cancellation and operations. Phase 3 adds durable workflows. Phase 4 delivers the flight-and-hotel planner first, followed by a planned Activities and itinerary extension that supports all three products end to end. Transfers, standalone package products, recommendations, analytics and mobile remain later scope. Real supplier adapters require separate approval.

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
- PR-02: combine flights and hotels into a trip and validate traveler count and date compatibility. The Phase 4 extension adds activities to the same draft and validates participation, local schedules and conflicts.
- PR-03: quote total, line items, currency, expiry and cancellation rules; reprice only with fresh approval.
- PR-04: reserve all required inventory without overselling; release expired holds.
- PR-05: simulate payment authorization/capture/refund and reconcile unknown outcomes.
- PR-06: generate confirmation and voucher only after confirmed inventory and captured payment.
- PR-07: partner updates are tenant-scoped and cannot reduce capacity below held plus sold units.
- PR-08: agent proposes feasible plans and cannot bypass authorization.
- PR-09: conventional UI remains usable if AI is unavailable.
- PR-10: expose booking status and recovery state without leaking other users' data.
- PR-11: offer seeded activities with selectable packages, fixed dates or time slots, attendee counts and explicit inclusions, eligibility and voucher terms. Let travelers add, replace or remove activities in a day-by-day itinerary and take the selected flights, hotels and activities through the shared quote, approval, booking and voucher flow.

Non-goals: real travel sales, real card handling, live airline ticket issuance, production SLA, regulatory certification, unrestricted agent execution.


## Detailed capability and permission matrix
The following expands PR-01–11. Public browsing is a proposed UX decision. Authentication is mandatory for persistent drafts and transactions. Enforce permissions on the server and deny access by default.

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

The initial activity catalog and attendee capacity come from operator-managed demo fixtures. Customer and agent access follows the existing trip and booking permissions. Supplier-facing activity management requires a separate contract and scope decision.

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
| Activities and itinerary | Browse dates and slots, add an activity manually or from a planner proposal, validate a day-by-day itinerary and book selected items together through simulated checkout | 4 extension |
| Transfers, mobile and real supplier integrations | Later scope with dedicated approval for real supply | Deferred |

## Activities and itinerary scope

- Start with fixed-date admission and scheduled experiences in seeded destinations. Each published activity has a venue or meeting point, local timezone and operating information, package terms, duration or visit window, participant eligibility and reservable capacity. A dated ticket can have a separate planned visit time in the itinerary. Flexible-date vouchers are later scope.
- Show timing by destination day, including overnight flight arrival, check-in/out, activity meeting time and transfer buffers. Customers can compare alternatives, keep flight/hotel selections while replacing an activity, and opt in to activities as part of a plan. Missing eligibility or transfer data stays visible until resolved.
- A customer may book approved flights, stays and activities in one simulated transaction. Review price, required attendees and cancellation terms per item before approval. The booking exposes item status and eligible simulated vouchers with activity date/slot, venue and redemption instructions. Cancellation and estimated refund derive from the policies and scope shown to the customer at approval.

## Product acceptance scenarios
- Guest searches a route, opens an offer, signs in, and returns to the selected offer without losing search parameters.
- Customer combines outbound/return flights and a hotel; mismatched dates or occupancy block quote creation with actionable feedback.
- Two customers compete for the final unit; only one succeeds, and the other is not charged.
- A price changes after review; old approval is invalidated and the new total requires confirmation.
- Payment timeout remains processing until reconciliation; refreshing does not duplicate checkout.
- Partner cannot reduce capacity below held plus sold, access another tenant, or modify historical confirmed prices.
- Customer cancels an eligible booking only after reviewing the refund quote; unknown refund remains pending.
- AI cannot approve its own transaction; manual search and booking remain available during AI outage.
- A traveler requests a Bali itinerary with return flights, two hotel nights and a scheduled experience. Replacing the experience preserves the rest of the draft. The traveler reviews one quote, approves it and retrieves the confirmed flight, stay and activity documents from the booking.
- An activity conflicts with arrival or loses its last available unit. The planner or manual editor identifies the affected item and offers an explicit change. A rejected combined checkout creates no partial reservation or charge.

## Success criteria
A complete manual flight-and-hotel booking and cancellation is demonstrable using seeded data. All published UI actions work or are explicitly disabled with a reason. Phase 4 adds a comparable agent-assisted journey. The extension passes manual and AI journeys for a combined flight, hotel and activity itinerary using simulated inventory, payment, confirmations and cancellation.
