package commerce

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"
)

type resource struct {
	Kind     string `json:"kind"`
	ID       string `json:"id"`
	Variant  string `json:"variant"`
	Quantity int    `json:"quantity"`
}

func inventoryFor(lines []quoteLine) ([]resource, error) {
	type key struct{ kind, id, variant string }
	quantities := map[key]int{}
	for _, line := range lines {
		if line.Kind == "airline" {
			quantities[key{"airline", canonicalID(line.Selection.Offer), line.Selection.Cabin}] += line.Quantity
			continue
		}
		if line.Kind == "activity" {
			quantities[key{"activity", line.Activity.Slot, ""}] += line.Quantity
			continue
		}
		dates := line.Selection
		begin, err := time.Parse(localDate, dates.CheckIn)
		if err != nil {
			return nil, err
		}
		end, err := time.Parse(localDate, dates.CheckOut)
		if err != nil {
			return nil, err
		}
		for day := begin; day.Before(end); day = day.AddDate(0, 0, 1) {
			quantities[key{"hotel", canonicalID(dates.Room), day.Format(localDate)}] += line.Quantity
		}
	}
	result := make([]resource, 0, len(quantities))
	for item, quantity := range quantities {
		result = append(result, resource{item.kind, item.id, item.variant, quantity})
	}
	slices.SortFunc(result, func(a, b resource) int {
		if a.Kind != b.Kind {
			if a.Kind == "activity" {
				return 1
			}
			if b.Kind == "activity" {
				return -1
			}
			return strings.Compare(a.Kind, b.Kind)
		}
		if a.ID != b.ID {
			return strings.Compare(a.ID, b.ID)
		}
		return strings.Compare(a.Variant, b.Variant)
	})
	return result, nil
}

func inventory(item resource) (table, predicate, version string) {
	switch item.Kind {
	case "airline":
		return "public.flight_inventory", "flight_instance_id=$1 AND cabin=$2", ",version=version+1"
	case "activity":
		return "public.activity_slots", "id=$1 AND $2::text=''", ""
	default:
		return "public.room_night_inventory", "room_type_id=$1 AND stay_date=$2::date", ",version=version+1"
	}
}

func acquire(ctx context.Context, tx *sql.Tx, resources []resource) error {
	// Update in a stable order so competing checkouts lock the same rows in
	// the same order. The caller rolls back every prior update on shortage.
	for _, item := range resources {
		table, where, version := inventory(item)
		if item.Kind == "activity" {
			where += " AND CASE WHEN format='scheduled' THEN meeting_at ELSE ends_at END > clock_timestamp()"
		}
		result, err := tx.ExecContext(ctx, "UPDATE "+table+" SET held=held+$3"+version+" WHERE "+where+
			" AND capacity-held-sold >= $3", item.ID, item.Variant, item.Quantity)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count != 1 {
			return conflict("offer_unavailable")
		}
	}
	return nil
}

func disposeHold(ctx context.Context, tx *sql.Tx, b reservation, convert bool) error {
	if b.HoldState != "active" {
		return errors.New("hold already disposed")
	}
	var resources []resource
	if err := json.Unmarshal(b.Resources, &resources); err != nil {
		return err
	}
	change := "held=held-$3"
	if convert {
		change += ",sold=sold+$3"
	}
	for _, item := range resources {
		table, where, version := inventory(item)
		result, err := tx.ExecContext(ctx, "UPDATE "+table+" SET "+change+version+" WHERE "+where+
			" AND held >= $3", item.ID, item.Variant, item.Quantity)
		if err != nil {
			return err
		}
		count, err := result.RowsAffected()
		if err != nil {
			return err
		}
		if count != 1 {
			return errors.New("held inventory missing")
		}
	}
	return nil
}

type bookingInput struct {
	QuoteID    string `json:"quote_id"`
	ApprovalID string `json:"approval_id"`
	Scenario   string `json:"payment_scenario,omitempty"`
}

type booking struct {
	ID        string    `json:"id"`
	QuoteID   string    `json:"quoteId"`
	State     string    `json:"status"`
	HoldState string    `json:"holdStatus"`
	Expires   time.Time `json:"holdExpiresAt"`
	Total     int64     `json:"totalIDR"`
	Payment   string    `json:"paymentStatus"`
	StatusURL string    `json:"statusUrl"`
}

const bookingView = `SELECT b.id,b.quote_id,b.state,b.hold_state,b.hold_expires_at,b.total_idr,
	COALESCE((SELECT a.operation || ':' || a.state FROM public.payment_attempts a
		WHERE a.booking_id=b.id AND a.state<>'cancelled'
		ORDER BY CASE a.operation WHEN 'refund' THEN 4 WHEN 'void' THEN 3 WHEN 'capture' THEN 2 ELSE 1 END DESC LIMIT 1),'')
	FROM public.bookings b WHERE b.id=$1 AND b.owner_id=$2`

func loadBooking(ctx context.Context, tx *sql.Tx, owner, id string) (booking, error) {
	var b booking
	err := tx.QueryRowContext(ctx, bookingView, id, owner).
		Scan(&b.ID, &b.QuoteID, &b.State, &b.HoldState, &b.Expires, &b.Total, &b.Payment)
	b.StatusURL = "/api/v1/bookings/" + b.ID
	b.Expires = b.Expires.UTC()
	return b, err
}

func validKey(value string) bool {
	if len(value) < 8 || len(value) > 128 {
		return false
	}
	for _, r := range value {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || strings.ContainsRune("-_.:", r)) {
			return false
		}
	}
	return true
}

func (s *Service) checkout(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	key := r.Header.Get("Idempotency-Key")
	var input bookingInput
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	input.QuoteID, input.ApprovalID = canonicalID(input.QuoteID), canonicalID(input.ApprovalID)
	if input.Scenario == "" {
		input.Scenario = "success"
	}
	if !validKey(key) || input.QuoteID == "" || input.ApprovalID == "" ||
		!slices.Contains([]string{"success", "decline", "timeout_before_effect", "timeout_after_effect", "late_capture"}, input.Scenario) {
		return 0, nil, invalid("invalid_booking")
	}
	requestHash := digest([]byte(input.QuoteID + "/" + input.ApprovalID + "/" + input.Scenario))
	ctx := r.Context()
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,17041))`, owner+"/"+key); err != nil {
		return 0, nil, err
	}
	var priorID, priorHash string
	err := tx.QueryRowContext(ctx, `SELECT id,request_digest FROM public.bookings WHERE owner_id=$1 AND idempotency_key=$2`,
		owner, key).Scan(&priorID, &priorHash)
	if err == nil {
		if priorHash != requestHash {
			return 0, nil, conflict("idempotency_conflict")
		}
		prior, err := loadBooking(ctx, tx, owner, priorID)
		return 200, prior, err
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, nil, err
	}

	q, err := loadQuote(ctx, tx, owner, input.QuoteID)
	if err != nil {
		return 0, nil, err
	}
	if _, _, err := ownedTrip(ctx, tx, owner, q.TripID, true); err != nil {
		return 0, nil, err
	}
	var approved bool
	err = tx.QueryRowContext(ctx, `SELECT consumed_at IS NULL AND expires_at>clock_timestamp()
		FROM public.checkout_approvals WHERE id=$1 AND quote_id=$2 AND owner_id=$3 AND action='book' AND digest=$4 FOR UPDATE`,
		input.ApprovalID, q.ID, owner, q.Digest).Scan(&approved)
	if errors.Is(err, sql.ErrNoRows) || err == nil && !approved {
		return 0, nil, conflict("invalid_approval")
	}
	if err != nil {
		return 0, nil, err
	}
	var existing bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM public.bookings WHERE trip_id=$1 AND hold_state IN ('active','sold'))`,
		q.TripID).Scan(&existing); err != nil {
		return 0, nil, err
	}
	if existing {
		return 0, nil, conflict("trip_already_booked")
	}
	if err := revalidateQuote(ctx, tx, owner, q, true); err != nil {
		return 0, nil, err
	}
	resources, err := inventoryFor(q.Lines)
	if err != nil {
		return 0, nil, err
	}
	if err := acquire(ctx, tx, resources); err != nil {
		return 0, nil, err
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return 0, nil, err
	}
	if !now.Before(q.Expires) {
		return 0, nil, conflict("quote_expired")
	}
	raw, err := json.Marshal(resources)
	if err != nil {
		return 0, nil, err
	}
	var id string
	err = tx.QueryRowContext(ctx, `INSERT INTO public.bookings
		(quote_id,approval_id,owner_id,trip_id,idempotency_key,request_digest,scenario,state,hold_state,hold_expires_at,resources,total_idr)
		VALUES($1,$2,$3,$4,$5,$6,$7,'held','active',$8,$9,$10) RETURNING id`,
		q.ID, input.ApprovalID, owner, q.TripID, key, requestHash, input.Scenario, now.Add(s.HoldTTL), raw, q.Total).Scan(&id)
	if err != nil {
		return 0, nil, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE public.checkout_approvals SET consumed_at=clock_timestamp() WHERE id=$1`, input.ApprovalID); err != nil {
		return 0, nil, err
	}
	if err := queuePayment(ctx, tx, id, "authorize", q.Total); err != nil {
		return 0, nil, err
	}
	result, err := loadBooking(ctx, tx, owner, id)
	return 202, result, err
}

func (s *Service) getBooking(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	result, err := readBookingDetail(r.Context(), tx, owner, canonicalID(r.PathValue("id")))
	return 200, result, err
}
