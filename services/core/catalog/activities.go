package catalog

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"net/url"
	"slices"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

type activitySummary struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Destination      string `json:"destination"`
	City             string `json:"city"`
	Category         string `json:"category"`
	Format           string `json:"format"`
	Venue            string `json:"venue"`
	Timezone         string `json:"timezone"`
	ImageKey         string `json:"imageKey"`
	StartingAdultIDR *int64 `json:"startingAdultIDR,omitempty"`
}

func (item *activitySummary) columns() []any {
	return []any{&item.ID, &item.Name, &item.Destination, &item.City, &item.Category, &item.Format,
		&item.Venue, &item.Timezone, &item.ImageKey, &item.StartingAdultIDR}
}

const activityColumns = `a.id,a.name,a.destination,d.city,a.category,a.format,a.venue,a.timezone,a.image_key,prices.starting_price`
const activityDetailColumns = `,a.description,a.meeting_point,a.operating_hours`
const activityStartPrice = `
	FROM public.activities a JOIN public.catalog_offers o ON o.id=a.id
	JOIN public.airports d ON d.code=a.destination
	CROSS JOIN LATERAL (
		SELECT min(rate.adult_price_idr) AS starting_price
		FROM public.activity_slots s
		JOIN public.activity_slot_packages rate ON rate.slot_id=s.id
		JOIN public.activity_packages p ON p.id=rate.package_id AND p.active
		WHERE s.activity_id=a.id AND s.capacity>s.held+s.sold
		  AND CASE WHEN s.format='scheduled' THEN s.meeting_at ELSE s.ends_at END > now()
		  AND (($1::date IS NULL AND s.visit_date < (now() AT TIME ZONE a.timezone)::date + 30)
		        OR s.visit_date=$1::date)
	) prices WHERE o.state='published'`

func activityDate(query url.Values) (*time.Time, bool) {
	value := query.Get("date")
	if value == "" {
		return nil, true
	}
	date, err := time.Parse(time.DateOnly, value)
	return &date, err == nil && date.Year() >= 2000
}

func (s service) activities(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	date, validDate := activityDate(query)
	offset, validOffset := intParam(query, "cursor", 0, 0, maxCatalogOffset)
	limit, validLimit := intParam(query, "limit", pageSize, pageSize, 60)
	destination, category := query.Get("destination"), query.Get("category")
	if !validDate || !validOffset || !validLimit || destination != "" && !airportCode.MatchString(destination) ||
		!slices.Contains([]string{"", "nature", "culture", "sightseeing"}, category) {
		fail(w, 422, "invalid_search")
		return
	}
	sendPage(w, r.Context(), s.db, "SELECT "+activityColumns+activityStartPrice+`
		AND ($2='' OR a.destination=$2) AND ($3='' OR a.category=$3)
		AND ($1::date IS NULL OR prices.starting_price IS NOT NULL)`,
		"name,id", []any{date, destination, category}, offset, limit, func(row scanner) (activitySummary, error) {
			var item activitySummary
			err := row.Scan(item.columns()...)
			return item, err
		})
}

type activityDetail struct {
	activitySummary
	Description    string          `json:"description"`
	MeetingPoint   string          `json:"meetingPoint"`
	OperatingHours string          `json:"operatingHours"`
	Packages       json.RawMessage `json:"packages"`
}

const activityPackageDetails = `
	SELECT COALESCE(jsonb_agg(jsonb_build_object(
		'id',p.id,'name',p.name,'inclusions',p.inclusions,'eligibility',p.eligibility,
		'redemption',p.redemption,'cancellation',policy.terms,'policyVersion',policy.version,
		'slots',COALESCE(options.slots,'[]'::jsonb)
	) ORDER BY p.name,p.id),'[]'::jsonb)
	FROM public.activity_packages p
	JOIN LATERAL (
		SELECT version,terms FROM public.activity_policies
		WHERE package_id=p.id ORDER BY version DESC LIMIT 1
	) policy ON true
	CROSS JOIN LATERAL (
		SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
			'id',s.id,'visitDate',s.visit_date,'startsAt',s.starts_at,'endsAt',s.ends_at,'meetingAt',s.meeting_at,
			'adultIDR',rate.adult_price_idr,'childIDR',rate.child_price_idr,'policyVersion',rate.policy_version,
			'cancellation',slot_policy.terms,
			'partyTotalIDR',CASE WHEN $4=0 OR rate.child_price_idr IS NOT NULL
				THEN $3::bigint*rate.adult_price_idr+$4::bigint*COALESCE(rate.child_price_idr,0) END,
			'status',CASE WHEN $4>0 AND rate.child_price_idr IS NULL THEN 'ineligible'
				WHEN s.capacity-s.held-s.sold < $3+$4 THEN 'sold_out' ELSE 'available' END
		)) ORDER BY s.starts_at,s.id) AS slots
		FROM public.activity_slot_packages rate
		JOIN public.activity_slots s ON s.id=rate.slot_id
		JOIN public.activity_policies slot_policy ON slot_policy.package_id=p.id AND slot_policy.version=rate.policy_version
		WHERE rate.package_id=p.id AND s.visit_date=$2::date
		  AND CASE WHEN s.format='scheduled' THEN s.meeting_at ELSE s.ends_at END > now()
	) options
	WHERE p.activity_id=$1 AND p.active`

func (s service) activity(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	date, validDate := activityDate(query)
	adults, validAdults := intParam(query, "adults", 1, 1, 9)
	children, validChildren := intParam(query, "children", 0, 0, 8)
	if !validDate || !validAdults || !validChildren || adults+children > 9 {
		fail(w, 422, "invalid_search")
		return
	}
	var id pgtype.UUID
	if id.Scan(r.PathValue("id")) != nil || !id.Valid {
		fail(w, 404, "not_found")
		return
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if !ok(w, err) {
		return
	}
	defer tx.Rollback()
	var item activityDetail
	fields := append(item.columns(), &item.Description, &item.MeetingPoint, &item.OperatingHours)
	if !ok(w, tx.QueryRowContext(ctx, "SELECT "+activityColumns+activityDetailColumns+activityStartPrice+" AND a.id=$2", date, id).Scan(fields...)) {
		return
	}
	if !ok(w, tx.QueryRowContext(ctx, activityPackageDetails, id, date, adults, children).Scan(&item.Packages)) {
		return
	}
	if ok(w, tx.Commit()) {
		send(w, 200, item)
	}
}

type activitySlotCandidate struct {
	ID          string     `json:"id"`
	Package     string     `json:"package"`
	Slot        string     `json:"slot"`
	Name        string     `json:"name"`
	PackageName string     `json:"packageName"`
	Venue       string     `json:"venue"`
	Destination string     `json:"destination"`
	Timezone    string     `json:"timezone"`
	Date        string     `json:"visitDate"`
	StartsAt    time.Time  `json:"startsAt"`
	EndsAt      time.Time  `json:"endsAt"`
	MeetingAt   *time.Time `json:"meetingAt,omitempty"`
	Total       int64      `json:"totalIDR"`
}

func (s service) activitySlots(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	day, validDay := activityDate(q)
	adults, a := intParam(q, "adults", 1, 1, 9)
	children, c := intParam(q, "children", 0, 0, 8)
	category, destination := q.Get("category"), q.Get("destination")
	var slot, pkg pgtype.UUID
	if !validDay || day == nil || !a || !c || adults+children > 9 || !airportCode.MatchString(destination) ||
		!slices.Contains([]string{"", "nature", "culture", "sightseeing"}, category) ||
		(q.Get("slot") != "" && (slot.Scan(q.Get("slot")) != nil || !slot.Valid)) ||
		(q.Get("package") != "" && (pkg.Scan(q.Get("package")) != nil || !pkg.Valid)) || slot.Valid != pkg.Valid {
		fail(w, 422, "invalid_search")
		return
	}
	rows, err := s.db.QueryContext(r.Context(), `
		SELECT a.id,p.id,s.id,a.name,p.name,a.venue,a.destination,a.timezone,s.visit_date::text,s.starts_at,s.ends_at,
		       s.meeting_at,($4::bigint*rate.adult_price_idr+$5::bigint*COALESCE(rate.child_price_idr,0)) AS total
		FROM public.activities a JOIN public.catalog_offers o ON o.id=a.id
		JOIN public.activity_slots s ON s.activity_id=a.id
		JOIN public.activity_slot_packages rate ON rate.slot_id=s.id
		JOIN public.activity_packages p ON p.id=rate.package_id
		WHERE o.state='published' AND p.active AND a.destination=$1 AND s.visit_date=$2
		  AND ($3='' OR a.category=$3) AND ($5=0 OR rate.child_price_idr IS NOT NULL)
		  AND s.capacity-s.held-s.sold >= $4+$5
		  AND CASE WHEN s.format='scheduled' THEN s.meeting_at ELSE s.ends_at END > now()
		  AND ($6::uuid IS NULL OR (s.id=$6 AND p.id=$7))
		ORDER BY total,s.starts_at,s.id,p.id LIMIT 13`, destination, day, category, adults, children, slot, pkg)
	if !ok(w, err) {
		return
	}
	defer rows.Close()
	items := []activitySlotCandidate{}
	for rows.Next() {
		var item activitySlotCandidate
		if !ok(w, rows.Scan(&item.ID, &item.Package, &item.Slot, &item.Name, &item.PackageName, &item.Venue, &item.Destination,
			&item.Timezone, &item.Date, &item.StartsAt, &item.EndsAt, &item.MeetingAt, &item.Total)) {
			return
		}
		items = append(items, item)
	}
	if ok(w, rows.Err()) {
		send(w, 200, map[string]any{"items": items[:min(len(items), 12)], "truncated": len(items) > 12})
	}
}
