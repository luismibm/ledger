package domain

import (
	"fmt"
	"strings"
)

// Book is the single ledger stored in this database.
type Book struct {
	Name          string
	BaseCurrency  Currency
	FiscalCountry Country
}

func (b Book) Validate() error {
	if strings.TrimSpace(b.Name) == "" {
		return fmt.Errorf("%w: book name is required", ErrInvalidName)
	}
	if _, err := ParseCurrency(string(b.BaseCurrency)); err != nil {
		return err
	}
	if _, err := ParseCountry(string(b.FiscalCountry)); err != nil {
		return err
	}
	return nil
}
