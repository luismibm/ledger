package postgres

import (
	"context"
	"errors"
	"fmt"

	"ledger/internal/domain"

	"github.com/jackc/pgx/v5"
)

// Book is a tenant plus the caller's role on it.
type Book struct {
	domain.Tenant
	Role domain.Role `json:"role"`
}

func (s *Store) ListBooks(ctx context.Context, userID domain.ID) ([]Book, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.name, t.base_currency, t.fiscal_country, m.role
		  FROM tenant_memberships m
		  JOIN tenants t ON t.id = m.tenant_id
		 WHERE m.user_id = $1
		 ORDER BY t.name, t.id
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("list books: %w", err)
	}
	defer rows.Close()

	books := make([]Book, 0)
	for rows.Next() {
		var b Book
		if err := rows.Scan(&b.ID, &b.Name, &b.BaseCurrency, &b.FiscalCountry, &b.Role); err != nil {
			return nil, err
		}
		books = append(books, b)
	}
	return books, rows.Err()
}

func (s *Store) BookByID(ctx context.Context, tenantID domain.ID) (domain.Tenant, error) {
	var t domain.Tenant
	err := s.pool.QueryRow(ctx, `
		SELECT id, name, base_currency, fiscal_country
		  FROM tenants
		 WHERE id = $1
	`, tenantID).Scan(&t.ID, &t.Name, &t.BaseCurrency, &t.FiscalCountry)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Tenant{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Tenant{}, fmt.Errorf("book by id: %w", err)
	}
	return t, nil
}

func (s *Store) CreateBook(ctx context.Context, userID domain.ID, tenant domain.Tenant) (Book, error) {
	if tenant.ID.IsZero() {
		tenant.ID = domain.NewID()
	}
	if err := tenant.Validate(); err != nil {
		return Book{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Book{}, err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO tenants (id, name, base_currency, fiscal_country)
		VALUES ($1, $2, $3, $4)
	`, tenant.ID, tenant.Name, tenant.BaseCurrency, tenant.FiscalCountry)
	if err != nil {
		return Book{}, fmt.Errorf("create book: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO tenant_memberships (tenant_id, user_id, role)
		VALUES ($1, $2, 'owner')
	`, tenant.ID, userID)
	if err != nil {
		return Book{}, fmt.Errorf("create owner membership: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Book{}, err
	}
	return Book{Tenant: tenant, Role: domain.RoleOwner}, nil
}
