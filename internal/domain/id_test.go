package domain

import (
	"errors"
	"testing"
)

func TestParseID(t *testing.T) {
	got, err := ParseID("11111111-1111-4111-8111-000000000001")
	if err != nil {
		t.Fatal(err)
	}
	if got != "11111111-1111-4111-8111-000000000001" {
		t.Fatalf("got %q", got)
	}
	if _, err := ParseID("t1"); !errors.Is(err, ErrInvalidID) {
		t.Fatalf("expected ErrInvalidID, got %v", err)
	}
}
