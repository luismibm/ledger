package domain

import "errors"

var (
	ErrInvalidID         = errors.New("invalid id")
	ErrInvalidCurrency   = errors.New("invalid currency")
	ErrInvalidCountry    = errors.New("invalid country")
	ErrInvalidEmail      = errors.New("invalid email")
	ErrInvalidName       = errors.New("invalid name")
	ErrInvalidRootType   = errors.New("invalid account root type")
	ErrInvalidStatus     = errors.New("invalid transaction status")
	ErrInvalidRole       = errors.New("invalid membership role")
	ErrInvalidFXRate     = errors.New("invalid fx rate")
	ErrZeroAmount        = errors.New("amount must be non-zero")
	ErrOverflow          = errors.New("amount overflow")
	ErrUnbalanced        = errors.New("journal is unbalanced")
	ErrTooFewPostings    = errors.New("posted journal needs at least two postings")
	ErrTenantMismatch    = errors.New("tenant mismatch")
	ErrInactiveAccount   = errors.New("account is inactive")
	ErrInstitutionRule   = errors.New("institution is not allowed on this account")
	ErrCurrencyMismatch  = errors.New("posting currency does not match account")
	ErrInvalidTransition = errors.New("invalid status transition")
	ErrReconciled        = errors.New("reconciled journal is immutable")
	ErrAccessDenied      = errors.New("access denied")
	ErrNotFound          = errors.New("not found")
	ErrConflict          = errors.New("conflict")
	ErrRejected          = errors.New("rejected")
)
