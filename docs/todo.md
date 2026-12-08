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
| 5 | Search/data/ML | Measured search baseline, reproducible optional ML |
| 6 | Infrastructure/SRE | Staging deployment, load tests, restore T14, documented results |

MVP ends at phase 2. Portfolio release target: phases 0-4 plus basic container deployment, observability and tests. Activities, transport, mobile, real APIs, multi-cluster and advanced ML are stretch goals. Do not block core release on optional technologies.

---

## Implementation backlog

Dependencies refer to task IDs. Complete acceptance checks before marking done. Read linked specifications before implementing.

### Phase 0: bootstrap
- [x] TSK-001 (none): Inspect repository, establish Go/Node versions, monorepo and README. Accept: clean checkout builds minimal web/API. [development](architecture.md#developer-workflow)
- [x] TSK-002 (001): Compose PostgreSQL, migrations, environment template, health endpoints. Accept: clean startup and migration test. [database](architecture.md#database-design)
- [ ] TSK-003 (002): CI lint/unit/integration skeleton. Accept: repeatable local and CI commands. Local commands and Compose smoke pass. GitHub Actions verification is pending. [infrastructure](architecture.md#infrastructure-and-delivery)

### Phase 1: marketplace
- [x] TSK-010 (002): Identity, roles, partner membership. Accept: cross-tenant tests deny access. The API and browser route guards pass against PostgreSQL. [security](architecture.md#security-and-privacy)
- [ ] TSK-011 (010): Flight/hotel catalog and inventory schema. Accept: constraints and valid seeded data. [domain](architecture.md#domain-model)
- [ ] TSK-012 (011): Seeded generator and search APIs. Accept: date/occupancy/filter tests and pagination. [search-data-ml](architecture.md#search-and-synthetic-data)
- [ ] TSK-013 (012): Customer search/results and partner calendar. Accept: loading/error/empty states and tenant-scoped edits. [design](design.md)
- [ ] TSK-014 (013): Trip drafts and revision control. Accept: stale edit rejected; ownership enforced. [api](architecture.md#rest-api-contract-proposed)

### Phase 2: transactional MVP
- [ ] TSK-020 (014): Pricing, immutable quote and approval. Accept: tampered/expired quote rejected.
- [ ] TSK-021 (020): Atomic flight and multi-night hotel holds. Accept: T01/T02.
- [ ] TSK-022 (021): Booking state machine, expiry worker, idempotency. Accept: T03/T04/T05.
- [ ] TSK-023 (022): Payment simulator and reconciliation. Accept: T06/T07.
- [ ] TSK-024 (023): Shared checkout and confirmation UI/voucher. Accept: successful end-to-end booking; no premature success.
- [ ] TSK-025 (024): Cancellation/refund and admin reconciliation. Accept: T15 and audit trail.
- [ ] TSK-026 (025): MVP regression suite and security review. Accept: phase 2 exit gate. Read [booking](architecture.md#booking-and-payment-engineering), [testing](architecture.md#testing-and-acceptance).

### Phase 3: distributed workflows
- [ ] TSK-030 (026): Transactional outbox and deduplicated worker. Accept: T09. [events](architecture.md#events-and-asynchronous-processing)
- [ ] TSK-031 (030): Temporal booking workflow with idempotent activities. Accept: T08 and payment timeout recovery.
- [ ] TSK-032 (031): Optional broker integration experiment. Accept: documented need, replay and lag test; otherwise record deferral.

### Phase 4: AI
- [ ] TSK-040 (026): Scoped MCP adapter and contract tests. Accept: invalid/foreign/unauthorized calls rejected. [mcp](ai.md#mcp-tool-contracts)
- [ ] TSK-041 (040): Python planner, structured preferences and bounded search. Accept: clarification and grounded offer IDs.
- [ ] TSK-042 (041): Deterministic itinerary solver. Accept: T12. [optimization](ai.md#itinerary-optimization)
- [ ] TSK-043 (042,031): AI planner UI and approved shared checkout. Accept: T11/T13, stale approval rejected.
- [ ] TSK-044 (043): Versioned evaluation dataset and baseline comparison. Accept: reproducible metrics, no fabricated results. [ai-agent](ai.md#agentic-ai-design)

### Phase 5: optional search/data/ML
- [ ] TSK-050 (030): Search benchmark and index experiment. Accept: measured baseline and rationale.
- [ ] TSK-051 (050): Optional analytics and recommendation/forecast baseline. Accept: chronological evaluation and synthetic-data disclaimer.

### Phase 6: infrastructure and reliability
- [ ] TSK-060 (026): Container builds, CI scans and basic metrics. Accept: repeatable deployment and health checks.
- [ ] TSK-061 (060): Kubernetes/Helm staging and GitOps experiment. Accept: documented deployment, rollback and teardown.
- [ ] TSK-062 (061,043): Load and failure experiments. Accept: measured results with hardware/workload and invariants.
- [ ] TSK-063 (062): Backup/restore and runbooks. Accept: T14.
- [ ] TSK-064 (063,044): Portfolio release documentation, demo and case study. Accept: all claims supported by actual implementation/tests.

### Deferred
Activities, transport, mobile, live supplier integrations, multi-currency, multi-cluster, GPU serving and advanced ML require separate scope decisions. See [roadmap](todo.md#delivery-roadmap).

## Expanded UI delivery gates
These are acceptance subchecks for existing tasks, not additional phases.
- TSK-010: authentication/account/workspace route guards and direct URL denial.
- TSK-013: home, flight/hotel results, offer detail, partner catalog/calendar/rates; responsive and accessible states.
- TSK-014: trip list/editor, revision conflict and draft deletion semantics.
- TSK-024: checkout, booking list/detail, pending polling and voucher gating.
- TSK-025: cancellation review, partner reservation views, admin booking/reconciliation/audit/incidents.
- TSK-026: execute design.md UI acceptance checklist for MVP routes.
- TSK-043: planner page, alternatives, progress, draft handoff and shared approval.
