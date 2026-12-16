package commerce

import (
	"context"
	"database/sql"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type bookingEvent struct {
	State string    `json:"status"`
	At    time.Time `json:"at"`
}

type bookingDetail struct {
	booking
	TripID   string         `json:"tripId"`
	Lines    []quoteLine    `json:"lines"`
	Events   []bookingEvent `json:"timeline"`
	Eligible bool           `json:"cancellationEligible"`
}

func readBookingDetail(ctx context.Context, tx *sql.Tx, owner, id string) (bookingDetail, error) {
	var result bookingDetail
	var err error
	result.booking, err = loadBooking(ctx, tx, owner, id)
	if err != nil {
		return result, err
	}
	q, err := loadQuote(ctx, tx, owner, result.QuoteID)
	if err != nil {
		return result, err
	}
	result.TripID, result.Lines = q.TripID, q.Lines
	rows, err := tx.QueryContext(ctx, `SELECT state,occurred_at FROM public.booking_history WHERE booking_id=$1 ORDER BY id`, id)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	result.Events = []bookingEvent{}
	for rows.Next() {
		var event bookingEvent
		if err := rows.Scan(&event.State, &event.At); err != nil {
			return result, err
		}
		result.Events = append(result.Events, event)
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	rows.Close()
	if result.State == "confirmed" && result.HoldState == "sold" && result.Payment == "capture:succeeded" {
		cutoff, err := cancellationDeadline(ctx, tx, result.Lines)
		if err != nil {
			return result, err
		}
		now, err := clock(ctx, tx)
		if err != nil {
			return result, err
		}
		refund, _ := refundBreakdown(result.Lines)
		result.Eligible = now.Before(cutoff) && refund > 0
	}
	return result, nil
}

func (s *Service) getBookingOperation(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	key := r.Header.Get("Idempotency-Key")
	if !validKey(key) {
		return 0, nil, invalid("invalid_booking")
	}
	var id string
	ctx := r.Context()
	if err := tx.QueryRowContext(ctx, `SELECT id FROM public.bookings WHERE owner_id=$1 AND idempotency_key=$2`, owner, key).Scan(&id); err != nil {
		return 0, nil, err
	}
	b, err := loadBooking(ctx, tx, owner, id)
	return 200, b, err
}

func (s *Service) listBookings(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	filter := r.URL.Query().Get("filter")
	switch filter {
	case "", "all", "upcoming", "past", "cancelled":
	default:
		return 0, nil, invalid("invalid_filter")
	}
	offset := 0
	if raw := r.URL.Query().Get("offset"); raw != "" {
		var err error
		offset, err = strconv.Atoi(raw)
		if err != nil || offset < 0 || offset > 10000 {
			return 0, nil, invalid("invalid_offset")
		}
	}
	rows, err := tx.QueryContext(r.Context(), `SELECT b.id,b.state,b.total_idr,q.snapshot->'lines'->0->>'name'
		FROM public.bookings b JOIN public.quotes q ON q.id=b.quote_id
		CROSS JOIN LATERAL (SELECT max(line->>'ends') AS last_day FROM jsonb_array_elements(q.snapshot->'lines') AS line) d
		WHERE b.owner_id=$1 AND (
			$2 IN ('','all') OR
			$2='upcoming' AND b.state='confirmed' AND d.last_day>=current_date::text OR
			$2='past' AND b.state='confirmed' AND d.last_day<current_date::text OR
			$2='cancelled' AND b.state IN ('cancelled','cancel_pending'))
		ORDER BY b.created_at DESC,b.id DESC LIMIT 21 OFFSET $3`, owner, filter, offset)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	type item struct {
		ID    string `json:"id"`
		State string `json:"status"`
		Total int64  `json:"totalIDR"`
		Name  string `json:"name"`
	}
	items := []item{}
	for rows.Next() {
		var entry item
		if err := rows.Scan(&entry.ID, &entry.State, &entry.Total, &entry.Name); err != nil {
			return 0, nil, err
		}
		items = append(items, entry)
	}
	var next *int
	if len(items) > 20 {
		value := offset + 20
		next = &value
		items = items[:20]
	}
	return 200, map[string]any{"items": items, "nextOffset": next}, rows.Err()
}

type voucherFile string

func (s *Service) voucher(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	id := canonicalID(r.PathValue("id"))
	var locked string
	if err := tx.QueryRowContext(r.Context(), `SELECT id FROM public.bookings WHERE id=$1 AND owner_id=$2 FOR SHARE`, id, owner).Scan(&locked); err != nil {
		return 0, nil, err
	}
	b, err := readBookingDetail(r.Context(), tx, owner, id)
	if err != nil {
		return 0, nil, err
	}
	if b.State != "confirmed" || b.HoldState != "sold" || b.Payment != "capture:succeeded" {
		return 0, nil, conflict("voucher_unavailable")
	}
	var file strings.Builder
	fmt.Fprintf(&file, "TravelOS simulated voucher\nBooking %s\n\n", b.ID)
	item := r.PathValue("item")
	matched := item == ""
	for _, line := range b.Lines {
		if item != "" && (line.Activity == nil || canonicalID(item) != line.ItemID) {
			continue
		}
		matched = true
		fmt.Fprintf(&file, "%s\n%s to %s · %d %s\n\n", line.Name, line.Start, line.End, line.Quantity, line.Unit)
		if activity := line.Activity; activity != nil {
			zone, err := time.LoadLocation(activity.Timezone)
			if err != nil {
				return 0, nil, err
			}
			fmt.Fprintf(&file, "Activity item %s\nVenue: %s\nMeeting point: %s\nValid: %s to %s (%s)\n",
				line.ItemID, activity.Venue, activity.MeetingPoint, activity.StartsAt.In(zone).Format(time.RFC3339),
				activity.EndsAt.In(zone).Format(time.RFC3339), activity.Timezone)
			if activity.MeetingAt != nil {
				fmt.Fprintf(&file, "Meet at %s\n", activity.MeetingAt.In(zone).Format(time.RFC3339))
			}
			fmt.Fprintf(&file, "%d adults, %d children\nRedemption: %s\n\n", activity.Adults, activity.Children, activity.Redemption)
		}
	}
	if !matched {
		return 0, nil, sql.ErrNoRows
	}
	return 200, voucherFile(file.String()), nil
}
