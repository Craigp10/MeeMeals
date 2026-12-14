// Command api runs the MeeMeals HTTP API.
package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"github.com/Craigp10/MeeMeals/api/internal/appconfig"
	"github.com/Craigp10/MeeMeals/api/internal/migrate"
	"github.com/Craigp10/MeeMeals/api/internal/server"
)

const shutdownTimeout = 15 * time.Second

const usage = "usage: api [migrate up|down|status]"

func main() {
	action, err := dispatch(os.Args)
	if err != nil {
		fmt.Fprintln(os.Stderr, usage)
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}

	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(action, log); err != nil {
		log.Error("api exited with error", slog.String("error", err.Error()))
		os.Exit(1)
	}
}

// dispatch maps command-line arguments (as in os.Args — args[0] is the
// program name) to the action run should take: "serve", "migrate:up",
// "migrate:down", or "migrate:status". It returns an error naming the valid
// forms for anything else, without consulting the environment or a
// database.
func dispatch(args []string) (string, error) {
	if len(args) == 1 {
		return "serve", nil
	}
	if args[1] != "migrate" {
		return "", fmt.Errorf("unknown command %q; %s", args[1], usage)
	}
	if len(args) != 3 {
		return "", fmt.Errorf("missing migrate subcommand; %s", usage)
	}
	switch args[2] {
	case "up":
		return "migrate:up", nil
	case "down":
		return "migrate:down", nil
	case "status":
		return "migrate:status", nil
	default:
		return "", fmt.Errorf("unknown migrate subcommand %q; %s", args[2], usage)
	}
}

// run performs the action dispatch chose. The migrate:* actions require
// only DATABASE_URL, not the full appconfig.Load set, so a migration can run
// without PORT or APP_ENV set. serve keeps the existing server startup path.
func run(action string, log *slog.Logger) error {
	switch action {
	case "migrate:up":
		return runMigrate(log, migrate.Up)
	case "migrate:down":
		return runMigrate(log, migrate.Down)
	case "migrate:status":
		return runMigrate(log, migrate.Status)
	case "serve":
		return serve(log)
	default:
		return fmt.Errorf("unknown action %q", action)
	}
}

func runMigrate(log *slog.Logger, fn func(context.Context, string, *slog.Logger) error) error {
	databaseURL, err := appconfig.RequireDatabaseURL(os.Getenv)
	if err != nil {
		return err
	}
	return fn(context.Background(), databaseURL, log)
}

func serve(log *slog.Logger) error {
	cfg, err := appconfig.Load(os.Getenv)
	if err != nil {
		return err
	}
	log = log.With(slog.String("env", string(cfg.Env)))

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	// The service must not serve traffic against a schema it could not
	// apply. There is no flag or environment variable to skip this.
	if err := migrate.Up(ctx, cfg.DatabaseURL, log); err != nil {
		return err
	}

	srv := server.New(log)
	httpServer := &http.Server{
		Addr:              net.JoinHostPort("", strconv.Itoa(cfg.Port)),
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("api listening", slog.Int("port", cfg.Port))
		errCh <- httpServer.ListenAndServe()
	}()
	srv.SetReady(true)

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
	}

	log.Info("shutdown started")
	srv.SetReady(false)
	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := httpServer.Shutdown(shutdownCtx); err != nil {
		return err
	}
	if err := <-errCh; err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	log.Info("shutdown complete")
	return nil
}
