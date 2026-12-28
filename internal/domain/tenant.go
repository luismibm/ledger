package domain

import (
	"fmt"
	"strings"
)

// Tenant is one accounting book. Isolation is by tenant, never by user alone.
type Tenant struct {
	ID            ID
	Name          string
	BaseCurrency  Currency
	FiscalCountry Country
}

func (t Tenant) Validate() error {
	if t.ID.IsZero() {
		return fmt.Errorf("%w: tenant id is required", ErrInvalidID)
	}
	if strings.TrimSpace(t.Name) == "" {
		return fmt.Errorf("%w: tenant name is required", ErrInvalidName)
	}
	if _, err := ParseCurrency(string(t.BaseCurrency)); err != nil {
		return err
	}
	if _, err := ParseCountry(string(t.FiscalCountry)); err != nil {
		return err
	}
	return nil
}
