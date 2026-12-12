package identity

import (
	"database/sql"
	"errors"
	"net/http"
)

// CustomerID resolves the actor from the session and locks the permission for this transaction.
func CustomerID(tx *sql.Tx, r *http.Request) (string, int, error) {
	return roleID(tx, r, false)
}

func AdminID(tx *sql.Tx, r *http.Request) (string, int, error) {
	return roleID(tx, r, true)
}

func roleID(tx *sql.Tx, r *http.Request, admin bool) (string, int, error) {
	digest := sessionDigest(r)
	if digest == nil {
		return "", http.StatusUnauthorized, nil
	}
	var id string
	var customer bool
	err := tx.QueryRowContext(r.Context(), `
		SELECT u.id,CASE WHEN $2 THEN u.is_admin ELSE u.is_customer END FROM public.sessions s JOIN public.users u ON u.id=s.user_id
		WHERE s.token_hash=$1 AND s.expires_at>now() FOR SHARE OF s,u`, digest, admin).Scan(&id, &customer)
	if errors.Is(err, sql.ErrNoRows) {
		return "", http.StatusUnauthorized, nil
	}
	if err != nil {
		return "", 0, err
	}
	if !customer {
		return "", http.StatusForbidden, nil
	}
	return id, 0, nil
}
