package catalog

import (
	"database/sql"
	"net/http"
	"time"
)

type rate struct {
	ID       string `json:"id"`
	Offer    string `json:"offer"`
	Variant  string `json:"variant"`
	Label    string `json:"label"`
	Begins   string `json:"begins"`
	Ends     string `json:"ends"`
	Price    int64  `json:"priceIDR"`
	Terms    string `json:"terms"`
	Archived bool   `json:"archived"`
	Version  int64  `json:"version"`
}

const ownedRates = `SELECT r.id,o.id,COALESCE(r.cabin,h.id::text),
	COALESCE(f.flight_number || ' · ' || r.cabin,p.name || ' · ' || h.name),r.begins::text,r.ends::text,
	r.price_idr,r.terms,r.archived,r.version
	FROM public.catalog_rates r LEFT JOIN public.flight_instances f ON f.id=r.flight_id
	LEFT JOIN public.room_types h ON h.id=r.room_type_id LEFT JOIN public.properties p ON p.id=h.property_id
	JOIN public.catalog_offers o ON o.id=COALESCE(f.id,p.id)
	WHERE o.partner_id=$1`

func (s service) rates(tx *sql.Tx, w http.ResponseWriter, r *http.Request, partner, kind string) {
	ctx := r.Context()
	if r.Method == "GET" {
		rows, err := tx.QueryContext(ctx, ownedRates+" ORDER BY r.begins DESC,r.id LIMIT 150", partner)
		if !ok(w, err) {
			return
		}
		defer rows.Close()
		items := []rate{}
		for rows.Next() {
			var item rate
			if !ok(w, rows.Scan(&item.ID, &item.Offer, &item.Variant, &item.Label, &item.Begins, &item.Ends,
				&item.Price, &item.Terms, &item.Archived, &item.Version)) {
				return
			}
			items = append(items, item)
		}
		if ok(w, rows.Err()) {
			send(w, 200, items)
		}
		return
	}
	var input struct {
		Offer   string `json:"offer"`
		Variant string `json:"variant"`
		Begins  string `json:"begins"`
		Ends    string `json:"ends"`
		Price   int64  `json:"priceIDR"`
		Terms   string `json:"terms"`
		Version int64  `json:"version"`
	}
	if !read(w, r, &input) {
		return
	}
	id := r.PathValue("rate")
	action := r.PathValue("action")
	var today string
	if id != "" {
		var current rate
		err := tx.QueryRowContext(ctx, ownedRates+" AND r.id::text=$2 FOR UPDATE OF r", partner, id).Scan(
			&current.ID, &current.Offer, &current.Variant, &current.Label, &current.Begins, &current.Ends,
			&current.Price, &current.Terms, &current.Archived, &current.Version)
		if !ok(w, err) {
			return
		}
		if current.Version != input.Version || current.Archived {
			fail(w, 409, "catalog_conflict")
			return
		}
		input.Offer, input.Variant = current.Offer, current.Variant
		day, err := rateTarget(tx, r, partner, kind, input.Offer, input.Variant)
		if !ok(w, err) {
			return
		}
		today = day
		if current.Begins <= today {
			fail(w, 409, "rate_already_effective")
			return
		}
		if action == "archive" {
			_, err := tx.ExecContext(ctx, `UPDATE public.catalog_rates SET archived=true,version=version+1 WHERE id::text=$1`, id)
			if ok(w, err) && ok(w, tx.Commit()) {
				send(w, 200, map[string]int64{"version": input.Version + 1})
			}
			return
		}
		if action != "" {
			fail(w, 404, "not_found")
			return
		}
	} else {
		day, err := rateTarget(tx, r, partner, kind, input.Offer, input.Variant)
		if !ok(w, err) {
			return
		}
		today = day
	}
	begin, err := time.Parse(dateFormat, input.Begins)
	end, endErr := time.Parse(dateFormat, input.Ends)
	if err != nil || endErr != nil || !end.After(begin) || input.Begins <= today || input.Price < 1 ||
		input.Price > 1_000_000_000 || input.Terms == "" {
		fail(w, 422, "invalid_rate")
		return
	}
	var version int64
	if id != "" {
		err = tx.QueryRowContext(ctx, `
			UPDATE public.catalog_rates SET begins=$2::date,ends=$3::date,price_idr=$4,terms=$5,version=version+1
			WHERE id::text=$1 RETURNING version`, id, input.Begins, input.Ends, input.Price, input.Terms).Scan(&version)
	} else if kind == "airline" {
		err = tx.QueryRowContext(ctx, `
			INSERT INTO public.catalog_rates (flight_id,cabin,begins,ends,price_idr,terms)
			VALUES ($1,$2,$3::date,$4::date,$5,$6) RETURNING id,version`, input.Offer, input.Variant,
			input.Begins, input.Ends, input.Price, input.Terms).Scan(&id, &version)
	} else {
		err = tx.QueryRowContext(ctx, `
			INSERT INTO public.catalog_rates (room_type_id,begins,ends,price_idr,terms)
			VALUES ($1,$2::date,$3::date,$4,$5) RETURNING id,version`, input.Variant,
			input.Begins, input.Ends, input.Price, input.Terms).Scan(&id, &version)
	}
	if ok(w, err) && ok(w, tx.Commit()) {
		status := 200
		if r.PathValue("rate") == "" {
			status = 201
		}
		send(w, status, map[string]any{"id": id, "version": version})
	}
}

func rateTarget(tx *sql.Tx, r *http.Request, partner, kind, offer, variant string) (string, error) {
	query := `SELECT ((now() AT TIME ZONE a.timezone)::date)::text
		FROM public.catalog_offers o JOIN public.flight_instances f ON f.id=o.id
		JOIN public.airports a ON a.code=f.origin JOIN public.flight_inventory i ON i.flight_instance_id=f.id
		WHERE o.partner_id=$1 AND o.id::text=$2 AND i.cabin=$3 AND o.state='published' FOR SHARE OF o`
	if kind == "hotel" {
		query = `SELECT ((now() AT TIME ZONE p.timezone)::date)::text
			FROM public.catalog_offers o JOIN public.properties p ON p.id=o.id JOIN public.room_types t ON t.property_id=p.id
			WHERE o.partner_id=$1 AND o.id::text=$2 AND t.id::text=$3 AND o.state='published' FOR SHARE OF o`
	}
	var day string
	err := tx.QueryRowContext(r.Context(), query, partner, offer, variant).Scan(&day)
	return day, err
}

type rateTargetOption struct {
	Offer   string `json:"offer"`
	Variant string `json:"variant"`
	Label   string `json:"label"`
}

func (s service) rateTargets(tx *sql.Tx, w http.ResponseWriter, r *http.Request, partner, kind string) {
	query := `SELECT o.id,i.cabin,f.flight_number || ' · ' || i.cabin
		FROM public.catalog_offers o JOIN public.flight_instances f ON f.id=o.id
		JOIN public.flight_inventory i ON i.flight_instance_id=f.id
		WHERE o.partner_id=$1 AND o.state='published' AND f.departure_at>now()`
	if kind == "hotel" {
		query = `SELECT o.id,t.id,p.name || ' · ' || t.name
			FROM public.catalog_offers o JOIN public.properties p ON p.id=o.id JOIN public.room_types t ON t.property_id=p.id
			WHERE o.partner_id=$1 AND o.state='published'`
	}
	rows, err := tx.QueryContext(r.Context(), query+" ORDER BY 3,1,2 LIMIT 150", partner)
	if !ok(w, err) {
		return
	}
	defer rows.Close()
	items := []rateTargetOption{}
	for rows.Next() {
		var item rateTargetOption
		if !ok(w, rows.Scan(&item.Offer, &item.Variant, &item.Label)) {
			return
		}
		items = append(items, item)
	}
	if ok(w, rows.Err()) {
		send(w, 200, items)
	}
}
