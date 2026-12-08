package identity

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/base64"
	"errors"
	"time"
)

const sessionLifetime = 12 * time.Hour

type Partner struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind"`
}

type Profile struct {
	ID          string    `json:"id"`
	Email       string    `json:"email"`
	DisplayName string    `json:"displayName"`
	Customer    bool      `json:"customer"`
	Admin       bool      `json:"admin"`
	Partners    []Partner `json:"partners"`
}

func passwordHash(password string, salt []byte) ([]byte, error) {
	return pbkdf2.Key(sha256.New, password, salt, 600_000, 32)
}

func (s *service) createUser(ctx context.Context, email, name, password string) error {
	salt := make([]byte, 16)
	rand.Read(salt)
	hash, err := passwordHash(password, salt)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO public.users (email, display_name, password_salt, password_hash)
		VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`, email, name, salt, hash)
	return err
}

func (s *service) authenticate(ctx context.Context, email, password string) (string, error) {
	var id string
	salt := make([]byte, 16)
	var expected []byte
	lookup := s.db.QueryRowContext(ctx, `
		SELECT id, password_salt, password_hash FROM public.users WHERE email = $1`, email).
		Scan(&id, &salt, &expected)
	if lookup != nil && !errors.Is(lookup, sql.ErrNoRows) {
		return "", lookup
	}
	// An unknown email still incurs the password work factor.
	actual, err := passwordHash(password, salt)
	if err != nil {
		return "", err
	}
	if lookup != nil || subtle.ConstantTimeCompare(actual, expected) != 1 {
		return "", sql.ErrNoRows
	}

	token := make([]byte, 32)
	rand.Read(token)
	digest := sha256.Sum256(token)
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO public.sessions (token_hash, user_id, expires_at)
		VALUES ($1, $2, now() + $3::bigint * interval '1 second')`,
		digest[:], id, int(sessionLifetime.Seconds()))
	if err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(token), nil
}

func (s *service) profile(ctx context.Context, digest []byte) (Profile, error) {
	profile := Profile{Partners: []Partner{}}
	rows, err := s.db.QueryContext(ctx, `
		SELECT u.id, u.email, u.display_name, u.is_customer, u.is_admin,
		       p.id, p.name, p.kind
		FROM public.sessions AS s
		JOIN public.users AS u ON u.id = s.user_id
		LEFT JOIN public.memberships AS m ON m.user_id = u.id
		LEFT JOIN public.partners AS p ON p.id = m.partner_id
		WHERE s.token_hash = $1 AND s.expires_at > now()
		ORDER BY p.name, p.id`, digest)
	if err != nil {
		return Profile{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, name, kind sql.NullString
		if err := rows.Scan(&profile.ID, &profile.Email, &profile.DisplayName,
			&profile.Customer, &profile.Admin, &id, &name, &kind); err != nil {
			return Profile{}, err
		}
		if id.Valid {
			profile.Partners = append(profile.Partners, Partner{id.String, name.String, kind.String})
		}
	}
	if err := rows.Err(); err != nil {
		return Profile{}, err
	}
	if profile.ID == "" {
		return Profile{}, sql.ErrNoRows
	}
	return profile, nil
}

func (s *service) updateName(ctx context.Context, digest []byte, name string) error {
	return s.db.QueryRowContext(ctx, `
		UPDATE public.users AS u SET display_name = $2
		FROM public.sessions AS s
		WHERE u.id = s.user_id AND s.token_hash = $1 AND s.expires_at > now()
		RETURNING u.id`, digest, name).Scan(new(string))
}
