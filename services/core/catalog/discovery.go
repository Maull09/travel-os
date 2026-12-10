package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strings"
)

const maxCatalogOffset = math.MaxInt32

func sendPage[T any](w http.ResponseWriter, ctx context.Context, db *sql.DB, matches, order string, args []any, offset, limit int, scan func(scanner) (T, error)) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	if !ok(w, err) {
		return
	}
	defer tx.Rollback()
	page := struct {
		Items  []T   `json:"items"`
		Next   *int  `json:"nextCursor"`
		Total  int64 `json:"total"`
		Offset int   `json:"offset"`
		Limit  int   `json:"limit"`
	}{Items: []T{}, Offset: offset, Limit: limit}
	if !ok(w, tx.QueryRowContext(ctx, "SELECT count(*) FROM ("+matches+") AS matches", args...).Scan(&page.Total)) {
		return
	}
	if int64(offset) < page.Total {
		// Only callers' static SQL and the parameter positions form this statement.
		query := "SELECT * FROM (" + matches + ") AS matches ORDER BY " + order +
			fmt.Sprintf(" LIMIT $%d OFFSET $%d", len(args)+1, len(args)+2)
		rows, err := tx.QueryContext(ctx, query, append(args, limit, offset)...)
		if !ok(w, err) {
			return
		}
		defer rows.Close()
		for rows.Next() {
			item, err := scan(rows)
			if !ok(w, err) {
				return
			}
			page.Items = append(page.Items, item)
		}
		if !ok(w, rows.Err()) {
			return
		}
	}
	if offset <= maxCatalogOffset-limit && int64(offset+limit) < page.Total {
		next := offset + limit
		page.Next = &next
	}
	if ok(w, tx.Commit()) {
		send(w, 200, page)
	}
}

func (s service) browseFlights(w http.ResponseWriter, r *http.Request) {
	offset, valid := intParam(r.URL.Query(), "cursor", 0, 0, maxCatalogOffset)
	limit, validLimit := intParam(r.URL.Query(), "limit", pageSize, pageSize, 60)
	if !valid || !validLimit {
		fail(w, 422, "invalid_search")
		return
	}
	sendPage(w, r.Context(), s.db, `
		WITH fares AS (`+flightColumns+` AND i.capacity-i.held-i.sold >= 1)
		SELECT DISTINCT ON (id) * FROM fares
		ORDER BY id, price_idr, (cabin='economy') DESC, cabin`, "departure_at,id", nil, offset, limit, scanFlight)
}

type propertyResult struct {
	ID                 string          `json:"id"`
	Name               string          `json:"name"`
	Address            string          `json:"address"`
	Destination        string          `json:"destination"`
	City               string          `json:"city"`
	Amenities          json.RawMessage `json:"amenities"`
	StartingNightlyIDR *int64          `json:"startingNightlyIDR,omitempty"`
	SampleReviews      json.RawMessage `json:"sampleReviews"`
}

const hotelSampleReviews = `COALESCE((
	SELECT json_build_object('average', avg(s.score)::float8, 'count', count(*))
	FROM public.catalog_review_samples s WHERE s.property_id=p.id HAVING count(*) > 0
), 'null'::json)`

func scanProperty(row scanner) (propertyResult, error) {
	var property propertyResult
	err := row.Scan(&property.ID, &property.Name, &property.Address, &property.Destination, &property.City,
		&property.Amenities, &property.StartingNightlyIDR, &property.SampleReviews)
	return property, err
}

func (s service) browseHotels(w http.ResponseWriter, r *http.Request) {
	offset, valid := intParam(r.URL.Query(), "cursor", 0, 0, maxCatalogOffset)
	limit, validLimit := intParam(r.URL.Query(), "limit", pageSize, pageSize, 60)
	destination := strings.ToUpper(strings.TrimSpace(r.URL.Query().Get("destination")))
	if !valid || !validLimit || (destination != "" && !airportCode.MatchString(destination)) {
		fail(w, 422, "invalid_search")
		return
	}
	sendPage(w, r.Context(), s.db, `
		SELECT p.id,p.name,p.address,p.destination,a.city,to_json(p.amenities),
		       (SELECT min(COALESCE(rate.price_idr,r.price_idr))
		        FROM public.room_types t JOIN public.rate_plans r ON r.room_type_id=t.id
		        JOIN public.room_night_inventory n ON n.room_type_id=t.id
		        `+hotelNightRateJoin+`
		        WHERE t.property_id=p.id AND n.capacity > n.held+n.sold
		          AND n.stay_date >= (now() AT TIME ZONE p.timezone)::date
		          AND n.stay_date < (now() AT TIME ZONE p.timezone)::date + 30),
		       `+hotelSampleReviews+`
		FROM public.properties p JOIN public.catalog_offers o ON o.id=p.id
		JOIN public.airports a ON a.code=p.destination
		WHERE o.state='published' AND ($1='' OR p.destination=$1)`, "name,id", []any{destination}, offset, limit, scanProperty)
}
