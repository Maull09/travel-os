# AI engineering specification

## Agentic AI design

### Responsibilities
Extract structured preferences, ask clarification for missing dates/party/budget, search in parallel, rank candidates, call the deterministic optimizer, explain feasible plans and create an editable trip draft. The Phase 4 Activities extension adds interests, trip pace, accessibility and attendee constraints when relevant, plus a day-by-day timeline for flights, stays and activity slots. Booking uses the shared authorized business API. Manual planning and booking remain available during AI outages.

```mermaid
flowchart TD
  A[User request] --> B[Extract preferences]
  B --> C{Required fields valid?}
  C -->|No| D[Clarify]
  C -->|Yes| E[Parallel search tools]
  E --> F[Deterministic solver]
  F --> G[Validate and quote]
  G --> H[Review proposal]
  H --> I[Authenticated approval UI]
  I --> J[Shared checkout]
```

Start with one LangGraph planner and typed tool nodes. Separate specialist agents only after evaluation shows benefit. State includes user/session reference, structured constraints, candidate IDs, solver result, trip revision, quote ID, errors and bounded iteration count. Do not store payment credentials or unnecessary PII in model context. Use timeouts, cancellation, token/tool budgets and model fallback only if configured. Untrusted supplier descriptions are data, not instructions.

The round-trip planner asks for origin, destination, departure and return dates, adult count and total IDR budget. Travelers confirm the interpreted fields before a search. Each search makes three parallel MCP calls with at most 12 candidates per call and a 12-second run deadline. When the search limit or missing catalog facts prevent a conclusion, the planner reports that it could not verify a match. The solver uses property-local check-in and checkout dates and compares flight instants in UTC. Its current schedule rules require arrival at least 60 minutes before the end of the check-in date and a return flight at least 90 minutes after the published checkout time. Room occupancy, cabin, nonstop preference, inventory, dates and total budget are checked before ranking. Applying an option rechecks the three selections and creates an editable draft through the core. Stop cancels the read workflow. Conversation state lives in the page.

The default parser extracts explicit travel fields and uses deterministic clarification. Optional Ollama only sees a bounded set of travel words from the user's message and can suggest missing fields. It has no catalog access or tools. The request has a 5-second deadline, a 2,048-token context and a 192-token output limit. Supplier text, session credentials and checkout details are outside model context. Planner logs record run status, tool request IDs, timings and optional model/token metadata.

### Evaluation
Build versioned synthetic cases (start 30, expand to 200-500): normal, ambiguous, conflicting budget, sold-out, schedule conflict, stale quote, tool timeout, prompt injection, foreign booking, unauthorized write. Compare single agent, planner+tools and planner+solver on identical cases. Measure task completion, valid tool args, groundedness, constraint compliance, authorization violations, latency and cost. Accepted plans must satisfy hard constraints; unauthorized execution target zero. Record model/version, prompt hash, dataset version, seed and traces. Use deterministic assertions before LLM judges; no invented scores.

Run `make eval-planner` on the local Compose stack. To write per-case traces, run `python services/planner/evaluate.py --output PATH` with the planner dependencies installed. Pass `--model` with `OLLAMA_URL` and `PLANNER_MODEL` set to include local-model results.

The recorded `planner-v1` run used seed 41, LangGraph 1.3.3 and deterministic extraction in the local planner container. Latency measures the workflow against a fixed fixture clock and supplier data.

| Configuration | Expected outcomes | Grounded proposal cases | Constraint violations | Authorization violations | p95 |
|---|---:|---:|---:|---:|---:|
| Conversation only | 15/34 | 0 | 0 | 0 | 5.57 ms |
| Planner and tools | 27/34 | 8/8 | 3 | 0 | 4.68 ms |
| Planner, tools and solver | 34/34 | 5/5 | 0 | 0 | 4.47 ms |

The full workflow passed all 19 cases that issued tools with valid arguments and used 0 IDR in provider fees. The configured Ollama path has an adapter test. Live model quality and latency remain unmeasured.

---

## MCP tool contracts

Expose typed tools over an authenticated adapter to business APIs. Derive actor and scopes from trusted runtime context. Validate schemas, ownership, rate limits and policy on every call. No raw SQL, shell, unrestricted URLs or arbitrary provider actions.

| Tool | Required arguments | Effect |
|---|---|---|
| search_flights | origin, destination, date, adults | Read offers |
| search_hotels | destination, check_in, check_out, guests | Read offers |
| search_activities (Phase 4 extension) | destination, local date range, party counts, optional categories | Read published activity packages and dated slot candidates |
| get_offer | offer_id | Read detail |
| check_availability | offer_id, dates, quantity | Read current inventory |
| create_trip_draft | title, travelers, optional selection | Create an owned draft with an optional first item |
| update_itinerary | trip_id, expected_revision, operation, item_id and selection as required | Add, replace or remove one item through the shared revision-checked draft API |
| calculate_trip_quote | trip_id, revision | Create an immutable price snapshot for an owned draft |
| get_booking_details | booking_id | Own booking read |
| get_cancellation_policy | booking_id | Own policy read |
| confirm_booking | quote_id, approval_id, idempotency_key | Approved shared checkout |
| cancel_booking | booking_id, approval_id, idempotency_key | Approved cancellation |

The checkout workflow owns capture, refund and hold operations. In the Activities extension, get_offer and check_availability resolve package and slot details. Draft tools accept only validated activity selections with authoritative activity, package and slot IDs, quantities and attendee categories. Explicit approval comes from the authenticated user interface and binds actor, action, immutable parameters, quote digest, expiry and logical operation. Reject altered or expired approval. Repeated authorized requests with the same key resolve to the same operation.

Tool result envelope: status, data, stable error_code, retryable, request_id. Search returns authoritative IDs and price freshness; model must not invent identifiers. Limit result size and redact PII. Test invalid schema, cross-user IDs, expired approval, repeated call, malicious supplier content and timeout.

The stateless Streamable HTTP adapter at `/api/v1/mcp` uses the authenticated TravelOS customer session. Transport access and the shared business endpoints both check identity. The adapter forwards only a fixed set of operations, limits request size and per-customer traffic, and projects travel facts before returning results. A price snapshot created by the draft tool has no traveler or contact details. Checkout creates a fresh quote after the customer supplies those details and explicitly reviews and approves it.

The cancellation approval API binds a customer-confirmed refund quote to an operation key and issues an opaque approval ID. The delegated execution endpoint checks the booking owner, approval ID, key, quote amount and expiry before starting the existing refund workflow. The MCP tool list exposes execution only. The conventional cancellation control can continue to confirm and execute in a single customer action.

---

## Itinerary optimization

LLM converts natural language to structured constraints; OR-Tools CP-SAT (later) selects feasible combinations. MVP can enumerate a bounded candidate set deterministically.

Inputs include budget_minor, currency, travelers, origin, destination, date range, flight and hotel candidates, and preferences. The Activities extension adds package and slot candidates, party eligibility, visit duration or allowed window, and available transfer-time evidence. Each candidate has authoritative IDs, server cost, capacity and time constraints. The solver calculates its utility score.

Decision variables include binary offer selection and, where a fixed-date admission package permits it, the planned start within its allowed window. Scheduled experiences retain their published slot. Hard constraints cover required flight legs, occupancy and all-night availability, budget, activity attendee eligibility and capacity, start and end times, airport and check-in/out timing, and explicit transfer buffers. Use UTC minutes for overlap checks and venue-local dates for itinerary grouping. Treat each hotel stay as lodging across nights with check-in/out anchors so an activity can fit during the stay. Flag missing transfer or eligibility facts for user review before presenting the affected plan as feasible. The soft objective uses preferences, cost and travel time with deterministic tie-breaking.

Return FEASIBLE/OPTIMAL/INFEASIBLE/UNKNOWN, selected IDs, total cost, constraint report and alternatives. Time-limit solver; never present UNKNOWN as proven infeasible. If infeasible, explain which constraints may need user-approved relaxation. Revalidate inventory and quote after solving. Tests: exact budget, no feasible flight, missing hotel night, overnight flight, timezone boundary, insufficient transfer time, solver timeout.

For a combined proposal, return per-day items with local start/end, product type, venue or airport, original offer IDs, estimated line prices and transfer warnings. An unavailable activity triggers alternatives with schedule and price differences. Wait for the customer's selection before changing the draft, then revalidate the revision and quote. Evaluation covers child eligibility, last-slot races, mixed trip rollback and completing the same itinerary manually during an AI outage.

The planner supports one optional activity per proposal. The traveler supplies a local visit date, an optional category and the number of children within the trip party. One additional scoped read searches eligible packages and prices. Proposed activity days must fall between arrival and departure, with lodging and activity in the same destination timezone. For boundary dates, the planner requires transfer information and reports that it cannot verify the schedule. Travelers review their hotel-to-venue route before applying. The shared trip editor can change or replace an activity without editing the other selections.

## Machine learning extensions

Recommendation: popularity baseline then ranking model; demand forecast: seasonal naive baseline then LightGBM; cancellation prediction optional. Chronological train/validation/test split, leakage checks, reproducible feature definitions and MLflow tracking. Metrics: recall@k/NDCG for ranking, MAE for forecasting, calibration and PR-AUC for classification. Synthetic performance is not evidence of real-world predictive quality. Do not use ML to override inventory or pricing invariants.

## Planner UI integration
Expose structured progress events (stage, status, safe message, request ID), candidate IDs, constraint report and draft revision. Never stream hidden reasoning or raw sensitive tool payloads. Stop cancels planning only, not an accepted checkout. Apply proposal creates or updates an owned draft; the shared checkout page owns quote approval. Replanning after stale inventory must produce a new quote and approval. Conversation persistence is optional; if absent hide history controls.
