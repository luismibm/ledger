package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"ledger/internal/domain"

	"github.com/jackc/pgx/v5"
)

func (s *Store) UserByEmail(ctx context.Context, email domain.Email) (domain.User, error) {
	return s.scanUser(ctx, `
		SELECT id, COALESCE(auth_id::text, ''), email, display_name
		  FROM users
		 WHERE email = $1
	`, string(email))
}

func (s *Store) EnsureInvitedUser(ctx context.Context, email domain.Email) (domain.User, error) {
	parsed, err := domain.ParseEmail(string(email))
	if err != nil {
		return domain.User{}, err
	}
	user, err := s.UserByEmail(ctx, parsed)
	if err == nil {
		return user, nil
	}
	if !errors.Is(err, domain.ErrNotFound) {
		return domain.User{}, err
	}
	user = domain.User{
		ID:          domain.NewID(),
		Email:       parsed,
		DisplayName: strings.Split(string(parsed), "@")[0],
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO users (id, email, display_name)
		VALUES ($1, $2, $3)
	`, user.ID, user.Email, user.DisplayName)
	if err != nil {
		return domain.User{}, mapWriteError(err)
	}
	return user, nil
}

func (s *Store) UserByAuthID(ctx context.Context, authID domain.ID) (domain.User, error) {
	return s.scanUser(ctx, `
		SELECT id, COALESCE(auth_id::text, ''), email, display_name
		  FROM users
		 WHERE auth_id = $1
	`, authID)
}

// EnsureUser binds a verified Auth subject to a local user.
// Existing demo rows match on email and receive auth_id on first login.
func (s *Store) EnsureUser(ctx context.Context, authID domain.ID, email domain.Email, displayName string) (domain.User, error) {
	if _, err := domain.ParseID(string(authID)); err != nil {
		return domain.User{}, err
	}
	parsed, err := domain.ParseEmail(string(email))
	if err != nil {
		return domain.User{}, err
	}
	displayName = strings.TrimSpace(displayName)
	if displayName == "" {
		displayName = strings.Split(string(parsed), "@")[0]
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return domain.User{}, err
	}
	defer tx.Rollback(ctx)

	user, err := scanUserRow(tx.QueryRow(ctx, `
		SELECT id, COALESCE(auth_id::text, ''), email, display_name
		  FROM users
		 WHERE auth_id = $1
	`, authID))
	if err == nil {
		if user.Email != parsed {
			_, err = tx.Exec(ctx, `UPDATE users SET email = $2 WHERE id = $1`, user.ID, parsed)
			if err != nil {
				return domain.User{}, mapWriteError(err)
			}
			user.Email = parsed
		}
		if err := tx.Commit(ctx); err != nil {
			return domain.User{}, err
		}
		return user, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) && !errors.Is(err, domain.ErrNotFound) {
		return domain.User{}, err
	}

	user, err = scanUserRow(tx.QueryRow(ctx, `
		SELECT id, COALESCE(auth_id::text, ''), email, display_name
		  FROM users
		 WHERE email = $1
	`, parsed))
	if err == nil {
		if !user.AuthID.IsZero() && user.AuthID != authID {
			return domain.User{}, fmt.Errorf("%w: email already bound to another login", domain.ErrConflict)
		}
		_, err = tx.Exec(ctx, `UPDATE users SET auth_id = $2 WHERE id = $1`, user.ID, authID)
		if err != nil {
			return domain.User{}, mapWriteError(err)
		}
		user.AuthID = authID
		if err := tx.Commit(ctx); err != nil {
			return domain.User{}, err
		}
		return user, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) && !errors.Is(err, domain.ErrNotFound) {
		return domain.User{}, err
	}

	user = domain.User{
		ID:          domain.NewID(),
		AuthID:      authID,
		Email:       parsed,
		DisplayName: displayName,
	}
	if err := user.Validate(); err != nil {
		return domain.User{}, err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO users (id, auth_id, email, display_name)
		VALUES ($1, $2, $3, $4)
	`, user.ID, user.AuthID, user.Email, user.DisplayName)
	if err != nil {
		return domain.User{}, mapWriteError(err)
	}
	if err := tx.Commit(ctx); err != nil {
		return domain.User{}, err
	}
	return user, nil
}

func (s *Store) Membership(ctx context.Context, tenantID, userID domain.ID) (domain.Membership, error) {
	var m domain.Membership
	err := s.pool.QueryRow(ctx, `
		SELECT tenant_id, user_id, role
		  FROM tenant_memberships
		 WHERE tenant_id = $1
		   AND user_id = $2
	`, tenantID, userID).Scan(&m.TenantID, &m.UserID, &m.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Membership{}, domain.ErrAccessDenied
	}
	if err != nil {
		return domain.Membership{}, fmt.Errorf("membership: %w", err)
	}
	return m, nil
}

func (s *Store) scanUser(ctx context.Context, query string, arg any) (domain.User, error) {
	user, err := scanUserRow(s.pool.QueryRow(ctx, query, arg))
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, domain.ErrNotFound
	}
	return user, err
}

type userRow interface {
	Scan(dest ...any) error
}

func scanUserRow(row userRow) (domain.User, error) {
	var (
		u      domain.User
		authID string
	)
	err := row.Scan(&u.ID, &authID, &u.Email, &u.DisplayName)
	if err != nil {
		return domain.User{}, err
	}
	u.AuthID = domain.ID(authID)
	return u, nil
}
