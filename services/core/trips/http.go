package trips

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"

	"travelos/core/catalog"
	"travelos/core/identity"
)

type service struct {
	db     *sql.DB
	origin string
}

func RegisterRoutes(mux *http.ServeMux, db *sql.DB, origin string) {
	s := service{db, origin}
	for _, route := range []string{
		"GET /api/v1/trips", "POST /api/v1/trips", "GET /api/v1/trips/{id}", "PATCH /api/v1/trips/{id}",
		"DELETE /api/v1/trips/{id}", "POST /api/v1/trips/{id}/items",
		"PUT /api/v1/trips/{id}/items/{item}", "DELETE /api/v1/trips/{id}/items/{item}",
	} {
		mux.HandleFunc(route, s.handle)
	}
}

func (s service) handle(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" && r.Header.Get("Origin") != s.origin {
		reply(w, 403, "invalid_origin")
		return
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if !writeError(w, err) {
		return
	}
	defer tx.Rollback()
	owner, status, err := identity.CustomerID(tx, r)
	if !writeError(w, err) {
		return
	}
	if status != 0 {
		if status == 401 {
			reply(w, 401, "unauthenticated")
		} else {
			reply(w, 403, "forbidden")
		}
		return
	}
	id := r.PathValue("id")
	if id == "" {
		if r.Method == "GET" {
			result, err := list(ctx, tx, owner)
			if writeError(w, err) {
				send(w, 200, result)
			}
		} else {
			s.create(w, r, tx, owner)
		}
		return
	}

	var revision int64
	var travelers int
	lock := "FOR UPDATE"
	if r.Method == "GET" {
		lock = "FOR SHARE"
	}
	err = tx.QueryRowContext(ctx, `
		SELECT revision,travelers FROM public.trips WHERE owner_id=$1 AND id::text=$2 `+lock, owner, id).
		Scan(&revision, &travelers)
	if !writeError(w, err) {
		return
	}
	if r.Method == "GET" {
		result, err := readTrip(ctx, tx, owner, id)
		if writeError(w, err) {
			send(w, 200, result)
		}
		return
	}
	var input struct {
		Revision  int64              `json:"revision"`
		Title     *string            `json:"title"`
		Travelers *int               `json:"travelers"`
		Selection *catalog.Selection `json:"selection"`
	}
	if !read(w, r, &input) {
		return
	}
	if input.Revision != revision {
		reply(w, 409, "trip_conflict")
		return
	}
	itemID := r.PathValue("item")
	switch r.Pattern {
	case "PATCH /api/v1/trips/{id}":
		if (input.Title == nil && input.Travelers == nil) || input.Selection != nil ||
			(input.Title != nil && !validTitle(strings.TrimSpace(*input.Title))) ||
			(input.Travelers != nil && (*input.Travelers < 1 || *input.Travelers > 9)) {
			reply(w, 422, "invalid_trip")
			return
		}
		if input.Title != nil {
			title := strings.TrimSpace(*input.Title)
			input.Title = &title
		}
		if input.Travelers != nil && *input.Travelers != travelers {
			current, err := items(ctx, tx, id)
			if !writeError(w, err) {
				return
			}
			for _, item := range current {
				if !writeError(w, saveItem(ctx, tx, id, item.ID, item.Selection, *input.Travelers)) {
					return
				}
			}
		}
		_, err = tx.ExecContext(ctx, `UPDATE public.trips SET title=COALESCE($2,title),travelers=COALESCE($3,travelers) WHERE id::text=$1`,
			id, input.Title, input.Travelers)
	case "DELETE /api/v1/trips/{id}":
		_, err = tx.ExecContext(ctx, `DELETE FROM public.trips WHERE id::text=$1 AND owner_id=$2`, id, owner)
		if writeError(w, err) && writeError(w, tx.Commit()) {
			w.WriteHeader(204)
		}
		return
	case "DELETE /api/v1/trips/{id}/items/{item}":
		err = tx.QueryRowContext(ctx, `DELETE FROM public.trip_items WHERE trip_id::text=$1 AND id::text=$2 RETURNING id`,
			id, itemID).Scan(new(string))
	default:
		if input.Selection == nil || input.Title != nil || input.Travelers != nil {
			reply(w, 422, "invalid_selection")
			return
		}
		if itemID == "" {
			var count int
			if !writeError(w, tx.QueryRowContext(ctx, `SELECT count(*) FROM public.trip_items WHERE trip_id::text=$1`, id).Scan(&count)) {
				return
			}
			if count >= 30 {
				reply(w, 422, "trip_item_limit")
				return
			}
		} else if !writeError(w, tx.QueryRowContext(ctx, `SELECT id FROM public.trip_items WHERE trip_id::text=$1 AND id::text=$2`, id, itemID).Scan(new(string))) {
			return
		}
		err = saveItem(ctx, tx, id, itemID, *input.Selection, travelers)
	}
	if !writeError(w, err) {
		return
	}
	_, err = tx.ExecContext(ctx, `UPDATE public.trips SET revision=revision+1,updated_at=now() WHERE id::text=$1`, id)
	if !writeError(w, err) {
		return
	}
	result, err := readTrip(ctx, tx, owner, id)
	if writeError(w, err) && writeError(w, validateSchedule(result)) && writeError(w, tx.Commit()) {
		send(w, 200, result)
	}
}

func (s service) create(w http.ResponseWriter, r *http.Request, tx *sql.Tx, owner string) {
	var input struct {
		Title         string              `json:"title"`
		Travelers     int                 `json:"travelers"`
		Selection     *catalog.Selection  `json:"selection"`
		Selections    []catalog.Selection `json:"selections"`
		ExpectedTotal *int64              `json:"expectedTotalIDR"`
	}
	if !read(w, r, &input) {
		return
	}
	input.Title = strings.TrimSpace(input.Title)
	if !validTitle(input.Title) || input.Travelers < 1 || input.Travelers > 9 ||
		len(input.Selections) > 4 || input.Selection != nil && input.Selections != nil ||
		input.Selections != nil && (len(input.Selections) == 0 || input.ExpectedTotal == nil) ||
		input.ExpectedTotal != nil && (input.Selections == nil || *input.ExpectedTotal < 0) {
		reply(w, 422, "invalid_trip")
		return
	}
	ctx := r.Context()
	var id string
	err := tx.QueryRowContext(ctx, `
		INSERT INTO public.trips (owner_id,title,travelers) VALUES($1,$2,$3) RETURNING id`,
		owner, input.Title, input.Travelers).Scan(&id)
	if !writeError(w, err) {
		return
	}
	if input.Selection != nil {
		input.Selections = []catalog.Selection{*input.Selection}
	}
	for _, selection := range input.Selections {
		if !writeError(w, saveItem(ctx, tx, id, "", selection, input.Travelers)) {
			return
		}
	}
	result, err := readTrip(ctx, tx, owner, id)
	if !writeError(w, err) {
		return
	}
	if input.ExpectedTotal != nil && result.Total != *input.ExpectedTotal {
		reply(w, 409, "price_changed")
		return
	}
	if writeError(w, validateSchedule(result)) && writeError(w, tx.Commit()) {
		send(w, 201, result)
	}
}

func validTitle(value string) bool {
	return value != "" && utf8.RuneCountInString(value) <= 100 && strings.IndexFunc(value, unicode.IsControl) == -1
}

func read(w http.ResponseWriter, r *http.Request, value any) bool {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		reply(w, 415, "expected_json")
		return false
	}
	reader := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	reader.DisallowUnknownFields()
	if reader.Decode(value) != nil || reader.Decode(new(any)) != io.EOF {
		reply(w, 400, "invalid_json")
		return false
	}
	return true
}

func writeError(w http.ResponseWriter, err error) bool {
	if err == nil {
		return true
	}
	var pg *pgconn.PgError
	switch {
	case errors.Is(err, sql.ErrNoRows):
		reply(w, 404, "not_found")
	case errors.Is(err, errUnavailable):
		reply(w, 409, "offer_unavailable")
	case errors.Is(err, catalog.ErrInvalidSelection):
		reply(w, 422, "invalid_selection")
	case errors.Is(err, catalog.ErrActivityEligibility):
		reply(w, 422, "activity_ineligible")
	case errors.Is(err, catalog.ErrActivitySchedule):
		reply(w, 422, "activity_schedule_conflict")
	case errors.As(err, &pg) && pg.Code == "23505":
		reply(w, 409, "duplicate_offer")
	default:
		reply(w, 503, "unavailable")
	}
	return false
}

func reply(w http.ResponseWriter, status int, code string) {
	send(w, status, map[string]string{"code": code})
}
func send(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
