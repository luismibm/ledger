package postgres

import (
	"context"
	"fmt"

	"ledger/db"

	"github.com/jackc/pgx/v5"
)

func (s *Store) Migrate(ctx context.Context) error {
	sql, err := db.FS.ReadFile("schema.sql")
	if err != nil {
		return fmt.Errorf("read schema.sql: %w", err)
	}
	return s.execScript(ctx, string(sql))
}

func (s *Store) Seed(ctx context.Context) error {
	sql, err := db.FS.ReadFile("seed.sql")
	if err != nil {
		return fmt.Errorf("read seed.sql: %w", err)
	}
	return s.execScript(ctx, string(sql))
}

func (s *Store) execScript(ctx context.Context, script string) error {
	conn, err := s.pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()

	_, err = conn.Exec(ctx, script, pgx.QueryExecModeSimpleProtocol)
	if err != nil {
		return fmt.Errorf("exec sql script: %w", err)
	}
	return nil
}
