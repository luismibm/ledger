package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"ledger/internal/domain"
	"ledger/internal/secretbox"

	"github.com/jackc/pgx/v5"
)

const indexaProvider = "indexa"

// ProviderCredentialMeta is the non-secret view of a stored provider key.
type ProviderCredentialMeta struct {
	Provider   string
	Configured bool
	Prefix     string
	CreatedAt  time.Time
	RotatedAt  *time.Time
}

func (s *Store) SaveProviderCredential(ctx context.Context, tenantID domain.ID, provider, plaintext string) (ProviderCredentialMeta, error) {
	provider, plaintext, err := normalizeProviderSecret(provider, plaintext)
	if err != nil {
		return ProviderCredentialMeta{}, err
	}
	box, err := secretbox.FromEnv()
	if err != nil {
		return ProviderCredentialMeta{}, fmt.Errorf("%w: %s", domain.ErrSecretsUnavailable, err.Error())
	}
	nonce, ciphertext, err := box.Seal([]byte(plaintext), secretbox.AAD(string(tenantID), provider))
	if err != nil {
		return ProviderCredentialMeta{}, fmt.Errorf("encrypt provider credential: %w", err)
	}
	prefix := secretPrefix(plaintext)

	var meta ProviderCredentialMeta
	err = s.pool.QueryRow(ctx, `
		INSERT INTO provider_credentials (
			tenant_id, provider, key_prefix, ciphertext, nonce, key_version
		) VALUES ($1, $2, $3, $4, $5, 1)
		ON CONFLICT (tenant_id, provider) DO UPDATE SET
			key_prefix = EXCLUDED.key_prefix,
			ciphertext = EXCLUDED.ciphertext,
			nonce = EXCLUDED.nonce,
			key_version = EXCLUDED.key_version,
			rotated_at = now()
		RETURNING provider, key_prefix, created_at, rotated_at
	`, tenantID, provider, prefix, ciphertext, nonce).Scan(
		&meta.Provider, &meta.Prefix, &meta.CreatedAt, &meta.RotatedAt,
	)
	if err != nil {
		return ProviderCredentialMeta{}, mapWriteError(fmt.Errorf("save provider credential: %w", err))
	}
	meta.Configured = true
	return meta, nil
}

func (s *Store) ProviderCredentialMeta(ctx context.Context, tenantID domain.ID, provider string) (ProviderCredentialMeta, error) {
	provider = strings.TrimSpace(provider)
	if provider == "" {
		return ProviderCredentialMeta{}, fmt.Errorf("%w: provider is required", domain.ErrInvalidSecret)
	}
	var meta ProviderCredentialMeta
	err := s.pool.QueryRow(ctx, `
		SELECT provider, key_prefix, created_at, rotated_at
		  FROM provider_credentials
		 WHERE tenant_id = $1
		   AND provider = $2
	`, tenantID, provider).Scan(&meta.Provider, &meta.Prefix, &meta.CreatedAt, &meta.RotatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return ProviderCredentialMeta{Provider: provider}, nil
	}
	if err != nil {
		return ProviderCredentialMeta{}, fmt.Errorf("provider credential meta: %w", err)
	}
	meta.Configured = true
	return meta, nil
}

// ProviderSecret decrypts a stored third-party key for server-side reuse.
// Callers must pass the tenant_id from membership, never from an unchecked id.
func (s *Store) ProviderSecret(ctx context.Context, tenantID domain.ID, provider string) (string, error) {
	provider = strings.TrimSpace(provider)
	var nonce, ciphertext []byte
	err := s.pool.QueryRow(ctx, `
		SELECT nonce, ciphertext
		  FROM provider_credentials
		 WHERE tenant_id = $1
		   AND provider = $2
	`, tenantID, provider).Scan(&nonce, &ciphertext)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("provider secret: %w", err)
	}
	box, err := secretbox.FromEnv()
	if err != nil {
		return "", fmt.Errorf("%w: %s", domain.ErrSecretsUnavailable, err.Error())
	}
	plain, err := box.Open(nonce, ciphertext, secretbox.AAD(string(tenantID), provider))
	if err != nil {
		return "", fmt.Errorf("decrypt provider credential: %w", err)
	}
	return string(plain), nil
}

func (s *Store) DeleteProviderCredential(ctx context.Context, tenantID domain.ID, provider string) error {
	tag, err := s.pool.Exec(ctx, `
		DELETE FROM provider_credentials
		 WHERE tenant_id = $1
		   AND provider = $2
	`, tenantID, provider)
	if err != nil {
		return fmt.Errorf("delete provider credential: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func normalizeProviderSecret(provider, plaintext string) (string, string, error) {
	provider = strings.TrimSpace(provider)
	if provider != indexaProvider {
		return "", "", fmt.Errorf("%w: unsupported provider", domain.ErrInvalidSecret)
	}
	plaintext = strings.TrimSpace(plaintext)
	if plaintext == "" {
		return "", "", fmt.Errorf("%w: api key is required", domain.ErrInvalidSecret)
	}
	if strings.ContainsAny(plaintext, " \t\r\n") {
		return "", "", fmt.Errorf("%w: api key must not contain whitespace", domain.ErrInvalidSecret)
	}
	n := utf8.RuneCountInString(plaintext)
	if n < 8 || n > 256 {
		return "", "", fmt.Errorf("%w: api key length is invalid", domain.ErrInvalidSecret)
	}
	return provider, plaintext, nil
}

func secretPrefix(plaintext string) string {
	runes := []rune(plaintext)
	if len(runes) > 4 {
		runes = runes[:4]
	}
	return string(runes)
}
