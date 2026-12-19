.PHONY: dev migrate seed test lint test-integration test-identity test-catalog test-activities test-trip test-commerce test-temporal test-planner eval-planner build smoke down

dev:
	docker compose up --build -d

migrate:
	docker compose run --rm migrate

seed: migrate
	docker compose run --rm migrate $(if $(SEED_DATE),-v seed_date=$(SEED_DATE)) -f /workspace/services/core/migrations/demo-seed.sql

test:
	cd services/core && go test ./...

lint:
	cd services/core && go vet ./...
	npm --prefix apps/web run lint

test-integration:
	docker compose run --rm migrate -f /workspace/tests/integration/migrations.sql
	docker compose run --rm migrate -f /workspace/tests/integration/catalog-constraints.sql

test-identity:
	node tests/integration/identity.mjs register
	docker compose run --rm migrate -f /workspace/tests/integration/identity-fixtures.sql
	node tests/integration/identity.mjs

test-catalog: seed test-identity
	node tests/integration/catalog.mjs

test-activities:
	node tests/integration/activities.mjs draft checkout

test-trip: test-catalog
	node tests/integration/trips.mjs prepare
	docker compose run --rm migrate -f /workspace/tests/integration/partner-trip-fixtures.sql
	node tests/integration/trips.mjs

test-commerce:
	docker compose run --rm --build commerce-test

test-temporal:
	docker compose -p travelos-temporal-test -f compose.yaml -f compose.temporal.yaml run --rm --build commerce-test

eval-planner:
	docker compose run --rm --no-deps planner python -m unittest test_workflow
	docker compose run --rm --no-deps planner python evaluate.py

test-planner:
	node tests/integration/planner.mjs combined
	docker compose stop planner
	@trap 'docker compose up -d planner' EXIT; node tests/integration/planner.mjs outage

build:
	cd services/core && go build -o ../../.cache/build/ ./...
	npm --prefix apps/web run build

smoke:
	node tests/integration/smoke.mjs

down:
	docker compose down
