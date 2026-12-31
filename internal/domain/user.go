package domain

import (
	"fmt"
	"net/mail"
	"strings"
)

// Email is a normalized mailbox identity. Comparison is lowercase.
type Email string

func ParseEmail(raw string) (Email, error) {
	trimmed := strings.TrimSpace(raw)
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || addr.Address != trimmed {
		return "", fmt.Errorf("%w: %q", ErrInvalidEmail, raw)
	}
	normalized := Email(strings.ToLower(addr.Address))
	if !strings.Contains(string(normalized), "@") {
		return "", fmt.Errorf("%w: %q", ErrInvalidEmail, raw)
	}
	return normalized, nil
}

// User is a person who can open one or more books.
// AuthID is the Supabase Auth subject. Credentials stay in Auth, not here.
type User struct {
	ID          ID
	AuthID      ID
	Email       Email
	DisplayName string
}

func (u User) Validate() error {
	if u.ID.IsZero() {
		return fmt.Errorf("%w: user id is required", ErrInvalidID)
	}
	if !u.AuthID.IsZero() {
		if _, err := ParseID(string(u.AuthID)); err != nil {
			return err
		}
	}
	if _, err := ParseEmail(string(u.Email)); err != nil {
		return err
	}
	if strings.TrimSpace(u.DisplayName) == "" {
		return fmt.Errorf("%w: display name is required", ErrInvalidName)
	}
	return nil
}

// Role is the access a user holds on a tenant.
type Role string

const (
	RoleOwner  Role = "owner"
	RoleMember Role = "member"
	RoleViewer Role = "viewer"
)

func (r Role) Valid() bool {
	switch r {
	case RoleOwner, RoleMember, RoleViewer:
		return true
	default:
		return false
	}
}

func (r Role) CanRead() bool {
	return r.Valid()
}

func (r Role) CanPost() bool {
	return r == RoleOwner || r == RoleMember
}

func (r Role) CanManageMembers() bool {
	return r == RoleOwner
}

func (r Role) CanManageSecrets() bool {
	return r == RoleOwner
}

// Membership binds a user to a book. A user may belong to several tenants:
// a personal book, a partner's book, or a shared household book.
type Membership struct {
	TenantID ID
	UserID   ID
	Role     Role
}

func (m Membership) Validate() error {
	if m.TenantID.IsZero() || m.UserID.IsZero() {
		return fmt.Errorf("%w: membership tenant_id and user_id are required", ErrInvalidID)
	}
	if !m.Role.Valid() {
		return fmt.Errorf("%w: %q", ErrInvalidRole, m.Role)
	}
	return nil
}

// AuthorizeRead allows any valid membership to inspect the book.
func (m Membership) AuthorizeRead() error {
	if err := m.Validate(); err != nil {
		return err
	}
	if !m.Role.CanRead() {
		return ErrAccessDenied
	}
	return nil
}

// AuthorizePost allows owners and members to write journal entries.
func (m Membership) AuthorizePost() error {
	if err := m.Validate(); err != nil {
		return err
	}
	if !m.Role.CanPost() {
		return fmt.Errorf("%w: %s cannot post", ErrAccessDenied, m.Role)
	}
	return nil
}

// AuthorizeManageMembers allows owners to change who belongs to the book.
func (m Membership) AuthorizeManageMembers() error {
	if err := m.Validate(); err != nil {
		return err
	}
	if !m.Role.CanManageMembers() {
		return fmt.Errorf("%w: %s cannot manage members", ErrAccessDenied, m.Role)
	}
	return nil
}

// AuthorizeManageSecrets allows only the book owner to create, rotate, list, or delete provider secrets.
func (m Membership) AuthorizeManageSecrets() error {
	if err := m.Validate(); err != nil {
		return err
	}
	if !m.Role.CanManageSecrets() {
		return fmt.Errorf("%w: %s cannot manage secrets", ErrAccessDenied, m.Role)
	}
	return nil
}
