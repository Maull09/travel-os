# AI engineering specification

## Agentic AI design

### Responsibilities
Extract structured preferences, ask clarification for missing dates/party/budget, search in parallel, rank candidates, call deterministic optimizer, explain feasible plans, create editable trip draft. Booking is delegated to the same authorized business API. AI outage must not affect manual booking.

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

### Evaluation
Build versioned synthetic cases (start 30, expand to 200-500): normal, ambiguous, conflicting budget, sold-out, schedule conflict, stale quote, tool timeout, prompt injection, foreign booking, unauthorized write. Compare single agent, planner+tools and planner+solver on identical cases. Measure task completion, valid tool args, groundedness, constraint compliance, authorization violations, latency and cost. Accepted plans must satisfy hard constraints; unauthorized execution target zero. Record model/version, prompt hash, dataset version, seed and traces. Use deterministic assertions before LLM judges; no invented scores.

---

## MCP tool contracts

Expose typed tools over an authenticated adapter to business APIs. Derive actor and scopes from trusted runtime context. Validate schemas, ownership, rate limits and policy on every call. No raw SQL, shell, unrestricted URLs or arbitrary provider actions.

| Tool | Required arguments | Effect |
|---|---|---|
| search_flights | origin, destination, date, adults | Read offers |
| search_hotels | destination, check_in, check_out, guests | Read offers |
| get_offer | offer_id | Read detail |
| check_availability | offer_id, dates, quantity | Read current inventory |
| create_trip_draft | title, travelers, optional selection | Create an owned draft with an optional first item |
| update_itinerary | trip_id, expected_revision, operation, item_id and selection as required | Add, replace or remove one item through the shared revision-checked draft API |
| calculate_trip_quote | trip_id, revision | Create an immutable price snapshot for an owned draft |
| get_booking_details | booking_id | Own booking read |
| get_cancellation_policy | booking_id | Own policy read |
| confirm_booking | quote_id, approval_id, idempotency_key | Approved shared checkout |
| cancel_booking | booking_id, approval_id, idempotency_key | Approved cancellation |

Do not expose raw capture/refund/hold primitives to the MVP agent; checkout workflow owns them. Future activity and transport tools follow the same policy. Approval creation is not a model-callable tool. Approval binds actor, action, immutable parameters, quote digest, expiry and logical operation; reject altered or expired approval. Repeated authorized requests with same key resolve to the same operation.

Tool result envelope: status, data, stable error_code, retryable, request_id. Search returns authoritative IDs and price freshness; model must not invent identifiers. Limit result size and redact PII. Test invalid schema, cross-user IDs, expired approval, repeated call, malicious supplier content and timeout.

The stateless Streamable HTTP adapter at `/api/v1/mcp` uses the authenticated TravelOS customer session. Transport access and the shared business endpoints both check identity. The adapter forwards only a fixed set of operations, limits request size and per-customer traffic, and projects travel facts before returning results. A price snapshot created by the draft tool has no traveler or contact details. Checkout creates a fresh quote after the customer supplies those details and explicitly reviews and approves it.

The cancellation approval API binds a customer-confirmed refund quote to an operation key and issues an opaque approval ID. The delegated execution endpoint checks the booking owner, approval ID, key, quote amount and expiry before starting the existing refund workflow. The MCP tool list exposes execution only. The conventional cancellation control can continue to confirm and execute in a single customer action.

---

## Itinerary optimization

LLM converts natural language to structured constraints; OR-Tools CP-SAT (later) selects feasible combinations. MVP can enumerate a bounded candidate set deterministically.

Inputs: budget_minor, currency, travelers, origin, destination, date range, flight candidates, hotel candidates, preferences, optional activity windows and travel-time matrix. Each candidate has authoritative ID, cost, capacity, time window and utility score.

Decision variables: binary selection for offers; integer start times for optional activities. Hard constraints: required outbound/return legs, sufficient room occupancy and nightly inventory, total cost <= budget, no schedule overlap, minimum transfer buffer, compatible arrival/check-in/check-out/departure, activity capacity. Use UTC minutes for scheduling and local dates for hotel nights. Soft objective: maximize preference utility minus weighted cost, travel time and inconvenience; deterministic tie-breaking.

Return FEASIBLE/OPTIMAL/INFEASIBLE/UNKNOWN, selected IDs, total cost, constraint report and alternatives. Time-limit solver; never present UNKNOWN as proven infeasible. If infeasible, explain which constraints may need user-approved relaxation. Revalidate inventory and quote after solving. Tests: exact budget, no feasible flight, missing hotel night, overnight flight, timezone boundary, insufficient transfer time, solver timeout.

## Machine learning extensions

Recommendation: popularity baseline then ranking model; demand forecast: seasonal naive baseline then LightGBM; cancellation prediction optional. Chronological train/validation/test split, leakage checks, reproducible feature definitions and MLflow tracking. Metrics: recall@k/NDCG for ranking, MAE for forecasting, calibration and PR-AUC for classification. Synthetic performance is not evidence of real-world predictive quality. Do not use ML to override inventory or pricing invariants.

## Planner UI integration
Expose structured progress events (stage, status, safe message, request ID), candidate IDs, constraint report and draft revision. Never stream hidden reasoning or raw sensitive tool payloads. Stop cancels planning only, not an accepted checkout. Apply proposal creates or updates an owned draft; the shared checkout page owns quote approval. Replanning after stale inventory must produce a new quote and approval. Conversation persistence is optional; if absent hide history controls.
