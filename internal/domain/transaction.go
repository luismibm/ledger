package domain

import "time"

// TxStatus is the lifecycle of a journal entry.
type TxStatus string

const (
	StatusPending    TxStatus = "pending"
	StatusPosted     TxStatus = "posted"
	StatusReconciled TxStatus = "reconciled"
)

func (s TxStatus) Valid() bool {
	switch s {
	case StatusPending, StatusPosted, StatusReconciled:
		return true
	default:
		return false
	}
}

func (s TxStatus) CanTransition(next TxStatus) bool {
	if !s.Valid() || !next.Valid() {
		return false
	}
	if s == next {
		return true
	}
	switch s {
	case StatusPending:
		return next == StatusPosted
	case StatusPosted:
		return next == StatusReconciled
	default:
		return false
	}
}

// Transaction is the journal header. Splits live in postings.
type Transaction struct {
	ID             ID
	TenantID       ID
	TxDate         time.Time
	BookedAt       time.Time
	Status         TxStatus
	Description    string
	ExternalRef    *string
	ReversalOfTxID *ID
}

// Posting is one split of a journal entry.
type Posting struct {
	ID              ID
	TenantID        ID
	TransactionID   ID
	AccountID       ID
	AmountMinor     Minor
	Currency        Currency
	FxRateToBase    *FXRate
	BaseAmountMinor Minor
	LineOrder       int16
}
