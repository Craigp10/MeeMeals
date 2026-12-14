package migrate_test

import (
	"io/fs"
	"log/slog"
	"testing"

	"github.com/Craigp10/MeeMeals/api/internal/migrate"
)

// TestUpThenDownToZeroAndUpAgain applies every migration, rolls back one
// step at a time until the database reports version 0, and applies
// everything again. This is issue #25's "migrate down reverses each step"
// read as a whole-schema round trip: every migration's Down must leave the
// schema in a state the next migration's Up (or a second full Up) can build
// on cleanly.
func TestUpThenDownToZeroAndUpAgain(t *testing.T) {
	url := freshDatabase(t)
	ctx := t.Context()
	log := slog.New(slog.DiscardHandler)

	if err := migrate.Up(ctx, url, log); err != nil {
		t.Fatalf("up: %v", err)
	}

	files, err := fs.Glob(migrate.FS, "migrations/*.sql")
	if err != nil {
		t.Fatalf("glob migrations: %v", err)
	}

	// Bound the loop so a bug (e.g. Down never reaching 0) fails the test
	// instead of hanging forever.
	maxSteps := len(files) + 1
	for step := 0; ; step++ {
		version, err := migrate.Version(ctx, url, log)
		if err != nil {
			t.Fatalf("version: %v", err)
		}
		if version == 0 {
			break
		}
		if step >= maxSteps {
			t.Fatalf("still at version %d after %d down steps; want 0 within %d steps", version, step, maxSteps)
		}
		if err := migrate.Down(ctx, url, log); err != nil {
			t.Fatalf("down at version %d: %v", version, err)
		}
	}

	if err := migrate.Up(ctx, url, log); err != nil {
		t.Fatalf("up again: %v", err)
	}
}
