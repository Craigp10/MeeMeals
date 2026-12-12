.PHONY: test lint run build docker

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
