package commerce

import (
	"database/sql"
	"errors"
	"net/http"
)

func (s *Service) approveCancellation(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		QuoteID string `json:"quoteId"`
		Consent bool   `json:"consent"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	key := r.Header.Get("Idempotency-Key")
	id := canonicalID(input.QuoteID)
	if !input.Consent || id == "" || !validKey(key) {
		return 0, nil, invalid("consent_required")
	}
	b, err := lockedBooking(r, tx, owner)
	if err != nil {
		return 0, nil, err
	}
	if !b.Eligible {
		return 0, nil, conflict("cancellation_ineligible")
	}
	refund, _ := refundBreakdown(b.Lines)
	var approved approval
	err = tx.QueryRowContext(r.Context(), `UPDATE public.booking_cancellations
		SET delegated_id=COALESCE(delegated_id,gen_random_uuid()),delegated_key=$3
		WHERE booking_id=$1 AND id=$2 AND approved_at IS NULL
		AND expires_at>clock_timestamp() AND refund_idr=$4
		AND (delegated_key IS NULL OR delegated_key=$3)
		RETURNING delegated_id,expires_at`, b.ID, id, key, refund).Scan(&approved.ID, &approved.Expires)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil, conflict("cancellation_quote_changed")
	}
	return 201, approved, err
}

func (s *Service) executeApprovedCancellation(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		ApprovalID string `json:"approvalId"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	key, id := r.Header.Get("Idempotency-Key"), canonicalID(input.ApprovalID)
	if id == "" || !validKey(key) {
		return 0, nil, invalid("invalid_approval")
	}
	b, err := lockedBooking(r, tx, owner)
	if err != nil {
		return 0, nil, err
	}
	var quoteID string
	err = tx.QueryRowContext(r.Context(), `SELECT id FROM public.booking_cancellations
		WHERE booking_id=$1 AND delegated_id=$2 AND delegated_key=$3`, b.ID, id, key).Scan(&quoteID)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil, conflict("invalid_approval")
	}
	if err != nil {
		return 0, nil, err
	}
	return applyCancellation(r.Context(), tx, owner, b, quoteID)
}
