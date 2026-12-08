package identity

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestIdentityRejectsUntrustedRequests(t *testing.T) {
	const origin = "http://127.0.0.1:3000"
	router := http.NewServeMux()
	RegisterRoutes(router, nil, origin)

	for _, test := range []struct {
		name, method, path, origin, payload string
		status                              int
	}{
		{"anonymous profile", "GET", "/api/v1/account", "", "", 401},
		{"missing origin", "DELETE", "/api/v1/auth/session", "", "", 403},
		{"foreign origin", "POST", "/api/v1/auth/login", "http://outside.example.test", "{}", 403},
		{"self-assigned role", "POST", "/api/v1/auth/register", origin, `{"admin":true}`, 400},
		{"invalid credentials", "POST", "/api/v1/auth/login", origin, `{"email":"bad","password":""}`, 401},
		{"short registration password", "POST", "/api/v1/auth/register", origin, `{"email":"demo@example.test","displayName":"Demo","password":"short"}`, 422},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(test.method, test.path, strings.NewReader(test.payload))
			request.Header.Set("Origin", test.origin)
			request.Header.Set("Content-Type", "application/json")
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("got %d, want %d (%s)", response.Code, test.status, response.Body)
			}
		})
	}
}
