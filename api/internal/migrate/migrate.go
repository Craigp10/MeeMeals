// Package migrate runs the service's database schema migrations. It owns a
// short-lived connection it closes before returning — unlike the data-access
// layer, which holds a long-lived pool for serving requests.
//
// Migrations are plain SQL files embedded in the binary (see FS) and applied
// through goose's Provider API with a Postgres session lock, so concurrent
// callers (e.g. two instances starting at once) do not race the schema.
package migrate

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"time"

	"github.com/pressly/goose/v3"
	"github.com/pressly/goose/v3/lock"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// FS holds the embedded migration files, exported so tests can read them
// without a database.
//
//go:embed migrations/*.sql
var FS embed.FS

// pingTimeout bounds how long Up, Down, and Status wait to confirm the
// database is reachable before giving up.
const pingTimeout = 10 * time.Second

// Up applies every pending migration. It is safe to call on a database that
// is already up to date.
func Up(ctx context.Context, databaseURL string, log *slog.Logger) error {
	return withProvider(ctx, databaseURL, log, func(ctx context.Context, p *goose.Provider) error {
		results, err := p.Up(ctx)
		if err != nil {
			log.DebugContext(ctx, "migrate up failed", slog.Any("error", err))
			return fmt.Errorf("could not apply pending migrations")
		}
		for _, r := range results {
			log.InfoContext(ctx, "migration applied",
				slog.Int64("version", r.Source.Version),
				slog.Duration("duration", r.Duration),
			)
		}
		return nil
	})
}

// Down rolls back a single migration — goose's default step. It is safe to
// call on a database with nothing applied; "nothing to roll back" is
// success, not an error.
func Down(ctx context.Context, databaseURL string, log *slog.Logger) error {
	return withProvider(ctx, databaseURL, log, func(ctx context.Context, p *goose.Provider) error {
		result, err := p.Down(ctx)
		if err != nil {
			if errors.Is(err, goose.ErrNoNextVersion) || errors.Is(err, sql.ErrNoRows) {
				return nil
			}
			log.DebugContext(ctx, "migrate down failed", slog.Any("error", err))
			return fmt.Errorf("could not roll back the last migration")
		}
		log.InfoContext(ctx, "migration rolled back",
			slog.Int64("version", result.Source.Version),
			slog.Duration("duration", result.Duration),
		)
		return nil
	})
}

// Status logs the applied/pending state of every known migration.
func Status(ctx context.Context, databaseURL string, log *slog.Logger) error {
	return withProvider(ctx, databaseURL, log, func(ctx context.Context, p *goose.Provider) error {
		statuses, err := p.Status(ctx)
		if err != nil {
			log.DebugContext(ctx, "migrate status failed", slog.Any("error", err))
			return fmt.Errorf("could not read migration status")
		}
		for _, s := range statuses {
			log.InfoContext(ctx, "migration",
				slog.Int64("version", s.Source.Version),
				slog.String("state", string(s.State)),
			)
		}
		return nil
	})
}

// Version reports the database's current migration version — the highest
// version applied, or 0 on an empty database.
func Version(ctx context.Context, databaseURL string, log *slog.Logger) (int64, error) {
	var version int64
	err := withProvider(ctx, databaseURL, log, func(ctx context.Context, p *goose.Provider) error {
		v, err := p.GetDBVersion(ctx)
		if err != nil {
			log.DebugContext(ctx, "migrate version failed", slog.Any("error", err))
			return fmt.Errorf("could not read the migration version")
		}
		version = v
		return nil
	})
	return version, err
}

// AppliedCount reports how many of the embedded migrations are currently
// applied, counting goose.StateApplied entries from the provider's own
// Status API. Tests use this — rather than counting rows in
// goose_db_version directly — to confirm every migration on disk is applied
// and none is pending, without depending on goose's internal bookkeeping.
func AppliedCount(ctx context.Context, databaseURL string, log *slog.Logger) (int, error) {
	var applied int
	err := withProvider(ctx, databaseURL, log, func(ctx context.Context, p *goose.Provider) error {
		statuses, err := p.Status(ctx)
		if err != nil {
			log.DebugContext(ctx, "migrate status failed", slog.Any("error", err))
			return fmt.Errorf("could not read migration status")
		}
		for _, s := range statuses {
			if s.State == goose.StateApplied {
				applied++
			}
		}
		return nil
	})
	return applied, err
}

// withProvider opens a connection to databaseURL, confirms it is reachable,
// builds a goose Provider over the embedded migrations, and runs fn. The
// connection is always closed before withProvider returns.
//
// Every error returned to the caller is built from our own wording — never
// from %w-wrapping a database/sql or pgx error — because these errors may
// reach an operator or a human-facing log without driver detail leaking.
// The underlying error is logged at debug level first so the cause is still
// available.
func withProvider(
	ctx context.Context,
	databaseURL string,
	log *slog.Logger,
	fn func(context.Context, *goose.Provider) error,
) error {
	db, err := sql.Open("pgx", databaseURL)
	if err != nil {
		log.DebugContext(ctx, "could not open database connection", slog.Any("error", err))
		return fmt.Errorf("could not open the database named by DATABASE_URL")
	}
	defer db.Close()

	pingCtx, cancel := context.WithTimeout(ctx, pingTimeout)
	defer cancel()
	if err := db.PingContext(pingCtx); err != nil {
		log.DebugContext(ctx, "could not reach database", slog.Any("error", err))
		return fmt.Errorf("could not reach the database named by DATABASE_URL")
	}

	locker, err := lock.NewPostgresSessionLocker()
	if err != nil {
		log.DebugContext(ctx, "could not build session locker", slog.Any("error", err))
		return fmt.Errorf("could not prepare the migration lock")
	}

	// goose globs "*.sql" at the root of the filesystem it's given; FS embeds
	// files under a migrations/ prefix (see the //go:embed directive above),
	// so root the filesystem there before handing it to goose.
	migrationsFS, err := fs.Sub(FS, "migrations")
	if err != nil {
		log.DebugContext(ctx, "could not root migrations filesystem", slog.Any("error", err))
		return fmt.Errorf("could not prepare migrations")
	}

	provider, err := goose.NewProvider(goose.DialectPostgres, db, migrationsFS,
		goose.WithSlog(log),
		goose.WithSessionLocker(locker),
	)
	if err != nil {
		log.DebugContext(ctx, "could not build migration provider", slog.Any("error", err))
		return fmt.Errorf("could not prepare migrations")
	}
	defer provider.Close()

	return fn(ctx, provider)
}
