package domain

import (
	"errors"
	"testing"
)

func TestJournalBalancedEUR(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "Nomina"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 185000, Currency: "EUR", BaseAmountMinor: 185000, LineOrder: 1},
			{TenantID: "t1", AmountMinor: -185000, Currency: "EUR", BaseAmountMinor: -185000, LineOrder: 2},
		},
	}
	if err := j.Validate("EUR"); err != nil {
		t.Fatalf("expected balanced journal, got %v", err)
	}
}

func TestJournalRejectsUnbalanced(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "Broken"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 100, Currency: "EUR", BaseAmountMinor: 100, LineOrder: 1},
			{TenantID: "t1", AmountMinor: -40, Currency: "EUR", BaseAmountMinor: -40, LineOrder: 2},
		},
	}
	if err := j.Validate("EUR"); !errors.Is(err, ErrUnbalanced) {
		t.Fatalf("expected ErrUnbalanced, got %v", err)
	}
}

func TestJournalRejectsCrossTenantPosting(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "Cruce"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 100, Currency: "EUR", BaseAmountMinor: 100, LineOrder: 1},
			{TenantID: "t2", AmountMinor: -100, Currency: "EUR", BaseAmountMinor: -100, LineOrder: 2},
		},
	}
	if err := j.Validate("EUR"); !errors.Is(err, ErrTenantMismatch) {
		t.Fatalf("expected ErrTenantMismatch, got %v", err)
	}
}

func TestJournalSplitDinner(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "Cena"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 2200, Currency: "EUR", BaseAmountMinor: 2200, LineOrder: 1},
			{TenantID: "t1", AmountMinor: 4200, Currency: "EUR", BaseAmountMinor: 4200, LineOrder: 2},
			{TenantID: "t1", AmountMinor: -6400, Currency: "EUR", BaseAmountMinor: -6400, LineOrder: 3},
		},
	}
	if err := j.Validate("EUR"); err != nil {
		t.Fatalf("expected split dinner to balance, got %v", err)
	}
}

func TestJournalRejectsPostedWithOneLine(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "Solo"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 100, Currency: "EUR", BaseAmountMinor: 100, LineOrder: 1},
		},
	}
	if err := j.Validate("EUR"); !errors.Is(err, ErrTooFewPostings) {
		t.Fatalf("expected ErrTooFewPostings, got %v", err)
	}
}

func TestJournalFXMustMatchRoundedBase(t *testing.T) {
	rate, err := ParseFXRate("1.085")
	if err != nil {
		t.Fatal(err)
	}
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPosted, Description: "USD lunch"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 10000, Currency: "USD", FxRateToBase: &rate, BaseAmountMinor: 10850, LineOrder: 1},
			{TenantID: "t1", AmountMinor: -10000, Currency: "USD", FxRateToBase: &rate, BaseAmountMinor: -10850, LineOrder: 2},
		},
	}
	if err := j.Validate("EUR"); err != nil {
		t.Fatalf("expected fx journal to balance, got %v", err)
	}

	j.Lines[0].BaseAmountMinor = 10849
	if err := j.Validate("EUR"); err == nil {
		t.Fatal("expected mismatched fx snapshot to fail")
	}
}

func TestJournalPostAndReconcile(t *testing.T) {
	j := Journal{
		Tx: Transaction{TenantID: "t1", Status: StatusPending, Description: "Nomina"},
		Lines: []Posting{
			{TenantID: "t1", AmountMinor: 185000, Currency: "EUR", BaseAmountMinor: 185000, LineOrder: 1},
			{TenantID: "t1", AmountMinor: -185000, Currency: "EUR", BaseAmountMinor: -185000, LineOrder: 2},
		},
	}
	posted, err := j.Post("EUR")
	if err != nil {
		t.Fatal(err)
	}
	if posted.Tx.Status != StatusPosted {
		t.Fatalf("status %s", posted.Tx.Status)
	}
	reconciled, err := posted.Reconcile("EUR")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := reconciled.Post("EUR"); !errors.Is(err, ErrReconciled) {
		t.Fatalf("expected ErrReconciled, got %v", err)
	}
}

func TestSavingsIsAssetTransfer(t *testing.T) {
	if !IsSavingsOrInvestment(RootAsset, RootAsset) {
		t.Fatal("asset to asset must count as savings/investment transfer")
	}
	if IsSavingsOrInvestment(RootAsset, RootExpense) {
		t.Fatal("asset to expense is spending, not savings")
	}
}
