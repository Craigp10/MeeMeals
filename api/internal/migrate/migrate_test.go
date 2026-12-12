package migrate_test

import (
	"log/slog"
	"strings"
	"testing"

	"github.com/Craigp10/MeeMeals/api/internal/migrate"
)

func TestUpIsIdempotent(t *testing.T) {
	url := freshDatabase(t)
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
	db := open(t, url)
	mustExec(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-1', 'craig')`)
	// cognito_sub is unique
	mustFail(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-1', 'other')`)
	// username is unique
	mustFail(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-2', 'craig')`)
	// email is nullable and not identity: two rows may both have NULL email
	mustExec(t, db, `INSERT INTO users (cognito_sub, username) VALUES ('sub-3', 'friend')`)
	nullEmails := mustScanInt(t, db, `SELECT count(*) FROM users WHERE email IS NULL`)
	if nullEmails != 2 {
		t.Fatalf("got %d users with NULL email; want 2", nullEmails)
	}
}
