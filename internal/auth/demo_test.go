package auth

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const testDemoPassword = "test-password"

func TestEnsureDemoOwnerCreatesMissingUser(t *testing.T) {
	var created bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("apikey") != "secret" || r.Header.Get("Authorization") != "Bearer secret" {
			t.Fatalf("missing admin auth headers")
		}
		switch {
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/auth/v1/admin/users"):
			_ = json.NewEncoder(w).Encode(adminUsersResponse{})
		case r.Method == http.MethodPost && r.URL.Path == "/auth/v1/admin/users":
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if body["email"] != DemoOwnerEmail || body["password"] != testDemoPassword {
				t.Fatalf("unexpected create body %#v", body)
			}
			created = true
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"id":"user-1"}`))
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	defer server.Close()

	if err := EnsureDemoOwner(context.Background(), server.URL, "secret", testDemoPassword); err != nil {
		t.Fatal(err)
	}
	if !created {
		t.Fatal("expected demo user to be created")
	}
}

func TestEnsureDemoOwnerUpdatesExistingPassword(t *testing.T) {
	var updated bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && strings.HasPrefix(r.URL.Path, "/auth/v1/admin/users"):
			_ = json.NewEncoder(w).Encode(adminUsersResponse{
				Users: []adminUser{{ID: "user-1", Email: DemoOwnerEmail}},
			})
		case r.Method == http.MethodPut && r.URL.Path == "/auth/v1/admin/users/user-1":
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				t.Fatal(err)
			}
			if body["password"] != testDemoPassword {
				t.Fatalf("unexpected update body %#v", body)
			}
			updated = true
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"id":"user-1"}`))
		default:
			t.Fatalf("unexpected %s %s", r.Method, r.URL.Path)
		}
	}))
	defer server.Close()

	if err := EnsureDemoOwner(context.Background(), server.URL, "secret", testDemoPassword); err != nil {
		t.Fatal(err)
	}
	if !updated {
		t.Fatal("expected demo password to be updated")
	}
}

func TestEnsureDemoOwnerFromEnvRequiresPassword(t *testing.T) {
	t.Setenv("SUPABASE_URL", "https://example.supabase.co")
	t.Setenv("SUPABASE_SECRET_KEY", "secret")
	t.Setenv("DEMO_OWNER_PASSWORD", "")

	err := EnsureDemoOwnerFromEnv(context.Background())
	if err == nil || !strings.Contains(err.Error(), "DEMO_OWNER_PASSWORD") {
		t.Fatalf("expected missing password error, got %v", err)
	}
}
