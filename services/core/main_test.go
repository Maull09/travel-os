package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealth(t *testing.T) {
	tests := []struct {
		name, path string
		checkError error
		wantCheck  bool
		wantCode   int
		wantBody   string
	}{
		{"live without database", "/health/live", errors.New("database unavailable"), false, 200, "{\"status\":\"ok\"}\n"},
		{"ready", "/health/ready", nil, true, 200, "{\"status\":\"ok\"}\n"},
		{"database unavailable", "/health/ready", errors.New("internal database details"), true, 503, "{\"status\":\"unavailable\"}\n"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checked := false
			check := func(ctx context.Context) error {
				checked = true
				if _, ok := ctx.Deadline(); !ok {
					t.Error("readiness check has no deadline")
				}
				return tt.checkError
			}
			response := httptest.NewRecorder()
			healthHandler(check).ServeHTTP(response, httptest.NewRequest(http.MethodGet, tt.path, nil))
			if response.Code != tt.wantCode || response.Body.String() != tt.wantBody || checked != tt.wantCheck {
				t.Fatalf("code=%d body=%q checked=%t", response.Code, response.Body.String(), checked)
			}
		})
	}
}
