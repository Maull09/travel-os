package aitools

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"sync"
	"time"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"golang.org/x/time/rate"

	"travelos/core/identity"
)

type sessionKey struct{}

type caller struct {
	router http.Handler
	origin string
}

type result struct {
	Status    string `json:"status"`
	Data      any    `json:"data,omitempty"`
	Code      string `json:"error_code,omitempty"`
	Retryable bool   `json:"retryable"`
	RequestID string `json:"request_id"`
}

type callError struct {
	status int
	code   string
}

func (e callError) Error() string { return e.code }

func invalid() error { return callError{422, "invalid_arguments"} }

// Register mounts the private MCP transport on the same authenticated API.
func Register(router *http.ServeMux, db *sql.DB, origin string) {
	serve := scopedTransport(router, origin, func(r *http.Request) (string, int) {
		tx, err := db.BeginTx(r.Context(), nil)
		if err != nil {
			return "", http.StatusServiceUnavailable
		}
		defer tx.Rollback()
		owner, status, err := identity.CustomerID(tx, r)
		if err != nil {
			return "", http.StatusServiceUnavailable
		}
		return owner, status
	})
	router.Handle("/api/v1/mcp", serve)
}

func scopedTransport(router http.Handler, origin string, authorize func(*http.Request) (string, int)) http.Handler {
	server := mcp.NewServer(&mcp.Implementation{Name: "TravelOS", Version: "1.0.0"}, nil)
	api := caller{router, origin}
	api.registerReads(server)
	api.registerDrafts(server)
	api.registerApproved(server)
	handler := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server { return server }, &mcp.StreamableHTTPOptions{
		Stateless: true, JSONResponse: true, MaxRequestBodyBytes: 24 << 10,
	})
	var limits actorLimits
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if given := r.Header.Get("Origin"); given != "" && given != origin {
			http.Error(w, "Origin rejected", http.StatusForbidden)
			return
		}
		ctx, stop := context.WithTimeout(r.Context(), 4*time.Second)
		defer stop()
		r = r.WithContext(ctx)
		cookie, err := r.Cookie("travelos_session")
		if err != nil {
			http.Error(w, "Authentication required", http.StatusUnauthorized)
			return
		}
		owner, status := authorize(r)
		if status != 0 {
			http.Error(w, http.StatusText(status), status)
			return
		}
		if !limits.allow(owner, time.Now()) {
			w.Header().Set("Retry-After", "1")
			http.Error(w, "Rate limit exceeded", http.StatusTooManyRequests)
			return
		}
		handler.ServeHTTP(w, r.WithContext(context.WithValue(ctx, sessionKey{}, cookie.Value)))
	})
}

type actorLimit struct {
	limiter *rate.Limiter
	seen    time.Time
}

type actorLimits struct {
	mu      sync.Mutex
	entries map[string]actorLimit
}

func (l *actorLimits) allow(owner string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.entries == nil {
		l.entries = make(map[string]actorLimit)
	}
	entry, exists := l.entries[owner]
	if !exists {
		if len(l.entries) >= 2048 {
			for id, item := range l.entries {
				if now.Sub(item.seen) > 5*time.Minute {
					delete(l.entries, id)
				}
			}
			if len(l.entries) >= 2048 {
				return false
			}
		}
		entry.limiter = rate.NewLimiter(rate.Every(time.Second), 20)
	}
	entry.seen = now
	l.entries[owner] = entry
	return entry.limiter.AllowN(now, 1)
}

func tool[Input any](s *mcp.Server, name, description string, readOnly bool, call func(context.Context, Input) (any, error)) {
	mcp.AddTool(s, &mcp.Tool{Name: name, Description: description, Annotations: &mcp.ToolAnnotations{ReadOnlyHint: readOnly}},
		func(ctx context.Context, _ *mcp.CallToolRequest, input Input) (*mcp.CallToolResult, result, error) {
			out := result{Status: "ok", RequestID: rand.Text()}
			data, err := call(ctx, input)
			if err == nil {
				out.Data = data
				return nil, out, nil
			}
			out.Status, out.Code, out.Retryable = "error", "service_unavailable", readOnly
			var problem callError
			if errors.As(err, &problem) {
				out.Code = problem.code
				out.Retryable = problem.status == 429 || readOnly && problem.status >= 500
			}
			raw, _ := json.Marshal(out)
			return &mcp.CallToolResult{IsError: true, StructuredContent: json.RawMessage(raw),
				Content: []mcp.Content{&mcp.TextContent{Text: string(raw)}}}, out, nil
		})
}

type localResponse struct {
	header   http.Header
	status   int
	body     bytes.Buffer
	overflow bool
}

func (w *localResponse) Header() http.Header { return w.header }

// Keep response buffering bounded even if a shared endpoint grows.
func (w *localResponse) Write(data []byte) (int, error) {
	if w.body.Len()+len(data) > 512<<10 {
		w.overflow = true
		return 0, errors.New("tool response too large")
	}
	return w.body.Write(data)
}

func (w *localResponse) WriteHeader(status int) { w.status = status }

type object map[string]json.RawMessage

func (api caller) request(ctx context.Context, method, path string, input any, key string) (object, error) {
	token, ok := ctx.Value(sessionKey{}).(string)
	if !ok || token == "" || ctx.Err() != nil {
		return nil, context.Canceled
	}
	var body []byte
	if input != nil {
		var err error
		body, err = json.Marshal(input)
		if err != nil {
			return nil, err
		}
	}
	r, err := http.NewRequestWithContext(ctx, method, "/api/v1"+path, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	r.AddCookie(&http.Cookie{Name: "travelos_session", Value: token})
	r.Header.Set("Origin", api.origin)
	r.Header.Set("Content-Type", "application/json")
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	w := &localResponse{header: make(http.Header), status: http.StatusOK}
	api.router.ServeHTTP(w, r)
	if w.overflow || ctx.Err() != nil {
		return nil, errors.New("tool response unavailable")
	}
	var response object
	if w.status >= 400 {
		codes := map[int]string{400: "invalid_arguments", 401: "unauthenticated", 403: "forbidden", 404: "not_found",
			409: "conflict", 422: "invalid_arguments", 429: "rate_limited"}
		code, known := codes[w.status]
		if !known {
			return nil, errors.New("business API unavailable")
		}
		var problem struct{ Code string }
		if json.Unmarshal(w.body.Bytes(), &problem) == nil {
			switch problem.Code {
			case "trip_conflict", "offer_unavailable", "invalid_approval", "quote_expired", "idempotency_conflict",
				"cancellation_quote_changed", "cancellation_ineligible":
				code = problem.Code
			}
		}
		return nil, callError{w.status, code}
	}
	if w.status == http.StatusNoContent {
		return object{}, nil
	}
	if raw := bytes.TrimSpace(w.body.Bytes()); len(raw) > 0 && raw[0] == '[' && json.Valid(raw) {
		return object{"items": raw}, nil
	}
	err = json.Unmarshal(w.body.Bytes(), &response)
	return response, err
}

func selectFields(value object, keys ...string) object {
	selected := make(object)
	for _, key := range keys {
		if field, ok := value[key]; ok {
			selected[key] = field
		}
	}
	return selected
}
