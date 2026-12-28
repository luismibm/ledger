package postgres

import (
	"context"
	"errors"
	"fmt"

	"ledger/internal/domain"

	"github.com/jackc/pgx/v5"
)

// AccountRow is an account with hierarchy depth from its root.
type AccountRow struct {
	domain.Account
	Depth int `json:"depth"`
}

func (s *Store) ListAccounts(ctx context.Context, tenantID domain.ID) ([]AccountRow, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, a.tenant_id, a.institution_id, a.parent_id, a.root_type, a.name,
		       a.currency, a.sort_order, a.is_active, COALESCE(MAX(c.depth), 0)
		  FROM accounts a
		  LEFT JOIN account_closure c
		    ON c.tenant_id = a.tenant_id
		   AND c.descendant_id = a.id
		 WHERE a.tenant_id = $1
		 GROUP BY a.id
		 ORDER BY a.root_type, a.sort_order, a.name, a.id
	`, tenantID)
	if err != nil {
		return nil, fmt.Errorf("list accounts: %w", err)
	}
	defer rows.Close()

	out := make([]AccountRow, 0)
	for rows.Next() {
		row, err := scanAccount(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

func (s *Store) AccountByID(ctx context.Context, tenantID, accountID domain.ID) (AccountRow, error) {
	row := s.pool.QueryRow(ctx, `
		SELECT a.id, a.tenant_id, a.institution_id, a.parent_id, a.root_type, a.name,
		       a.currency, a.sort_order, a.is_active, COALESCE(MAX(c.depth), 0)
		  FROM accounts a
		  LEFT JOIN account_closure c
		    ON c.tenant_id = a.tenant_id
		   AND c.descendant_id = a.id
		 WHERE a.tenant_id = $1
		   AND a.id = $2
		 GROUP BY a.id
	`, tenantID, accountID)
	got, err := scanAccount(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return AccountRow{}, domain.ErrNotFound
	}
	return got, err
}

func (s *Store) CreateAccount(ctx context.Context, account domain.Account) (AccountRow, error) {
	if account.ID.IsZero() {
		account.ID = domain.NewID()
	}
	if err := account.Validate(); err != nil {
		return AccountRow{}, err
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO accounts (
			id, tenant_id, institution_id, parent_id, root_type, name, currency, sort_order, is_active
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
	`, account.ID, account.TenantID, account.InstitutionID, account.ParentID, account.RootType,
		account.Name, account.Currency, account.SortOrder, account.IsActive)
	if err != nil {
		return AccountRow{}, fmt.Errorf("create account: %w", err)
	}
	return s.AccountByID(ctx, account.TenantID, account.ID)
}

type accountScanner interface {
	Scan(dest ...any) error
}

func scanAccount(row accountScanner) (AccountRow, error) {
	var (
		a        AccountRow
		currency *string
		root     string
	)
	err := row.Scan(
		&a.ID, &a.TenantID, &a.InstitutionID, &a.ParentID, &root, &a.Name,
		&currency, &a.SortOrder, &a.IsActive, &a.Depth,
	)
	if err != nil {
		return AccountRow{}, err
	}
	a.RootType = domain.RootType(root)
	if currency != nil {
		c := domain.Currency(*currency)
		a.Currency = &c
	}
	return a, nil
}
