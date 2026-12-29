# ADR 002 — MVP definition: product scope and system design

Status: Accepted — 2026-12-10 (on merge of the PR that adds it)
Supersedes: parts of ADR 001 (listed under "Changes to ADR 001")
Design doc: `docs/design/mvp-system-design.md`

## Goal
Define what the MeeMeals MVP is and how it is built, so that specs can be written against fixed decisions.

## Context
MeeMeals exists to help people build a good relationship with food through sharing and discovery. Organization (planning, shopping) is a side effect, and the reason the author needs it himself. ADR 001 (2026-11-30) cut discovery to share links only and left hosting open; this ADR re-opens product scope with discovery as a core pillar and settles hosting on AWS, where gaining hands-on AWS / IaC / CI/CD experience is an explicit goal.

## Decided — product (fixed; specs must not revisit)

- **First users are the author, then friends who cook.** Not creators or influencers — they need an audience that doesn't exist yet.
- **"Good relationship with food" means intention and variety.** Planning what you eat, and trying meals real people make. Nutrition and weight-loss features are on the roadmap but not the MVP focus; calorie counting is deliberately out because it can work against the goal.
- **Core loop: discover → fork → schedule → shop.** Features that don't serve the loop are out by default.
- **Two milestones.**
  - **M1 — "I use it daily":** sign-in, meal library with tags, user-defined meal slots, calendar (several meals per slot, day/week/month), shopping list from a date range with check-off and manual items.
  - **M2 — "Friends join":** public profiles, one-way follows, following feed, share links, forking, visibility, username search, fork count.
- **M2-ready data from M1.** Meals carry owner, visibility, and `forked_from` from the first migration, so M2 needs no backfill.
- **Feed:** new public meals and forks from people you follow, newest first, no ranking.
- **Follows are one-way with no approval.** Privacy comes from per-meal visibility, not follower approval.
- **Meals are public by default** with a private toggle. Forks of public meals start public. Private meals never appear in feeds, profiles, or search.
- **Finding people:** username search and shareable profile links. No contact import, no suggestions.
- **Reactions:** none. A meal shows its fork count. No likes, no comments.
- **Share links** work without an account; forking from one prompts sign-up. A share link grants read of one meal, including a private one.
- **Fork tracking is one hop.** A fork shows "forked from <meal> by <user>". No lineage chain, no ancestry queries. Deleting the source does not break the fork's credit, because deletes are soft.
- **One client: a responsive, phone-friendly web app.** iOS follows after the MVP is validated.

## Decided — system (fixed; specs must not revisit)

- **Database: Postgres**, the single source of truth. Rejected DynamoDB (access patterns must be known up front; feed and analytics fight it) and document stores (schema drifts into application code). JSONB only for genuinely loose fields.
- **Modeled schema.** Linked tables for users, meals, ingredients, steps, tags, slots, scheduled meals, follows, share links, shopping lists. **Ingredients are rows**, not a JSON blob — shopping-list totals and future analytics are queries over them.
- **Append-only events table from M1** ("who did what to which thing, when": created / forked / scheduled). Raw history for a future trending engine. Nothing in the MVP reads it; the feed queries meals and follows directly.
- **One data-access layer is the only code that touches Postgres.** Methods are named after app operations. Ownership and visibility rules live in the SQL. No generic DAO, no "swappable database" abstraction.
- **Auth: Amazon Cognito**, Google as the only provider in the MVP. Apple is added with iOS. The API verifies Cognito tokens against published keys and keys its `users` row on the Cognito user id; email is a nullable attribute, not identity.
- **Bearer tokens, no session cookies.** Web and future iOS share one transport.
- **Backend: one Go service** exposing a REST/JSON API and serving the built web app. No microservices; the future analytics engine is the natural first split.
- **Web: React**, carrying over `client/` components and the warm palette, built with Vite (CRA is deprecated). No SSR. UI redesign is undecided and not part of this ADR.
- **Hosting: AWS, lean.** One EC2 instance runs the app container plus Caddy for HTTPS (Let's Encrypt). RDS Postgres (smallest burstable class). No load balancer.
- **Network.** EC2 in a public subnet; its security group allows only 443/80 inbound. SSH closed; shell access via SSM Session Manager. RDS in a private subnet, accepting 5432 only from the EC2 instance's security group. No NAT gateway.
- **Infrastructure as code: Terraform** for every AWS resource from day one.
- **CI/CD: GitHub Actions.** PRs run Go and web tests/lint and `terraform plan`. Merge to main builds the image, pushes to ECR, and redeploys on the instance via SSM. `terraform apply` runs by hand until the setup is stable.
- **GitHub → AWS via OIDC**, assuming a narrowly scoped IAM role per run. No stored AWS keys.
- **No cache, no Redis.** Add one when something is measurably slow.
- **No Kubernetes, no Helm** in the MVP.

## Carried forward from ADR 001 (still in force)

- No slot names in schema, API, or client; slots are user-defined rows.
- Soft delete is the default for meals, shopping lists, and list items, filtered in the data layer — no endpoint returns soft-deleted rows.
- A generated shopping list is a frozen copy, not a live view of the schedule.
- Shopping-list aggregation is exact-match only (case-folded, trimmed name + same unit). No unit conversion or plural stemming.
- Shopping-list caps enforced in Go: 14-day range, 5 active lists; exceeding the active cap errors rather than evicting.
- Share tokens: ≥128 bits from a CSPRNG, unique, revocable, never derived from the meal id.
- Seeding requires an explicit environment; demo content cannot load in prod.
- No data migration from v1 Mongo. `server/` and `client/` are deleted once the new stack reaches parity.

## Changes to ADR 001

- Firebase Auth → **Cognito**. Apple sign-in moves from MVP to the iOS milestone.
- Discovery cut to share links only → **profiles, follows, and a following feed are in the MVP** (M2).
- Hosting "open" → **AWS, one EC2 + RDS, Terraform, GitHub Actions**.
- Denormalized `fork_path` → dropped; fork tracking is one hop.
- Repository layout (`api/`, `web/`, later `mobile/`) is unchanged.

## Delegated (specs decide; record the outcome here)

- **Query tooling** (sqlc + pgx vs plain pgx) and **migration tool** — constraint: plain SQL migrations, runnable forward on an empty database; every query visible as SQL.
- **Package layout inside `api/`** — constraint: the data layer is the only place that opens a connection.
- **REST route shapes and error envelope** — constraint: reads are GETs, no action-named endpoints, one JSON error shape, no internal errors leaked.
- **How the web build reaches the binary** (`embed.FS` vs mounted dir) — constraint: one image; SPA fallback must not shadow `/api/*`.
- **AWS region, instance size, Terraform state backend** — constraint: state is remote and locked, never local-only; nothing in a NAT-requiring private subnet.
- **Table and column naming** — constraint: consistent; no slot names; email is not identity.

## Consequences

- Every MVP feature query (feed, fork count, shopping totals) is a single SQL query; nothing is maintained by fan-out.
- The single EC2 instance is a single point of failure. Accepted at friends scale; moving to ECS + load balancer later is a deploy change, not a code change.
- Running cost is roughly $20–25/month (EC2 + RDS + small extras), estimated, not quoted.
- Identity lives in Cognito. Leaving it means re-authenticating every user.
- Google and (later) Apple sign-in by the same person produce two accounts until a linking flow exists.
- The events table grows without a consumer until the analytics engine exists.

## Not in the MVP

Global feed and trending (needs an analytics engine), "made it" posts, health and nutrition features, likes, comments, notifications, recipe import, iOS app, Kubernetes + Helm, a cache layer.

## Log
- 2026-12-10 — Product scope, milestones, and system design settled with the author across a design-track interview. Feature list mirrored to Notion "Feature Set" → MVP.
- 2026-12-10 — Package layout inside `api/` (#23): `cmd/api` holds `main` (config load, HTTP server, graceful shutdown); everything else lives under `internal/` — `internal/appconfig` (env config; not `config/`, which the root `.gitignore` ignores) and `internal/server` (routes and probes). The data layer will be its own `internal/` package and the only one that opens a connection.
- 2026-12-12 — Migration tool (settles Delegated "migration tool"): goose v3 (v3.30.2), using its Provider API (`goose.NewProvider`), not the package-level globals, with `pgx/v5/stdlib` as the driver and `goose.WithSessionLocker(lock.NewPostgresSessionLocker())` so concurrent migration runs serialize on a Postgres session lock instead of racing. Migrations are plain SQL files under `api/internal/migrate/migrations/`, embedded via `embed.FS` and exposed as `migrate.FS`, runnable forward on an empty database. `internal/migrate` owns a short-lived connection that it opens and closes within each `Up`/`Down`/`Status`/`Version` call — a refinement of the Delegated "package layout" constraint: the long-lived connection pool that serves requests still belongs solely to the future data-access layer, but the migration runner is a second, narrowly-scoped place that is allowed to open Postgres connections, bounded to the lifetime of one CLI invocation. Partially settles Delegated "table and column naming": primary keys are `uuid DEFAULT gen_random_uuid()` (core since Postgres 13, no `pgcrypto` needed) and timestamps are `timestamptz`, defaulting to `now()` where they record creation. Go toolchain bumped from 1.22 to 1.26 (goose v3.30.2 requires `go 1.26.0`); `api/Dockerfile`'s build stage moved from `golang:1.24-alpine` to `golang:1.26-alpine` to match.
- 2026-12-13 — Deferrable unique constraints (M1 schema, #25): five position-ordering constraints are `DEFERRABLE INITIALLY IMMEDIATE` — `meal_ingredients_meal_id_position_key`, `meal_steps_meal_id_position_key` (`00002_meals.sql`), `meal_slots_user_id_position_key`, `scheduled_meals_user_id_scheduled_on_slot_id_position_key` (`00003_slots_and_schedule.sql`), and `shopping_list_items_list_id_position_key` (`00004_shopping_lists.sql`). They exist so a reorder (#26) can run `SET CONSTRAINTS <name> DEFERRED` at the start of its transaction and then issue the natural `UPDATE ... SET position = position + 1 WHERE ...`, instead of shifting positions negative and back to dodge an immediate uniqueness check. `INITIALLY IMMEDIATE` means today's behavior is unchanged: a single bad insert is still rejected at statement time; deferral only takes effect inside a transaction that asks for it by name. Known cost: a deferrable unique constraint cannot serve as an `ON CONFLICT` arbiter. The two arbiters this app actually wants — `users (cognito_sub)`, for Cognito first-login provisioning, and `meal_tags (meal_id, tag)`, for idempotent tag-add — are deliberately left non-deferrable (and, for `meal_tags`, a plain primary key) so they remain usable as `ON CONFLICT` targets. `meal_slots`' `UNIQUE (user_id, name)` is also non-deferrable; it stops duplicate slot names and has nothing to do with ordering.
- 2026-12-20 — Cutover (#46): v1 is retired. `server/` (Express/Mongo/Redis) and `client/` are deleted, and the `backend`, `client`, `mongo` and `redis` services and their volumes are removed from `docker-compose.yml`, so `docker compose up` starts Postgres, the Go API and `web/` only. v1 stays recoverable from git history; no v1 data is migrated.
