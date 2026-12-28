package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"ledger/internal/domain"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type JournalFilter struct {
	From   *time.Time
	To     *time.Time
	Status domain.TxStatus
}

func (s *Store) ListJournals(ctx context.Context, tenantID domain.ID, filter JournalFilter) ([]domain.Journal, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, tenant_id, tx_date, booked_at, status, description, external_ref, reversal_of_tx_id
		  FROM transactions
		 WHERE tenant_id = $1
		   AND ($2::date IS NULL OR tx_date >= $2)
		   AND ($3::date IS NULL OR tx_date <= $3)
		   AND ($4::text IS NULL OR status = $4)
		 ORDER BY tx_date, id
	`, tenantID, filter.From, filter.To, nullStatus(filter.Status))
	if err != nil {
		return nil, fmt.Errorf("list journals: %w", err)
	}
	defer rows.Close()

	journals := make([]domain.Journal, 0)
	ids := make([]domain.ID, 0)
	for rows.Next() {
		tx, err := scanTransaction(rows)
		if err != nil {
			return nil, err
		}
		journals = append(journals, domain.Journal{Tx: tx})
		ids = append(ids, tx.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	lines, err := s.postingsByJournal(ctx, tenantID, ids)
	if err != nil {
		return nil, err
	}
	for i := range journals {
		journals[i].Lines = lines[journals[i].Tx.ID]
		if journals[i].Lines == nil {
			journals[i].Lines = []domain.Posting{}
		}
	}
	return journals, nil
}

func (s *Store) JournalByID(ctx context.Context, tenantID, journalID domain.ID) (domain.Journal, error) {
	row := s.pool.QueryRow(ctx, `
		SELECT id, tenant_id, tx_date, booked_at, status, description, external_ref, reversal_of_tx_id
		  FROM transactions
		 WHERE tenant_id = $1
		   AND id = $2
	`, tenantID, journalID)
	tx, err := scanTransaction(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Journal{}, domain.ErrNotFound
	}
	if err != nil {
		return domain.Journal{}, err
	}
	lines, err := s.postingsByJournal(ctx, tenantID, []domain.ID{journalID})
	if err != nil {
		return domain.Journal{}, err
	}
	j := domain.Journal{Tx: tx, Lines: lines[journalID]}
	if j.Lines == nil {
		j.Lines = []domain.Posting{}
	}
	return j, nil
}

func (s *Store) InsertJournal(ctx context.Context, journal domain.Journal) (domain.Journal, error) {
	if journal.Tx.ID.IsZero() {
		journal.Tx.ID = domain.NewID()
	}
	for i := range journal.Lines {
		if journal.Lines[i].ID.IsZero() {
			journal.Lines[i].ID = domain.NewID()
		}
		journal.Lines[i].TenantID = journal.Tx.TenantID
		journal.Lines[i].TransactionID = journal.Tx.ID
		if journal.Lines[i].LineOrder == 0 {
			journal.Lines[i].LineOrder = int16(i + 1)
		}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.Journal{}, err
	}
	defer tx.Rollback(ctx)

	_, err = tx.Exec(ctx, `
		INSERT INTO transactions (id, tenant_id, tx_date, status, description, external_ref, reversal_of_tx_id)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
	`, journal.Tx.ID, journal.Tx.TenantID, journal.Tx.TxDate, journal.Tx.Status,
		journal.Tx.Description, journal.Tx.ExternalRef, journal.Tx.ReversalOfTxID)
	if err != nil {
		return domain.Journal{}, mapWriteError(err)
	}

	for _, p := range journal.Lines {
		var fx any
		if p.FxRateToBase != nil {
			fx = p.FxRateToBase.String()
		}
		_, err = tx.Exec(ctx, `
			INSERT INTO postings (
				id, tenant_id, transaction_id, account_id, amount_minor, currency,
				fx_rate_to_base, base_amount_minor, line_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		`, p.ID, p.TenantID, p.TransactionID, p.AccountID, p.AmountMinor, p.Currency,
			fx, p.BaseAmountMinor, p.LineOrder)
		if err != nil {
			return domain.Journal{}, mapWriteError(err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Journal{}, mapWriteError(err)
	}
	return s.JournalByID(ctx, journal.Tx.TenantID, journal.Tx.ID)
}

func (s *Store) UpdateJournalStatus(ctx context.Context, tenantID, journalID domain.ID, status domain.TxStatus) (domain.Journal, error) {
	tag, err := s.pool.Exec(ctx, `
		UPDATE transactions
		   SET status = $3
		 WHERE tenant_id = $1
		   AND id = $2
	`, tenantID, journalID, status)
	if err != nil {
		return domain.Journal{}, mapWriteError(err)
	}
	if tag.RowsAffected() == 0 {
		return domain.Journal{}, domain.ErrNotFound
	}
	return s.JournalByID(ctx, tenantID, journalID)
}

func (s *Store) postingsByJournal(ctx context.Context, tenantID domain.ID, ids []domain.ID) (map[domain.ID][]domain.Posting, error) {
	out := make(map[domain.ID][]domain.Posting, len(ids))
	if len(ids) == 0 {
		return out, nil
	}
	raw := make([]string, len(ids))
	for i, id := range ids {
		raw[i] = string(id)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT id, tenant_id, transaction_id, account_id, amount_minor, currency,
		       fx_rate_to_base::text, base_amount_minor, line_order
		  FROM postings
		 WHERE tenant_id = $1
		   AND transaction_id = ANY($2::uuid[])
		 ORDER BY transaction_id, line_order, id
	`, tenantID, raw)
	if err != nil {
		return nil, fmt.Errorf("list postings: %w", err)
	}
	defer rows.Close()

	for rows.Next() {
		var (
			p  domain.Posting
			fx *string
		)
		if err := rows.Scan(
			&p.ID, &p.TenantID, &p.TransactionID, &p.AccountID, &p.AmountMinor, &p.Currency,
			&fx, &p.BaseAmountMinor, &p.LineOrder,
		); err != nil {
			return nil, err
		}
		if fx != nil && *fx != "" {
			rate, err := domain.ParseFXRate(*fx)
			if err != nil {
				return nil, err
			}
			p.FxRateToBase = &rate
		}
		out[p.TransactionID] = append(out[p.TransactionID], p)
	}
	return out, rows.Err()
}

type txScanner interface {
	Scan(dest ...any) error
}

func scanTransaction(row txScanner) (domain.Transaction, error) {
	var (
		tx     domain.Transaction
		status string
	)
	err := row.Scan(
		&tx.ID, &tx.TenantID, &tx.TxDate, &tx.BookedAt, &status, &tx.Description,
		&tx.ExternalRef, &tx.ReversalOfTxID,
	)
	if err != nil {
		return domain.Transaction{}, err
	}
	tx.Status = domain.TxStatus(status)
	return tx, nil
}

func nullStatus(status domain.TxStatus) any {
	if status == "" {
		return nil
	}
	return string(status)
}

func mapWriteError(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "23505":
			return fmt.Errorf("%w: %s", domain.ErrConflict, pgErr.ConstraintName)
		case "23503", "23514", "P0001":
			return fmt.Errorf("%w: %s", domain.ErrRejected, pgErr.Message)
		}
	}
	return err
}
