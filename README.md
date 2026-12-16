# TravelOS
AI-native travel booking and distributed reservation platform. The local sandbox supports flight and hotel search, customer trip drafts, checkout quote review and approval, and operator-assigned workspaces for catalog, inventory and rate management.

Start with [agent instructions](AGENTS.md). Read the five specifications below before implementation.

The marketplace supports conventional booking and MCP-powered round-trip planning. All payments and suppliers are simulated. The project is intended to demonstrate software engineering, AI, distributed systems and infrastructure through reproducible experiments.

## Run locally

Install Docker with Compose v2. From the repository root, copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` to a private local value. In PowerShell, use `Copy-Item .env.example .env` to create the file. Start the stack with the following command.

```sh
docker compose up --build -d
```

Open [TravelOS](http://127.0.0.1:3000) and use the account link to register with synthetic details. Use the exact origin configured in `WEB_ORIGIN` when signing in. The Go API requires that origin for account changes. The API exposes [liveness](http://127.0.0.1:8080/health/live) and [readiness](http://127.0.0.1:8080/health/ready). Readiness requires the applied migrations. The database has no published port. `docker compose down` stops the stack and preserves the database volume.

Customer accounts are self-service. In the local sandbox, an operator provisions partner workspaces in `public.partners` and assigns registered users through `public.memberships`. Admin access requires an operator to set `public.users.is_admin`.

Run `make seed` after startup to populate simulated offers about 60 days ahead and open the marketplace home page. Use `make seed SEED_DATE=YYYY-MM-DD` to reproduce dataset v1 for a specific starting date. Repeating the same date leaves existing offers and inventory intact.

Open **AI planner** after signing in to compare round-trip flights and stays, then apply a proposal to an editable draft. To try model-assisted preference extraction, configure both `OLLAMA_URL` and `PLANNER_MODEL` for an existing local Ollama instance. The default planner works without a model server.

Open **Activities** to browse timed experiences and fixed-date admission. Dated packages show eligibility, attendee pricing and availability. Add a package to My trips or include an activity on a full day between the planner’s arrival and departure dates. A combined booking uses the usual checkout, with activity vouchers available after simulated capture.

Add a flight or stay to a trip and open **Review checkout**. Use fictional names and an `@example.test` contact address. Approve the quote to submit the booking and open its status page. The Go service persists simulated payments and recovers their results from the simulator ledger. Set a private `PAYMENT_WEBHOOK_SECRET` of 32 bytes or more to enable signed notifications.

To exercise the Temporal runner locally, start with `docker compose -f compose.yaml -f compose.temporal.yaml up -d --build`. The Temporal development server keeps workflow history in a named volume and stays on the Compose network. The standard stack runs the same booking and payment logic with the PostgreSQL worker.

## Verify

Install the Node.js version from `.node-version` and the Go version from `services/core/go.mod` for host-side checks. Run `npm ci --prefix apps/web` first.

| Command | Check |
|---|---|
| `make lint test` | ESLint, Go vet and API unit tests |
| `npm --prefix apps/web run typecheck` | Next.js route types and TypeScript |
| `make build` | Go and Next.js production builds |
| `make migrate` | Apply the PostgreSQL baseline |
| `make test-integration` | Apply the migrations twice and verify unchanged migration records |
| `make test-identity` | Check registration, sessions, workspace guards and tenant isolation on a running disposable Compose stack |
| `make test-catalog` | Seed a disposable running stack and verify partner mutations, public search, prices and availability |
| `make test-trip` | Run the catalog checks, then verify tenant capacity and rates, trip revisions, and offer-to-draft integration on a disposable stack |
| `make test-commerce` | Verify PostgreSQL holds, quote and approval validation, booking idempotency and payment recovery on a disposable stack |
| `make test-temporal` | Run the commerce regression suite against a local Temporal server and verify retry after an interrupted capture activity |
| `make eval-planner` | Run workflow tests and compare planner configurations on the versioned evaluation cases |
| `make test-planner` | Verify planner handoff, stale approval rejection, and manual checkout during a planner outage on a seeded disposable stack |
| `make test-activities` | Verify catalog filters, eligibility, timeline changes, combined checkout, activity vouchers and cancellation on a seeded disposable stack |
| `make smoke` | Check the running web, API liveness and database readiness |

The Makefile wraps the same commands used by the Phase 0 GitHub Actions workflow. On PowerShell without Make, run the commands in [Makefile](Makefile) individually.

## Documentation

| File | Purpose |
|---|---|
| [Product](docs/product.md) | Requirements, roles and scope |
| [Architecture](docs/architecture.md) | Backend, database, APIs, transactions, events, infrastructure, security, testing and ADRs |
| [Design](docs/design.md) | UX and interaction flows |
| [TODO](docs/todo.md) | Roadmap, dependencies and acceptance criteria |
| [AI](docs/ai.md) | Agents, MCP, optimization, evaluation and ML |
