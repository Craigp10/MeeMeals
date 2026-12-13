package migrate_test

import (
	"database/sql"
	"log/slog"
	"strings"
	"testing"

	"github.com/Craigp10/MeeMeals/api/internal/migrate"
)

// seedUser inserts a single user and returns its id, so meal tests have an
// owner to reference.
func seedUser(t *testing.T, db *sql.DB, cognitoSub, username string) string {
	t.Helper()
	var id string
	err := db.QueryRow(
		`INSERT INTO users (cognito_sub, username) VALUES ($1, $2) RETURNING id`,
		cognitoSub, username,
	).Scan(&id)
	if err != nil {
		t.Fatalf("seed user: %v", err)
	}
	return id
}

// mustScanString runs query, which must return exactly one row with one
// text column, and fails the test if the query or the scan errors.
func mustScanString(t *testing.T, db *sql.DB, query string, args ...any) string {
	t.Helper()
	var s string
	if err := db.QueryRow(query, args...).Scan(&s); err != nil {
		t.Fatalf("scan %q: %v", query, err)
	}
	return s
}

func TestMealVisibilityDefaultsToPublic(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url)
	owner := seedUser(t, db, "sub-1", "craig")

	mustExec(t, db, `INSERT INTO meals (owner_id, title) VALUES ($1, 'Soup')`, owner)
	visibility := mustScanString(t, db, `SELECT visibility FROM meals WHERE title = 'Soup'`)
	if visibility != "public" {
		t.Fatalf("got visibility %q, want %q", visibility, "public")
	}

	mustFail(t, db, `INSERT INTO meals (owner_id, title, visibility) VALUES ($1, 'Stew', 'sideways')`, owner)
}

func TestForkedFromSurvivesSoftDeleteOfItsSource(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url)
	owner := seedUser(t, db, "sub-1", "craig")

	var sourceID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Source') RETURNING id`, owner,
	).Scan(&sourceID); err != nil {
		t.Fatalf("insert source meal: %v", err)
	}

	var forkID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title, forked_from) VALUES ($1, 'Fork', $2) RETURNING id`,
		owner, sourceID,
	).Scan(&forkID); err != nil {
		t.Fatalf("insert fork meal: %v", err)
	}

	mustExec(t, db, `UPDATE meals SET deleted_at = now() WHERE id = $1`, sourceID)

	forkedFrom := mustScanString(t, db, `SELECT forked_from FROM meals WHERE id = $1`, forkID)
	if forkedFrom != sourceID {
		t.Fatalf("got forked_from %q, want %q", forkedFrom, sourceID)
	}

	stillThere := mustScanInt(t, db, `SELECT count(*) FROM meals WHERE id = $1`, sourceID)
	if stillThere != 1 {
		t.Fatalf("got %d rows for soft-deleted source; want 1", stillThere)
	}
}

func TestMealChildrenAreOrderedAndScopedToTheirMeal(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url)
	owner := seedUser(t, db, "sub-1", "craig")

	var mealOneID, mealTwoID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal One') RETURNING id`, owner,
	).Scan(&mealOneID); err != nil {
		t.Fatalf("insert meal one: %v", err)
	}
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal Two') RETURNING id`, owner,
	).Scan(&mealTwoID); err != nil {
		t.Fatalf("insert meal two: %v", err)
	}

	// meal_ingredients
	mustExec(t, db, `INSERT INTO meal_ingredients (meal_id, position, name) VALUES ($1, 0, 'Salt')`, mealOneID)
	mustExec(t, db, `INSERT INTO meal_ingredients (meal_id, position, name) VALUES ($1, 1, 'Pepper')`, mealOneID)
	mustFail(t, db, `INSERT INTO meal_ingredients (meal_id, position, name) VALUES ($1, 1, 'Paprika')`, mealOneID)
	mustExec(t, db, `INSERT INTO meal_ingredients (meal_id, position, name) VALUES ($1, 1, 'Cumin')`, mealTwoID)

	// meal_steps
	mustExec(t, db, `INSERT INTO meal_steps (meal_id, position, body) VALUES ($1, 0, 'Boil water')`, mealOneID)
	mustExec(t, db, `INSERT INTO meal_steps (meal_id, position, body) VALUES ($1, 1, 'Add salt')`, mealOneID)
	mustFail(t, db, `INSERT INTO meal_steps (meal_id, position, body) VALUES ($1, 1, 'Add pepper')`, mealOneID)
	mustExec(t, db, `INSERT INTO meal_steps (meal_id, position, body) VALUES ($1, 1, 'Add cumin')`, mealTwoID)
}

func TestMealTagsAreUniquePerMeal(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url)
	owner := seedUser(t, db, "sub-1", "craig")

	var mealOneID, mealTwoID string
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal One') RETURNING id`, owner,
	).Scan(&mealOneID); err != nil {
		t.Fatalf("insert meal one: %v", err)
	}
	if err := db.QueryRow(
		`INSERT INTO meals (owner_id, title) VALUES ($1, 'Meal Two') RETURNING id`, owner,
	).Scan(&mealTwoID); err != nil {
		t.Fatalf("insert meal two: %v", err)
	}

	mustExec(t, db, `INSERT INTO meal_tags (meal_id, tag) VALUES ($1, 'quick')`, mealOneID)
	mustFail(t, db, `INSERT INTO meal_tags (meal_id, tag) VALUES ($1, 'quick')`, mealOneID)
	mustExec(t, db, `INSERT INTO meal_tags (meal_id, tag) VALUES ($1, 'quick')`, mealTwoID)
}

func TestMealIndexesExist(t *testing.T) {
	url := freshDatabase(t)
	if err := migrate.Up(t.Context(), url, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
	db := open(t, url)

	rows, err := db.Query(`SELECT indexdef FROM pg_indexes WHERE tablename = 'meals'`)
	if err != nil {
		t.Fatalf("query pg_indexes: %v", err)
	}
	defer rows.Close()

	var ownerIndexed, forkedFromIndexed bool
	for rows.Next() {
		var indexdef string
		if err := rows.Scan(&indexdef); err != nil {
			t.Fatalf("scan indexdef: %v", err)
		}
		if strings.Contains(indexdef, "(owner_id)") {
			ownerIndexed = true
		}
		if strings.Contains(indexdef, "(forked_from)") {
			forkedFromIndexed = true
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate pg_indexes: %v", err)
	}

	if !ownerIndexed {
		t.Error("no index on meals (owner_id)")
	}
	if !forkedFromIndexed {
		t.Error("no index on meals (forked_from)")
	}
}
