package migrate

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"github.com/pressly/goose/v3"
)

// TestLogMigrationFailureEmitsAtErrorLevel proves the fix for the "driver
// cause is logged at a level the production logger discards" finding: the
// real cause goes out at slog.LevelError (the level main.go's production
// JSON handler — slog.NewJSONHandler(os.Stdout, nil), i.e. LevelInfo and
// above — actually emits), not at Debug where it was silently dropped.
func TestLogMigrationFailureEmitsAtErrorLevel(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&buf, nil)) // nil options == LevelInfo, matching main.go

	cause := errors.New("dial tcp 127.0.0.1:1: connect: connection refused")
	logMigrationFailure(context.Background(), log, "migrate up failed", cause)

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("decode log line: %v (raw: %s)", err, buf.String())
	}
	if got := entry["level"]; got != "ERROR" {
		t.Errorf("got level %v, want ERROR — this cause line would be dropped by a LevelInfo handler otherwise", got)
	}
	if got, _ := entry["error"].(string); !strings.Contains(got, "connection refused") {
		t.Errorf("logged error %q does not carry the real cause", got)
	}
}

// TestLogMigrationFailureRecordsPartialProgress covers the second half of
// the same finding: when Up fails partway through applying several pending
// migrations, goose reports it as a *goose.PartialError (each migration
// file runs in its own transaction, so earlier ones stay committed).
// logMigrationFailure must use errors.As to pull out which versions
// applied and which one failed, rather than only logging the generic
// wrapper error.
func TestLogMigrationFailureRecordsPartialProgress(t *testing.T) {
	var buf bytes.Buffer
	log := slog.New(slog.NewJSONHandler(&buf, nil))

	partial := &goose.PartialError{
		Applied: []*goose.MigrationResult{
			{Source: &goose.Source{Version: 1}},
			{Source: &goose.Source{Version: 2}},
		},
		Failed: &goose.MigrationResult{Source: &goose.Source{Version: 3}},
		Err:    errors.New("syntax error at or near \"CRETAE\""),
	}
	logMigrationFailure(context.Background(), log, "migrate up failed", partial)

	var entry map[string]any
	if err := json.Unmarshal(buf.Bytes(), &entry); err != nil {
		t.Fatalf("decode log line: %v (raw: %s)", err, buf.String())
	}
	if got := entry["level"]; got != "ERROR" {
		t.Errorf("got level %v, want ERROR", got)
	}
	applied, ok := entry["applied_versions"].([]any)
	if !ok || len(applied) != 2 {
		t.Fatalf("got applied_versions %v, want [1 2]", entry["applied_versions"])
	}
	if applied[0] != float64(1) || applied[1] != float64(2) {
		t.Errorf("got applied_versions %v, want [1 2]", applied)
	}
	if got := entry["failed_version"]; got != float64(3) {
		t.Errorf("got failed_version %v, want 3", got)
	}
}
