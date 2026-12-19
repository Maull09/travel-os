package commerce

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"
)

const refundableHotel = "Daily breakfast is included for registered guests. Cancel for a full refund or change dates up to 48 hours before local check-in. Changes depend on availability and any rate difference."

// Only explicitly supported seeded policies have an automatic refund.
func cancellationDeadline(ctx context.Context, tx *sql.Tx, lines []quoteLine) (time.Time, error) {
	var cutoff time.Time
	for _, line := range lines {
		var deadline time.Time
		if line.Kind == "airline" && line.Departure != nil {
			terms, _, _ := strings.Cut(line.Terms, "\n")
			switch terms {
			case "Cancel for a full refund up to 24 hours before departure. Changes are permitted up to that cutoff, subject to availability and any fare difference.",
				"Cancel for a full refund or change flights up to 24 hours before departure. Changes depend on availability and any fare difference.":
				deadline = line.Departure.Add(-24 * time.Hour)
			case "Cancel for a full refund or change flights up to 6 hours before departure. Changes depend on availability and any fare difference.":
				deadline = line.Departure.Add(-6 * time.Hour)
			}
		}
		if line.Kind == "hotel" && len(line.Nights) > 0 {
			for _, night := range line.Nights {
				if night.Terms != refundableHotel {
					return time.Time{}, nil
				}
			}
			err := tx.QueryRowContext(ctx, `SELECT ($2::date+check_in_time) AT TIME ZONE timezone
				FROM public.properties WHERE id=$1 AND check_in_time IS NOT NULL`, line.Selection.Offer, line.Start).Scan(&deadline)
			if errors.Is(err, sql.ErrNoRows) {
				return time.Time{}, nil
			}
			if err != nil {
				return time.Time{}, err
			}
			deadline = deadline.Add(-48 * time.Hour)
		}
		if line.Activity != nil && line.Activity.RefundCutoffMinutes != nil {
			deadline = line.Activity.StartsAt.Add(-time.Duration(*line.Activity.RefundCutoffMinutes) * time.Minute)
		}
		if deadline.IsZero() {
			return time.Time{}, nil
		}
		if cutoff.IsZero() || deadline.Before(cutoff) {
			cutoff = deadline
		}
	}
	return cutoff, nil
}

type cancellation struct {
	ID      string             `json:"id"`
	Refund  int64              `json:"refundIDR"`
	Expires time.Time          `json:"expiresAt"`
	Cutoff  time.Time          `json:"policyCutoffAt"`
	Lines   []cancellationLine `json:"lines"`
}

type cancellationLine struct {
	ItemID string `json:"itemId"`
	Name   string `json:"name"`
	Terms  string `json:"terms"`
	Fee    int64  `json:"feeIDR"`
	Refund int64  `json:"refundIDR"`
}

func refundBreakdown(lines []quoteLine) (int64, []cancellationLine) {
	var total int64
	items := make([]cancellationLine, 0, len(lines))
	for _, line := range lines {
		var fee int64
		if line.Activity != nil {
			fee = (line.Total*int64(line.Activity.CancellationFeePercent) + 99) / 100
		}
		refund := line.Total - fee
		total += refund
		items = append(items, cancellationLine{ItemID: line.ItemID, Name: line.Name, Terms: line.Terms, Fee: fee, Refund: refund})
	}
	return total, items
}

func lockedBooking(r *http.Request, tx *sql.Tx, owner string) (bookingDetail, error) {
	ctx := r.Context()
	id := canonicalID(r.PathValue("id"))
	var locked string
	if err := tx.QueryRowContext(ctx, `SELECT id FROM public.bookings WHERE id=$1 AND owner_id=$2 FOR UPDATE`, id, owner).Scan(&locked); err != nil {
		return bookingDetail{}, err
	}
	return readBookingDetail(ctx, tx, owner, id)
}

func (s *Service) cancellationQuote(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct{}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	b, err := lockedBooking(r, tx, owner)
	if err != nil {
		return 0, nil, err
	}
	if !b.Eligible {
		return 0, nil, conflict("cancellation_ineligible")
	}
	ctx := r.Context()
	cutoff, err := cancellationDeadline(ctx, tx, b.Lines)
	if err != nil {
		return 0, nil, err
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return 0, nil, err
	}
	if !now.Before(cutoff) {
		return 0, nil, conflict("cancellation_ineligible")
	}
	expires := now.Add(5 * time.Minute)
	if cutoff.Before(expires) {
		expires = cutoff
	}
	refund, lines := refundBreakdown(b.Lines)
	q := cancellation{Refund: refund, Expires: expires, Cutoff: cutoff, Lines: lines}
	err = tx.QueryRowContext(ctx, `INSERT INTO public.booking_cancellations(booking_id,refund_idr,expires_at)
		VALUES($1,$2,$3) ON CONFLICT(booking_id) DO UPDATE SET id=gen_random_uuid(),refund_idr=excluded.refund_idr,
		expires_at=excluded.expires_at, delegated_id=NULL, delegated_key=NULL
		WHERE booking_cancellations.approved_at IS NULL RETURNING id`, b.ID, q.Refund, q.Expires).Scan(&q.ID)
	return 201, q, err
}

func (s *Service) cancelBooking(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		ID      string `json:"quoteId"`
		Consent bool   `json:"consent"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	input.ID = canonicalID(input.ID)
	if !input.Consent || input.ID == "" {
		return 0, nil, invalid("consent_required")
	}
	b, err := lockedBooking(r, tx, owner)
	if err != nil {
		return 0, nil, err
	}
	return applyCancellation(r.Context(), tx, owner, b, input.ID)
}

func applyCancellation(ctx context.Context, tx *sql.Tx, owner string, b bookingDetail, quoteID string) (int, any, error) {
	var amount int64
	var approved bool
	var expires time.Time
	err := tx.QueryRowContext(ctx, `SELECT refund_idr,approved_at IS NOT NULL,expires_at FROM public.booking_cancellations WHERE booking_id=$1 AND id=$2`, b.ID, quoteID).
		Scan(&amount, &approved, &expires)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil, conflict("cancellation_quote_changed")
	}
	if err != nil {
		return 0, nil, err
	}
	if approved {
		return 200, b, nil
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return 0, nil, err
	}
	refund, _ := refundBreakdown(b.Lines)
	if !b.Eligible || !now.Before(expires) || amount != refund {
		return 0, nil, conflict("cancellation_quote_changed")
	}
	var captured int64
	if err := tx.QueryRowContext(ctx, `SELECT amount_idr FROM public.payment_attempts
		WHERE booking_id=$1 AND operation='capture' AND state='succeeded'`, b.ID).Scan(&captured); err != nil {
		return 0, nil, err
	}
	if amount > captured {
		return 0, nil, conflict("cancellation_quote_changed")
	}
	if _, err = tx.ExecContext(ctx, `UPDATE public.booking_cancellations SET approved_at=clock_timestamp() WHERE id=$1`, quoteID); err != nil {
		return 0, nil, err
	}
	if err = setBooking(ctx, tx, b.ID, "cancel_pending", "sold"); err != nil {
		return 0, nil, err
	}
	if err = queuePayment(ctx, tx, b.ID, "refund", amount); err != nil {
		return 0, nil, err
	}
	b, err = readBookingDetail(ctx, tx, owner, b.ID)
	return 202, b, err
}

func finishCancellation(ctx context.Context, tx *sql.Tx, b reservation) error {
	var resources []resource
	if err := json.Unmarshal(b.Resources, &resources); err != nil {
		return err
	}
	for _, item := range resources {
		table, where, version := inventory(item)
		result, err := tx.ExecContext(ctx, "UPDATE "+table+" SET sold=sold-$3"+version+" WHERE "+where+" AND sold >= $3", item.ID, item.Variant, item.Quantity)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count != 1 {
			return errors.New("sold inventory missing")
		}
	}
	return setBooking(ctx, tx, b.ID, "cancelled", "released")
}
