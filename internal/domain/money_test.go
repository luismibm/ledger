package domain

import (
	"errors"
	"testing"
)

func TestParseCurrency(t *testing.T) {
	got, err := ParseCurrency(" eur ")
	if err != nil {
		t.Fatal(err)
	}
	if got != "EUR" {
		t.Fatalf("got %q", got)
	}
	if _, err := ParseCurrency("EU"); !errors.Is(err, ErrInvalidCurrency) {
		t.Fatalf("expected ErrInvalidCurrency, got %v", err)
	}
}

func TestMinorAddOverflow(t *testing.T) {
	if _, err := Minor(1<<63 - 1).Add(1); !errors.Is(err, ErrOverflow) {
		t.Fatalf("expected overflow, got %v", err)
	}
	sum, err := Minor(40).Add(-15)
	if err != nil {
		t.Fatal(err)
	}
	if sum != 25 {
		t.Fatalf("got %d", sum)
	}
}

func TestFXRateConvertToBase(t *testing.T) {
	rate, err := ParseFXRate("1.085")
	if err != nil {
		t.Fatal(err)
	}
	got, err := rate.ConvertToBase(10000)
	if err != nil {
		t.Fatal(err)
	}
	if got != 10850 {
		t.Fatalf("got %d", got)
	}
}

func TestFXRateRoundsHalfAwayFromZero(t *testing.T) {
	rate, err := ParseFXRate("1.005")
	if err != nil {
		t.Fatal(err)
	}
	got, err := rate.ConvertToBase(1)
	if err != nil {
		t.Fatal(err)
	}
	if got != 1 {
		t.Fatalf("ROUND(1 * 1.005) = %d, want 1", got)
	}

	neg, err := rate.ConvertToBase(-1)
	if err != nil {
		t.Fatal(err)
	}
	if neg != -1 {
		t.Fatalf("ROUND(-1 * 1.005) = %d, want -1", neg)
	}
}

func TestParseFXRateRejectsFloatNoise(t *testing.T) {
	for _, raw := range []string{"", "0", "-1.2", "1.123456789", "abc"} {
		if _, err := ParseFXRate(raw); !errors.Is(err, ErrInvalidFXRate) {
			t.Fatalf("%q: expected ErrInvalidFXRate, got %v", raw, err)
		}
	}
}
