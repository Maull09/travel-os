# TravelOS
AI-native travel booking and distributed reservation platform. Phase 0 provides a local web preview, API health endpoints, and a PostgreSQL baseline.

Start with [agent instructions](AGENTS.md). Read the five specifications below before implementation.

The initial product is a synthetic flight and hotel marketplace with conventional booking and, later, MCP-powered trip planning. All payments and suppliers are simulated. The project is intended to demonstrate software engineering, AI, distributed systems and infrastructure through reproducible experiments.

## Run locally

Install Docker with Compose v2. From the repository root, copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` to a private local value. In PowerShell, use `Copy-Item .env.example .env` to create the file. Start the stack with the following command.

```sh
docker compose up --build -d
```

Open [TravelOS](http://127.0.0.1:3000). The API exposes [liveness](http://127.0.0.1:8080/health/live) and [readiness](http://127.0.0.1:8080/health/ready). Readiness requires a database connection and the baseline migration. The database has no published port. `docker compose down` stops the stack and preserves the database volume.

## Verify

Install the Node.js version from `.node-version` and the Go version from `services/core/go.mod` for host-side checks. Run `npm ci --prefix apps/web` first.

| Command | Check |
|---|---|
| `make lint test` | ESLint, Go vet and API unit tests |
| `npm --prefix apps/web run typecheck` | Next.js route types and TypeScript |
| `make build` | Go and Next.js production builds |
| `make migrate` | Apply the PostgreSQL baseline |
| `make test-integration` | Apply the baseline twice and verify one migration record |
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
