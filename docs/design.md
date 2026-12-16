# Product and interaction design

## Navigation
Customer: Search, Results, Trip, Checkout, My bookings, AI planner and Activities when the Phase 4 extension ships. Partner: Catalog, Availability calendar, Rates, Reservations. Admin: Bookings, Payment reconciliation, Audit, Incidents.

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
Desktop: max content width 1280px, 24px gutters, customer top navigation with logo, Flights, Hotels, My trips, My bookings, AI planner (Phase 4), Activities (Phase 4 extension) and account menu. Partner/admin use separate workspace shell with sidebar and tenant indicator. Mobile: 16px gutters, compact header, menu drawer, stacked cards, filter sheet, sticky checkout CTA that does not cover content. At 768px collapse multi-column forms; at 1024px allow results sidebar and sticky trip summary. Support 320px width without horizontal overflow except labeled data tables. Use breadcrumbs on nested detail pages, meaningful document titles and a skip link. Hide deferred modules until implemented.

## Route inventory
Routes are proposed Next.js UI routes, not REST endpoints. All private routes enforce authentication and ownership on the server. Search state lives in URL parameters; sensitive traveler data never does.

| Route | Audience | Phase | Purpose |
|---|---|---|---|
| / | Public | 1 | Home and search entry |
| /flights | Public | 1 | Flight search/results |
| /hotels | Public | 1 | Hotel search/results |
| /activities | Public | 4 extension | Browse and filter dated experiences |
| /activities/[id] | Public | 4 extension | Activity packages, slots, eligibility and venue details |
| /offers/[id] | Public | 1 | Typed flight/hotel detail |
| /offers/[id]/rooms/[roomId] | Public | 1 | Existing room link that opens the matching hotel card |
| /login, /register | Public | 1 | Customer authentication |
| /trips | Customer | 1 | Saved drafts |
| /trips/[id] | Customer | 1 | Trip editor |
| /trips/[id]/checkout | Customer | 2 | Quote and approval |
| /bookings | Customer | 2 | Booking history |
| /bookings/[id] | Customer | 2 | Status, voucher, cancellation |
| /account | Customer | 1 | Profile and sign out |
| /planner | Customer | 4 | AI conversation and editable itinerary proposal |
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

These specifications describe the target experience and preserve the phases in the route inventory and roadmap. A proposed section ships when its required data, permissions and actions are available. The copy below gives examples in the current English UI. Keep labels consistent across pages and use the same terms for a draft estimate, checkout quote and confirmed booking.

### Shared page rules

| Concern | Requirement |
|---|---|
| Reading order | Lead with the current decision and its primary action. Place comparison facts beside the relevant offer. Reveal long policies, secondary amenities and technical evidence on demand. Keep status, price basis and consequential terms visible. |
| Navigation | Use breadcrumbs for nested pages and one clear way back. Keep safe search inputs, filters, sort and pagination in the URL. Return to the originating card when it still exists. When editing filters, reset to page one and preserve the primary search and page size. Resume sign-in at a validated internal URL. |
| Responsive layout | At 320 px stack content in its reading order. Use a short search summary and an Edit action when a full form would displace results. Move filters into a labeled sheet when space is limited. A sticky action must leave the last control, focused content and the total visible. Operational tables may scroll horizontally in a labeled region. |
| Loading and recovery | Reserve space for images and results. Show loading, empty, unavailable and service error separately. Preserve safe inputs on retry, keep status announcements concise and show a recovery action beside the affected area. Use inline feedback for errors the user still needs to resolve. |
| Actions | Server validation governs every persistent action. Disable repeated submission while pending and recover through the existing operation. Confirm destructive actions with the object name and consequence. Keyboard order follows reading order, with visible focus and focus restoration after closing a disclosure or sheet. |
| Photography | Use licensed, locally served photos and responsive sizes. Use actual property or room media when supplied. Label third-party property imagery together as a photo reference gallery and credit the original subject, photographer, source and license in Photo credits. Keep literal alt text for informative images and empty alt text for purely decorative repeats. |
| Data | Display supplied prices, availability, facilities and policies. Use “Reviews” and plain review counts in the marketplace, with card counts linking to the review section. Keep fixture provenance in the data and documentation. Use integer IDR from the server, local airport times for flights and local property dates for stays. Show the price basis whenever prices appear. |
| Affordances | Use color, surface changes and clear control shapes on hover. Keep the in-place keyboard focus ring and persistent emphasis for ordinary text links. Hover never introduces an underline. |

### Reference patterns

Reference review dated 9 December 2026. The examples cover public product pages and published help. Partner controls and Admin permissions are specified from TravelOS contracts.

| Reference | Observed pattern and TravelOS application |
|---|---|
| tiket.com | Destination shortcuts alongside product entry, filters and sorting for flights, baggage at fare detail, category labels for hotel photos, and booking references in orders. Hotel examples show breakfast and prices after tax as offer information. Its public partner guide groups inventory and price editing by room type. [Home](https://www.tiket.com/) · [Flights](https://www.tiket.com/id-id/flights) · [Hotel detail](https://www.tiket.com/id-id/hotel/indonesia/ayana-resort-bali-509001663066090596) · [Hotel rate examples](https://www.tiket.com/id-id/stories/tips/tips-trik-mendapatkan-promo-hotel-dan-tiket-murah-di-low-season) · [Extranet guide](https://tix.tiket.com/help-center/akun-extranet) |
| Traveloka | Search, select an offer, review traveler details and payment, then retrieve the document from the booking. Hotel examples distinguish room size, beds, capacity and facilities from whether the selected rate includes breakfast. TERA documents separate booking and inventory tasks for property partners. [Flight booking guide](https://www.traveloka.com/id-id/how-to/bookflight) · [Hotel booking guide](https://www.traveloka.com/id-id/how-to/bookhotel) · [Room comparison](https://www.traveloka.com/id-id/accommodation/find/family-room-hotels-bali/2) · [Rate flexibility](https://www.traveloka.com/id-id/traveloka-accommodation-flexibility) · [TERA](https://tera.traveloka.com/partner/) |
| Agoda | Property information separates location, facilities and guest feedback from room photos, dimensions, bedding and dated rates. Booking management groups records by trip status and explains eligible actions. The public partner guide organizes availability by room and date. [Hotel and room detail](https://www.agoda.com/id-id/pelangi-bali-hotel-spa/hotel/bali-id.html) · [Booking management](https://www.agoda.com/info/contact.html) · [Availability guide](https://agodapropertypartnerhelp.zendesk.com/hc/en-us/articles/115006485227-How-do-I-manage-my-availability) |
| Klook and Traveloka Xperience | Activity pages group gallery, venue, package, visit date or slot, participants, inclusions, restrictions and voucher redemption. Klook distinguishes fixed and flexible validity. Traveloka shows venue, redemption window and refund/reschedule terms on the published activity. Use these decision points for TravelOS activity details and the itinerary. [Klook Waterbom Bali](https://www.klook.com/id/activity/175-waterbom-bali/) · [Klook voucher validity](https://www.klook.com/faq/category-83-question-8599/) · [Traveloka Uluwatu activity](https://www.traveloka.com/id-id/activities/indonesia/product/kecak-fire-dance-performance-ticket-at-uluwatu-temple-2000914218743) · [Traveloka booking guide](https://www.traveloka.com/id-id/help/attractions-activities/attractions-activities-info/attractions-activities-booking/booking-xperience-activity/how-do-i-book-an-attraction-or-activity-through-traveloka) |

### Home /

**Section order.** Header → hero → Flights and Hotels search tabs → Upcoming flights → Explore hotels → Explore destinations → footer and Photo credits. The headline “Explore Indonesia” and line “Find your next flight or place to stay” introduce the page.

**Search and discovery.** Show labeled fields for the selected product and one search button. Flight tabs support one-way and round-trip, airport swap, relevant dates, adults and cabin. Hotel tabs support destination, check-in/out, guests and rooms. Show both catalog previews regardless of the active search tab. Use the earliest available preview per destination to give the flight gallery variety. Each preview opens its offer directly. “View all flights” and “View all hotels” open the browsable catalogs. Destination tiles prefill the active search and move focus or scroll back to it. Sign in remains accessible from the header or footer.

**Explore hotels.** Offer destination shortcuts above the hotel cards. Selecting a destination refreshes its hotel preview, and the catalog link opens the same destination. Show an image, property name, location, rating and review count when available, selected amenities, starting nightly price and View hotel. Align the price and action blocks across cards in the same row.

When the activity catalog ships, add a “Things to do” section after the hotel preview. Show published activity cards with destination and category, and link “View all activities” to the catalog.

**Images and states.** Use Uluwatu's coastline as the current hero, with its location caption. For the destination tiles, use the licensed Jatiluwih terraces, downtown Jakarta skyline, Losari waterfront and Surabaya City Hall photos. Flight previews show arrival destinations. Hotel previews use a property exterior where available or a labeled example room photo for demo listings. Keep the mobile hero compact enough to reach search quickly. If a catalog has no entries, use “No upcoming flights are listed right now” or “No hotels are listed right now” in its section. Hide unavailable destination shortcuts.

### Flight results /flights

Flight and hotel listings display the visible range, matching total and a choice of 6, 12 or 24 results per page. Use numbered pages, Previous and Next, and indicate the current page. Dated hotel results count each property once and show its lowest matching stay total. Return-flight results count only departures compatible with the selected outbound.

**Section order.** Search summary and Edit search → browse or search heading → active filters and sort → departure cards → pagination. Without a route and date, show upcoming published departures, earliest first, with the lowest available fare for one adult per departure. After searching, show the searched route, travel date, travelers and cabin. For round-trip searches, keep the selected outbound visible while prompting “Choose your return flight.”

**Filters and cards.** Support swapping airports, one-way/round-trip, stops, airline, price range, local departure window and sort by price, departure or duration. Show applied filter chips, Apply filters and Clear filters while retaining the route and dates. Align airport/city, local date and time, duration, stops, airline and flight number across cards. Indicate overnight arrival by local date. Show the fare and its basis, and show party total only when the server supplies the correct estimate. Keep “View flight” visible beside “Select outbound” or “Select return.” Use compact arrival-destination thumbnails with restrained crops so timing and price stay easy to scan.

**States and return.** Validate distinct airports, future departures and return on or after outbound, including a valid connection to the selected arrival. Revalidate stale fares and flag changed prices before selection. Use “No flights match these filters” with Clear filters or Edit dates. Show loading in the results area and preserve a valid search through sign-in, opening details or loading another page. A selection at this stage belongs to the search or draft.

### Hotel results /hotels

**Section order.** Search summary and Edit search → browse or results heading → filters and sort → property cards → pagination. Before dates, show published properties as a catalog. With dates, show stay duration and occupancy in the summary and only matching available results.

**Filters and cards.** Accept destination, check-in/out, guests and rooms. Browse by destination before entering dates. Offer price, amenity and room-type filters and sort by price or property name when dates and results support them. Use a landscape card photo, property name, location and a short list of recorded property amenities. Keep “View hotel” visible. Add “View rooms” for dated offers and jump to the room list. In browse mode, show a starting per-room nightly price based on available inventory in the next 30 local nights, or prompt for dates when unavailable. On dated cards pair the lowest nightly rate per room with the full stay total for the requested room count. Show the review source and count when a rating is displayed.

**States and return.** Checkout must be after check-in and availability must cover every night and the whole party. Use “No rooms match your stay” with Change dates or Clear filters. Distinguish a service error from a valid search that found no results. Restore location, dates, sort, filters, pagination and the originating property on return.

### Activities /activities

Use a photo-led card grid under the shared marketplace heading and a compact filter form. Cards show category, destination, experience format and the lowest available adult rate. The detail page pairs one licensed venue photo with package comparison, then lists each published slot with local times, attendee pricing and an explicit availability status.

**Section order.** Things to do → destination, date and party controls → category filters → activity cards → pagination. Browse the published catalog before selecting dates. Show a licensed venue or experience image, activity name, destination, type, duration or visit window, and the “View activity” action. Label demos and illustrations. Show dated availability and the price basis only when backed by the selected date and party.

**Actions and states.** Filter by supported destination, category and date. Open a detail page with date and party context. From a trip, prefill its destination and applicable dates, then return to the originating day after selecting an activity. Use “No activities match your dates” with Change dates and Clear filters. Preserve filters and originating card on Back.

### Activity detail /activities/[id]

**Section order.** Activity name and location → gallery and highlights → packages and dates → what's included → meeting point and visit instructions → restrictions and cancellation → price summary. Lead with the venue or experience and use genuine or clearly labeled illustrative photographs of the experience and meeting area. Show package name, duration, visit date or time slot and timezone, eligibility, attendee quantities, operating hours or meeting time, inclusions/exclusions, exchange instructions and cancellation terms when recorded.

**Actions and states.** “Choose date and time” leads to available slots. A fixed-date admission ticket shows the valid visit window and any planned time as a separate itinerary fact. A timed package shows the reserved slot and arrival instructions. Show per-participant rates where relevant and the party total. “Add to itinerary” revalidates the chosen package and capacity and opens the owned draft picker or returns to the selected day. Guests resume after sign-in. Use “This time is sold out” and offer other verified slots. Keep unavailable slots, eligibility errors and service failures distinguishable.

### Offer detail /offers/[id]

Show one photo and its caption at a time in the hotel and room galleries. Place a row of dot buttons underneath when several photos are available. Give each dot an accessible name and indicate the current photo. Let users choose a dot directly, swipe or drag a photo, use a horizontal trackpad gesture, or press Left and Right while focused in the gallery. Let an overflowing dot row scroll horizontally and keep the selected dot in view as the photo changes. Use a map of the destination area when the property only provides city-level location data, with a link to open the map separately.

**Flight sections.** Breadcrumb and route → flight number and airline → itinerary → cabin choices → fare inclusions and conditions → airport guide and photos → Reviews → FAQ. Keep the fare summary and trip action near the itinerary. Show local dates/times, duration and stops. Show actual terminals, layover details, baggage, change rules and cancellation terms when supplied. Use the airport's name and location in the guide. A terminal photo's caption identifies the photographed terminal. The itinerary's terminal assignment comes from the selected flight.

**Cabins and fares.** Group fare cards under a single cabin heading. Each card shows the fare name, baggage, meal, refund and change rules, included services, per-adult price, party total and its own selection. Place the compact Fare conditions disclosure directly above the price to keep terms and fees available during comparison. [Traveloka flight reschedule policy](https://www.traveloka.com/en-id/reschedule/flight)

**Offer summaries.** Use the same layout for Fare summary and Stay summary. Lead with the selected package, follow with labeled trip facts, and place the total immediately above the full-width save action. On a narrow screen, place the summary between the rate choices and the guides. The draft form expands inline with visible field labels and a focused field. Show the draft selector when the traveler has existing drafts and label the final action for the selected draft.

Show departure and arrival as two distinct ends of one route, with the duration and stop count on the connecting line. Use the arrival airport photograph on flight cards. In the airport guide, lead each card with its departure or arrival role, IATA code and airport name. Follow with a captioned airport photo, a short overview and an icon-labeled list of facilities. Align the operator links at the bottom of the cards on wider screens and stack the cards on narrow screens.

**Hotel sections.** Breadcrumb and property identity → short property introduction → gallery → Rooms → Facilities → Location and area highlights → House rules → Reviews → FAQ. Keep the stay summary and trip action beside the main content. Lead the gallery with the exterior or lobby, then show shared spaces and a room. Use reference photography where property media is unavailable. Put an icon beside each named facility. Use destination-level landmarks when the property only has city-level location data. Specific distances and map pins require verified coordinates or sourced distances. Include check-in/out hours and recorded house rules. Show the rating, count and published reviews when available. “View rooms” reaches the room list with the current dates and party.

**Actions and states.** Back to results restores the originating card. Select a cabin or room, then “Add to trip” opens the existing or new draft picker. Guests get “Sign in to save to a trip” and return to the selected offer. Recheck availability when adding. When a fare or room is no longer available, explain what changed and offer another cabin, room or date. On mobile show the summary after the offer information and keep date and selection controls reachable.

### Room cards and links /offers/[id]/rooms/[roomId]

Label the facilities inside each room card as **Room amenities**. In **Hotel facilities**, stack shared facility categories and their icon-labeled items in one column. Show parking, pool access, dining, and hotel services when listed for the property. Keep room-level equipment and bathroom features on their room cards.

**Card order.** Show the photo gallery, room name, description, occupancy, bedding, area, view and icon-labeled amenities once per room type. Group its rate cards together for direct comparison, with aligned prices and selection controls. Stack the options at narrow widths. Use the Burgundy & Champagne tokens and show the package name and full total in the stay summary. An existing room-specific URL opens the corresponding card with its date and party context.

**Photos and facts.** Use one lead photo of the bed or room layout, followed by available views of the bathroom, seating area, balcony or accessible features. Use open-license photo references with source credits where supplier photos are unavailable. Show description, max guests per room, bed setup, area in m², view and facilities from records. Group bedroom, bathroom and accessibility facts when suppliers provide enough detail. A property pool or restaurant remains a property facility.

**Availability and price.** Preserve check-in, check-out, guests and room count on entry and return. Show “Choose dates for rates” when undated. After verification, show the lowest per-room nightly rate, total for the full stay, nightly breakdown if supplied, and the selected plan's terms. Breakfast inclusion, cancellation deadline with timezone, taxes/fees and payment timing depend on structured rate or checkout data. Keep these beside the price when present. Enable “Select room” only for an available rate. If sold out or over capacity, retain photos and room facts and let travelers edit their stay dates and party.

**Room rates.** Show available packages such as Room only, With breakfast and Flexible under the same room. List breakfast, refund eligibility, date changes and included services for each package. Before dates, show the inclusions and one prompt to check rates per room. With dates, show each package's price per room per night, full stay total and its own selection. Use a compact Rate conditions disclosure above the price for supplier deadlines and fees. The disclosure expands below its heading and keeps the headings aligned across the row. If policies differ during the stay, group them by date inside the disclosure. [Traveloka room selection](https://pbs.cnt.traveloka.com/flight/pdf-en-c.pdf#page=46) · [tiket.com rate plans](https://tix.tiket.com/help-center/harga-ketersediaan/atur-rate-plan) · [Agoda rate plans](https://partnerhub.agoda.com/how-can-i-manage-my-rate-plans/)

### Sign in /login

**Section order.** Sign in heading → email and password → Sign in → Create an account. Use password visibility with an accessible state and standard autocomplete. If arriving from an offer or a draft, a short line such as “Sign in to continue to your trip” explains why authentication is required. Use a compact form with no promotional imagery.

**Actions and states.** Offer a safe return and preserve the selected offer and search context after success. On failure keep the email and show “Check your email and password and try again.” During submission show pending state. An expired session returns here with a clear message and safe return path. Password reset is phase-gated by its backend flow.

### Create account /register

**Section order.** Create your account heading → required name, email and password → password requirements → Create account → Sign in. Use one concise explanation of what an account enables. Show requirements inline before submission and keep any account-relevant terms adjacent to the action. Use the same form layout as Sign in.

**Actions and states.** Create customer accounts through server validation. Handle duplicate email safely without revealing account state. On success follow the existing sign-in handoff with the validated return context. Keep partner and admin invitations out of public registration. Show field-level errors and retain safe values.

### Account /account

**Section order.** Profile → Workspace access when authorized → Session. Show display name, current email and authorized roles or tenant memberships. Use a simple form and a distinct Sign out control. Keep identity and permissions visually separate and avoid decorative photos.

**Actions and states.** Save supported fields with inline confirmation such as “Profile updated.” Make clear which fields can be edited. Email and password changes require their own backend flows. Offer workspace switching only for authorized memberships. Handle expired sessions through sign-in and avoid exposing fields of another account.

### Trips /trips

**Section order.** My trips and New trip → own draft cards or rows → pagination if available. Show name, route or destination, trip dates, item count, updated time and estimated total when recorded. Use dates or a compact route label to distinguish trips. Use an optional destination thumbnail only when it is already known.

**Actions and states.** Open, rename and delete an owned draft. The delete confirmation names the trip and explains that it removes the editable draft. “No trips yet” links to Flights and Hotels. On revision conflict preserve safe input and offer “Reload trip.” Direct users to My bookings when looking for a confirmed reservation and that route is enabled.

### Trip editor /trips/[id]

**Section order.** Trip name and traveler count → timeline by local travel date → conflicts near affected items → itemized estimate and checkout action. Each item card shows route or property, relevant date/time, fare or room, quantity and server estimate. Use compact imagery only if it improves recognition. Keep the estimate in a side column on desktop and after the timeline on mobile.

**Actions and states.** Add flight/hotel, replace or remove an item, save edits, and open the planner when Phase 4 is available. Check schedule, traveler count and occupancy after edits. Preserve edit context during replacement. Use copy such as “This draft has an estimated total” and “Choose a return flight to continue” when applicable. An incomplete draft remains editable. Review checkout is phase-gated and requires a valid draft. Material changes advance the revision and invalidate the previous quote and approval. A stale revision requires a refresh before retry.

In the Activities extension, group the timeline by destination day and label local times, hotel check-in/out and overnight flight arrivals. Each activity row shows title, time or visit window, duration, meeting point, participants and estimate. Use “Add an activity,” “Change time” for supported options and “Remove activity.” Show conflicts beside the item with a concrete next step, such as “This tour starts before your flight arrives. Choose a later time.” Transfers with unverified duration need review. Use the same day layout on the mobile scroll and in planner proposals.

Use the existing trip revision when adding or replacing a slot. Fixed-date admission can store an optional planned local visit time. A timed experience occupies its published meeting-to-finish interval. Display planning conflicts before committing a draft edit and keep the previous itinerary when the edit fails.

### Checkout /trips/[id]/checkout

**Section order.** Checkout heading → fictional traveler and contact fields → itinerary quote with quantities and cancellation terms → total, expiry, and approval. Use two columns on wide screens and one on phones. Show the exact IDR total and an Edit trip link. Explicit consent enables booking submission. Keep the operation key on retries and look up its status if the response is lost.

**Actions and states.** Edit trip, review terms, refresh quote, approve and view booking status. Name the action and displayed total at approval. For expiry use “This quote expired. Refresh it to review the latest total.” When an amount or item changes, show what changed and request fresh approval. Use a stable checkout operation key for submissions and retries of that operation. While processing show “Checking your booking status” and look up the existing booking after a timeout. Collect only fictional traveler and contact data and keep private inputs out of the URL.

For combined bookings, group the quote by Flights, Hotels and Activities within one review. Show activity package, local date/slot, participant quantity and category, line total and cancellation terms. When an activity becomes unavailable, identify it and offer “Edit itinerary” before a new quote.

### Bookings /bookings

**Section order.** My bookings → All, Upcoming, Past and Cancelled tabs → booking cards or rows → Load more. Show reference, product/destination, travel dates, booking state and recorded amount. Keep pending and recovery records visible where the user can find them from All and applicable trip dates. A compact product icon or known destination image is sufficient.

**Actions and states.** View booking, filter, load another page and start a new trip. Use “No bookings yet” for a new account and “No bookings in this view” when a tab is empty. Keep the selected tab and pagination on return. Price labels reflect the confirmed payment record or show pending where the result is unknown.

### Booking detail /bookings/[id]

**Section order.** Reference and booking status → next step → itinerary and travelers → payment/refund summary → voucher or ticket section → cancellation terms and eligible actions → status timeline. Show local flight times and stay dates, the safe booking reference, amount/currency, and recorded timestamps. Use text status and aligned amounts as the visual focus. Label downloadable artifacts “Simulated voucher” or “Simulated ticket” when issued.

**Actions and states.** Refresh status, Back to bookings, download issued document, and review cancellation when eligible. Confirmation and documents require verified capture and confirmed inventory. Explain when a confirmed booking's document is still being generated. For eligible cancellation, show the applicable policy, fee and refund amount before confirmation. “Your payment is still being checked” and “Refund pending” belong to the matching states. Poll pending states with bounded backoff and stop when terminal. Keep an unresolved payment or refund separate from booking status and show an actionable recovery step.

In Phase 2, the cancellation review covers the whole booking when every selected fare and room night permits an automatic full refund. The quote expires at the earliest applicable policy cutoff or after five minutes. The booking stays pending until the simulator verifies the refund and the service releases inventory.

In a combined booking, each activity item shows date/slot, meeting point, how to redeem and its own simulated voucher when issued. The cancellation review identifies the affected flight, hotel and activity items and their fees or refund amounts.

### AI planner /planner

The planner uses a conversation workspace with editable trip preferences alongside it on desktop and directly below the composer on mobile. A search covers round-trip flights and a stay. Compare up to three options using the same outbound, stay, return and total rows. Applying an option opens a draft confirmation with links to edit the trip and review checkout. Keep the active conversation in memory and leave checkout approval in the existing review flow.

**Section order.** Conversation and message composer → editable preferences → progress → grounded proposal with alternatives → draft preview. Show origin, destinations, dates, party and budget as confirmed or missing. Proposal cards show route, schedule, stay dates, actual available offers, estimate, and a concise reason for each alternative. Use the same offer thumbnails where available. Keep row comparisons readable as stacked cards on narrow screens.

**Actions and states.** Start a conversation, Send, Stop planning, Edit preferences, Compare alternatives, Apply to draft, Retry search and Review checkout. Show history only if persistence is implemented. Use safe progress text such as “Checking flights and stays” and ask for approval before relaxing hard constraints. Show stale inventory or infeasible constraints explicitly. Stop applies to planning and the shared checkout owns transaction approval. Link to manual search if the planner is unavailable. Never display internal tool payloads or unsupported claims.

In the Activities extension, ask for interests, pace and participant needs when relevant. Show “Checking flights, stays and activities” and then an editable itinerary by day, with estimated subtotal per product type. Mark suggestions with “Add to day” or “Compare time slots.” Show schedule and price effects before replacing an item. Once applied, the same draft is available in My trips, where the customer can continue editing or open shared checkout. Use the same activity details and licensed thumbnails as the manual catalog.

Make the first activity search explicit with a date, category preference and number of children in the party. Compare the available slot and estimated activity total alongside the flights and stay. Flag airport-to-venue timing when it cannot be verified, and ask travelers to check their hotel-to-venue route before applying a proposal.

### Partner overview /partner

**Section order.** Active tenant and role → current published offers → low availability and upcoming reservations → recent catalog changes. Use actual records, with each count linked to its filtered view when present. Use compact tables and a timestamp where freshness matters. The tenant workspace reached through a switch uses the same layout.

**Actions and states.** Manage catalog, Open calendar, View reservations when available and Switch workspace for authorized memberships. Keep the tenant visible near changes on desktop and mobile. “No upcoming reservations” is an empty state. Missing or inaccessible data has its own feedback. This workspace uses operational visuals and tenant-scoped records.

### Partner catalog /partner/catalog

**Section order.** Catalog and Create offer → search and state/status filters → offers table → empty state or pagination. Rows show own offer name, flight or property type, route or destination, next date where known, status and last update. Keep Draft, Published and Archived labels explicit. One compact property thumbnail is optional if it helps identify rows.

**Actions and states.** Create offer, Edit, Filter, Publish valid drafts and Archive with confirmation. Archive copy explains removal from future discovery and preservation of existing reservations. Show validation failures by field and keep filters on return. A tenant with no records sees “Create your first offer” with a working Create action.

### Partner create offer /partner/catalog/new

**Section order.** Create offer → offer type for the active tenant → identity and location → inventory and pricing → optional presentation fields → validation. An airline enters route, airport-local schedule and timezone, fare class, capacity, price and terms. A hotel enters property, destination, timezone, room type, occupancy, room-night date range, nightly rate and terms. Room description, bedding, area, view, amenities and licensed photos belong to the room when the partner write contract supports them.

**Actions and states.** Save draft, Validate, Publish when eligible and Cancel. Focus the first invalid field and show a concise issues list if several sections need edits. Preserve safe entries after errors and warn before leaving unsaved changes. Preview approved photo uploads if media management is in scope. Display amount and date basis on fields.

### Partner edit offer /partner/catalog/[id]

**Section order.** Offer identity and status → editable fields → validation and availability links → save and publish actions → archive action. Use the same field order as creation and show the last update. When media editing exists, show asset labels and credits and distinguish main image from room images.

**Actions and states.** Save draft or supported edits, validate, publish, archive when eligible and return to catalog. Follow publication and version rules. Explain “This offer changed after you opened it” and provide Reload offer on conflict. Published reservations retain their confirmed terms. Surface unsupported edits as read-only data.

### Partner availability /partner/availability

**Section order.** Tenant and timezone → selected property or flight and date window → inventory grid → selected row editor. Hotels use local room-night dates, flights use departure dates grouped by fare. Show capacity, held, sold, available and last-updated/version information where needed. On mobile allow an accessible scrollable compact calendar or date-row list.

**Actions and states.** Previous/next date window, select row, Edit capacity, Save and Cancel. Indicate the minimum allowed capacity as held plus sold and validate it on save. Keep current time and dates visible. Stale values require refresh before applying changes. Explain when there are no inventory rows for the selected date. Keep bulk edits phase-gated.

### Partner rates /partner/rates

**Section order.** Tenant → offer/fare or room filters → rate schedule → rate editor and history. Show associated room or cabin, effective local date range, status, integer IDR amount per applicable unit and terms. Show exclusive end dates with a clear field label. Use compact table rows and visible version feedback.

**Actions and states.** Create or edit rate, Save, Archive a future rate and Filter. Detect overlaps for the same room or fare and point to the conflicting date range. Reject invalid currency amounts and date ranges. An edit applies to eligible future pricing and preserves confirmed records. Keep rate terms visible at review.

### Partner reservations /partner/reservations

**Section order.** Reservations → date, status and own offer filters → fulfillment table → pagination. Rows show safe reservation reference, owned item, local travel or stay dates, quantity and fulfillment status. Sort around the next fulfillment date where supported. Hide customer payment and other suppliers' records.

**Actions and states.** Open detail, Filter and Refresh. Keep current filters on return. “No reservations match this period” offers changing dates. Read-only MVP actions remain easy to find on mobile, and temporary service failures preserve the selected period.

### Partner reservation detail /partner/reservations/[id]

**Section order.** Back to reservations → owned item and fulfillment state → schedule or stay and quantity → minimum traveler data needed → relevant status history. Use a compact detail list and actual timestamps. Show local times or dates and an internal safe reference without provider credentials.

**Actions and states.** Refresh, return to the filtered list, and copy a safe reference where useful. The MVP detail is read-only. Handle inaccessible items without revealing another tenant's data. If an item changes, show the latest recorded state and time.

### Admin overview /admin

**Section order.** Operations heading → pending/recovery bookings and unknown payments → open reconciliation cases → recent incidents. Use measured counts linked to prefiltered queues and a time window or updated timestamp where meaningful. Keep tables compact and use simple status visuals.

**Actions and states.** Open Bookings, Reconciliation, Audit or Incidents when permitted. Distinguish zero from an unavailable metric using “Data unavailable” with retry. Keep access scoped and prioritize records requiring attention over decorative charts.

### Admin bookings /admin/bookings

**Section order.** Booking lookup → reference, status and date filters → paginated results. Show safe reference, booking and payment state, updated time and linked recovery indicator where relevant. Mask customer identifiers by default and keep state columns aligned.

**Actions and states.** Search, Filter, Clear filters, Load more and Open booking. Restore filters on return. Use separate “No matching bookings” and “Could not load bookings” states. Show only fields authorized for the operator's support scope.

### Admin booking detail /admin/bookings/[id]

**Section order.** Booking reference and current states → item and hold summary → payment attempts → ordered state history → linked reconciliation case. Show timestamps, status transitions, safe correlation IDs and sanitized outcomes. Keep sensitive traveler information redacted unless the operator has explicit permission and a support need.

**Actions and states.** Refresh and open an authorized linked case. If payment and local state disagree, show the discrepancy and link to reconciliation. Read-only state information stays separate from recovery operations. Preserve a valid Back to bookings path with filters.

### Admin reconciliation /admin/reconciliation

**Section order.** Recovery queue heading → status, age and reason filters → prioritized cases → pagination. Rows show safe case/booking reference, age, reason, current outcome, attempts and last checked time. Use status text for unresolved, pending or resolved records.

**Actions and states.** Filter, Refresh and Inspect case. Explain an empty unresolved queue and preserve filters while reloading. Keep missing provider evidence distinct from a verified resolution. Include counts only when the service returns them.

### Admin reconciliation detail /admin/reconciliation/[id]

**Section order.** Case identity and current state → local record versus provider evidence → previous attempts → eligible recovery operation → audit and outcome. Show safe correlation IDs, timestamps and masked evidence. Put the action beside its documented effect and eligibility.

**Actions and states.** Refresh provider status and retry eligible reconciliation with reason and explicit confirmation. Show “Retry in progress” and use the same operation key for the logical retry. Persist the audit trail and refresh the evidence before displaying resolution. When uncertain, show “Outcome unresolved” and the allowed next check. Capture or refund actions depend on verified provider evidence and the recovery contract.

### Admin audit /admin/audit

**Section order.** Audit events → actor, action, resource, outcome and date filters → paginated event table → expandable event detail. Show actual timestamp and timezone label, safe actor/resource identifiers, outcome and correlation ID. Keep detailed evidence behind an explicit open action.

**Actions and states.** Filter, Open event details and Copy request ID. Show “Request ID copied” as noncritical feedback. Redact sensitive and secret values across the table and detail. Read-only audit events retain their original records and order.

### Admin incidents /admin/incidents

**Section order.** Incidents → filters → failed workflows and recovery cases grouped by reason and age → linked case. Show first seen and last updated, workflow scope, current state and safe correlation ID. Use text status and timestamps rather than a generic incident graph.

**Actions and states.** Filter, Refresh and Open linked case. Show “No unresolved incidents” only when the query succeeds. Uncertain cases stay open until recovery is verified. When records are delayed or inaccessible, display the actual service state instead of implying resolution.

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
The Activities extension adds activity catalog and slot selection as another entry to the same owned trip draft. The day-by-day itinerary remains accessible from My trips after a planner conversation. Confirmed flight, hotel and activity documents live in the same booking detail.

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
