package catalog

import (
	"database/sql"
	"errors"
	"net/http"
	"time"
)

func (s service) availability(tx *sql.Tx, w http.ResponseWriter, r *http.Request, partner, kind string) {
	if r.Method == "GET" {
		day := r.URL.Query().Get("date")
		if _, err := time.Parse(dateFormat, day); err != nil {
			fail(w, 422, "invalid_date")
			return
		}
		rows, err := inventory(tx, r, partner, kind, day)
		if ok(w, err) {
			send(w, 200, rows)
		}
		return
	}

	var input struct {
		Offer    string `json:"offer"`
		Variant  string `json:"variant"`
		Date     string `json:"date"`
		Capacity int    `json:"capacity"`
		Version  int64  `json:"version"`
	}
	if !read(w, r, &input) {
		return
	}
	if _, err := time.Parse(dateFormat, input.Date); err != nil || input.Capacity < 1 || input.Capacity > 10000 || input.Version < 1 {
		fail(w, 422, "invalid_inventory")
		return
	}
	ctx := r.Context()
	// Match catalog mutations' lock order so published state cannot change during the inventory write.
	err := tx.QueryRowContext(ctx, `
		SELECT id FROM public.catalog_offers WHERE id::text=$1 AND partner_id=$2 AND state<>'archived'
		FOR SHARE`, input.Offer, partner).Scan(new(string))
	if !ok(w, err) {
		return
	}
	var version int64
	var held, sold int
	if kind == "airline" {
		err := tx.QueryRowContext(ctx, `
			SELECT i.version,i.held,i.sold FROM public.flight_inventory i JOIN public.flight_instances f ON f.id=i.flight_instance_id
			JOIN public.airports a ON a.code=f.origin JOIN public.catalog_offers o ON o.id=f.id
			WHERE o.partner_id=$1 AND o.state<>'archived' AND o.id::text=$2 AND i.cabin=$3
			  AND (f.departure_at AT TIME ZONE a.timezone)::date=$4::date AND f.departure_at>now()
			FOR UPDATE OF i`, partner, input.Offer, input.Variant, input.Date).Scan(&version, &held, &sold)
		if !inventoryChange(w, err, version, input.Version, held+sold, input.Capacity) {
			return
		}
		_, err = tx.ExecContext(ctx, `UPDATE public.flight_inventory SET capacity=$3, version=version+1
			WHERE flight_instance_id::text=$1 AND cabin=$2`, input.Offer, input.Variant, input.Capacity)
		if !ok(w, err) {
			return
		}
	} else {
		err := tx.QueryRowContext(ctx, `
			SELECT i.version,i.held,i.sold FROM public.room_night_inventory i JOIN public.room_types t ON t.id=i.room_type_id
			JOIN public.properties p ON p.id=t.property_id JOIN public.catalog_offers o ON o.id=p.id
			WHERE o.partner_id=$1 AND o.state<>'archived' AND o.id::text=$2 AND t.id::text=$3
			  AND i.stay_date=$4::date AND i.stay_date >= (now() AT TIME ZONE p.timezone)::date
			FOR UPDATE OF i`, partner, input.Offer, input.Variant, input.Date).Scan(&version, &held, &sold)
		if !inventoryChange(w, err, version, input.Version, held+sold, input.Capacity) {
			return
		}
		_, err = tx.ExecContext(ctx, `UPDATE public.room_night_inventory SET capacity=$3, version=version+1
			WHERE room_type_id::text=$1 AND stay_date=$2::date`, input.Variant, input.Date, input.Capacity)
		if !ok(w, err) {
			return
		}
	}
	if ok(w, tx.Commit()) {
		send(w, 200, map[string]int64{"version": version + 1})
	}
}

func inventoryChange(w http.ResponseWriter, err error, actual, expected int64, reserved, capacity int) bool {
	if errors.Is(err, sql.ErrNoRows) {
		fail(w, 404, "not_found")
		return false
	}
	if !ok(w, err) {
		return false
	}
	if actual != expected {
		fail(w, 409, "catalog_conflict")
		return false
	}
	if capacity < reserved {
		fail(w, 422, "capacity_below_reserved")
		return false
	}
	return true
}
