package server

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func newTestServer() *Server {
	return New(slog.New(slog.NewJSONHandler(io.Discard, nil)))
}

func do(t *testing.T, s *Server, method, path string) (*httptest.ResponseRecorder, map[string]string) {
	t.Helper()
	rec := httptest.NewRecorder()
	s.Handler().ServeHTTP(rec, httptest.NewRequest(method, path, nil))
	var body map[string]string
	if rec.Header().Get("Content-Type") == "application/json" {
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatalf("invalid JSON body %q: %v", rec.Body.String(), err)
		}
	}
	return rec, body
}

func TestHealthz(t *testing.T) {
	rec, body := do(t, newTestServer(), http.MethodGet, "/api/healthz")
	if rec.Code != http.StatusOK || body["status"] != "ok" {
		t.Fatalf("got %d %v", rec.Code, body)
	}
}

func TestHealthzIgnoresReadiness(t *testing.T) {
	s := newTestServer()
	s.SetReady(false)
	if rec, _ := do(t, s, http.MethodGet, "/api/healthz"); rec.Code != http.StatusOK {
		t.Fatalf("liveness must not depend on readiness, got %d", rec.Code)
	}
}

func TestReadyz(t *testing.T) {
	s := newTestServer()

	if rec, body := do(t, s, http.MethodGet, "/api/readyz"); rec.Code != http.StatusServiceUnavailable || body["status"] != "not ready" {
		t.Fatalf("before ready: got %d %v", rec.Code, body)
	}

	s.SetReady(true)
	if rec, body := do(t, s, http.MethodGet, "/api/readyz"); rec.Code != http.StatusOK || body["status"] != "ready" {
		t.Fatalf("when ready: got %d %v", rec.Code, body)
	}

	s.SetReady(false)
	if rec, _ := do(t, s, http.MethodGet, "/api/readyz"); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("after shutdown begins: got %d", rec.Code)
	}
}

func TestProbesRejectOtherMethods(t *testing.T) {
	s := newTestServer()
	for _, path := range []string{"/api/healthz", "/api/readyz"} {
		if rec, _ := do(t, s, http.MethodPost, path); rec.Code != http.StatusMethodNotAllowed {
			t.Errorf("POST %s: got %d, want 405", path, rec.Code)
		}
	}
}

func TestUnknownRoute(t *testing.T) {
	if rec, _ := do(t, newTestServer(), http.MethodGet, "/api/nope"); rec.Code != http.StatusNotFound {
		t.Fatalf("got %d, want 404", rec.Code)
	}
}
