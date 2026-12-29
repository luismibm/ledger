package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// DemoOwnerEmail is the seeded Auth user. The password comes from the environment.
const DemoOwnerEmail = "demo-owner@ledger.local"

type adminUser struct {
	ID    string `json:"id"`
	Email string `json:"email"`
}

type adminUsersResponse struct {
	Users []adminUser `json:"users"`
}

// EnsureDemoOwnerFromEnv creates or updates the demo owner in Supabase Auth.
func EnsureDemoOwnerFromEnv(ctx context.Context) error {
	projectURL := strings.TrimSpace(os.Getenv("SUPABASE_URL"))
	secret := strings.TrimSpace(os.Getenv("SUPABASE_SECRET_KEY"))
	if secret == "" {
		secret = strings.TrimSpace(os.Getenv("SUPABASE_SERVICE_ROLE_KEY"))
	}
	password := os.Getenv("DEMO_OWNER_PASSWORD")
	if projectURL == "" || secret == "" {
		return fmt.Errorf("SUPABASE_URL and SUPABASE_SECRET_KEY are required to seed the demo login")
	}
	if strings.TrimSpace(password) == "" {
		return fmt.Errorf("DEMO_OWNER_PASSWORD is required to seed the demo login")
	}
	return EnsureDemoOwner(ctx, projectURL, secret, password)
}

// EnsureDemoOwner makes DemoOwnerEmail sign in with the given password.
func EnsureDemoOwner(ctx context.Context, projectURL, secret, password string) error {
	client := &http.Client{Timeout: 15 * time.Second}
	base := strings.TrimRight(projectURL, "/")

	existing, err := findAdminUser(ctx, client, base, secret, DemoOwnerEmail)
	if err != nil {
		return err
	}
	if existing == nil {
		return createAdminUser(ctx, client, base, secret, password)
	}
	return updateAdminUserPassword(ctx, client, base, secret, existing.ID, password)
}

func findAdminUser(ctx context.Context, client *http.Client, base, secret, email string) (*adminUser, error) {
	for page := 1; page <= 20; page++ {
		endpoint := fmt.Sprintf("%s/auth/v1/admin/users?page=%d&per_page=50", base, page)
		var payload adminUsersResponse
		if err := adminJSON(ctx, client, http.MethodGet, endpoint, secret, nil, &payload); err != nil {
			return nil, err
		}
		for i := range payload.Users {
			if strings.EqualFold(payload.Users[i].Email, email) {
				return &payload.Users[i], nil
			}
		}
		if len(payload.Users) < 50 {
			return nil, nil
		}
	}
	return nil, fmt.Errorf("demo user lookup exceeded page limit")
}

func createAdminUser(ctx context.Context, client *http.Client, base, secret, password string) error {
	body := map[string]any{
		"email":         DemoOwnerEmail,
		"password":      password,
		"email_confirm": true,
	}
	return adminJSON(ctx, client, http.MethodPost, base+"/auth/v1/admin/users", secret, body, nil)
}

func updateAdminUserPassword(ctx context.Context, client *http.Client, base, secret, userID, password string) error {
	body := map[string]any{
		"password":      password,
		"email_confirm": true,
	}
	endpoint := base + "/auth/v1/admin/users/" + url.PathEscape(userID)
	return adminJSON(ctx, client, http.MethodPut, endpoint, secret, body, nil)
}

func adminJSON(ctx context.Context, client *http.Client, method, endpoint, secret string, body any, dest any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, reader)
	if err != nil {
		return err
	}
	req.Header.Set("apikey", secret)
	req.Header.Set("Authorization", "Bearer "+secret)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("supabase auth admin: %w", err)
	}
	defer res.Body.Close()
	payload, err := io.ReadAll(res.Body)
	if err != nil {
		return err
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return fmt.Errorf("supabase auth admin: %s", strings.TrimSpace(string(payload)))
	}
	if dest == nil || len(payload) == 0 {
		return nil
	}
	if err := json.Unmarshal(payload, dest); err != nil {
		return fmt.Errorf("supabase auth admin: decode: %w", err)
	}
	return nil
}
