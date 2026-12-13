package migrate_test

import (
	"io/fs"
	"log/slog"
	"sync"
	"testing"

	"github.com/Craigp10/MeeMeals/api/internal/migrate"
)

// TestConcurrentUpAppliesEachMigrationOnce starts two goroutines that both
// call migrate.Up against the same fresh database at the same time, as two
// instances of the service would if they started together. Both calls must
// succeed, and every migration on disk must end up applied exactly once —
// the Postgres session lock inside withProvider is what makes that true
// rather than a race.
//
// Both goroutines block on a shared start channel until it is closed, so
// their overlap is deterministic rather than a hope about scheduling: a
// bare back-to-back launch would still pass this assertion with zero
// overlap, since goose re-derives the pending set inside the session lock —
// the loser of the lock would simply find nothing left to apply.
//
// Applied state is asserted through goose's own Status API (via
// migrate.AppliedCount), not by counting rows in goose_db_version: the row
// count includes a version-0 bookkeeping row that is a goose implementation
// detail, not part of its documented contract.
func TestConcurrentUpAppliesEachMigrationOnce(t *testing.T) {
	url := freshDatabase(t)
	ctx := t.Context()
	log := slog.New(slog.DiscardHandler)

	const goroutines = 2
	start := make(chan struct{})
	var wg sync.WaitGroup
	errs := make([]error, goroutines)
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			errs[i] = migrate.Up(ctx, url, log)
		}(i)
	}
	close(start)
	wg.Wait()

	for i, err := range errs {
		if err != nil {
			t.Fatalf("goroutine %d: migrate up: %v", i, err)
		}
	}

	applied, err := migrate.AppliedCount(ctx, url, log)
	if err != nil {
		t.Fatalf("applied count: %v", err)
	}

	files, err := fs.Glob(migrate.FS, "migrations/*.sql")
	if err != nil {
		t.Fatalf("glob migrations: %v", err)
	}

	if applied != len(files) {
		t.Fatalf("got %d applied migrations; want %d (one per migration file on disk)", applied, len(files))
	}
}
