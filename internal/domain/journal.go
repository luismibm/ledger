package domain

import (
	"fmt"
	"strings"
)

// Journal is the double-entry aggregate: one header and its postings.
type Journal struct {
	Tx    Transaction
	Lines []Posting
}

func (j Journal) Validate(base Currency) error {
	if j.Tx.TenantID.IsZero() {
		return fmt.Errorf("%w: transaction tenant_id is required", ErrInvalidID)
	}
	if !j.Tx.Status.Valid() {
		return fmt.Errorf("%w: %q", ErrInvalidStatus, j.Tx.Status)
	}
	if _, err := ParseCurrency(string(base)); err != nil {
		return err
	}
	if strings.TrimSpace(j.Tx.Description) == "" && j.Tx.Status != StatusPending {
		return fmt.Errorf("%w: posted journal needs a description", ErrInvalidName)
	}
	if j.Tx.Status != StatusPending && len(j.Lines) < 2 {
		return ErrTooFewPostings
	}
	if len(j.Lines) == 0 {
		return nil
	}

	byCurrency := make(map[Currency]Minor)
	var baseSum Minor
	seenOrder := make(map[int16]struct{}, len(j.Lines))

	for i, p := range j.Lines {
		if err := validatePosting(j.Tx, p, base, i); err != nil {
			return err
		}
		if _, dup := seenOrder[p.LineOrder]; dup {
			return fmt.Errorf("posting %d: duplicate line_order %d", i, p.LineOrder)
		}
		seenOrder[p.LineOrder] = struct{}{}

		next, err := byCurrency[p.Currency].Add(p.AmountMinor)
		if err != nil {
			return fmt.Errorf("posting %d: %w", i, err)
		}
		byCurrency[p.Currency] = next

		baseSum, err = baseSum.Add(p.BaseAmountMinor)
		if err != nil {
			return fmt.Errorf("posting %d: %w", i, err)
		}
	}

	for ccy, sum := range byCurrency {
		if sum != 0 {
			return fmt.Errorf("%w in %s (sum=%d)", ErrUnbalanced, ccy, sum)
		}
	}
	if baseSum != 0 {
		return fmt.Errorf("%w in base currency (sum=%d)", ErrUnbalanced, baseSum)
	}
	return nil
}

func validatePosting(tx Transaction, p Posting, base Currency, i int) error {
	if p.TenantID != tx.TenantID {
		return fmt.Errorf("posting %d: %w", i, ErrTenantMismatch)
	}
	if p.AmountMinor.IsZero() || p.BaseAmountMinor.IsZero() {
		return fmt.Errorf("posting %d: %w", i, ErrZeroAmount)
	}
	if _, err := ParseCurrency(string(p.Currency)); err != nil {
		return fmt.Errorf("posting %d: %w", i, err)
	}
	if p.LineOrder < 0 {
		return fmt.Errorf("posting %d: line_order must be >= 0", i)
	}

	if p.Currency == base {
		if p.FxRateToBase != nil {
			return fmt.Errorf("posting %d: fx_rate_to_base must be empty in base currency", i)
		}
		if p.BaseAmountMinor != p.AmountMinor {
			return fmt.Errorf("posting %d: base_amount_minor must equal amount_minor in base currency", i)
		}
		return nil
	}

	if p.FxRateToBase == nil || p.FxRateToBase.IsZero() {
		return fmt.Errorf("posting %d: %w: fx_rate_to_base is required when currency differs from base", i, ErrInvalidFXRate)
	}
	expected, err := p.FxRateToBase.ConvertToBase(p.AmountMinor)
	if err != nil {
		return fmt.Errorf("posting %d: %w", i, err)
	}
	if p.BaseAmountMinor != expected {
		return fmt.Errorf("posting %d: base_amount_minor must equal ROUND(amount_minor * fx_rate_to_base)", i)
	}
	return nil
}

func (j Journal) Post(base Currency) (Journal, error) {
	if j.Tx.Status == StatusReconciled {
		return Journal{}, ErrReconciled
	}
	if !j.Tx.Status.CanTransition(StatusPosted) {
		return Journal{}, fmt.Errorf("%w: %s -> %s", ErrInvalidTransition, j.Tx.Status, StatusPosted)
	}
	next := j
	next.Tx.Status = StatusPosted
	if err := next.Validate(base); err != nil {
		return Journal{}, err
	}
	return next, nil
}

func (j Journal) Reconcile(base Currency) (Journal, error) {
	if j.Tx.Status == StatusReconciled {
		return j, nil
	}
	if !j.Tx.Status.CanTransition(StatusReconciled) {
		return Journal{}, fmt.Errorf("%w: %s -> %s", ErrInvalidTransition, j.Tx.Status, StatusReconciled)
	}
	next := j
	next.Tx.Status = StatusReconciled
	if err := next.Validate(base); err != nil {
		return Journal{}, err
	}
	return next, nil
}

// IsSavingsOrInvestment reports whether a movement is a wealth transfer.
func IsSavingsOrInvestment(from, to RootType) bool {
	return from == RootAsset && to == RootAsset
}
