# Product and interaction design

## Navigation
Customer: Search, Results, Trip, Checkout, My bookings, AI planner. Partner: Catalog, Availability calendar, Rates, Reservations. Admin: Bookings, Payment reconciliation, Audit, Incidents.

## Conventional flow
Search -> results -> offer detail -> trip draft -> quote -> review traveler details and cancellation policy -> approve checkout -> inventory hold -> simulated payment -> confirmation. Show pending status while processing; do not show success based on a browser redirect.

## Agent flow
Natural language -> structured preferences -> clarify missing required fields -> parallel search -> deterministic optimization -> proposal with alternatives -> quote review -> explicit approval -> shared checkout workflow -> status. Customer may edit the draft in either UI; editing invalidates the old quote/approval.

## Screen contracts
| Screen | Required information / states |
|---|---|
| Search | Dates, travelers, origin/destination, loading, empty, error |
| Results | Price basis, currency, availability freshness, filters, pagination |
| Trip | Itemized costs, schedule, conflicts, editable preferences |
| Checkout | Immutable quote, expiry, cancellation terms, explicit approval |
| Booking detail | Pending/confirmed/failed/expired, payment and refund status |
| Partner calendar | Local dates, capacity, held, sold, available, version conflicts |
| AI planner | Tool progress, grounded options, clarification, approval card |

## Failure UX
Expired quote: refresh and request new approval. Sold-out item: offer alternatives, never silently replace. Unknown payment: show processing and disable duplicate checkout. Partial failure: show recovery pending until compensation completes. AI unavailable: keep manual flow accessible.

Use responsive layouts, keyboard navigation, semantic labels, accessible focus and status announcements. No fake live availability or real payment branding. The approved visual design system is defined below.


## Design direction (approved)
Modern luxury travel, editorial minimalism and premium hospitality. Burgundy & Champagne is the shared visual identity. Use Playfair Display for editorial headings and Manrope for functional UI. Customer pages are photography-led; operational workspaces remain compact and neutral. Do not use teal/navy or Inter as the default theme.

### Color tokens
| Token | Value | Usage |
|---|---|---|
| primary | #702D40 | Primary CTA, active navigation |
| primary-hover | #582132 | Hover and pressed actions |
| on-primary | #FFFFFF | Text on burgundy |
| background | #FAF6EF | Page canvas |
| surface | #FFFFFF | Cards, forms, dialogs |
| champagne | #E8DAC5 | Selected panels, editorial accents |
| text | #302629 | Main text |
| muted | #78696C | Supporting text |
| border | #DED2C5 | Decorative separators |
| input-border | #9A8588 | Interactive control boundaries |
| focus | #702D40 | Visible focus ring |
| success | #286044 | Confirmed |
| warning | #80520A | Expiring or pending |
| danger | #B91C1C | Failed or destructive |
| info | #315EA8 | Informational status |

Use champagne with dark text, never white text. Status colors are semantic, not decorative; pair them with labels or icons. Use CSS custom properties and shared component variants rather than hardcoded colors. Verify WCAG 2.2 AA contrast for actual foreground/background pairs and interactive states. Use a visible 2px focus ring with offset. Disabled controls remain identifiable and explain unavailable actions where appropriate.

### Typography
| Element | Family | Size / line height | Weight |
|---|---|---|---|
| Editorial hero | Playfair Display | 40–72px / 1.1 | 500–600 |
| Marketing section title | Playfair Display | 28–40px / 1.2 | 500–600 |
| Functional page title | Manrope | 28–32px / 1.25 | 700 |
| Section title | Manrope | 20–24px / 1.3 | 700 |
| Card title | Manrope | 16–18px / 1.4 | 600–700 |
| Body | Manrope | 14–16px / 1.6 | 400–500 |
| Buttons and labels | Manrope | 14px / 1.4 | 600–700 |
| Caption | Manrope | 12–13px / 1.5 | 500 |

Use tabular numerals for prices, inventory and metrics; use system monospace for identifiers only. Load licensed font assets locally via Next.js font optimization where available; fall back to Georgia and system sans respectively. Avoid serif in dense tables, form labels, checkout totals and admin controls.

### Component and workspace styling
Use an 8px spacing grid, 8–12px control/card radii, restrained shadows and consistent outline icons with labels. Primary buttons are burgundy with white text; secondary buttons are outlined burgundy; tertiary actions use text; destructive actions use semantic danger. Define hover, pressed, focus, disabled and loading variants. Inputs use white surfaces and visible boundaries. Use champagne for selected tabs and AI proposal panels, not every card. Customer homepage uses destination photography and editorial headings; search results prioritize comparison; checkout prioritizes price and policy clarity. AI planner uses structured proposal cards and Manrope conversation text. Partner/admin use white tables, compact Manrope headings, burgundy active navigation and restrained champagne accents. Avoid fake supplier logos, ratings, urgency or live prices. Persistent “Demo marketplace · simulated bookings” indicator on checkout and vouchers. Preserve all existing page contracts and responsive rules.

### Layout and navigation
Desktop: max content width 1280px, 24px gutters, customer top navigation with logo, Flights, Hotels, My trips, My bookings, AI planner (phase 4), account menu. Partner/admin use separate workspace shell with sidebar and tenant indicator. Mobile: 16px gutters, compact header, menu drawer, stacked cards, filter sheet, sticky checkout CTA that does not cover content. At 768px collapse multi-column forms; at 1024px allow results sidebar and sticky trip summary. Support 320px width without horizontal overflow except labeled data tables. Use breadcrumbs on nested detail pages, meaningful document titles and a skip link. Hide deferred modules until implemented.

## Route inventory
Routes are proposed Next.js UI routes, not REST endpoints. All private routes enforce authentication and ownership on the server. Search state lives in URL parameters; sensitive traveler data never does.

| Route | Audience | Phase | Purpose |
|---|---|---|---|
| / | Public | 1 | Home and search entry |
| /flights | Public | 1 | Flight search/results |
| /hotels | Public | 1 | Hotel search/results |
| /offers/[id] | Public | 1 | Typed flight/hotel detail |
| /login, /register | Public | 1 | Customer authentication |
| /trips | Customer | 1 | Saved drafts |
| /trips/[id] | Customer | 1 | Trip editor |
| /trips/[id]/checkout | Customer | 2 | Quote and approval |
| /bookings | Customer | 2 | Booking history |
| /bookings/[id] | Customer | 2 | Status, voucher, cancellation |
| /account | Customer | 1 | Profile and sign out |
| /planner | Customer | 4 | AI conversation and proposal |
| /partner | Partner | 1 | Operational overview |
| /partner/catalog | Partner | 1 | Own offers |
| /partner/catalog/new | Partner | 1 | Create offer |
| /partner/catalog/[id] | Partner | 1 | Edit offer |
| /partner/availability | Partner | 1 | Capacity calendar |
| /partner/rates | Partner | 1 | Fare/rate management |
| /partner/reservations | Partner | 2 | Own reservation items |
| /partner/reservations/[id] | Partner | 2 | Fulfillment detail |
| /admin | Admin | 2 | Operations overview |
| /admin/bookings | Admin | 2 | Booking search |
| /admin/bookings/[id] | Admin | 2 | State and attempts |
| /admin/reconciliation | Admin | 2 | Recovery queue |
| /admin/reconciliation/[id] | Admin | 2 | Case detail |
| /admin/audit | Admin | 2 | Audit search |
| /admin/incidents | Admin | 2 | Failed workflow overview |

## Page specifications
Each action below requires server validation when it changes persistent state. Read-only filter changes update URL and reset pagination. Mutations show pending state and disable repeated submission; failed mutations preserve safe inputs. Buttons named here are required unless phase-gated.

### Home /
**Layout and components:** Hero with flight/hotel tabs, search form, seeded destination cards, demo notice and footer.

**Buttons and actions:** Search flights or hotels → validate and navigate to results; destination card → prefill destination; Sign in → login.

**Validation and states:** No promotional claims without data; destination cards hidden if no seed data.

### Flight results /flights
**Layout and components:** Editable search bar: one-way/round-trip, origin, destination, departure/return dates, adults, cabin; filters for stops, airline, price and departure window; sort and result cards with local times, duration, fare and price basis.

**Buttons and actions:** Swap airports; Search; Apply/Clear filters; Sort; View details; Select outbound then return for round-trip; Load more. Selection remains draft only.

**Validation and states:** Origin != destination; return >= departure; past dates rejected; empty results offer date/filter edits; stale selection revalidated.

### Hotel results /hotels
**Layout and components:** Destination, check-in/out, guests, rooms; filters for price, amenities and room type; cards with property, location, nightly and total stay price.

**Buttons and actions:** Search; Apply/Clear filters; Sort; View rooms; Load more.

**Validation and states:** Checkout > check-in; occupancy and all-night availability validated; no invented ratings.

### Offer detail /offers/[id]
**Layout and components:** Flight segment timeline or hotel gallery/room list; fare or rate conditions, cancellation policy, price breakdown and availability freshness.

**Buttons and actions:** Back to results; Select fare/room; Add to trip opens existing/new draft selector; Sign in if guest.

**Validation and states:** Unavailable offer disables Add; recheck on add; never imply a hold.

### Authentication /login and /register
**Layout and components:** Email/password forms, show password control, inline validation, demo-account guidance without exposing secrets.

**Buttons and actions:** Sign in; Create account; Switch form; return to safe internal path after success.

**Validation and states:** Generic invalid credential error; duplicate email handled safely; no self-assigned partner/admin role.

### Account /account
**Layout and components:** Own profile and workspace memberships; minimal display name/email.

**Buttons and actions:** Save supported profile fields; Switch workspace if authorized; Sign out.

**Validation and states:** No password reset or email change UI until backend support exists; session expiry returns to login.

### Trips /trips
**Layout and components:** Draft cards with name, route, dates, item count, updated time and estimated total.

**Buttons and actions:** New trip; Open; Rename; Delete draft with confirmation.

**Validation and states:** Empty state links to search; deleting draft never cancels a booking; conflict refresh.

### Trip editor /trips/[id]
**Layout and components:** Editable trip title, traveler count, selected flight/hotel cards, timeline, conflict panel and sticky itemized estimate.

**Buttons and actions:** Add flight/hotel; Replace; Remove; Save; Review checkout; Open planner in phase 4.

**Validation and states:** Every material edit increments revision and invalidates quote/approval; stale revision offers reload, not silent overwrite; incomplete draft can save but not checkout.

### Checkout /trips/[id]/checkout
**Layout and components:** Traveler details, immutable quote line items, currency, expiry countdown, cancellation terms, demo payment method and explicit consent.

**Buttons and actions:** Edit trip; Refresh quote; Review terms; Approve and book; View booking status.

**Validation and states:** Validate required fictional traveler fields and policy acknowledgment; expired quote disables approval; approval and checkout use stable operation key; timeout routes to status lookup, not fresh charge.

### Bookings /bookings
**Layout and components:** Tabs All, Upcoming, Past, Cancelled; status, dates, reference, amount; cursor pagination.

**Buttons and actions:** Filter; View booking; Load more; Start new trip.

**Validation and states:** Pending and recovery cases remain visible; empty state links to search.

### Booking detail /bookings/[id]
**Layout and components:** Reference, booking/payment/refund status, item timeline, travelers, amount, policy and simulated voucher when eligible.

**Buttons and actions:** Refresh status; Download voucher when generated; Review cancellation; Confirm cancellation with refund amount; Back to bookings.

**Validation and states:** Poll pending states with bounded backoff; stop on terminal state; no voucher before confirmed and captured; unknown refund shown pending; no cancellation button when ineligible.

### AI planner /planner
**Layout and components:** Conversation list if persistence implemented, chat, structured preference summary, tool progress, proposal cards and editable trip preview.

**Buttons and actions:** New conversation; Send; Stop planning; Edit preferences; Compare alternatives; Apply proposal to draft; Review checkout; Retry failed search.

**Validation and states:** Stop does not cancel submitted booking; no automatic purchase; show infeasible constraints and ask approval before relaxing; AI outage links to manual search.

### Partner overview /partner
**Layout and components:** Tenant identity, own published offers, upcoming reservations, low availability and recent changes.

**Buttons and actions:** Manage catalog; Open calendar; View reservations; Switch authorized tenant.

**Validation and states:** No global revenue or other tenant data; metrics derived from actual records.

### Partner catalog /partner/catalog
**Layout and components:** Searchable own offers table with type, status, dates and last update.

**Buttons and actions:** Create offer; Edit; Publish; Archive with confirmation; Filter.

**Validation and states:** Archive removes future discovery only; confirmed records preserved; invalid offers cannot publish.

### Partner create/edit /partner/catalog/new and /partner/catalog/[id]
**Layout and components:** Airline form: airports, local schedule/timezones, fare classes, capacity; hotel form: property, room type, occupancy, amenities and rate plan.

**Buttons and actions:** Save draft; Validate; Publish; Cancel; Archive existing offer.

**Validation and states:** Reject invalid time order, occupancy, capacity and negative prices; version conflicts reload; warn unsaved changes.

### Partner availability /partner/availability
**Layout and components:** Flight date/fare rows or hotel room-night calendar; capacity, held, sold, available and version.

**Buttons and actions:** Previous/next date; Select row; Edit capacity; Save; Cancel.

**Validation and states:** Reject capacity below held+sold; stale version refresh; show property local dates; bulk editing deferred.

### Partner rates /partner/rates
**Layout and components:** Own fare/rate plans, effective dates, price and cancellation terms.

**Buttons and actions:** Create/edit rate; Save; Archive future rate; Filter.

**Validation and states:** Integer IDR; no retroactive change to confirmed quote; validate effective date overlap.

### Partner reservations /partner/reservations and /partner/reservations/[id]
**Layout and components:** Own fulfillment items, dates, quantity, status and minimal traveler details.

**Buttons and actions:** Filter; Open detail; Refresh; Back.

**Validation and states:** Read-only in MVP; no unilateral cancellation or payment controls.

### Admin overview /admin
**Layout and components:** Counts of pending/recovery bookings, unknown payments, unresolved cases and recent incidents.

**Buttons and actions:** Open bookings; Open reconciliation queue; Open audit; Open incidents.

**Validation and states:** Counts reflect actual data; no fabricated SLA or charts.

### Admin bookings /admin/bookings and /admin/bookings/[id]
**Layout and components:** Filter by reference/status/date; detail with state history, inventory holds, payment attempts and request IDs.

**Buttons and actions:** Search; Open detail; Refresh; Open linked recovery case.

**Validation and states:** Mask unnecessary PII; no direct state edit or force-confirm button.

### Admin reconciliation /admin/reconciliation and /admin/reconciliation/[id]
**Layout and components:** Queue with age, reason, status and attempts; case detail with provider evidence and allowed recovery operation.

**Buttons and actions:** Filter; Inspect; Refresh provider status; Retry eligible reconciliation with reason and confirmation.

**Validation and states:** Stable operation key; no blind capture/refund; disable while in progress; record audit; show unresolved outcome honestly.

### Admin audit /admin/audit
**Layout and components:** Read-only paginated events with actor, action, resource, outcome, timestamp and correlation ID.

**Buttons and actions:** Filter; Open event details; Copy request ID.

**Validation and states:** Redact secrets and sensitive payloads; no edit/delete.

### Admin incidents /admin/incidents
**Layout and components:** Failed workflows and recovery cases grouped by reason and age.

**Buttons and actions:** Filter; Open linked case; Refresh.

**Validation and states:** No incident resolution without verified recovery; no arbitrary infrastructure actions.

## Cross-page interaction flows
```mermaid
flowchart TD
 A[Home] --> B[Search results] --> C[Offer detail] --> D{Authenticated?}
 D -->|No| E[Login and return] --> C
 D -->|Yes| F[Trip draft] --> G[Quote review] --> H[Explicit approval] --> I[Checkout workflow] --> J[Booking status]
 J -->|Confirmed| K[Voucher]
 J -->|Unknown| L[Recovery pending] --> J
 J -->|Failed| F
 K --> M[Cancellation review] --> N[Approved cancellation] --> J
```
Partner flow: sign in -> authorized workspace -> create draft offer -> validate -> publish -> search visibility -> update capacity/rate -> inspect own reservations. Version conflict returns to fresh calendar; existing bookings remain unchanged.
Admin flow: sign in -> recovery queue -> inspect booking and provider evidence -> select permitted retry -> confirm reason -> audit -> refresh case; unresolved cases remain open.
AI flow: planner -> clarify -> search -> solve -> compare -> apply draft -> shared quote review -> explicit approval -> shared checkout -> booking status. Manual edits invalidate old proposal quote. No AI-only transaction path.

## Shared component contracts
| Component | Behavior |
|---|---|
| Button | Primary for one main action per section; secondary for alternatives; destructive for cancellation/delete; disabled reason and pending spinner; keyboard accessible |
| Search form | Visible labels, date and traveler validation, URL state, Enter submits |
| Offer card | Price basis, currency, freshness, title and explicit detail/select CTA; no nested interactive controls |
| Money summary | Server amounts only; estimated vs quoted vs paid labeled; IDR formatting |
| Status badge | Text plus icon; never color alone; map actual server state |
| Modal/drawer | Focus trap, Escape closes unless operation is irreversible/in progress, return focus, clear cancel/confirm |
| Toast | Noncritical feedback only; persistent inline errors for failures requiring action |
| Data table | Sort/filter where supported, cursor pagination, row details, accessible headers |
| Quote approval card | Immutable summary, expiry, terms, explicit action; stale or edited quote invalidates approval |
| Skeleton/empty/error | Preserve layout, actionable retry, no fake records; distinguish no results from dependency failure |

## Booking status presentation
DRAFT: editable trip; PENDING_RESERVATION/HELD/PAYMENT_PENDING/CONFIRMING: processing, no duplicate checkout; CONFIRMED: confirmation and voucher when ready; COMPLETED: historical record; EXPIRED/FAILED: explain reason and return to draft; RECOVERY_PENDING: processing with reconciliation notice; CANCEL_PENDING: cancellation processing; CANCELLED: show refund status separately. Payment UNKNOWN never means declined or paid. Do not expose raw provider errors.

## UI acceptance checklist
- All routes render appropriate unauthorized, loading, empty, error and populated states; direct URL access cannot bypass roles.
- Every visible action has a working handler and server contract or is phase-gated; no placeholder success or dead buttons.
- Keyboard-only search, filter, checkout and modal flow; visible focus, accessible labels and live status announcements; verify WCAG 2.2 AA contrast and touch targets.
- Test at 320, 768 and 1440px; no clipped controls or hidden totals.
- Browser refresh/back preserves safe search state and booking status; no duplicate transaction on double click or retry.
- E2E covers guest return, manual booking, sold-out conflict, expired quote, payment timeout, cancellation, partner isolation, admin recovery and phase-4 AI shared checkout.
