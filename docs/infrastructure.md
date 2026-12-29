# MeeMeals infrastructure and setup

> **Partly superseded by ADR 002** (`docs/adr/002-mvp-definition.md`, 2026-12-10): Cognito replaces Firebase, discovery (profiles, follows, feed) is in the MVP, hosting is AWS. ADR 002 wins where they disagree.

Target architecture for the v2 rewrite. Decisions behind it live in `docs/adr/001-mvp-go-rewrite.md`.

This describes where the project is going, not where it is. The v1 `client/` and `server/` directories were removed at cutover (#46); see "v1, for reference" at the bottom.

## Shape

One Go binary serves the JSON API and the compiled React SPA. Postgres is the only backing service.

```
browser / iOS  ──►  Go binary  ──►  Postgres
                     ├── /api/*     JSON
                     └── /*         static SPA build
                    
Firebase  ──► ID token verified against Google JWKS (no callback to Firebase at request time)
```

No Node process in production. No Redis. No separate frontend deployment.

## Repository layout

```
api/                  Go — API, data layer, migrations, seeds, static serving
web/                  Vite + React + TypeScript SPA
mobile/               Expo / React Native (later spec, not yet present)
docs/
  adr/                committed architecture decisions
  specs/              working specs (gitignored)
  infrastructure.md   this file
docker-compose.yml    Postgres + the Go service
```

`client/` and `server/` were v1 and are deleted; they remain in git history.

## Toolchain

| Concern | Choice |
|---|---|
| API language | Go (1.22+, for `ServeMux` method/path patterns) |
| HTTP routing | `net/http` standard library |
| Database | Postgres |
| DB driver | `pgx` |
| Query layer | `sqlc` — hand-written SQL, generated Go |
| Migrations | `goose` — plain SQL up/down, embedded in the binary |
| Seeds | the API binary, `./api seed --env=<env>` |
| Auth | Firebase Auth (Google + Apple providers) |
| Web build | Vite |
| Web framework | React + TypeScript |
| Web routing | react-router, declarative mode (no framework/SSR mode) |
| Web data | TanStack Query |
| Containers | Docker Compose |

Deliberately absent: ORM, Redis, Node in production, SSR, API gateway, message queue.

## Services

| Service | Port | Notes |
|---|---|---|
| `api` | 8080 | serves `/api/*` and the SPA build |
| `postgres` | 5432 | named volume for data |

v1's separate `client` service on port 8000 goes away — the SPA is served by the API in all environments, so local and deployed behave the same.

## Configuration

All configuration comes from the environment. Nothing is hardcoded — v1 hardcoded the API base URL in the client, which is why it could not be deployed without a code edit.

| Variable | Purpose |
|---|---|
| `PORT` | HTTP listen port |
| `DATABASE_URL` | Postgres connection string |
| `APP_ENV` | `dev` \| `test` \| `prod` — gates seeding |
| `FIREBASE_PROJECT_ID` | audience claim checked during token verification |
| `WEB_DIR` | path to the SPA build, when not embedded |

Web build-time variables use Vite's `VITE_` prefix and are read via `import.meta.env`:

| Variable | Purpose |
|---|---|
| `VITE_FIREBASE_API_KEY` | Firebase client SDK |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase client SDK |
| `VITE_FIREBASE_PROJECT_ID` | Firebase client SDK |

Firebase client config is not secret — it identifies the project, it does not authorize anything. Trust comes from server-side token verification.

`.env*` is gitignored. Keep a committed `.env.example` listing every variable with placeholder values.

## Local development

```bash
docker compose up              # Postgres + api
./api migrate up               # apply migrations
./api seed --env=dev           # load demo content
```

Web, during development, runs Vite's dev server separately for hot reload and proxies `/api` to the Go binary. The production path — Go serving the built assets — is what gets deployed and should be smoke-tested before shipping, since the dev proxy hides fallback-routing mistakes.

```bash
cd web && npm run dev          # dev server with HMR, proxies /api
cd web && npm run build        # static build the Go binary serves
```

After editing any `.sql` query file:

```bash
sqlc generate                  # regenerate typed Go; commit both SQL and output
```

## Migrations

Plain SQL up/down files applied in version order, embedded in the binary so no second tool is needed in any environment.

```bash
./api migrate up
./api migrate down             # one step
./api migrate status
```

Every migration must be runnable forward on an empty database — that is the only path to a new environment, since no v1 data is migrated.

## Seeding

Three environment profiles:

| Env | Contents |
|---|---|
| `dev` | full demo set — the two demo meals from v1, with ingredients, instructions, tags |
| `test` | minimal deterministic fixtures |
| `prod` | reference data only; demo content must be impossible to load |

Seeding refuses to run unless `--env` is given explicitly. There is no default, deliberately: a default is how demo accounts reach production.

## Auth flow

1. The web SPA or iOS app signs in via Firebase (Google or Apple) and receives an ID token.
2. The client sends it as `Authorization: Bearer <token>` on every API request.
3. Go verifies the token's signature against Google's JWKS, and checks `aud`, `iss`, and `exp`. The key set is cached in process memory and refreshed periodically. A stale or unreachable key set fails closed.
4. The token's Firebase UID resolves to a `users` row, created on first sight.

No session cookies anywhere — there is no SSR, so nothing server-side needs to read one. Web and mobile share one transport and one verification path. Which provider minted the token is invisible to the API.

## Deployment

Still open — see "Open" below. What is fixed: the artifact is one container image containing the Go binary and the SPA build, plus a managed Postgres. No orchestration beyond that is warranted at this size.

## Open

Not yet decided, and not blocking the MVP:

- Hosting target for the container and the Postgres instance
- CI/CD pipeline and where migrations run during deploy
- Whether the SPA build is embedded via `embed.FS` or mounted from disk
- Backup and restore procedure for Postgres
- Observability: logging format, metrics, error reporting
- Custom domain and TLS termination (`meemeals.com` currently points at the v1 EC2 setup)

## v1, for reference

What is being replaced, so the delta is legible:

| | v1 | v2 |
|---|---|---|
| API | Express 4 | Go |
| Database | MongoDB + Mongoose 5 | Postgres |
| Sessions | `express-session` + Redis | stateless Bearer tokens |
| Auth | bcrypt passwords, demo-only login | Firebase, Google + Apple |
| Client build | `react-scripts` (CRA 4) | Vite |
| Client | React 17, react-router 5 | React, react-router declarative |
| Processes | client + backend + mongo + redis | api + postgres |
| API base URL | hardcoded in client source | environment variable |

v1 data is not migrated. It remains in git history as the only reference.
