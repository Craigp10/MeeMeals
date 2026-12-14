# Migrations Tooling and the M1 Schema — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Versioned plain-SQL migrations embedded in the `api` binary, driving the full M1 schema, runnable as `api migrate up | down | status` and applied automatically when the service starts.

**Architecture:** A new `api/internal/migrate` package embeds `migrations/*.sql` with `go:embed` and drives them through goose's `Provider` API over a short-lived `database/sql` handle opened with the pgx stdlib driver. `cmd/api` gains a subcommand dispatch: `api migrate <up|down|status>` runs migrations and exits; the bare `api` runs `up` and then serves HTTP. The migration connection is opened and closed inside `internal/migrate`; no other package opens a connection in this plan.

**Tech Stack:** Go 1.26, `github.com/pressly/goose/v3` v3.30.2 (Provider API + `lock.NewPostgresSessionLocker`), `github.com/jackc/pgx/v5` v5.13.0 (`pgx/v5/stdlib` driver), Postgres 18.

**Spec:** GitHub issue #25 "Migrations tooling and the M1 schema" (scope, acceptance criteria), with `docs/design/mvp-system-design.md` (entities, read paths) and `docs/adr/002-mvp-definition.md` (fixed decisions, delegated items).

> **Do not use `docs/specs/001-mvp-go-rewrite/spec.md`** as a source. It is the ADR 001-era spec and contradicts ADR 002 on auth (Firebase vs Cognito), milestone boundaries (`share_links` in M1 vs M2), and naming (`meal_instructions` vs `meal_steps`). ADR 002 and issue #25 win.

## Global Constraints

- Migrations MUST be plain SQL up/down files, embedded in the binary, runnable forward on an empty database (ADR 002, Delegated → migration tool).
- Slot names (`breakfast`, `lunch`, `dinner`, `snack`, `brunch`, `supper`) MUST NOT appear anywhere in the schema. Slots are user-defined rows.
- `follows` and `share_links` are M2. This plan MUST NOT create them.
- Meals MUST carry `owner_id`, `visibility`, and `forked_from` from the first migration so M2 needs no backfill (ADR 002, Decided → product).
- Deletes are soft for `meals`, `shopping_lists`, `shopping_list_items` (`deleted_at timestamptz NULL`). No table in this plan is hard-deleted by the application.
- `users` is keyed on the Cognito `sub`; `email` is nullable and is NOT identity.
- `events` is append-only: actor, verb, object type, object id, timestamp.
- Errors surfaced to a human MUST NOT include SQL text or driver messages (AGENTS.md Principle 2).
- No environment variable or flag may skip migrations on start.
- Every PR from this plan references `Closes #25`; the branch is `setup-postgres`.

## Review Focus

1. **`migrate up` run twice** (the normal `docker compose restart api` path) must be a clean no-op with exit 0, not an error. → Task 1.
2. **Empty or unreachable `DATABASE_URL`** must exit non-zero with a message naming `DATABASE_URL`, carrying no driver or SQL text. → Task 1.
3. **Two `api` containers starting at once** both run `up`; the Postgres session lock must serialize them so neither fails and no migration applies twice. → Task 6.
4. **`migrate down` with zero applied versions** must exit cleanly rather than panic or report a false success. → Task 1.
5. **An unknown subcommand** (`api migrate bogus`, `api bogus`) must print usage to stderr and exit non-zero — never fall through to serving HTTP. → Task 1.

---

### Task 1: goose wired, embedded, `api migrate up|down|status`, and the `users` table

**Files:**
- Modify: `api/go.mod` (bump `go 1.22` → `go 1.26.0`; add goose and pgx)
- Create: `api/go.sum`
- Modify: `api/Dockerfile:1` (`golang:1.24-alpine` → `golang:1.26-alpine`) and `api/Dockerfile:3` (`COPY go.mod ./` → `COPY go.mod go.sum ./`)
- Create: `api/internal/migrate/migrate.go`
- Create: `api/internal/migrate/migrations/00001_users.sql`
- Modify: `api/internal/appconfig/appconfig.go` (add `RequireDatabaseURL`)
- Modify: `api/cmd/api/main.go` (subcommand dispatch)
- Modify: `api/Makefile` (add `migrate-up`, `migrate-down`, `migrate-status`, `test-integration`)
- Modify: `docs/adr/002-mvp-definition.md` (Log entry)
- Test: `api/internal/migrate/migrate_test.go`, `api/internal/appconfig/appconfig_test.go`, `api/cmd/api/main_test.go`

**Interfaces:**
- Consumes: `appconfig.Load(getenv func(string) string) (Config, error)` — unchanged.
- Produces:
  - `appconfig.RequireDatabaseURL(getenv func(string) string) (string, error)` — trims, errors `DATABASE_URL is required` when empty.
  - `migrate.Up(ctx context.Context, databaseURL string, log *slog.Logger) error`
  - `migrate.Down(ctx context.Context, databaseURL string, log *slog.Logger) error`
  - `migrate.Status(ctx context.Context, databaseURL string, log *slog.Logger) error`
  - `migrate.Version(ctx context.Context, databaseURL string, log *slog.Logger) (int64, error)` — added in Task 6, same shape as the three above.
  - `migrate.FS` — the `embed.FS` holding `migrations/*.sql`, exported so tests can read it without a database.

All tests in `api/internal/migrate` live in the external test package `migrate_test`, so they use only the exported surface above.

**Decisions this task locks (record them in the ADR Log, step 10):**
- Tool: goose v3, Provider API (`goose.NewProvider`), not the package-level globals.
- Driver: `pgx/v5/stdlib` registered as `pgx`; goose dialect `goose.DialectPostgres`.
- Concurrency: `goose.WithSessionLocker(lock.NewPostgresSessionLocker())`.
- `migrate.Down` is **one step**, matching goose's default. Each up file has a working down; reversing the whole schema is a loop.
- Primary keys are `uuid` with `DEFAULT gen_random_uuid()`. `pgcrypto` is not needed — `gen_random_uuid()` is core since Postgres 13.
- Timestamps are `timestamptz`, defaulting to `now()` where they record creation.

- [ ] **Step 1: Add dependencies and bump the toolchain**

```bash
cd api
go mod edit -go=1.26.0
go get github.com/pressly/goose/v3@v3.30.2
go get github.com/jackc/pgx/v5@v5.13.0
go mod tidy
```

Then edit `api/Dockerfile`: base image `golang:1.26-alpine`, and `COPY go.mod go.sum ./` so the build still resolves modules now that a `go.sum` exists.

- [ ] **Step 2: Write the failing tests**

`api/internal/appconfig/appconfig_test.go` — add:

```go
func TestRequireDatabaseURL(t *testing.T) {
	got, err := appconfig.RequireDatabaseURL(func(string) string { return "  postgres://x  " })
	if err != nil || got != "postgres://x" {
		t.Fatalf("got %q, %v; want %q, nil", got, err, "postgres://x")
	}
	if _, err := appconfig.RequireDatabaseURL(func(string) string { return " " }); err == nil ||
		!strings.Contains(err.Error(), "DATABASE_URL is required") {
		t.Fatalf("got %v; want an error naming DATABASE_URL", err)
	}
}
```

`api/cmd/api/main_test.go` — the dispatch table, with no database involved. `dispatch` returns the chosen action as a string plus an error, so the test asserts routing without running anything:

```go
func TestDispatch(t *testing.T) {
	for _, tc := range []struct {
		args   []string
		want   string
		wantErr bool
	}{
		{args: []string{"api"}, want: "serve"},
		{args: []string{"api", "migrate", "up"}, want: "migrate:up"},
		{args: []string{"api", "migrate", "down"}, want: "migrate:down"},
		{args: []string{"api", "migrate", "status"}, want: "migrate:status"},
		{args: []string{"api", "migrate", "bogus"}, wantErr: true},
		{args: []string{"api", "migrate"}, wantErr: true},
		{args: []string{"api", "bogus"}, wantErr: true},
	} {
		got, err := dispatch(tc.args)
		if tc.wantErr {
			if err == nil {
				t.Errorf("%v: got %q, nil; want an error", tc.args, got)
			}
			continue
		}
		if err != nil || got != tc.want {
			t.Errorf("%v: got %q, %v; want %q, nil", tc.args, got, err, tc.want)
		}
	}
}
```

`api/internal/migrate/migrate_test.go` (package `migrate_test`) — integration, against a real Postgres. A helper skips when `TEST_DATABASE_URL` is unset, and every DB test in this plan uses it:

```go
func TestUpIsIdempotent(t *testing.T) {
	url := freshDatabase(t) // see step 4
	ctx := t.Context()
	if err := migrate.Up(ctx, url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatalf("first up: %v", err)
	}
	if err := migrate.Up(ctx, url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatalf("second up: %v", err)
	}
}

func TestDownOnEmptyDatabase(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Down(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatalf("down with nothing applied: %v", err)
	}
}

func TestUpRejectsUnreachableDatabase(t *testing.T) {
	err := migrate.Up(t.Context(), "postgres://nobody@127.0.0.1:1/none?sslmode=disable&connect_timeout=1",
		slog.New(slog.DiscardHandler))
	if err == nil {
		t.Fatal("got nil; want an error")
	}
	for _, leak := range []string{"SQL", "pq:", "pgx:", "SQLSTATE"} {
		if strings.Contains(err.Error(), leak) {
			t.Errorf("error leaks driver detail %q: %v", leak, err)
		}
	}
}

func TestUsersSchema(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url) // see step 4
	mustExec(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-1', 'craig')`)
	// cognito_sub is unique
	mustFail(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-1', 'other')`)
	// username is unique
	mustFail(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-2', 'craig')`)
	// email is nullable and not identity: two rows may both have NULL email
	mustExec(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-3', 'friend')`)
	var nullEmails int
	mustQueryRow(t, db, `SELECT count(*) FROM users WHERE email IS NULL`).Scan(&nullEmails)
	if nullEmails != 2 {
		t.Fatalf("got %d users with NULL email; want 2", nullEmails)
	}
}
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `cd api && go test ./...`
Expected: FAIL — `undefined: appconfig.RequireDatabaseURL`, `undefined: dispatch`, and `api/internal/migrate` does not exist.

- [ ] **Step 4: Write the test helpers in `api/internal/migrate/helpers_test.go` (package `migrate_test`)**

Helpers the whole plan reuses, so later tasks add only assertions:
- `testDatabaseURL(t *testing.T) string` — returns `os.Getenv("TEST_DATABASE_URL")`, or calls `t.Skip("TEST_DATABASE_URL is not set; run `make test-integration`")` when it is empty.
- `freshDatabase(t *testing.T) string` — reads `testDatabaseURL(t)`, creates a database named after the test (`CREATE DATABASE <sanitized t.Name()>`), registers `t.Cleanup` to drop it, and returns its URL. One isolated database per test means tests may run in parallel and a failed test leaves nothing behind.
- `open(t *testing.T, url string) *sql.DB` — `sql.Open("pgx", url)`, closed by `t.Cleanup`.
- `mustExec`, `mustFail`, `mustQueryRow` — thin `t.Fatalf` wrappers over `Exec`/`QueryRow`; `mustFail` asserts the statement returns an error.

- [ ] **Step 5: Implement `api/internal/appconfig/appconfig.go` → `RequireDatabaseURL`**

Same trim-then-require shape as `Load`'s internal `require`, returning `("", fmt.Errorf("DATABASE_URL is required"))` when blank. `Load` keeps its current behavior; the `migrate` subcommand uses only `RequireDatabaseURL` so it does not demand `PORT` and `APP_ENV`.

- [ ] **Step 6: Implement `api/internal/migrate/migrate.go`**

```go
//go:embed migrations/*.sql
var FS embed.FS
```

One unexported `withProvider(ctx, databaseURL string, log *slog.Logger, fn func(context.Context, *goose.Provider) error) error` that: opens `sql.Open("pgx", databaseURL)`, pings with a 10s timeout, builds
`goose.NewProvider(goose.DialectPostgres, db, FS, goose.WithSlog(log), goose.WithSessionLocker(locker))` where `locker, _ := lock.NewPostgresSessionLocker()`, defers `provider.Close()`, and calls `fn`. `Up`, `Down`, and `Status` are one-line wrappers calling `provider.Up`, `provider.Down`, and `provider.Status`.

Two details the signatures do not determine:
- The embed pattern is `migrations/*.sql`, so goose sees the files at `migrations/`; pass `FS` and let goose walk it.
- Every error returned to the caller is wrapped with a sentence of its own (`fmt.Errorf("could not reach the database named by DATABASE_URL: %w", err)` for the ping) — but the wrapped `err` is logged at debug, not returned, so no driver text reaches the message. Build the returned error from your own text only.

`Down` must treat "nothing to roll back" as success: goose returns `goose.ErrNoNextVersion` (or `sql.ErrNoRows` from an empty version table); check with `errors.Is` and return nil.

- [ ] **Step 7: Write `api/internal/migrate/migrations/00001_users.sql`**

Plain SQL with goose's annotations (`-- +goose Up`, `-- +goose Down`).

`users`:

| Column | Type | Constraint |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `cognito_sub` | `text` | `NOT NULL`, `UNIQUE` |
| `username` | `text` | `NOT NULL`, `UNIQUE` |
| `email` | `text` | nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

Down: `DROP TABLE users;`

- [ ] **Step 8: Implement the subcommand dispatch in `api/cmd/api/main.go`**

Add `dispatch(args []string) (string, error)` returning `"serve"`, `"migrate:up"`, `"migrate:down"`, or `"migrate:status"`, and an error naming the valid forms for anything else. `main` calls `dispatch(os.Args)`, and on error prints usage to stderr and exits 1. `run` switches on the result: the three `migrate:*` actions load `appconfig.RequireDatabaseURL`, call the matching `migrate` function, and return. `"serve"` keeps today's path unchanged — Task 6 adds the `up` call in front of it.

- [ ] **Step 9: Run the tests**

```bash
cd api && go test ./...
make test-integration
```
Expected: PASS. Without `TEST_DATABASE_URL`, the `migrate` DB tests report `SKIP`; `make test-integration` sets it and they PASS.

`make test-integration` brings up the compose `postgres` service and runs the suite against it. The credentials live in the repo-root `.env`, which `make` does not read on its own, so the target loads it explicitly:

```make
# Runs the suite against the compose Postgres. Requires ../.env (see .env.example).
test-integration:
	docker compose -f ../docker-compose.yml up -d --wait postgres
	set -a; . ../.env; set +a; \
	  TEST_DATABASE_URL="postgres://$$POSTGRES_USER:$$POSTGRES_PASSWORD@127.0.0.1:$${POSTGRES_PORT:-5432}/$$POSTGRES_DB?sslmode=disable" \
	  go test ./...
```

`--wait` makes compose block on the healthcheck already defined in `docker-compose.yml:70`, so the first test does not race the server's startup.

- [ ] **Step 10: Record the decisions in ADR 002's Log**

Append one dated entry to `docs/adr/002-mvp-definition.md` under `## Log`, naming: goose v3 as the migration tool (settles the Delegated "migration tool" item), the Provider API with a Postgres session lock, `internal/migrate` owning a short-lived connection it closes before serving (a refinement of the Delegated "package layout" constraint that the data layer is the only place that opens a connection), `uuid`/`gen_random_uuid()` primary keys and `timestamptz` timestamps (settles part of Delegated "table and column naming"), and the Go toolchain bump to 1.26.

- [ ] **Step 11: Commit**

```bash
git add api/go.mod api/go.sum api/Dockerfile api/Makefile api/cmd api/internal docs/adr/002-mvp-definition.md
git commit -m "feat(api): add goose migrations and the users table"
```

---

### Task 2: Meals, ingredients, steps, and tags

**Files:**
- Create: `api/internal/migrate/migrations/00002_meals.sql`
- Test: `api/internal/migrate/meals_test.go`

**Interfaces:**
- Consumes: `migrate.Up`, `freshDatabase`, `open`, `mustExec`, `mustFail`, `mustQueryRow` from Task 1; `users.id`.
- Produces: `meals.id` (referenced by Task 3's `scheduled_meals.meal_id`).

- [ ] **Step 1: Write the failing tests**

```go
func TestMealVisibilityDefaultsToPublic(t *testing.T)
// insert a meal with no visibility; expect 'public'. Insert visibility='sideways'; expect failure.

func TestForkedFromSurvivesSoftDeleteOfItsSource(t *testing.T)
// insert source + fork with forked_from = source.id;
// UPDATE meals SET deleted_at = now() WHERE id = source;
// SELECT forked_from FROM meals WHERE id = fork  -> still equals source.id
// and the source row is still selectable by id.

func TestMealChildrenAreOrderedAndScopedToTheirMeal(t *testing.T)
// two ingredients at position 0 and 1 on one meal -> ok;
// two ingredients at the same position on one meal -> fails;
// the same position on a different meal -> ok. Same three cases for meal_steps.

func TestMealTagsAreUniquePerMeal(t *testing.T)
// ('meal-1','quick') twice -> fails; ('meal-2','quick') -> ok.

func TestMealIndexesExist(t *testing.T)
// SELECT indexdef FROM pg_indexes WHERE tablename='meals'
// -> one index on (owner_id) and one on (forked_from).
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && make test-integration`
Expected: FAIL — `relation "meals" does not exist`.

- [ ] **Step 3: Write `api/internal/migrate/migrations/00002_meals.sql`**

`meals`:

| Column | Type | Constraint |
|---|---|---|
| `id` | `uuid` | PK, `DEFAULT gen_random_uuid()` |
| `owner_id` | `uuid` | `NOT NULL REFERENCES users(id)` |
| `title` | `text` | `NOT NULL` |
| `description` | `text` | nullable |
| `visibility` | `text` | `NOT NULL DEFAULT 'public'`, `CHECK (visibility IN ('public','private'))` |
| `forked_from` | `uuid` | nullable, `REFERENCES meals(id) ON DELETE RESTRICT` |
| `prep_time_minutes` | `integer` | nullable, `CHECK (prep_time_minutes >= 0)` |
| `servings` | `integer` | nullable, `CHECK (servings > 0)` |
| `deleted_at` | `timestamptz` | nullable |
| `created_at` / `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

`visibility` is `text` + `CHECK`, not a Postgres `ENUM`: adding a value later is a one-line constraint change rather than an `ALTER TYPE` that cannot run inside a transaction. `forked_from` is `ON DELETE RESTRICT` because deletes are soft — a fork's credit must never be removable by deleting its source.

`meal_ingredients`: `id uuid` PK, `meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE`, `position integer NOT NULL`, `name text NOT NULL`, `amount numeric` (nullable), `unit text` (nullable), `UNIQUE (meal_id, position)`.

`meal_steps`: `id uuid` PK, `meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE`, `position integer NOT NULL`, `body text NOT NULL`, `UNIQUE (meal_id, position)`.

`meal_tags`: `meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE CASCADE`, `tag text NOT NULL`, `PRIMARY KEY (meal_id, tag)`.

Indexes: `meals (owner_id)`, `meals (forked_from)` — the latter is the fork-count read path in the design doc.

Down drops the four tables in reverse dependency order.

- [ ] **Step 4: Run the tests**

Run: `cd api && make test-integration`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add api/internal/migrate
git commit -m "feat(api): add meals, ingredients, steps, and tags tables"
```

---

### Task 3: User-defined slots and scheduled meals

**Files:**
- Create: `api/internal/migrate/migrations/00003_slots_and_schedule.sql`
- Test: `api/internal/migrate/schedule_test.go`, `api/internal/migrate/no_slot_names_test.go`

**Interfaces:**
- Consumes: `users.id` (Task 1), `meals.id` (Task 2), the Task 1 helpers, and `migrate.FS`.
- Produces: `meal_slots.id`.

- [ ] **Step 1: Write the failing tests**

```go
func TestSeveralMealsPerSlotPerDay(t *testing.T)
// one user, one slot, one date: insert two different meals at positions 0 and 1 -> both succeed.
// Insert a third row reusing position 0 for that (user, date, slot) -> fails.

func TestSlotsAreOrderedPerUser(t *testing.T)
// two slots at position 0 for one user -> fails; position 0 for a second user -> ok.

func TestScheduleIsIndexedByUserAndDate(t *testing.T)
// pg_indexes shows an index on scheduled_meals covering (user_id, scheduled_on).
```

`no_slot_names_test.go` needs no database — it reads the embedded files:

```go
func TestMigrationsNameNoSlots(t *testing.T) {
	forbidden := []string{"breakfast", "lunch", "dinner", "snack", "brunch", "supper"}
	entries, err := fs.Glob(migrate.FS, "migrations/*.sql")
	if err != nil || len(entries) == 0 {
		t.Fatalf("got %d migrations, %v; want at least one", len(entries), err)
	}
	for _, name := range entries {
		b, err := migrate.FS.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		lower := strings.ToLower(string(b))
		for _, word := range forbidden {
			if strings.Contains(lower, word) {
				t.Errorf("%s contains the slot name %q; slots are user-defined data", name, word)
			}
		}
	}
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && make test-integration`
Expected: FAIL — `relation "meal_slots" does not exist`. `TestMigrationsNameNoSlots` passes already; it is a regression guard for every later migration.

- [ ] **Step 3: Write `api/internal/migrate/migrations/00003_slots_and_schedule.sql`**

`meal_slots`: `id uuid` PK, `user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `name text NOT NULL`, `position integer NOT NULL`, `created_at`/`updated_at timestamptz NOT NULL DEFAULT now()`, `UNIQUE (user_id, position)`, `UNIQUE (user_id, name)`.

`scheduled_meals`: `id uuid` PK, `user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `scheduled_on date NOT NULL`, `slot_id uuid NOT NULL REFERENCES meal_slots(id) ON DELETE CASCADE`, `meal_id uuid NOT NULL REFERENCES meals(id) ON DELETE RESTRICT`, `position integer NOT NULL`, `created_at timestamptz NOT NULL DEFAULT now()`, `UNIQUE (user_id, scheduled_on, slot_id, position)`.

That uniqueness is the shape issue #25 calls out: it pins ordering within a slot while permitting several meals in one slot on one day. `meal_id` is `RESTRICT` for the same reason as `forked_from` — a scheduled meal must not vanish behind a hard delete.

Index: `scheduled_meals (user_id, scheduled_on)` — the calendar read path.

Down drops `scheduled_meals` then `meal_slots`.

- [ ] **Step 4: Run the tests**

Run: `cd api && make test-integration`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add api/internal/migrate
git commit -m "feat(api): add user-defined meal slots and scheduled meals"
```

---

### Task 4: Shopping lists and list items

**Files:**
- Create: `api/internal/migrate/migrations/00004_shopping_lists.sql`
- Test: `api/internal/migrate/shopping_lists_test.go`

**Interfaces:**
- Consumes: `users.id` (Task 1), the Task 1 helpers.
- Produces: nothing later tasks depend on.

- [ ] **Step 1: Write the failing tests**

```go
func TestShoppingListItemsCarryNoProvenance(t *testing.T)
// information_schema.columns for shopping_list_items contains no column whose
// name mentions "meal" or "source": a generated list is a frozen copy, and
// hand-added rows need no distinction from generated ones.

func TestShoppingListItemFieldsAndDefaults(t *testing.T)
// insert an item with only (list_id, name, position) -> succeeds, checked = false,
// amount and unit are NULL.

func TestShoppingListItemsAreOrderedPerList(t *testing.T)
// two items at position 0 in one list -> fails; position 0 in a second list -> ok.

func TestShoppingListsAreSoftDeletable(t *testing.T)
// deleted_at and archived_at both exist, both nullable, both default NULL.
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && make test-integration`
Expected: FAIL — `relation "shopping_lists" does not exist`.

- [ ] **Step 3: Write `api/internal/migrate/migrations/00004_shopping_lists.sql`**

`shopping_lists`: `id uuid` PK, `owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE`, `start_date date NOT NULL`, `end_date date NOT NULL`, `archived_at timestamptz` (nullable), `deleted_at timestamptz` (nullable), `created_at`/`updated_at timestamptz NOT NULL DEFAULT now()`, `CHECK (end_date >= start_date)`.

The 14-day span and 5-active-list caps are enforced in Go, not here (ADR 002, carried forward from ADR 001) — do not add a `CHECK` for either.

`shopping_list_items`: `id uuid` PK, `list_id uuid NOT NULL REFERENCES shopping_lists(id) ON DELETE CASCADE`, `name text NOT NULL`, `amount numeric` (nullable), `unit text` (nullable), `checked boolean NOT NULL DEFAULT false`, `position integer NOT NULL`, `deleted_at timestamptz` (nullable), `created_at`/`updated_at timestamptz NOT NULL DEFAULT now()`, `UNIQUE (list_id, position)`.

No column records which meal an item came from — issue #25 and the design doc both say a list is a frozen copy with no provenance.

Down drops `shopping_list_items` then `shopping_lists`.

- [ ] **Step 4: Run the tests**

Run: `cd api && make test-integration`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add api/internal/migrate
git commit -m "feat(api): add shopping lists and list items tables"
```

---

### Task 5: The append-only events table

**Files:**
- Create: `api/internal/migrate/migrations/00005_events.sql`
- Test: `api/internal/migrate/events_test.go`

**Interfaces:**
- Consumes: `users.id` (Task 1), the Task 1 helpers.
- Produces: nothing later tasks depend on.

- [ ] **Step 1: Write the failing tests**

```go
func TestEventRecordsActorVerbAndObject(t *testing.T)
// insert (actor_id, verb='created', object_type='meal', object_id) -> succeeds,
// occurred_at defaults to now().

func TestEventsAreIndexedByTime(t *testing.T)
// pg_indexes shows an index on events covering occurred_at.

func TestEventVerbIsNotEmpty(t *testing.T)
// verb = '' -> fails.
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && make test-integration`
Expected: FAIL — `relation "events" does not exist`.

- [ ] **Step 3: Write `api/internal/migrate/migrations/00005_events.sql`**

`events`: `id uuid` PK, `actor_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT`, `verb text NOT NULL CHECK (verb <> '')`, `object_type text NOT NULL CHECK (object_type <> '')`, `object_id uuid NOT NULL`, `occurred_at timestamptz NOT NULL DEFAULT now()`.

`object_id` carries no foreign key on purpose: the table is append-only history over several object types, and history must not become unwritable or removable because the thing it describes changed. There is no `updated_at` and no `deleted_at` — nothing updates or deletes an event.

Index: `events (occurred_at)`.

Down: `DROP TABLE events;`

- [ ] **Step 4: Run the tests**

Run: `cd api && make test-integration`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add api/internal/migrate
git commit -m "feat(api): add the append-only events table"
```

---

### Task 6: Migrate on start, concurrency, and the docs

**Files:**
- Modify: `api/cmd/api/main.go` (run `up` before serving)
- Modify: `README.md` (how to start the v2 stack and run migrations)
- Test: `api/internal/migrate/concurrent_test.go`, `api/internal/migrate/roundtrip_test.go`

**Interfaces:**
- Consumes: everything above.
- Produces: the finished `#25` deliverable.

- [ ] **Step 1: Write the failing tests**

```go
func TestConcurrentUpAppliesEachMigrationOnce(t *testing.T)
// Two goroutines call migrate.Up on the same fresh database at the same time.
// Both return nil, and SELECT count(*) FROM goose_db_version equals the number
// of migration files plus one (goose's version 0 row).

func TestUpThenDownToZeroAndUpAgain(t *testing.T)
// Up; then Down in a loop until GetDBVersion reports 0, asserting no error on
// any step; then Up again -> nil. This is issue #25's "migrate down reverses
// each step" read as a whole-schema round trip.
```

`TestUpThenDownToZeroAndUpAgain` needs the current version, so add `migrate.Version(ctx context.Context, databaseURL string, log *slog.Logger) (int64, error)` wrapping `provider.GetDBVersion`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd api && make test-integration`
Expected: FAIL — `undefined: migrate.Version`.

- [ ] **Step 3: Implement `migrate.Version` and the migrate-on-start call**

`Version` is a fourth wrapper over `withProvider`, matching `Up`/`Down`/`Status`.

In `api/cmd/api/main.go`, the `"serve"` branch calls `migrate.Up(ctx, cfg.DatabaseURL, log)` after `appconfig.Load` and before the HTTP server starts, returning the error if it fails — the service must not serve traffic against a schema it could not apply. There is no flag or environment variable to skip it.

- [ ] **Step 4: Run the tests**

Run: `cd api && go test ./... && make test-integration`
Expected: PASS

- [ ] **Step 5: Verify the real stack end to end**

```bash
docker compose up --build postgres api
```
Expected: `api` logs the applied migrations once, then `api listening`; `curl -fsS localhost:8081/api/readyz` returns `{"status":"ready"}`.

```bash
docker compose restart api
```
Expected: `api` comes back up with no migrations applied and no error — Review Focus item 1 against the real image.

```bash
docker compose run --rm api migrate status
```
Expected: every migration listed as applied.

Then confirm v1 is untouched, which issue #24 required and this change must not regress:
```bash
docker compose up -d mongo redis backend client
```

- [ ] **Step 6: Update `README.md`**

In the section that covers starting the v2 stack, add that `docker compose up api` applies pending migrations before serving, and list `api migrate up | down | status` with the note that `down` rolls back exactly one step.

- [ ] **Step 7: Commit**

```bash
git add api/cmd api/internal README.md
git commit -m "feat(api): apply pending migrations before serving"
```

- [ ] **Step 8: Open the pull request**

Body states what changed, that it `Closes #25`, and how it was verified: `go test ./...`, `make test-integration`, and the `docker compose` run from step 5. Requirements in the description use RFC 2119 terms, per AGENTS.md Principle 3.
