package domain

import (
	"fmt"
	"strings"
)

// RootType is the accounting equation class of an account.
type RootType string

const (
	RootAsset     RootType = "asset"
	RootLiability RootType = "liability"
	RootEquity    RootType = "equity"
	RootIncome    RootType = "income"
	RootExpense   RootType = "expense"
)

func (r RootType) Valid() bool {
	switch r {
	case RootAsset, RootLiability, RootEquity, RootIncome, RootExpense:
		return true
	default:
		return false
	}
}

func (r RootType) AllowsInstitution() bool {
	return r == RootAsset || r == RootLiability
}

// Account is a ledger account. Hierarchy lives in parent_id + account_closure.
type Account struct {
	ID            ID
	TenantID      ID
	InstitutionID *ID
	ParentID      *ID
	RootType      RootType
	Name          string
	Currency      *Currency
	SortOrder     int
	IsActive      bool
}

func (a Account) Validate() error {
	if a.TenantID.IsZero() {
		return fmt.Errorf("%w: account tenant_id is required", ErrInvalidID)
	}
	if !a.RootType.Valid() {
		return fmt.Errorf("%w: %q", ErrInvalidRootType, a.RootType)
	}
	if strings.TrimSpace(a.Name) == "" {
		return fmt.Errorf("%w: account name is required", ErrInvalidName)
	}
	if a.Currency != nil {
		if _, err := ParseCurrency(string(*a.Currency)); err != nil {
			return err
		}
	}
	if a.InstitutionID != nil && !a.RootType.AllowsInstitution() {
		return fmt.Errorf("%w: %s accounts cannot have an institution", ErrInstitutionRule, a.RootType)
	}
	return nil
}

func (a Account) AcceptsPosting(p Posting) error {
	if err := a.Validate(); err != nil {
		return err
	}
	if a.TenantID != p.TenantID {
		return fmt.Errorf("%w: account %s", ErrTenantMismatch, a.ID)
	}
	if !a.IsActive {
		return fmt.Errorf("%w: %s", ErrInactiveAccount, a.ID)
	}
	if a.Currency != nil && *a.Currency != p.Currency {
		return fmt.Errorf("%w: posting %s account %s", ErrCurrencyMismatch, p.Currency, *a.Currency)
	}
	return nil
}
