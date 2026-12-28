package postgres

import (
	"context"
	"fmt"
	"time"

	"ledger/internal/domain"
)

type AccountBalance struct {
	AccountID          domain.ID       `json:"account_id"`
	Name               string          `json:"name"`
	RootType           domain.RootType `json:"root_type"`
	ParentID           *domain.ID      `json:"parent_id"`
	BalanceMinor       int64           `json:"balance_minor"`
	RolledBalanceMinor int64           `json:"rolled_balance_minor"`
}

type CashFlowMonth struct {
	PeriodMonth            string `json:"period_month"`
	IncomeMinor            int64  `json:"income_minor"`
	ExpenseMinor           int64  `json:"expense_minor"`
	SavingsInvestmentMinor int64  `json:"savings_investment_minor"`
	SurplusMinor           int64  `json:"surplus_minor"`
}

type CashFlow struct {
	From                   string          `json:"from"`
	To                     string          `json:"to"`
	IncomeMinor            int64           `json:"income_minor"`
	ExpenseMinor           int64           `json:"expense_minor"`
	SavingsInvestmentMinor int64           `json:"savings_investment_minor"`
	SurplusMinor           int64           `json:"surplus_minor"`
	ElapsedMonths          int             `json:"elapsed_months"`
	AvgMonthlyIncomeMinor  float64         `json:"avg_monthly_income_minor"`
	AvgMonthlyExpenseMinor float64         `json:"avg_monthly_expense_minor"`
	AvgMonthlySavingsMinor float64         `json:"avg_monthly_savings_investment_minor"`
	AvgMonthlySurplusMinor float64         `json:"avg_monthly_surplus_minor"`
	Months                 []CashFlowMonth `json:"months"`
}

type RollupRow struct {
	RowKind         string          `json:"row_kind"`
	AccountID       domain.ID       `json:"account_id"`
	AccountName     string          `json:"account_name"`
	RootType        domain.RootType `json:"root_type"`
	AmountMinor     int64           `json:"amount_minor"`
	TxCount         *int64          `json:"tx_count"`
	ElapsedMonths   int             `json:"elapsed_months"`
	PctOfIncome     *float64        `json:"pct_of_income"`
	PctOfExpense    *float64        `json:"pct_of_expense"`
	AvgMonthlyMinor float64         `json:"avg_monthly_minor"`
}

func (s *Store) Balances(ctx context.Context, tenantID domain.ID) ([]AccountBalance, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, a.name, a.root_type, a.parent_id,
		       COALESCE(own.balance_minor, 0) AS balance_minor,
		       COALESCE(rolled.balance_minor, 0) AS rolled_balance_minor
		  FROM accounts a
		  LEFT JOIN (
		        SELECT account_id, SUM(base_amount_minor) AS balance_minor
		          FROM v_posted_postings
		         WHERE tenant_id = $1
		         GROUP BY account_id
		  ) own ON own.account_id = a.id
		  LEFT JOIN (
		        SELECT c.ancestor_id AS account_id, SUM(p.base_amount_minor) AS balance_minor
		          FROM account_closure c
		          JOIN v_posted_postings p
		            ON p.tenant_id = c.tenant_id
		           AND p.account_id = c.descendant_id
		         WHERE c.tenant_id = $1
		         GROUP BY c.ancestor_id
		  ) rolled ON rolled.account_id = a.id
		 WHERE a.tenant_id = $1
		 ORDER BY a.root_type, a.sort_order, a.name, a.id
	`, tenantID)
	if err != nil {
		return nil, fmt.Errorf("balances: %w", err)
	}
	defer rows.Close()

	out := make([]AccountBalance, 0)
	for rows.Next() {
		var (
			b    AccountBalance
			root string
		)
		if err := rows.Scan(&b.AccountID, &b.Name, &root, &b.ParentID, &b.BalanceMinor, &b.RolledBalanceMinor); err != nil {
			return nil, err
		}
		b.RootType = domain.RootType(root)
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) CashFlow(ctx context.Context, tenantID domain.ID, from, to time.Time) (CashFlow, error) {
	elapsed := elapsedMonths(from, to)
	rows, err := s.pool.Query(ctx, cashFlowSQL, tenantID, from, to)
	if err != nil {
		return CashFlow{}, fmt.Errorf("cash flow: %w", err)
	}
	defer rows.Close()

	out := CashFlow{
		From:          from.Format("2006-01-02"),
		To:            to.Format("2006-01-02"),
		ElapsedMonths: elapsed,
		Months:        make([]CashFlowMonth, 0),
	}
	for rows.Next() {
		var m CashFlowMonth
		var period time.Time
		if err := rows.Scan(&period, &m.IncomeMinor, &m.ExpenseMinor, &m.SavingsInvestmentMinor, &m.SurplusMinor); err != nil {
			return CashFlow{}, err
		}
		m.PeriodMonth = period.Format("2006-01-02")
		out.Months = append(out.Months, m)
		out.IncomeMinor += m.IncomeMinor
		out.ExpenseMinor += m.ExpenseMinor
		out.SavingsInvestmentMinor += m.SavingsInvestmentMinor
		out.SurplusMinor += m.SurplusMinor
	}
	if err := rows.Err(); err != nil {
		return CashFlow{}, err
	}
	if elapsed > 0 {
		out.AvgMonthlyIncomeMinor = round2(float64(out.IncomeMinor) / float64(elapsed))
		out.AvgMonthlyExpenseMinor = round2(float64(out.ExpenseMinor) / float64(elapsed))
		out.AvgMonthlySavingsMinor = round2(float64(out.SavingsInvestmentMinor) / float64(elapsed))
		out.AvgMonthlySurplusMinor = round2(float64(out.SurplusMinor) / float64(elapsed))
	}
	return out, nil
}

func (s *Store) Rollup(ctx context.Context, tenantID, accountID domain.ID, from, to time.Time) ([]RollupRow, error) {
	rows, err := s.pool.Query(ctx, rollupSQL, tenantID, accountID, from, to)
	if err != nil {
		return nil, fmt.Errorf("rollup: %w", err)
	}
	defer rows.Close()

	out := make([]RollupRow, 0)
	for rows.Next() {
		var (
			row  RollupRow
			root string
		)
		if err := rows.Scan(
			&row.RowKind, &row.AccountID, &row.AccountName, &root, &row.AmountMinor, &row.TxCount,
			&row.ElapsedMonths, &row.PctOfIncome, &row.PctOfExpense, &row.AvgMonthlyMinor,
		); err != nil {
			return nil, err
		}
		row.RootType = domain.RootType(root)
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(out) == 0 {
		return nil, domain.ErrNotFound
	}
	return out, nil
}

func elapsedMonths(from, to time.Time) int {
	from = time.Date(from.Year(), from.Month(), 1, 0, 0, 0, 0, time.UTC)
	to = time.Date(to.Year(), to.Month(), 1, 0, 0, 0, 0, time.UTC)
	months := (to.Year()-from.Year())*12 + int(to.Month()-from.Month()) + 1
	if months < 1 {
		return 1
	}
	return months
}

func round2(v float64) float64 {
	if v >= 0 {
		return float64(int64(v*100+0.5)) / 100
	}
	return float64(int64(v*100-0.5)) / 100
}

const cashFlowSQL = `
WITH bounds AS (
    SELECT $1::uuid AS tenant_id, $2::date AS from_date, $3::date AS to_date
),
posted AS (
    SELECT p.*
      FROM v_posted_postings p
      JOIN bounds b ON b.tenant_id = p.tenant_id
     WHERE p.tx_date >= b.from_date
       AND p.tx_date <= b.to_date
),
asset_only AS (
    SELECT transaction_id
      FROM posted
     GROUP BY transaction_id
    HAVING bool_and(root_type = 'asset')
),
months AS (
    SELECT DISTINCT date_trunc('month', tx_date)::date AS period_month
      FROM posted
),
income AS (
    SELECT date_trunc('month', tx_date)::date AS period_month,
           COALESCE(-SUM(base_amount_minor), 0) AS income_minor
      FROM posted
     WHERE root_type = 'income'
     GROUP BY 1
),
expense AS (
    SELECT date_trunc('month', tx_date)::date AS period_month,
           COALESCE(SUM(base_amount_minor), 0) AS expense_minor
      FROM posted
     WHERE root_type = 'expense'
     GROUP BY 1
),
savings AS (
    SELECT date_trunc('month', p.tx_date)::date AS period_month,
           COALESCE(SUM(p.base_amount_minor), 0) AS savings_investment_minor
      FROM posted p
      JOIN asset_only a ON a.transaction_id = p.transaction_id
      JOIN accounts ac
        ON ac.tenant_id = p.tenant_id
       AND ac.id = p.account_id
      JOIN institutions i
        ON i.tenant_id = ac.tenant_id
       AND i.id = ac.institution_id
     WHERE i.type = 'broker'
     GROUP BY 1
)
SELECT
    m.period_month,
    COALESCE(i.income_minor, 0),
    COALESCE(e.expense_minor, 0),
    COALESCE(s.savings_investment_minor, 0),
    COALESCE(i.income_minor, 0) - COALESCE(e.expense_minor, 0)
  FROM months m
  LEFT JOIN income i ON i.period_month = m.period_month
  LEFT JOIN expense e ON e.period_month = m.period_month
  LEFT JOIN savings s ON s.period_month = m.period_month
 ORDER BY m.period_month
`

const rollupSQL = `
WITH bounds AS (
    SELECT
        $1::uuid AS tenant_id,
        $2::uuid AS branch_id,
        $3::date AS from_date,
        $4::date AS to_date,
        (
            (EXTRACT(YEAR FROM age(date_trunc('month', $4::date), date_trunc('month', $3::date))) * 12)
            + EXTRACT(MONTH FROM age(date_trunc('month', $4::date), date_trunc('month', $3::date)))
            + 1
        )::int AS elapsed_months
),
range_income AS (
    SELECT COALESCE(-SUM(p.base_amount_minor), 0) AS income_minor
      FROM v_posted_postings p
      JOIN bounds b ON b.tenant_id = p.tenant_id
     WHERE p.root_type = 'income'
       AND p.tx_date >= b.from_date
       AND p.tx_date <= b.to_date
),
range_expense AS (
    SELECT COALESCE(SUM(p.base_amount_minor), 0) AS expense_minor
      FROM v_posted_postings p
      JOIN bounds b ON b.tenant_id = p.tenant_id
     WHERE p.root_type = 'expense'
       AND p.tx_date >= b.from_date
       AND p.tx_date <= b.to_date
),
branch_postings AS (
    SELECT
        p.account_id,
        p.account_name,
        p.root_type,
        SUM(p.base_amount_minor) AS amount_minor,
        COUNT(DISTINCT p.transaction_id) AS tx_count
      FROM v_posted_postings p
      JOIN bounds b ON b.tenant_id = p.tenant_id
      JOIN account_closure c
        ON c.tenant_id = p.tenant_id
       AND c.descendant_id = p.account_id
       AND c.ancestor_id = b.branch_id
     WHERE p.tx_date >= b.from_date
       AND p.tx_date <= b.to_date
     GROUP BY p.account_id, p.account_name, p.root_type
),
branch_total AS (
    SELECT COALESCE(SUM(amount_minor), 0) AS amount_minor
      FROM branch_postings
)
SELECT
    'branch'::text,
    b.branch_id,
    a.name,
    a.root_type,
    t.amount_minor,
    NULL::bigint,
    b.elapsed_months,
    CASE WHEN i.income_minor = 0 THEN NULL
         ELSE ROUND((t.amount_minor::numeric / i.income_minor::numeric) * 100, 4)::float8
    END,
    CASE WHEN e.expense_minor = 0 THEN NULL
         ELSE ROUND((t.amount_minor::numeric / e.expense_minor::numeric) * 100, 4)::float8
    END,
    ROUND((t.amount_minor::numeric / b.elapsed_months::numeric), 2)::float8
  FROM bounds b
  JOIN accounts a
    ON a.tenant_id = b.tenant_id
   AND a.id = b.branch_id
  CROSS JOIN branch_total t
  CROSS JOIN range_income i
  CROSS JOIN range_expense e

UNION ALL

SELECT
    'account'::text,
    p.account_id,
    p.account_name,
    p.root_type,
    p.amount_minor,
    p.tx_count,
    b.elapsed_months,
    CASE WHEN i.income_minor = 0 THEN NULL
         ELSE ROUND((p.amount_minor::numeric / i.income_minor::numeric) * 100, 4)::float8
    END,
    CASE WHEN e.expense_minor = 0 THEN NULL
         ELSE ROUND((p.amount_minor::numeric / e.expense_minor::numeric) * 100, 4)::float8
    END,
    ROUND((p.amount_minor::numeric / b.elapsed_months::numeric), 2)::float8
  FROM branch_postings p
  CROSS JOIN bounds b
  CROSS JOIN range_income i
  CROSS JOIN range_expense e
 ORDER BY 1 DESC, 3
`
