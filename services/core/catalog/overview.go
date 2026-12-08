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
		Kind     string   `json:"kind"`
		Name     string   `json:"name"`
		Location string   `json:"location"`
		Variants []string `json:"variants"`
	}
	var variants []byte
	err := s.db.QueryRowContext(r.Context(), `
		SELECT o.kind, COALESCE(p.name, operator.name || ' ' || f.flight_number),
		       COALESCE(p.destination, f.origin || ' to ' || f.destination),
		       to_json(ARRAY(SELECT cabin FROM public.flight_inventory WHERE flight_instance_id=o.id
		             ORDER BY (cabin = 'economy') DESC,cabin))
		FROM public.catalog_offers o JOIN public.partners operator ON operator.id=o.partner_id
		LEFT JOIN public.properties p ON p.id=o.id LEFT JOIN public.flight_instances f ON f.id=o.id
		WHERE o.id=$1 AND o.state='published'`, id).Scan(&item.Kind, &item.Name, &item.Location, &variants)
	if err == nil {
		err = json.Unmarshal(variants, &item.Variants)
	}
	if ok(w, err) {
		send(w, 200, item)
	}
}
