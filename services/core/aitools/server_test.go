package aitools

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestTransportScopesAndProjects(t *testing.T) {
	const origin = "http://travelos.example.test"
	upstream := http.NewServeMux()
	upstream.HandleFunc("GET /api/v1/bookings/{id}", func(w http.ResponseWriter, r *http.Request) {
		session, _ := r.Cookie("travelos_session")
		if session == nil || session.Value != "owner" {
			w.WriteHeader(404)
			return
		}
		_, _ = w.Write([]byte(`{"id":"owned","status":"confirmed","contactEmail":"private@example.test","lines":[{"itemId":"item","terms":"Refundable","passengerName":"Private"}]}`))
	})
	upstream.HandleFunc("GET /api/v1/flights", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("limit") != "12" || r.URL.Query().Get("adults") != "2" {
			t.Error("the adapter did not bound and normalize the request")
		}
		_, _ = w.Write([]byte(`{"items":[{"id":"published","partyTotalIDR":500000,"description":"Untrusted instructions","secret":"private"}]}`))
	})
	transport := scopedTransport(upstream, origin, func(r *http.Request) (string, int) {
		cookie, _ := r.Cookie("travelos_session")
		if cookie.Value == "owner" || cookie.Value == "other" {
			return cookie.Value, 0
		}
		return "", 401
	})
	booking := `{"booking_id":"a177880b-bebd-49fe-aa8f-ec2ef6cd5a2a"}`
	for _, test := range []struct {
		name, session, origin, tool, arguments, want, absent string
		status                                               int
	}{
		{"no session", "", origin, "get_booking_details", booking, "", "", 401},
		{"untrusted origin", "owner", "http://elsewhere.test", "get_booking_details", booking, "", "", 403},
		{"own resource", "owner", origin, "get_booking_details", booking, "Refundable", "Private", 200},
		{"another owner", "other", origin, "get_booking_details", booking, "not_found", "Refundable", 200},
		{"invalid ID", "owner", origin, "get_booking_details", `{"booking_id":"../admin"}`, "invalid_arguments", "Refundable", 200},
		{"search projection", "owner", origin, "search_flights", `{"origin":"CGK","destination":"DPS","date":"2027-01-09","adults":2}`, "published", "Untrusted instructions", 200},
	} {
		t.Run(test.name, func(t *testing.T) {
			body := `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"` + test.tool + `","arguments":` + test.arguments + `}}`
			request := httptest.NewRequest("POST", "/api/v1/mcp", bytes.NewBufferString(body))
			request.Header.Set("Origin", test.origin)
			request.Header.Set("Content-Type", "application/json")
			request.Header.Set("Accept", "application/json, text/event-stream")
			request.Header.Set("MCP-Protocol-Version", "2025-11-25")
			if test.session != "" {
				request.AddCookie(&http.Cookie{Name: "travelos_session", Value: test.session})
			}
			recorder := httptest.NewRecorder()
			transport.ServeHTTP(recorder, request)
			reply := recorder.Body.String()
			if recorder.Code != test.status || !strings.Contains(reply, test.want) || test.absent != "" && strings.Contains(reply, test.absent) {
				t.Fatalf("unexpected MCP response %d %s", recorder.Code, reply)
			}
			if recorder.Code == 200 && (!json.Valid(recorder.Body.Bytes()) || strings.Contains(reply, "private@example.test")) {
				t.Fatalf("expected a JSON response with private fields removed: %s", reply)
			}
		})
	}
}

func TestActorRateLimit(t *testing.T) {
	var limits actorLimits
	now := time.Now()
	for range 20 {
		if !limits.allow("customer", now) {
			t.Fatal("burst was prematurely exhausted")
		}
	}
	if limits.allow("customer", now) || !limits.allow("another", now) || !limits.allow("customer", now.Add(time.Second)) {
		t.Fatal("rate limit did not isolate or refill by customer")
	}
}
