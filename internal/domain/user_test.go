package domain

import (
	"errors"
	"testing"
)

func TestParseEmailNormalizes(t *testing.T) {
	got, err := ParseEmail("  Luis@Example.COM ")
	if err != nil {
		t.Fatal(err)
	}
	if got != "luis@example.com" {
		t.Fatalf("got %q", got)
	}
	if _, err := ParseEmail("not-an-email"); !errors.Is(err, ErrInvalidEmail) {
		t.Fatalf("expected ErrInvalidEmail, got %v", err)
	}
}

func TestMembershipAccess(t *testing.T) {
	owner := Membership{TenantID: "t1", UserID: "u1", Role: RoleOwner}
	member := Membership{TenantID: "t1", UserID: "u2", Role: RoleMember}
	viewer := Membership{TenantID: "t1", UserID: "u3", Role: RoleViewer}

	if err := viewer.AuthorizeRead(); err != nil {
		t.Fatal(err)
	}
	if err := viewer.AuthorizePost(); !errors.Is(err, ErrAccessDenied) {
		t.Fatalf("viewer must not post, got %v", err)
	}
	if err := member.AuthorizePost(); err != nil {
		t.Fatal(err)
	}
	if err := owner.AuthorizeManageMembers(); err != nil {
		t.Fatal(err)
	}
	if err := member.AuthorizeManageMembers(); !errors.Is(err, ErrAccessDenied) {
		t.Fatalf("member must not manage members, got %v", err)
	}
}

func TestMembershipManageSecrets(t *testing.T) {
	owner := Membership{TenantID: "t1", UserID: "u1", Role: RoleOwner}
	member := Membership{TenantID: "t1", UserID: "u2", Role: RoleMember}
	viewer := Membership{TenantID: "t1", UserID: "u3", Role: RoleViewer}

	if err := owner.AuthorizeManageSecrets(); err != nil {
		t.Fatal(err)
	}
	if err := member.AuthorizeManageSecrets(); !errors.Is(err, ErrAccessDenied) {
		t.Fatalf("member must not manage secrets, got %v", err)
	}
	if err := viewer.AuthorizeManageSecrets(); !errors.Is(err, ErrAccessDenied) {
		t.Fatalf("viewer must not manage secrets, got %v", err)
	}
}

func TestTenantValidate(t *testing.T) {
	ok := Tenant{ID: "t1", Name: "Casa", BaseCurrency: "EUR", FiscalCountry: "ES"}
	if err := ok.Validate(); err != nil {
		t.Fatal(err)
	}
	bad := ok
	bad.FiscalCountry = "Spain"
	if err := bad.Validate(); !errors.Is(err, ErrInvalidCountry) {
		t.Fatalf("expected ErrInvalidCountry, got %v", err)
	}
}
