package postgres

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Store is a PostgreSQL-backed ledger connection.
type Store struct {
	pool *pgxpool.Pool
}

func DatabaseURL() string {
	return os.Getenv("DATABASE_URL")
}

func Open(ctx context.Context, rawURL string) (*Store, error) {
	if rawURL == "" {
		rawURL = DatabaseURL()
	}
	if rawURL == "" {
		return nil, fmt.Errorf("DATABASE_URL is required")
	}
	cfg, err := pgxpool.ParseConfig(rawURL)
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}
	applyPoolSettings(cfg, rawURL)
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("open postgres: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}
	return &Store{pool: pool}, nil
}

func applyPoolSettings(cfg *pgxpool.Config, rawURL string) {
	if !usesTransactionPooler(rawURL) {
		return
	}
	// Shared pooler transaction mode cannot keep named prepared statements.
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	if cfg.MaxConns > 2 {
		cfg.MaxConns = 2
	}
}

func usesTransactionPooler(rawURL string) bool {
	parsed, err := url.Parse(rawURL)
	if err == nil && parsed.Port() == "6543" {
		return true
	}
	return strings.Contains(rawURL, ":6543/")
}

func (s *Store) Close() {
	if s != nil && s.pool != nil {
		s.pool.Close()
	}
}

func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}
