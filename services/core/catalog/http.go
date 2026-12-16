package catalog

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"travelos/core/identity"
)

type service struct {
	db     *sql.DB
	origin string
}

func RegisterRoutes(mux *http.ServeMux, db *sql.DB, origin string) {
	s := service{db, origin}
	mux.HandleFunc("GET /api/v1/partners/{partner}/catalog", s.catalog)
	mux.HandleFunc("GET /api/v1/partners/{partner}/catalog/{id}", s.catalog)
	mux.HandleFunc("POST /api/v1/partners/{partner}/catalog", s.catalog)
	mux.HandleFunc("PUT /api/v1/partners/{partner}/catalog/{id}", s.catalog)
	mux.HandleFunc("POST /api/v1/partners/{partner}/catalog/{id}/{action}", s.catalog)
	mux.HandleFunc("GET /api/v1/partners/{partner}/availability", s.catalog)
	mux.HandleFunc("PATCH /api/v1/partners/{partner}/availability", s.catalog)
	mux.HandleFunc("GET /api/v1/partners/{partner}/rates", s.catalog)
	mux.HandleFunc("POST /api/v1/partners/{partner}/rates", s.catalog)
	mux.HandleFunc("PUT /api/v1/partners/{partner}/rates/{rate}", s.catalog)
	mux.HandleFunc("POST /api/v1/partners/{partner}/rates/{rate}/{action}", s.catalog)
	mux.HandleFunc("GET /api/v1/partners/{partner}/rate-targets", s.catalog)
	mux.HandleFunc("GET /api/v1/destinations", s.destinations)
	mux.HandleFunc("GET /api/v1/catalog/flights", s.browseFlights)
	mux.HandleFunc("GET /api/v1/catalog/hotels", s.browseHotels)
	mux.HandleFunc("GET /api/v1/flights", s.flights)
	mux.HandleFunc("GET /api/v1/hotels", s.hotels)
	mux.HandleFunc("GET /api/v1/activities", s.activities)
	mux.HandleFunc("GET /api/v1/activities/{id}", s.activity)
	mux.HandleFunc("GET /api/v1/activity-slots", s.activitySlots)
	mux.HandleFunc("GET /api/v1/offers/{id}", s.offer)
	mux.HandleFunc("GET /api/v1/offers/{id}/overview", s.overview)
	mux.HandleFunc("GET /api/v1/offers/{id}/fares", s.flightFares)
}

type listing struct {
	ID      string `json:"id"`
	Kind    string `json:"kind"`
	State   string `json:"state"`
	Version int64  `json:"version"`
	Label   string `json:"label,omitempty"`
	Date    string `json:"date,omitempty"`
	Updated string `json:"updated,omitempty"`
}

func (s service) catalog(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" && r.Header.Get("Origin") != s.origin {
		fail(w, 403, "invalid_origin")
		return
	}
	tx, err := s.db.BeginTx(r.Context(), nil)
	if err != nil {
		fail(w, 503, "unavailable")
		return
	}
	defer tx.Rollback()

	partner := r.PathValue("partner")
	kind, status, err := identity.PartnerKind(tx, r, partner)
	if !ok(w, err) {
		return
	}
	if status != 0 {
		code := "not_found"
		if status == 401 {
			code = "unauthenticated"
		}
		fail(w, status, code)
		return
	}
	if kind != "airline" && kind != "hotel" {
		fail(w, 404, "not_found")
		return
	}
	switch r.Pattern {
	case "GET /api/v1/partners/{partner}/availability", "PATCH /api/v1/partners/{partner}/availability":
		s.availability(tx, w, r, partner, kind)
		return
	case "GET /api/v1/partners/{partner}/rates", "POST /api/v1/partners/{partner}/rates",
		"PUT /api/v1/partners/{partner}/rates/{rate}", "POST /api/v1/partners/{partner}/rates/{rate}/{action}":
		s.rates(tx, w, r, partner, kind)
		return
	case "GET /api/v1/partners/{partner}/rate-targets":
		s.rateTargets(tx, w, r, partner, kind)
		return
	}
	if r.Method == "GET" {
		if id := r.PathValue("id"); id != "" {
			s.detail(tx, w, r, partner, id)
			return
		}
		offers, err := ownCatalog(tx, r, partner)
		if ok(w, err) {
			send(w, 200, offers)
		}
		return
	}
	id := r.PathValue("id")
	if id != "" {
		var uuid pgtype.UUID
		if uuid.Scan(id) != nil || !uuid.Valid {
			fail(w, 404, "not_found")
			return
		}
		// Scope discovery and row locking together, hiding foreign records.
		err := tx.QueryRowContext(r.Context(), `
			SELECT id FROM public.catalog_offers WHERE id = $1 AND partner_id = $2 FOR UPDATE`, id, partner).Scan(&id)
		if errors.Is(err, sql.ErrNoRows) {
			fail(w, 404, "not_found")
			return
		}
		if !ok(w, err) {
			return
		}
	}

	if action := r.PathValue("action"); action != "" {
		var input struct {
			Version int64 `json:"version"`
		}
		if !read(w, r, &input) {
			return
		}
		if action != "publish" && action != "archive" {
			fail(w, 404, "not_found")
			return
		}
		value, err := changeState(tx, r.Context(), id, input.Version, action)
		if ok(w, err) && ok(w, tx.Commit()) {
			send(w, 200, value)
		}
		return
	}

	var draft draftInput
	if !read(w, r, &draft) {
		return
	}
	if !draft.valid(kind) {
		fail(w, 422, "invalid_offer")
		return
	}
	value, err := saveDraft(tx, r.Context(), partner, kind, id, draft)
	if !ok(w, err) || !ok(w, tx.Commit()) {
		return
	}
	status = 200
	if id == "" {
		status = 201
	}
	send(w, status, value)
}

func ownCatalog(tx *sql.Tx, r *http.Request, partner string) ([]listing, error) {
	search := strings.TrimSpace(r.URL.Query().Get("q"))
	state := r.URL.Query().Get("state")
	rows, err := tx.QueryContext(r.Context(), `
		SELECT o.id,o.kind,o.state,o.version,COALESCE(p.name,f.flight_number || ' ' || f.origin || '–' || f.destination,'Draft'),
		       COALESCE((f.departure_at AT TIME ZONE a.timezone)::date::text,
		         (SELECT min(n.stay_date)::text FROM public.room_types t JOIN public.room_night_inventory n ON n.room_type_id=t.id WHERE t.property_id=p.id),''),
		       to_char(o.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')
		FROM public.catalog_offers o LEFT JOIN public.properties p ON p.id=o.id
		LEFT JOIN public.flight_instances f ON f.id=o.id LEFT JOIN public.airports a ON a.code=f.origin
		WHERE o.partner_id=$1 AND ($2='' OR o.state=$2)
		  AND ($3='' OR strpos(lower(COALESCE(p.name,f.flight_number || ' ' || f.origin || '–' || f.destination,'Draft')),lower($3))>0)
		ORDER BY o.updated_at DESC,o.id LIMIT 100`, partner, state, search)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	offers := []listing{}
	for rows.Next() {
		var value listing
		if err := rows.Scan(&value.ID, &value.Kind, &value.State, &value.Version, &value.Label, &value.Date, &value.Updated); err != nil {
			return nil, err
		}
		offers = append(offers, value)
	}
	return offers, rows.Err()
}

var errConflict = errors.New("catalog version or state conflict")

func ok(w http.ResponseWriter, err error) bool {
	if err == nil {
		return true
	}
	var pg *pgconn.PgError
	switch {
	case errors.Is(err, errConflict):
		fail(w, 409, "catalog_conflict")
	case errors.Is(err, sql.ErrNoRows):
		fail(w, 404, "not_found")
	case errors.As(err, &pg) && pg.Code == "23P01":
		fail(w, 409, "rate_overlap")
	case errors.As(err, &pg) && (pg.Code == "23514" || pg.Code == "23503" || pg.Code == "22007" || pg.Code == "22008"):
		fail(w, 422, "invalid_offer")
	default:
		fail(w, 503, "unavailable")
	}
	return false
}

func read(w http.ResponseWriter, r *http.Request, value any) bool {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		fail(w, 415, "expected_json")
		return false
	}
	reader := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	reader.DisallowUnknownFields()
	if reader.Decode(value) != nil || reader.Decode(new(any)) != io.EOF {
		fail(w, 400, "invalid_json")
		return false
	}
	return true
}

func fail(w http.ResponseWriter, status int, code string) {
	send(w, status, map[string]string{"code": code})
}

func send(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
