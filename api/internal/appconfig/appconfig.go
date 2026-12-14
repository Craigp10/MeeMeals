// Package appconfig loads the service configuration from environment
// variables. There are no defaults for required values: a missing or invalid
// value is a startup error so misconfiguration fails fast.
package appconfig

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// Env is the deployment environment the service runs in.
type Env string

// Supported environments.
const (
	EnvDev  Env = "dev"
	EnvTest Env = "test"
	EnvProd Env = "prod"
)

// Config holds every setting the service reads at startup.
type Config struct {
	Port        int
	DatabaseURL string
	Env         Env

	// Cognito settings are placeholders until token verification lands.
	// They are read but not validated.
	CognitoRegion     string
	CognitoUserPoolID string
	CognitoClientID   string
}

// Load reads configuration using getenv (normally os.Getenv). It returns an
// error naming every missing or invalid required value.
func Load(getenv func(string) string) (Config, error) {
	var errs []error
	get := func(key string) string { return strings.TrimSpace(getenv(key)) }
	require := func(key string) string {
		v := get(key)
		if v == "" {
			errs = append(errs, fmt.Errorf("%s is required", key))
		}
		return v
	}

	cfg := Config{
		DatabaseURL:       require("DATABASE_URL"),
		CognitoRegion:     get("COGNITO_REGION"),
		CognitoUserPoolID: get("COGNITO_USER_POOL_ID"),
		CognitoClientID:   get("COGNITO_CLIENT_ID"),
	}

	if raw := require("PORT"); raw != "" {
		port, err := strconv.Atoi(raw)
		if err != nil || port < 1 || port > 65535 {
			errs = append(errs, fmt.Errorf("PORT must be an integer between 1 and 65535, got %q", raw))
		}
		cfg.Port = port
	}

	if raw := require("APP_ENV"); raw != "" {
		switch e := Env(raw); e {
		case EnvDev, EnvTest, EnvProd:
			cfg.Env = e
		default:
			errs = append(errs, fmt.Errorf("APP_ENV must be one of dev, test, prod, got %q", raw))
		}
	}

	if err := errors.Join(errs...); err != nil {
		return Config{}, fmt.Errorf("invalid configuration: %w", err)
	}
	return cfg, nil
}

// RequireDatabaseURL reads DATABASE_URL using getenv (normally os.Getenv),
// trimmed of surrounding whitespace. It returns an error naming
// DATABASE_URL when the value is blank. The migrate subcommand uses this
// instead of Load so it does not also demand PORT and APP_ENV.
func RequireDatabaseURL(getenv func(string) string) (string, error) {
	v := strings.TrimSpace(getenv("DATABASE_URL"))
	if v == "" {
		return "", fmt.Errorf("DATABASE_URL is required")
	}
	return v, nil
}
