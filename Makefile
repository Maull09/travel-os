.PHONY: dev migrate test lint test-integration test-identity build smoke down

dev:
	docker compose up --build -d

migrate:
	docker compose run --rm migrate

test:
	cd services/core && go test ./...

lint:
	cd services/core && go vet ./...
	npm --prefix apps/web run lint

test-integration:
	docker compose run --rm migrate -f /workspace/tests/integration/migrations.sql

test-identity:
	node tests/integration/identity.mjs register
	docker compose run --rm migrate -f /workspace/tests/integration/identity-fixtures.sql
	node tests/integration/identity.mjs

build:
	cd services/core && go build -o ../../.cache/build/ ./...
	npm --prefix apps/web run build

smoke:
	node tests/integration/smoke.mjs

down:
	docker compose down
