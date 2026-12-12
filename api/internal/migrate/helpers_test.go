package migrate_test

import (
	"database/sql"
	"os"
	"regexp"
	"strings"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// testDatabaseURL returns the Postgres connection string the integration
// tests run against, skipping the test when it is not set. make
// test-integration sets it; a bare `go test` therefore skips these tests
// instead of failing.
func testDatabaseURL(t *testing.T) string {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set; run `make test-integration`")
	}
	return url
}

var nonAlnum = regexp.MustCompile(`[^a-zA-Z0-9_]+`)

// sanitizeDatabaseName turns a test name into a valid, lowercase Postgres
// identifier.
func sanitizeDatabaseName(name string) string {
	s := nonAlnum.ReplaceAllString(name, "_")
	return strings.ToLower(s)
}

// freshDatabase creates a database named after the running test on the
// server named by TEST_DATABASE_URL, registers a cleanup that drops it, and
// returns a connection URL for the new database. Each test gets its own
// database so tests may run in parallel and a failed test leaves nothing
// behind.
func freshDatabase(t *testing.T) string {
	t.Helper()
	adminURL := testDatabaseURL(t)
	admin, err := sql.Open("pgx", adminURL)
	if err != nil {
		t.Fatalf("open admin connection: %v", err)
	}
	defer admin.Close()

	dbName := "test_" + sanitizeDatabaseName(t.Name())
	if _, err := admin.Exec(`DROP DATABASE IF EXISTS ` + quoteIdent(dbName)); err != nil {
		t.Fatalf("drop existing database %s: %v", dbName, err)
	}
	if _, err := admin.Exec(`CREATE DATABASE ` + quoteIdent(dbName)); err != nil {
		t.Fatalf("create database %s: %v", dbName, err)
	}
	t.Cleanup(func() {
		admin, err := sql.Open("pgx", adminURL)
		if err != nil {
			return
		}
		defer admin.Close()
		_, _ = admin.Exec(`DROP DATABASE IF EXISTS ` + quoteIdent(dbName))
	})

	return replaceDatabaseName(adminURL, dbName)
}

// quoteIdent double-quotes a Postgres identifier that is already known to
// contain only lowercase letters, digits, and underscores.
func quoteIdent(name string) string {
	return `"` + name + `"`
}

// replaceDatabaseName swaps the database name in a Postgres connection URL
// for dbName, keeping the host, credentials, and query parameters intact.
func replaceDatabaseName(url, dbName string) string {
	base, query, hasQuery := strings.Cut(url, "?")
	idx := strings.LastIndex(base, "/")
	if idx == -1 {
		return url
	}
	newBase := base[:idx+1] + dbName
	if hasQuery {
		return newBase + "?" + query
	}
	return newBase
}

// open opens a *sql.DB against url, closed by t.Cleanup.
func open(t *testing.T, url string) *sql.DB {
	t.Helper()
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("open database: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	return db
}

// mustExec runs query and fails the test if it returns an error.
func mustExec(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.Exec(query, args...); err != nil {
		t.Fatalf("exec %q: %v", query, err)
	}
}

// mustFail runs query and fails the test if it does NOT return an error.
func mustFail(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.Exec(query, args...); err == nil {
		t.Fatalf("exec %q: got no error, want one", query)
	}
}

// mustScanInt runs query, which must return exactly one row with one
// integer column, and fails the test if the query or the scan errors.
func mustScanInt(t *testing.T, db *sql.DB, query string, args ...any) int {
	t.Helper()
	var n int
	if err := db.QueryRow(query, args...).Scan(&n); err != nil {
		t.Fatalf("scan %q: %v", query, err)
	}
	return n
}
