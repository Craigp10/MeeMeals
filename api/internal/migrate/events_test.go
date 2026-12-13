package migrate_test

import (
	"database/sql"
	"strings"
	"testing"
)

func TestEventRecordsActorVerbAndObject(t *testing.T) {
	db := freshMigratedDB(t)
	actor := seedUser(t, db, "sub-1", "craig")
	objectID := seedUser(t, db, "sub-2", "sam")

	var eventID string
	if err := db.QueryRow(
		`INSERT INTO events (actor_id, verb, object_type, object_id) VALUES ($1, 'created', 'meal', $2) RETURNING id`,
		actor, objectID,
	).Scan(&eventID); err != nil {
		t.Fatalf("insert event: %v", err)
	}

	var occurredAt sql.NullTime
	if err := db.QueryRow(
		`SELECT occurred_at FROM events WHERE id = $1`, eventID,
	).Scan(&occurredAt); err != nil {
		t.Fatalf("select occurred_at: %v", err)
	}
	if !occurredAt.Valid {
		t.Fatal("occurred_at is NULL, want a default of now()")
	}
}

func TestEventsAreIndexedByTime(t *testing.T) {
	db := freshMigratedDB(t)

	rows, err := db.Query(
		`SELECT indexdef FROM pg_indexes WHERE tablename = 'events'`,
	)
	if err != nil {
		t.Fatalf("query pg_indexes: %v", err)
	}
	defer rows.Close()

	found := false
	for rows.Next() {
		var indexdef string
		if err := rows.Scan(&indexdef); err != nil {
			t.Fatalf("scan indexdef: %v", err)
		}
		if strings.Contains(indexdef, "occurred_at") {
			found = true
		}
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate indexes: %v", err)
	}
	if !found {
		t.Error("events has no index covering occurred_at")
	}
}

func TestEventVerbIsNotEmpty(t *testing.T) {
	db := freshMigratedDB(t)
	actor := seedUser(t, db, "sub-1", "craig")
	objectID := seedUser(t, db, "sub-2", "sam")

	mustFail(t, db,
		`INSERT INTO events (actor_id, verb, object_type, object_id) VALUES ($1, '', 'meal', $2)`,
		actor, objectID,
	)
}
