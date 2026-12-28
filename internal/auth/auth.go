package auth

import (
	"context"
	"fmt"
	"os"
	"strings"

	supabaseauth "github.com/supabase/supabase-go/auth"
)

// Identity is the verified Supabase Auth subject.
type Identity struct {
	Subject string
	Email   string
}

// Verifier checks an access token and returns the signed-in identity.
type Verifier interface {
	Verify(ctx context.Context, token string) (Identity, error)
}

// Supabase verifies JWTs with the project's Auth client.
type Supabase struct {
	client *supabaseauth.Client
}

func NewSupabase(projectURL, apiKey string) (*Supabase, error) {
	client, err := supabaseauth.New(projectURL, apiKey)
	if err != nil {
		return nil, err
	}
	return &Supabase{client: client}, nil
}

func NewSupabaseFromEnv() (*Supabase, error) {
	url := strings.TrimSpace(os.Getenv("SUPABASE_URL"))
	key := strings.TrimSpace(os.Getenv("SUPABASE_PUBLISHABLE_KEY"))
	if key == "" {
		key = strings.TrimSpace(os.Getenv("SUPABASE_ANON_KEY"))
	}
	if url == "" || key == "" {
		return nil, fmt.Errorf("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required")
	}
	return NewSupabase(url, key)
}

func (s *Supabase) Verify(ctx context.Context, token string) (Identity, error) {
	result, err := s.client.GetClaims(ctx, token)
	if err != nil {
		return Identity{}, err
	}
	claims := result.Claims()
	if claims.IsAnonymous() {
		return Identity{}, fmt.Errorf("anonymous sessions cannot open the ledger")
	}
	email := strings.TrimSpace(claims.Email())
	if email == "" {
		return Identity{}, fmt.Errorf("token has no email")
	}
	return Identity{Subject: claims.Subject(), Email: email}, nil
}
