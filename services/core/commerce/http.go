package commerce

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"

	"travelos/core/identity"
)

type Config struct {
	Origin        string
	WebhookSecret string
	QuoteTTL      time.Duration
	HoldTTL       time.Duration
}

type Service struct {
	db *sql.DB
	Config
}

func RegisterRoutes(mux *http.ServeMux, db *sql.DB, config Config) *Service {
	s := &Service{db: db, Config: config}
	mux.HandleFunc("POST /api/v1/trips/{id}/quotes", s.customer(s.createQuote))
	mux.HandleFunc("POST /api/v1/trips/{id}/quote-previews", s.customer(s.createQuotePreview))
	mux.HandleFunc("GET /api/v1/quotes/{id}", s.customer(s.getQuote))
	mux.HandleFunc("POST /api/v1/quotes/{id}/approvals", s.customer(s.approve))
	mux.HandleFunc("POST /api/v1/bookings", s.customer(s.checkout))
	mux.HandleFunc("GET /api/v1/bookings", s.customer(s.listBookings))
	mux.HandleFunc("GET /api/v1/bookings/operation", s.customer(s.getBookingOperation))
	mux.HandleFunc("GET /api/v1/bookings/{id}", s.customer(s.getBooking))
	mux.HandleFunc("GET /api/v1/bookings/{id}/voucher", s.customer(s.voucher))
	mux.HandleFunc("GET /api/v1/bookings/{id}/vouchers/{item}", s.customer(s.voucher))
	mux.HandleFunc("POST /api/v1/bookings/{id}/cancellation-quote", s.customer(s.cancellationQuote))
	mux.HandleFunc("POST /api/v1/bookings/{id}/cancellations", s.customer(s.cancelBooking))
	mux.HandleFunc("POST /api/v1/bookings/{id}/cancellation-approvals", s.customer(s.approveCancellation))
	mux.HandleFunc("POST /api/v1/bookings/{id}/approved-cancellations", s.customer(s.executeApprovedCancellation))
	mux.HandleFunc("POST /api/v1/webhooks/payment", s.webhook)
	s.registerOperations(mux)
	return s
}

type problem struct {
	status int
	code   string
}

func (p problem) Error() string { return p.code }

func conflict(code string) error { return problem{409, code} }
func invalid(code string) error  { return problem{422, code} }

type operation func(*http.Request, *sql.Tx, string) (int, any, error)
type actorScope func(*sql.Tx, *http.Request) (string, int, error)

func (s *Service) customer(handle operation) http.HandlerFunc {
	return s.scoped(handle, identity.CustomerID)
}

func (s *Service) scoped(handle operation, scope actorScope) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Header.Get("Origin") != s.Origin {
			write(w, 403, map[string]string{"code": "invalid_origin"})
			return
		}
		tx, err := s.db.BeginTx(r.Context(), nil)
		if err != nil {
			fail(w, err)
			return
		}
		defer tx.Rollback()
		owner, status, err := scope(tx, r)
		if err != nil {
			fail(w, err)
			return
		}
		if status != 0 {
			code := "forbidden"
			if status == 401 {
				code = "unauthenticated"
			}
			write(w, status, map[string]string{"code": code})
			return
		}
		if id := r.PathValue("id"); id != "" && canonicalID(id) == "" {
			fail(w, sql.ErrNoRows)
			return
		}
		status, data, err := handle(r, tx, owner)
		if err == nil {
			err = tx.Commit()
		}
		if err != nil {
			fail(w, err)
			return
		}
		if voucher, ok := data.(voucherFile); ok {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.Header().Set("Content-Disposition", `attachment; filename="travelos-voucher.txt"`)
			w.Header().Set("Cache-Control", "no-store")
			_, _ = w.Write([]byte(voucher))
			return
		}
		write(w, status, data)
	}
}

func canonicalID(value string) string {
	var id pgtype.UUID
	if id.Scan(value) != nil || !id.Valid {
		return ""
	}
	return id.String()
}

func body(r *http.Request, limit int64) ([]byte, error) {
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "application/json" {
		return nil, problem{415, "expected_json"}
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, limit+1))
	if err != nil || int64(len(raw)) > limit {
		return nil, problem{400, "invalid_json"}
	}
	return raw, nil
}

func decode(reader io.Reader, value any) error {
	d := json.NewDecoder(reader)
	d.DisallowUnknownFields()
	if d.Decode(value) != nil || d.Decode(new(any)) != io.EOF {
		return problem{400, "invalid_json"}
	}
	return nil
}

func read(r *http.Request, value any) error {
	raw, err := body(r, 8192)
	if err != nil {
		return err
	}
	return decode(bytes.NewReader(raw), value)
}

func fail(w http.ResponseWriter, err error) {
	var rule problem
	var pg *pgconn.PgError
	switch {
	case errors.As(err, &rule):
	case errors.Is(err, sql.ErrNoRows):
		rule = problem{404, "not_found"}
	case errors.As(err, &pg) && (pg.Code == "40001" || pg.Code == "40P01"):
		rule = problem{409, "retry_checkout"}
	default:
		log.Print("commerce request failed")
		rule = problem{503, "unavailable"}
	}
	write(w, rule.status, map[string]string{"code": rule.code})
}

func write(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Cache-Control", "no-store")
	if value != nil {
		w.Header().Set("Content-Type", "application/json")
	}
	w.WriteHeader(status)
	if value != nil {
		_ = json.NewEncoder(w).Encode(value)
	}
}
