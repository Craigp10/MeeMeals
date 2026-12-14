package appconfig

import (
	"strings"
	"testing"
)

func envFrom(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func validEnv() map[string]string {
	return map[string]string{
		"PORT":         "8080",
		"DATABASE_URL": "postgres://localhost/meemeals",
		"APP_ENV":      "dev",
	}
}

func TestLoadValid(t *testing.T) {
	env := validEnv()
	env["COGNITO_REGION"] = "us-west-2"
	cfg, err := Load(envFrom(env))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if cfg.Port != 8080 || cfg.Env != EnvDev || cfg.DatabaseURL != env["DATABASE_URL"] || cfg.CognitoRegion != "us-west-2" {
		t.Fatalf("unexpected config: %+v", cfg)
	}
}

func TestLoadCognitoOptional(t *testing.T) {
	if _, err := Load(envFrom(validEnv())); err != nil {
		t.Fatalf("Cognito placeholders must not be required yet: %v", err)
	}
}

func TestLoadRejects(t *testing.T) {
	tests := []struct {
		name    string
		key     string
		value   string
		wantMsg string
	}{
		{"missing port", "PORT", "", "PORT is required"},
		{"blank port", "PORT", "   ", "PORT is required"},
		{"non-numeric port", "PORT", "http", "PORT must be an integer"},
		{"port zero", "PORT", "0", "PORT must be an integer"},
		{"port too high", "PORT", "65536", "PORT must be an integer"},
		{"missing database url", "DATABASE_URL", "", "DATABASE_URL is required"},
		{"missing app env", "APP_ENV", "", "APP_ENV is required"},
		{"unknown app env", "APP_ENV", "staging", "APP_ENV must be one of"},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			env := validEnv()
			env[tc.key] = tc.value
			_, err := Load(envFrom(env))
			if err == nil || !strings.Contains(err.Error(), tc.wantMsg) {
				t.Fatalf("want error containing %q, got %v", tc.wantMsg, err)
			}
		})
	}
}

func TestLoadReportsAllMissing(t *testing.T) {
	_, err := Load(envFrom(map[string]string{}))
	if err == nil {
		t.Fatal("expected error")
	}
	for _, key := range []string{"PORT", "DATABASE_URL", "APP_ENV"} {
		if !strings.Contains(err.Error(), key) {
			t.Errorf("error should mention %s: %v", key, err)
		}
	}
}

func TestRequireDatabaseURL(t *testing.T) {
	got, err := RequireDatabaseURL(func(string) string { return "  postgres://x  " })
	if err != nil || got != "postgres://x" {
		t.Fatalf("got %q, %v; want %q, nil", got, err, "postgres://x")
	}
	if _, err := RequireDatabaseURL(func(string) string { return " " }); err == nil ||
		!strings.Contains(err.Error(), "DATABASE_URL is required") {
		t.Fatalf("got %v; want an error naming DATABASE_URL", err)
	}
}
