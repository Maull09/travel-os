package catalog

import (
	"encoding/json"
	"net/http"

	"github.com/jackc/pgx/v5/pgtype"
)

func (s service) overview(w http.ResponseWriter, r *http.Request) {
	var id pgtype.UUID
	if id.Scan(r.PathValue("id")) != nil || !id.Valid {
		fail(w, 404, "not_found")
		return
	}
	var item struct {
		Kind          string          `json:"kind"`
		Name          string          `json:"name"`
		Location      string          `json:"location"`
		Variants      []string        `json:"variants"`
		Address       string          `json:"address,omitempty"`
		City          string          `json:"city,omitempty"`
		Timezone      string          `json:"timezone,omitempty"`
		Amenities     json.RawMessage `json:"amenities"`
		Rooms         json.RawMessage `json:"rooms"`
		Description   string          `json:"description,omitempty"`
		CheckInTime   string          `json:"checkInTime,omitempty"`
		CheckOutTime  string          `json:"checkOutTime,omitempty"`
		HouseRules    json.RawMessage `json:"houseRules"`
		ReviewSamples json.RawMessage `json:"reviewSamples"`
	}
	var variants []byte
	err := s.db.QueryRowContext(r.Context(), `
		SELECT o.kind, COALESCE(p.name, operator.name || ' ' || f.flight_number),
		       COALESCE(p.destination, f.origin || ' to ' || f.destination),
		       to_json(ARRAY(SELECT cabin FROM public.flight_inventory WHERE flight_instance_id=o.id
		             ORDER BY (cabin = 'economy') DESC,cabin)),
		       COALESCE(p.address,''), COALESCE(a.city,''), COALESCE(p.timezone,''), COALESCE(to_json(p.amenities),'[]'),
		       COALESCE((SELECT json_agg(json_strip_nulls(json_build_object(
		           'id', t.id, 'name', t.name, 'occupancy', t.occupancy, 'description', t.description,
		           'bedSetup', t.bed_setup, 'sizeM2', t.size_m2, 'view', t.room_view,
		           'features', t.features, 'demoGallery', t.demo_gallery,
		           'standardRate', CASE WHEN r.room_type_id IS NOT NULL THEN
		               json_build_object('terms', r.terms, 'inclusions', `+hotelRateInclusions+`) END,
		           'rateOptions', `+rateOptionsJSON(`choice.room_type_id=t.id`, false)+`
		       )) ORDER BY t.occupancy, t.name, t.id)
		       FROM public.room_types t LEFT JOIN public.rate_plans r ON r.room_type_id=t.id WHERE t.property_id=p.id), '[]'),
		       COALESCE(p.description,''), COALESCE(left(p.check_in_time::text,5),''),
		       COALESCE(left(p.check_out_time::text,5),''), COALESCE(to_json(p.house_rules),'[]'),
		       COALESCE((SELECT json_agg(json_build_object('id', r.id, 'score', r.score, 'title', r.title,
		           'body', r.body, 'travelerType', r.traveler_type) ORDER BY r.id)
		       FROM public.catalog_review_samples r
		       WHERE r.property_id=p.id OR (o.kind='airline' AND r.airline_id=o.partner_id)), '[]')
		FROM public.catalog_offers o JOIN public.partners operator ON operator.id=o.partner_id
		LEFT JOIN public.properties p ON p.id=o.id LEFT JOIN public.flight_instances f ON f.id=o.id
		LEFT JOIN public.airports a ON a.code=p.destination
		WHERE o.id=$1 AND o.kind IN ('airline','hotel') AND o.state='published'`, id).Scan(&item.Kind, &item.Name, &item.Location, &variants,
		&item.Address, &item.City, &item.Timezone, &item.Amenities, &item.Rooms,
		&item.Description, &item.CheckInTime, &item.CheckOutTime, &item.HouseRules, &item.ReviewSamples)
	if err == nil {
		err = json.Unmarshal(variants, &item.Variants)
	}
	if ok(w, err) {
		send(w, 200, item)
	}
}
