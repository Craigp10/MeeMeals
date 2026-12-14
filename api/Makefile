.PHONY: test lint run build docker migrate-up migrate-down migrate-status test-integration

test:
	go test ./...

lint:
	golangci-lint run ./...

# Requires PORT, DATABASE_URL and APP_ENV in the environment.
run:
	go run ./cmd/api

build:
	go build -o bin/api ./cmd/api

docker:
	docker build -t meemeals-api .

# Requires DATABASE_URL in the environment.
migrate-up:
	go run ./cmd/api migrate up

# Requires DATABASE_URL in the environment.
migrate-down:
	go run ./cmd/api migrate down

# Requires DATABASE_URL in the environment.
migrate-status:
	go run ./cmd/api migrate status

# Runs the suite against the compose Postgres. Requires ../.env (see .env.example).
test-integration:
	docker compose -f ../docker-compose.yml up -d --wait postgres
	set -a; . ../.env; set +a; \
	  TEST_DATABASE_URL="postgres://$$POSTGRES_USER:$$POSTGRES_PASSWORD@127.0.0.1:$${POSTGRES_PORT:-5432}/$$POSTGRES_DB?sslmode=disable" \
	  go test ./...
