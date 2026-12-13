package migrate_test

import (
	"strings"
	"testing"
)

func TestShoppingListItemsCarryNoProvenance(t *testing.T) {
	db := freshMigratedDB(t)

	rows, err := db.Query(
		`SELECT column_name FROM information_schema.columns WHERE table_name = 'shopping_list_items'`,
	)
	if err != nil {
		t.Fatalf("query information_schema.columns: %v", err)
	}
	defer rows.Close()

	for rows.Next() {
		var column string
		if err := rows.Scan(&column); err != nil {
			t.Fatalf("scan column_name: %v", err)
		}
		if strings.Contains(column, "meal") || strings.Contains(column, "source") {
			t.Errorf("shopping_list_items has column %q; list items carry no provenance", column)
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate columns: %v", err)
	}
}

func TestShoppingListItemFieldsAndDefaults(t *testing.T) {
	db := freshMigratedDB(t)
	owner := seedUser(t, db, "sub-1", "craig")

	var listID string
	if err := db.QueryRow(
		`INSERT INTO shopping_lists (owner_id, start_date, end_date) VALUES ($1, '2026-01-05', '2026-01-11') RETURNING id`,
		owner,
	).Scan(&listID); err != nil {
		t.Fatalf("insert list: %v", err)
	}

	var itemID string
	if err := db.QueryRow(
		`INSERT INTO shopping_list_items (list_id, name, position) VALUES ($1, 'Eggs', 0) RETURNING id`,
		listID,
	).Scan(&itemID); err != nil {
		t.Fatalf("insert item: %v", err)
	}

	var checked bool
	var amount, unit *string
	if err := db.QueryRow(
		`SELECT checked, amount, unit FROM shopping_list_items WHERE id = $1`, itemID,
	).Scan(&checked, &amount, &unit); err != nil {
		t.Fatalf("select item: %v", err)
	}

	if checked {
		t.Error("checked defaulted to true, want false")
	}
	if amount != nil {
		t.Errorf("amount = %v, want NULL", *amount)
	}
	if unit != nil {
		t.Errorf("unit = %v, want NULL", *unit)
	}
}

func TestShoppingListItemsAreOrderedPerList(t *testing.T) {
	db := freshMigratedDB(t)
	owner := seedUser(t, db, "sub-1", "craig")

	var listOneID, listTwoID string
	if err := db.QueryRow(
		`INSERT INTO shopping_lists (owner_id, start_date, end_date) VALUES ($1, '2026-01-05', '2026-01-11') RETURNING id`,
		owner,
	).Scan(&listOneID); err != nil {
		t.Fatalf("insert list one: %v", err)
	}
	if err := db.QueryRow(
		`INSERT INTO shopping_lists (owner_id, start_date, end_date) VALUES ($1, '2026-01-12', '2026-01-18') RETURNING id`,
		owner,
	).Scan(&listTwoID); err != nil {
		t.Fatalf("insert list two: %v", err)
	}

	mustExec(t, db, `INSERT INTO shopping_list_items (list_id, name, position) VALUES ($1, 'Eggs', 0)`, listOneID)
	mustFail(t, db, `INSERT INTO shopping_list_items (list_id, name, position) VALUES ($1, 'Milk', 0)`, listOneID)
	mustExec(t, db, `INSERT INTO shopping_list_items (list_id, name, position) VALUES ($1, 'Milk', 0)`, listTwoID)
}

func TestShoppingListsAreSoftDeletable(t *testing.T) {
	db := freshMigratedDB(t)

	for _, column := range []string{"deleted_at", "archived_at"} {
		var isNullable string
		var columnDefault *string
		if err := db.QueryRow(
			`SELECT is_nullable, column_default FROM information_schema.columns
			 WHERE table_name = 'shopping_lists' AND column_name = $1`, column,
		).Scan(&isNullable, &columnDefault); err != nil {
			t.Fatalf("select column %q: %v", column, err)
		}
		if isNullable != "YES" {
			t.Errorf("shopping_lists.%s is_nullable = %q, want YES", column, isNullable)
		}
		if columnDefault != nil {
			t.Errorf("shopping_lists.%s default = %v, want NULL", column, *columnDefault)
		}
	}
}
