package domain

import (
	"fmt"
	"math/big"
	"regexp"
	"strings"
)

var (
	isoCurrency = regexp.MustCompile(`^[A-Z]{3}$`)
	isoCountry  = regexp.MustCompile(`^[A-Z]{2}$`)
	fxRateText  = regexp.MustCompile(`^[0-9]+(\.[0-9]{1,8})?$`)
)

// Currency is an ISO 4217 alphabetic code.
type Currency string

func ParseCurrency(code string) (Currency, error) {
	c := Currency(strings.ToUpper(strings.TrimSpace(code)))
	if !isoCurrency.MatchString(string(c)) {
		return "", fmt.Errorf("%w: %q", ErrInvalidCurrency, code)
	}
	return c, nil
}

// Country is an ISO 3166-1 alpha-2 code.
type Country string

func ParseCountry(code string) (Country, error) {
	c := Country(strings.ToUpper(strings.TrimSpace(code)))
	if !isoCountry.MatchString(string(c)) {
		return "", fmt.Errorf("%w: %q", ErrInvalidCountry, code)
	}
	return c, nil
}

// Minor is a signed amount in the currency's smallest unit. Debit positive, credit negative.
type Minor int64

func (m Minor) IsZero() bool { return m == 0 }

func (m Minor) Add(n Minor) (Minor, error) {
	sum := m + n
	if (n > 0 && sum < m) || (n < 0 && sum > m) {
		return 0, ErrOverflow
	}
	return sum, nil
}

// FXRate is a positive decimal with at most 8 fractional digits.
type FXRate struct {
	rat *big.Rat
}

func ParseFXRate(raw string) (FXRate, error) {
	text := strings.TrimSpace(raw)
	if !fxRateText.MatchString(text) {
		return FXRate{}, fmt.Errorf("%w: %q", ErrInvalidFXRate, raw)
	}
	rat, ok := new(big.Rat).SetString(text)
	if !ok || rat.Sign() <= 0 {
		return FXRate{}, fmt.Errorf("%w: %q", ErrInvalidFXRate, raw)
	}
	return FXRate{rat: rat}, nil
}

func (r FXRate) IsZero() bool { return r.rat == nil }

func (r FXRate) String() string {
	if r.rat == nil {
		return ""
	}
	return strings.TrimRight(strings.TrimRight(r.rat.FloatString(8), "0"), ".")
}

// ConvertToBase returns ROUND(amount * rate), half away from zero, matching PostgreSQL.
func (r FXRate) ConvertToBase(amount Minor) (Minor, error) {
	if r.rat == nil {
		return 0, ErrInvalidFXRate
	}
	prod := new(big.Rat).Mul(new(big.Rat).SetInt64(int64(amount)), r.rat)
	rounded := roundHalfAwayFromZero(prod)
	if !rounded.IsInt64() {
		return 0, ErrOverflow
	}
	out := Minor(rounded.Int64())
	if out.IsZero() {
		return 0, fmt.Errorf("%w: fx conversion rounded to zero", ErrZeroAmount)
	}
	return out, nil
}

func roundHalfAwayFromZero(r *big.Rat) *big.Int {
	if r.Sign() == 0 {
		return big.NewInt(0)
	}
	num := new(big.Int).Set(r.Num())
	den := new(big.Int).Set(r.Denom())
	neg := num.Sign() < 0
	if neg {
		num.Abs(num)
	}
	quo, rem := new(big.Int).QuoRem(num, den, new(big.Int))
	if new(big.Int).Lsh(rem, 1).Cmp(den) >= 0 {
		quo.Add(quo, big.NewInt(1))
	}
	if neg {
		quo.Neg(quo)
	}
	return quo
}
