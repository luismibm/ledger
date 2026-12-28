package postgres

import (
	"context"
	"fmt"

	"ledger/internal/domain"
)

// Member is a person on a book, with the email needed to manage access.
type Member struct {
	UserID      domain.ID    `json:"user_id"`
	Email       domain.Email `json:"email"`
	DisplayName string       `json:"display_name"`
	Role        domain.Role  `json:"role"`
}

func (s *Store) ListMembers(ctx context.Context, tenantID domain.ID) ([]Member, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT u.id, u.email, u.display_name, m.role
		  FROM tenant_memberships m
		  JOIN users u ON u.id = m.user_id
		 WHERE m.tenant_id = $1
		 ORDER BY u.email
	`, tenantID)
	if err != nil {
		return nil, fmt.Errorf("list members: %w", err)
	}
	defer rows.Close()

	out := make([]Member, 0)
	for rows.Next() {
		var m Member
		if err := rows.Scan(&m.UserID, &m.Email, &m.DisplayName, &m.Role); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

func (s *Store) UpsertMember(ctx context.Context, tenantID domain.ID, email domain.Email, role domain.Role) (Member, error) {
	user, err := s.UserByEmail(ctx, email)
	if err != nil {
		return Member{}, err
	}
	_, err = s.pool.Exec(ctx, `
		INSERT INTO tenant_memberships (tenant_id, user_id, role)
		VALUES ($1, $2, $3)
		ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = EXCLUDED.role
	`, tenantID, user.ID, role)
	if err != nil {
		return Member{}, fmt.Errorf("upsert member: %w", err)
	}
	return Member{UserID: user.ID, Email: user.Email, DisplayName: user.DisplayName, Role: role}, nil
}

func (s *Store) RemoveMember(ctx context.Context, tenantID, userID domain.ID) error {
	tag, err := s.pool.Exec(ctx, `
		DELETE FROM tenant_memberships
		 WHERE tenant_id = $1
		   AND user_id = $2
	`, tenantID, userID)
	if err != nil {
		return fmt.Errorf("remove member: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return domain.ErrNotFound
	}
	return nil
}

func (s *Store) CountOwners(ctx context.Context, tenantID domain.ID) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `
		SELECT count(*)
		  FROM tenant_memberships
		 WHERE tenant_id = $1
		   AND role = 'owner'
	`, tenantID).Scan(&n)
	return n, err
}
