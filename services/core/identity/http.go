package identity

import (
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"net/mail"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"
)

const cookieName = "travelos_session"

type service struct {
	db            *sql.DB
	origin        string
	secure        bool
	mu            sync.Mutex
	window        time.Time
	attempts      int
	passwordSlots chan struct{}
}

func RegisterRoutes(mux *http.ServeMux, db *sql.DB, origin string) {
	s := &service{
		db: db, origin: origin, secure: strings.HasPrefix(origin, "https://"),
		passwordSlots: make(chan struct{}, 4),
	}
	mux.HandleFunc("POST /api/v1/auth/register", s.mutation(s.limitPasswordWork(s.register)))
	mux.HandleFunc("POST /api/v1/auth/login", s.mutation(s.limitPasswordWork(s.login)))
	mux.HandleFunc("DELETE /api/v1/auth/session", s.mutation(s.logout))
	mux.HandleFunc("GET /api/v1/account", s.account)
	mux.HandleFunc("PATCH /api/v1/account", s.mutation(s.updateAccount))
	mux.HandleFunc("GET /api/v1/partners/{id}", s.partner)
}

type credentials struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (c *credentials) valid() bool {
	c.Email = strings.ToLower(strings.TrimSpace(c.Email))
	address, err := mail.ParseAddress(c.Email)
	return err == nil && address.Address == c.Email && len(c.Email) <= 254 &&
		!strings.ContainsAny(c.Password, "\x00") && len(c.Password) <= 1024
}

func validDisplayName(name string) bool {
	return name != "" && utf8.RuneCountInString(name) <= 100 && strings.IndexFunc(name, unicode.IsControl) == -1
}

func (s *service) register(w http.ResponseWriter, r *http.Request) {
	var input struct {
		credentials
		DisplayName string `json:"displayName"`
	}
	if !decode(w, r, &input) {
		return
	}
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	if !input.valid() || utf8.RuneCountInString(input.Password) < 15 || !validDisplayName(input.DisplayName) {
		reply(w, 422, "invalid_registration")
		return
	}
	if err := s.createUser(r.Context(), input.Email, input.DisplayName, input.Password); err != nil {
		reply(w, 503, "unavailable")
		return
	}
	reply(w, 204, "")
}

func (s *service) login(w http.ResponseWriter, r *http.Request) {
	var input credentials
	if !decode(w, r, &input) {
		return
	}
	if !input.valid() || input.Password == "" {
		reply(w, 401, "invalid_credentials")
		return
	}
	token, err := s.authenticate(r.Context(), input.Email, input.Password)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			reply(w, 401, "invalid_credentials")
		} else {
			reply(w, 503, "unavailable")
		}
		return
	}
	s.setCookie(w, token, int(sessionLifetime.Seconds()))
	reply(w, 204, "")
}

func (s *service) logout(w http.ResponseWriter, r *http.Request) {
	if digest := sessionDigest(r); digest != nil {
		if _, err := s.db.ExecContext(r.Context(), "DELETE FROM public.sessions WHERE token_hash = $1", digest); err != nil {
			reply(w, 503, "unavailable")
			return
		}
	}
	s.setCookie(w, "", -1)
	reply(w, 204, "")
}

func (s *service) account(w http.ResponseWriter, r *http.Request) {
	if profile, ok := s.currentProfile(w, r); ok {
		writeJSON(w, 200, profile)
	}
}

func (s *service) partner(w http.ResponseWriter, r *http.Request) {
	profile, ok := s.currentProfile(w, r)
	if !ok {
		return
	}
	for _, partner := range profile.Partners {
		if partner.ID == r.PathValue("id") {
			writeJSON(w, 200, partner)
			return
		}
	}
	reply(w, 404, "not_found")
}

func (s *service) updateAccount(w http.ResponseWriter, r *http.Request) {
	digest := sessionDigest(r)
	if digest == nil {
		reply(w, 401, "unauthenticated")
		return
	}
	var input struct {
		DisplayName string `json:"displayName"`
	}
	if !decode(w, r, &input) {
		return
	}
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	if !validDisplayName(input.DisplayName) {
		reply(w, 422, "invalid_display_name")
		return
	}
	if err := s.updateName(r.Context(), digest, input.DisplayName); !identityResult(w, err) {
		return
	}
	reply(w, 204, "")
}

func (s *service) currentProfile(w http.ResponseWriter, r *http.Request) (Profile, bool) {
	digest := sessionDigest(r)
	if digest == nil {
		reply(w, 401, "unauthenticated")
		return Profile{}, false
	}
	profile, err := s.profile(r.Context(), digest)
	return profile, identityResult(w, err)
}

func identityResult(w http.ResponseWriter, err error) bool {
	if err == nil {
		return true
	}
	if errors.Is(err, sql.ErrNoRows) {
		reply(w, 401, "unauthenticated")
	} else {
		reply(w, 503, "unavailable")
	}
	return false
}

func sessionDigest(r *http.Request) []byte {
	cookie, err := r.Cookie(cookieName)
	if err != nil {
		return nil
	}
	token, err := base64.RawURLEncoding.DecodeString(cookie.Value)
	if err != nil || len(token) != 32 {
		return nil
	}
	digest := sha256.Sum256(token)
	return digest[:]
}

func (s *service) setCookie(w http.ResponseWriter, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: cookieName, Value: value, Path: "/", MaxAge: maxAge,
		HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: s.secure,
	})
}

func (s *service) mutation(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		// The configured origin, not the request host, defines the cookie's trust boundary.
		if r.Header.Get("Origin") != s.origin {
			reply(w, 403, "invalid_origin")
			return
		}
		next(w, r)
	}
}

func (s *service) limitPasswordWork(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		select {
		case s.passwordSlots <- struct{}{}:
			defer func() { <-s.passwordSlots }()
		default:
			w.Header().Set("Retry-After", "1")
			reply(w, 429, "try_again")
			return
		}

		s.mu.Lock()
		if time.Since(s.window) >= time.Second {
			s.window, s.attempts = time.Now(), 0
		}
		s.attempts++
		limited := s.attempts > 8
		s.mu.Unlock()
		if limited {
			w.Header().Set("Retry-After", "1")
			reply(w, 429, "try_again")
			return
		}
		next(w, r)
	}
}

func decode(w http.ResponseWriter, r *http.Request, target any) bool {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		reply(w, 415, "expected_json")
		return false
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	decoder.DisallowUnknownFields()
	if decoder.Decode(target) != nil || decoder.Decode(new(any)) != io.EOF {
		reply(w, 400, "invalid_json")
		return false
	}
	return true
}

func reply(w http.ResponseWriter, status int, code string) {
	if status == http.StatusNoContent {
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		return
	}
	writeJSON(w, status, map[string]string{"code": code})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
