package identity

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/jackc/pgx/v5/pgtype"
)

// PartnerKind locks the authorized membership for the lifetime of a catalog transaction.
func PartnerKind(tx *sql.Tx, r *http.Request, partner string) (string, int, error) {
	digest := sessionDigest(r)
	if digest == nil {
		return "", http.StatusUnauthorized, nil
	}
	var userID string
	err := tx.QueryRowContext(r.Context(), `
		SELECT user_id FROM public.sessions WHERE token_hash = $1 AND expires_at > now()
		FOR SHARE`, digest).Scan(&userID)
	if errors.Is(err, sql.ErrNoRows) {
		return "", http.StatusUnauthorized, nil
	}
	if err != nil {
		return "", 0, err
	}
	var id pgtype.UUID
	if id.Scan(partner) != nil || !id.Valid {
		return "", http.StatusNotFound, nil
	}
	var kind string
	err = tx.QueryRowContext(r.Context(), `
		SELECT p.kind FROM public.memberships m JOIN public.partners p ON p.id = m.partner_id
		WHERE m.user_id = $1 AND m.partner_id = $2 FOR SHARE OF m`, userID, id).Scan(&kind)
	if errors.Is(err, sql.ErrNoRows) {
		return "", http.StatusNotFound, nil
	}
	return kind, 0, err
}
