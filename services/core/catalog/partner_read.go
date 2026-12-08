package catalog

import (
	"database/sql"
	"encoding/json"
	"net/http"
)

type catalogDetail struct {
	listing
	Flight *flightDraft `json:"flight,omitempty"`
	Hotel  *hotelDraft  `json:"hotel,omitempty"`
}

func (s service) detail(tx *sql.Tx, w http.ResponseWriter, r *http.Request, partner, id string) {
	var result catalogDetail
	err := tx.QueryRowContext(r.Context(), `
		SELECT id,kind,state,version FROM public.catalog_offers WHERE partner_id=$1 AND id::text=$2`,
		partner, id).Scan(&result.ID, &result.Kind, &result.State, &result.Version)
	if !ok(w, err) {
		return
	}
	if result.Kind == "airline" {
		f := new(flightDraft)
		err = tx.QueryRowContext(r.Context(), `
			SELECT f.flight_number,f.origin,f.destination,f.departure_at,f.arrival_at,f.stops,i.cabin,i.price_idr,i.capacity
			FROM public.flight_instances f JOIN public.flight_inventory i ON i.flight_instance_id=f.id
			WHERE f.id=$1 ORDER BY (i.cabin='economy') DESC,i.cabin LIMIT 1`, id).
			Scan(&f.Number, &f.Origin, &f.Destination, &f.Departure, &f.Arrival, &f.Stops, &f.Cabin, &f.Price, &f.Capacity)
		result.Flight = f
	} else {
		h := new(hotelDraft)
		var amenities []byte
		err = tx.QueryRowContext(r.Context(), `
			SELECT p.name,p.destination,p.address,p.timezone,to_json(p.amenities),t.name,t.occupancy,r.price_idr,r.terms,
			       min(n.stay_date)::text,(max(n.stay_date)+1)::text,min(n.capacity)
			FROM public.properties p JOIN public.room_types t ON t.property_id=p.id
			JOIN public.rate_plans r ON r.room_type_id=t.id JOIN public.room_night_inventory n ON n.room_type_id=t.id
			WHERE p.id=$1 GROUP BY p.id,t.id,r.room_type_id ORDER BY t.name LIMIT 1`, id).
			Scan(&h.Name, &h.Destination, &h.Address, &h.Timezone, &amenities, &h.Room, &h.Occupancy, &h.Price, &h.Terms, &h.From, &h.Until, &h.Capacity)
		if err == nil {
			err = json.Unmarshal(amenities, &h.Amenities)
		}
		result.Hotel = h
	}
	if ok(w, err) {
		send(w, 200, result)
	}
}

type inventoryRow struct {
	Offer        string `json:"offer"`
	Label        string `json:"label"`
	Variant      string `json:"variant"`
	VariantLabel string `json:"variantLabel"`
	Date         string `json:"date"`
	Zone         string `json:"zone"`
	Capacity     int    `json:"capacity"`
	Held         int    `json:"held"`
	Sold         int    `json:"sold"`
	Version      int64  `json:"version"`
}

const flightInventoryRows = `
	SELECT o.id,f.flight_number || ' ' || f.origin || '–' || f.destination,i.cabin,i.cabin,
	       (f.departure_at AT TIME ZONE a.timezone)::date::text,a.timezone,i.capacity,i.held,i.sold,i.version
	FROM public.catalog_offers o JOIN public.flight_instances f ON f.id=o.id
	JOIN public.flight_inventory i ON i.flight_instance_id=f.id JOIN public.airports a ON a.code=f.origin
	WHERE o.partner_id=$1 AND o.state<>'archived'`

const hotelInventoryRows = `
	SELECT o.id,p.name,t.id::text,t.name,n.stay_date::text,p.timezone,n.capacity,n.held,n.sold,n.version
	FROM public.catalog_offers o JOIN public.properties p ON p.id=o.id JOIN public.room_types t ON t.property_id=p.id
	JOIN public.room_night_inventory n ON n.room_type_id=t.id WHERE o.partner_id=$1 AND o.state<>'archived'`

func inventory(tx *sql.Tx, r *http.Request, partner, kind, day string) ([]inventoryRow, error) {
	query := flightInventoryRows + " AND (f.departure_at AT TIME ZONE a.timezone)::date=$2::date"
	if kind == "hotel" {
		query = hotelInventoryRows + " AND n.stay_date=$2::date"
	}
	rows, err := tx.QueryContext(r.Context(), query+" ORDER BY 2,4,1 LIMIT 150", partner, day)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []inventoryRow{}
	for rows.Next() {
		var row inventoryRow
		if err := rows.Scan(&row.Offer, &row.Label, &row.Variant, &row.VariantLabel, &row.Date, &row.Zone,
			&row.Capacity, &row.Held, &row.Sold, &row.Version); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, rows.Err()
}
