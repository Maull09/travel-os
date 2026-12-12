package commerce

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"strconv"
	"time"
)

func validSignature(secret, stamp, signature string, raw []byte, now time.Time) bool {
	seconds, err := strconv.ParseInt(stamp, 10, 64)
	if err != nil || seconds < now.Unix()-300 || seconds > now.Unix()+300 {
		return false
	}
	provided, err := hex.DecodeString(signature)
	if err != nil || len(provided) != sha256.Size {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(stamp + "."))
	mac.Write(raw)
	return hmac.Equal(provided, mac.Sum(nil))
}

func (s *Service) webhook(w http.ResponseWriter, r *http.Request) {
	if s.WebhookSecret == "" {
		fail(w, problem{503, "webhook_unavailable"})
		return
	}
	raw, err := body(r, 2048)
	if err != nil {
		fail(w, err)
		return
	}
	if !validSignature(s.WebhookSecret, r.Header.Get("X-Payment-Timestamp"),
		r.Header.Get("X-Payment-Signature"), raw, time.Now()) {
		fail(w, problem{401, "invalid_signature"})
		return
	}
	var input struct {
		EventID   string `json:"event_id"`
		AttemptID string `json:"attempt_id"`
	}
	if err := decode(bytes.NewReader(raw), &input); err != nil {
		fail(w, err)
		return
	}
	event, attempt := canonicalID(input.EventID), canonicalID(input.AttemptID)
	if event == "" || attempt == "" {
		fail(w, invalid("invalid_payment_event"))
		return
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		fail(w, err)
		return
	}
	defer tx.Rollback()
	job, err := loadJob(ctx, tx, attempt)
	if err != nil {
		fail(w, err)
		return
	}
	var stored string
	err = tx.QueryRowContext(ctx, `INSERT INTO public.payment_webhook_events(id,attempt_id)
		VALUES($1,$2) ON CONFLICT(id) DO NOTHING RETURNING attempt_id`, event, attempt).Scan(&stored)
	if errors.Is(err, sql.ErrNoRows) {
		err = tx.QueryRowContext(ctx, `SELECT attempt_id FROM public.payment_webhook_events WHERE id=$1`, event).Scan(&stored)
		if err == nil && stored != attempt {
			err = conflict("event_conflict")
		}
	}
	if err == nil {
		err = reconcile(ctx, tx, job, true)
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		fail(w, err)
		return
	}
	write(w, 204, nil)
}
