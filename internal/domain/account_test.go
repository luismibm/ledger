package domain

import (
	"errors"
	"testing"
)

func TestAccountRejectsInstitutionOnExpense(t *testing.T) {
	inst := ID("11111111-1111-4111-8111-000000000101")
	a := Account{
		TenantID:      "t1",
		InstitutionID: &inst,
		RootType:      RootExpense,
		Name:          "Dining",
		IsActive:      true,
	}
	if err := a.Validate(); !errors.Is(err, ErrInstitutionRule) {
		t.Fatalf("expected ErrInstitutionRule, got %v", err)
	}
}

func TestAccountAcceptsPostingCurrency(t *testing.T) {
	eur := Currency("EUR")
	a := Account{
		ID:       "acc",
		TenantID: "t1",
		RootType: RootAsset,
		Name:     "Corriente",
		Currency: &eur,
		IsActive: true,
	}
	ok := Posting{TenantID: "t1", Currency: "EUR", AmountMinor: -100, BaseAmountMinor: -100}
	if err := a.AcceptsPosting(ok); err != nil {
		t.Fatal(err)
	}
	bad := ok
	bad.Currency = "USD"
	if err := a.AcceptsPosting(bad); !errors.Is(err, ErrCurrencyMismatch) {
		t.Fatalf("expected ErrCurrencyMismatch, got %v", err)
	}
}

func TestAccountRejectsCrossTenantPosting(t *testing.T) {
	a := Account{ID: "acc", TenantID: "t1", RootType: RootExpense, Name: "Dining", IsActive: true}
	p := Posting{TenantID: "t2", Currency: "EUR", AmountMinor: 100, BaseAmountMinor: 100}
	if err := a.AcceptsPosting(p); !errors.Is(err, ErrTenantMismatch) {
		t.Fatalf("expected ErrTenantMismatch, got %v", err)
	}
}

func TestInactiveAccountRejectsPosting(t *testing.T) {
	a := Account{ID: "acc", TenantID: "t1", RootType: RootExpense, Name: "Old", IsActive: false}
	p := Posting{TenantID: "t1", Currency: "EUR", AmountMinor: 100, BaseAmountMinor: 100}
	if err := a.AcceptsPosting(p); !errors.Is(err, ErrInactiveAccount) {
		t.Fatalf("expected ErrInactiveAccount, got %v", err)
	}
}
