![MeeMeals](web/public/meemeal.png)

MeeMeals helps you get organized with your meals: build a meal library, schedule meals into slots on a calendar, and generate shopping lists.

The stack is a Go API (`api/`) on Postgres, with a React + TypeScript + Vite web app (`web/`). Design: `docs/adr/002-mvp-definition.md` and `docs/design/mvp-system-design.md`. The v1 Express/Mongo stack was retired in #46 and lives only in git history.

## Local development

1. `cp .env.example .env` and set `POSTGRES_PASSWORD` (Postgres will not start without it).
2. `docker compose up --build`

This starts only Postgres, the Go API and the web app:

| Service | URL |
| --- | --- |
| web | http://localhost:5173 |
| api | http://localhost:8081 (`/api/healthz`, `/api/readyz`) |
| postgres | localhost:5432 |

Change ports with `WEB_PORT`, `API_PORT` and `POSTGRES_PORT` in `.env`. Data lives in the `postgres_data` volume; `docker compose down -v` deletes it.

Auth is not wired yet, so there is no sign-in locally. The web app shows stub data until the meal, slot and calendar endpoints are wired.

To run the web app outside Docker: `cd web && cp .env.example .env && npm install && npm run dev`.

### Migrate

`docker compose up api` applies every pending migration before the service starts serving traffic. There is no flag or environment variable to skip this. A normal restart is a no-op once the schema is current.

To run migrations by hand against `DATABASE_URL`:

- `api migrate up` applies every pending migration; safe to repeat.
- `api migrate down` rolls back exactly one step. This drops the tables that migration created and the data is not recoverable. It acts on whatever database `DATABASE_URL` names, with no confirmation prompt.
- `api migrate status` lists each migration as applied or pending.

For example, against the compose stack: `docker compose run --rm api migrate status`.

### Seed

Per-environment seed data is not available yet (tracked in #27).

### Tests

- API: `cd api && make test` (`make test-integration` runs the Postgres-backed tests).
- Web: `cd web && npm test` (needs Node 22 or newer).

## Deploy

Deployment (Terraform, CI/CD, single image) is not in place yet. The target design is in `docs/infrastructure.md`.
