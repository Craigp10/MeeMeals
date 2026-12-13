package migrate_test

import (
	"io/fs"
	"strings"
	"testing"

	"github.com/Craigp10/MeeMeals/api/internal/migrate"
)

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
