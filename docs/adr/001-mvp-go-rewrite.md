# ADR 001 — MVP rewrite: Go API, Postgres, static SPA, one deployable

> **Partly superseded by ADR 002** (`docs/adr/002-mvp-definition.md`, 2026-12-10): Cognito replaces Firebase, discovery (profiles, follows, feed) is in the MVP, hosting is AWS. ADR 002 wins where they disagree.

## Goal
A single-deployable MeeMeals where a signed-in user builds a meal library, schedules meals on a calendar with their own slot names, and shares a meal by link that another user can fork into their own library.

## Context
v1 is Express 4 + Mongoose 5 + a CRA React 17 client. Development is primarily AI-assisted with a single human reviewer. That reviewer is fluent in Go and in JavaScript/React, but not in Next.js — the unfamiliarity is with that framework's server-side model (server components, server actions, its data-fetching conventions), not with the language or with React. Review capacity, not implementation speed, is the binding constraint. An iOS client is planned and is expected to be the primary surface over time.

## Decided (fixed; agents must not revisit)

- **Standalone Go API; no full-stack JavaScript framework.** Two or more clients (web, later iOS) need a shared backend. The objection is to a framework that blurs client and server in a model the reviewer does not know, not to JavaScript — client-side logic in TypeScript and React is expected and fine.
- **Authoritative rules live in Go, because they must live on the server.** Ownership checks, the shopping list caps, ingredient aggregation, fork semantics, and token verification are correctness and security boundaries; a client cannot be trusted to enforce them for any language's sake. Presentation logic, form behavior, local state, optimistic updates, and view-level derivation belong in the client and should not be pushed into the API to satisfy a language preference.
- **The client-to-data boundary is a network boundary, not a convention.** A discipline-enforced seam inside a full-stack framework ("don't import the DB client from a page") is a seam AI-written code violates repeatedly and that this reviewer is not positioned to catch. A client with no database driver installed cannot reach the database.
- **Postgres, not Mongo.** Fork lineage, ownership, and ordered ingredient/instruction lists are relational. v1's duplicate meal storage and hardcoded slot columns are document-modeling artifacts.
- **No SSR. Static React SPA served by the Go binary.** One deployable, one runtime, no Node in production. The only thing SSR would have bought is crawler-readable share links; that is solved when needed by injecting OpenGraph meta tags into the HTML shell from Go.
- **Bearer tokens only; no session cookies.** Dropping SSR removes the only consumer of a server-readable cookie, so web and iOS share one transport and one verification path.
- **Firebase Auth with Google and Apple providers.** Google OAuth was already the stated direction. Apple is mandatory rather than optional: App Store Review Guideline 4.8 requires Sign in with Apple in any iOS app offering third-party sign-in. Managed over self-issued because refresh-token rotation, revocation, and signing-key rotation are where AI-written auth code fails quietly, and quiet auth failures are the expensive kind. Cost is zero at the relevant scale — base Firebase Authentication is free on all plans, and Authentication with Identity Platform is free to 50K MAU. Only phone/SMS verification is billed, and it is not used.
- **Firebase UID is the user key; email is a nullable attribute.** Apple private relay may never yield a real address and users can revoke forwarding, so email cannot be identity. v1 treated it as identity.
- **No slot names in schema, API, or client.** Slots are user-defined rows. v1 hardcoded breakfast/lunch/dinner/snack in the calendar schema and again in the client's type union.
- **Repository layout is `api/`, `web/`, and later `mobile/`.** `server/` and `client/` are deleted once `web/` reaches parity.
- **`web/` is seeded by copying v1 components, not rewritten.** The four calendar views, the design pass, and the warm palette are recent work and carry over; a fresh directory is a layout decision, not a mandate to retype.
- **No data migration.** Only demo users and the author's records exist. Per-environment seed scripts replace migration, derived from the demo meals currently hardcoded in the v1 auth controller.
- **Mobile ships as the next spec, not in this one.** The API is built client-agnostic now so that spec requires no API changes.
- **Shopping lists are in the MVP, generation only — no delivery.** Generated from a calendar date range, capped at 14 days, 5 active per user, caps enforced in Go. Exceeding the active cap fails with an error rather than evicting, because silent eviction can destroy the list being shopped from.
- **A generated shopping list is a frozen copy, not a live view of the schedule.** Live derivation fights per-item check-off: moving a meal out of the range would make a ticked row vanish or an unticked row appear mid-shop. A consequence worth noting — because nothing re-derives in place, list items need no provenance column, so manual and generated rows are indistinguishable by design.
- **Shopping list aggregation is exact-match only.** Same name (case-folded, trimmed) and same unit sums; differing units stay separate. No plural stemming, no unit conversion. Volume-to-mass requires per-ingredient density, so the honest options were "never wrong" or "needs a food database" — the former, with improvement explicitly deferred.
- **Soft delete is the project-wide default.** Meals, shopping lists, and list items are flagged, not removed. Unlike v1, soft-deleted rows must be filtered in the data layer; v1 leaked them and made the browser filter, which is the defect this replaces.

### Toolchain (settled 2026-11-30)

- **Router: `net/http` stdlib `ServeMux`.** Go 1.22+ covers method and path patterns natively. No dependency, nothing owning application structure. `chi` is the fallback only if middleware composition becomes unmanageable.
- **Postgres access: `sqlc` + `pgx`.** Queries are hand-written SQL; sqlc parses the goose migration files to type-check them and generates the row-scanning Go. Chosen because schema drift becomes a compile error rather than a runtime fault, and because every query stays visible SQL the human reviewer can read — an ORM hides the query, and hand-written `rows.Scan` fails silently on argument reorder. Accepted costs: a codegen step after every SQL edit, and dynamic/variable-filter queries must be hand-written against `pgx`.
- **Migrations: `goose`.** Plain SQL up/down files, embeddable in the binary so `./api migrate up` needs no second tool. `tern` is the acceptable swap. `atlas` rejected — declarative schema management solves a problem this project does not have.
- **Seeds: the API binary, not a separate tool.** `./api seed --env=dev` over per-environment SQL files. No `--env`, no run; demo content is unloadable when env is prod.
- **Share tokens: 32 bytes from `crypto/rand`, base64url, unique index, `revoked_at` column.** Stored raw rather than hashed, deliberately: hashing would protect against a database leak but makes the link impossible to re-display for a copy-link action. A token grants read on one meal its owner chose to share, so re-display wins.
- **Client: Vite + React + TypeScript, react-router in declarative mode, TanStack Query for data access.** Vite replaces the deprecated `react-scripts`. Declarative routing specifically — react-router's framework mode ships an SSR server, which the no-SSR decision forbids. TanStack Query is non-optional: without it, AI-written code produces bespoke `useEffect` fetching per component, which is the unreviewable sprawl this architecture exists to prevent. Components never call `fetch` directly; one client module owns it.
- **No Redis.** It existed solely for `express-session`. Firebase tokens are stateless and verified against JWKS with the key set cached in process memory. Removed from `docker-compose.yml`; reintroduce only when rate limiting or caching justifies it.

## Delegated (agents decide; record the outcome here)

The toolchain questions formerly listed here were discussed and promoted to Decided above. What remains is genuinely hop-level.

- **Exact dependency versions** — resolved at install rather than pinned here. Constraint: Go 1.22+ for `ServeMux` patterns; no package requiring a Node runtime in production.
- **Package layout inside `api/`** — constraint: the data layer must be the only place that opens a connection, and ownership predicates must live in the SQL, not in handlers.
- **Error response shape** — constraint: one consistent JSON envelope across all endpoints; internal errors never leak SQL text, driver messages, or stack traces to the client.
- **Which queries need hand-written `pgx`** — the dynamic-filter cases sqlc cannot express. Constraint: hand-written queries still carry the ownership predicate, and each one is justified in a comment.
- **Table and column naming** — constraint: internally consistent; no slot names, and no column treating email as identity.
- **How the SPA build reaches the Go binary** — `embed.FS` or a mounted directory. Constraint: one artifact, and the SPA fallback route must not shadow `/api/*`.

## Consequences

- Server-authoritative rules live in Go. The client owns presentation, interaction, and view-level logic in TypeScript and React — a real layer, not a thin shell.
- One language owns all data access. The web client cannot bypass the API because it has no means to.
- Deployment is one container and one process plus Postgres.
- Identity is outsourced to Google. Migrating off Firebase later means re-authenticating every user. Accepted; Auth0 was the alternative with cleaner OIDC portability and weaker iOS ergonomics, and iOS ergonomics were weighted higher.
- Apple Developer Program membership ($99/yr) becomes a cost as soon as Apple sign-in is wired on web, not deferred until App Store submission.
- Mongo and all v1 data are abandoned. v1 remains in git history as the only reference.
- An unresolved duplicate-identity case ships: the same person signing in with Google and then Apple gets two accounts, and private relay makes email matching impossible. Deferred deliberately rather than discovered later.
- SSR remains available later without rework, since the API is already a separate service.

## Log
- 2026-11-30 — Initial draft. Decisions above settled across four interview rounds with the author.
- 2026-11-30 — Standalone Go API chosen over Next.js full-stack after the author identified Go familiarity and AI-led development as the governing constraints; the recommendation had previously favored a single full-stack deployable.
- 2026-11-30 — SSR dropped after cost accounting showed the extra network hop and second runtime bought nothing for authenticated pages.
- 2026-11-30 — Apple provider added once App Store Guideline 4.8 was identified as a hard requirement; this also forced Firebase UID as the user key.
- 2026-11-30 — Shopping lists pulled into the MVP by the author after initially being deferred. Scoped to generation with check-off; delivery and smarter aggregation deferred.
- 2026-11-30 — All seven toolchain items discussed with the author and promoted from Delegated to Decided: stdlib router, sqlc + pgx, goose, binary-hosted seeds, raw share tokens, Vite client stack, Redis removed.
