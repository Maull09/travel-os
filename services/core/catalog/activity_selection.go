package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

var ErrActivityEligibility = errors.New("activity party is ineligible")

type ActivityEstimate struct {
	Name                   string     `json:"name"`
	Package                string     `json:"package"`
	Slot                   string     `json:"slot"`
	PackageName            string     `json:"packageName"`
	Destination            string     `json:"destination"`
	Venue                  string     `json:"venue"`
	MeetingPoint           string     `json:"meetingPoint"`
	Timezone               string     `json:"timezone"`
	Format                 string     `json:"format"`
	Date                   string     `json:"visitDate"`
	StartsAt               time.Time  `json:"startsAt"`
	EndsAt                 time.Time  `json:"endsAt"`
	MeetingAt              *time.Time `json:"meetingAt,omitempty"`
	PlannedAt              *time.Time `json:"plannedAt,omitempty"`
	Adults                 int        `json:"adults"`
	Children               int        `json:"children"`
	AdultPrice             int64      `json:"adultIDR"`
	ChildPrice             *int64     `json:"childIDR,omitempty"`
	Redemption             string     `json:"redemption"`
	Terms                  string     `json:"cancellation"`
	PolicyVersion          int        `json:"policyVersion"`
	RefundCutoffMinutes    *int       `json:"refundCutoffMinutes"`
	CancellationFeePercent int        `json:"cancellationFeePercent"`
}

func estimateActivity(ctx context.Context, tx *sql.Tx, offer pgtype.UUID, selection Selection, travelers int) (Estimate, error) {
	var pkg, slot pgtype.UUID
	if pkg.Scan(selection.Package) != nil || !pkg.Valid || slot.Scan(selection.Slot) != nil || !slot.Valid ||
		selection.Cabin != "" || selection.Room != "" || selection.CheckIn != "" || selection.CheckOut != "" ||
		selection.Rooms != 0 || selection.RateOption != "" {
		return Estimate{}, ErrInvalidSelection
	}
	if selection.Adults < 1 || selection.Adults > travelers || selection.Children < 0 || selection.Children > travelers-selection.Adults {
		return Estimate{}, ErrActivityEligibility
	}
	var item ActivityEstimate
	var available int
	err := tx.QueryRowContext(ctx, `
		SELECT a.name,p.id,s.id,p.name,a.destination,a.venue,a.meeting_point,a.timezone,a.format,s.visit_date::text,
		       s.starts_at,s.ends_at,s.meeting_at,s.capacity-s.held-s.sold,r.adult_price_idr,r.child_price_idr,
		       p.redemption,policy.terms,policy.version,policy.refund_cutoff_minutes,policy.cancellation_fee_percent
		FROM public.catalog_offers o
		JOIN public.activities a ON a.id=o.id
		JOIN public.activity_slot_packages r ON r.activity_id=a.id
		JOIN public.activity_slots s ON s.id=r.slot_id
		JOIN public.activity_packages p ON p.id=r.package_id
		JOIN public.activity_policies policy ON policy.package_id=p.id AND policy.version=r.policy_version
		WHERE o.state='published' AND a.id=$1 AND p.id=$2 AND s.id=$3 AND p.active
		  AND CASE WHEN s.format='scheduled' THEN s.meeting_at ELSE s.ends_at END > now()`,
		offer, pkg, slot).Scan(&item.Name, &item.Package, &item.Slot, &item.PackageName, &item.Destination, &item.Venue,
		&item.MeetingPoint, &item.Timezone, &item.Format, &item.Date, &item.StartsAt, &item.EndsAt,
		&item.MeetingAt, &available, &item.AdultPrice, &item.ChildPrice, &item.Redemption, &item.Terms, &item.PolicyVersion,
		&item.RefundCutoffMinutes, &item.CancellationFeePercent)
	if err != nil {
		return Estimate{}, err
	}
	if selection.Children != 0 && item.ChildPrice == nil {
		return Estimate{}, ErrActivityEligibility
	}
	if available < selection.Adults+selection.Children {
		return Estimate{}, sql.ErrNoRows
	}
	if selection.PlannedAt != "" {
		planned, err := time.Parse(time.RFC3339, selection.PlannedAt)
		if err != nil || item.Format != "fixed_date" || planned.Before(item.StartsAt) || !planned.Before(item.EndsAt) {
			return Estimate{}, ErrInvalidSelection
		}
		instant := planned.UTC()
		item.PlannedAt = &instant
	}
	item.StartsAt, item.EndsAt = item.StartsAt.UTC(), item.EndsAt.UTC()
	if item.MeetingAt != nil {
		instant := item.MeetingAt.UTC()
		item.MeetingAt = &instant
	}
	item.Adults, item.Children = selection.Adults, selection.Children
	total := int64(item.Adults) * item.AdultPrice
	if item.ChildPrice != nil {
		total += int64(item.Children) * *item.ChildPrice
	}
	raw, err := json.Marshal(item)
	return Estimate{Kind: "activity", Variant: item.Slot, Starts: item.Date, Ends: item.Date, Amount: total, Details: raw}, err
}
