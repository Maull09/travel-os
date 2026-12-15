package commerce

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"travelos/core/aitools"
	"travelos/core/catalog"
	"travelos/core/identity"
	"travelos/core/trips"

	_ "github.com/jackc/pgx/v5/stdlib"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/client"
)

func disposableDB(t *testing.T) *sql.DB {
	t.Helper()
	if os.Getenv("TRAVELOS_COMMERCE_TEST_DB") != "1" {
		t.Skip("set TRAVELOS_COMMERCE_TEST_DB=1 with a migrated disposable PostgreSQL database")
	}
	db, err := sql.Open("pgx", "")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	db.SetMaxOpenConns(20)
	if err := db.Ping(); err != nil {
		t.Fatal(err)
	}
	return db
}

type catalogFixture struct {
	flight, hotel, room string
	start               time.Time
}

func setupCatalog(t *testing.T, db *sql.DB) catalogFixture {
	t.Helper()
	var f catalogFixture
	var airline, hotel string
	sqlScan(t, db, `INSERT INTO public.partners(name,kind) VALUES('Checkout Test Airline','airline') RETURNING id`, &airline)
	sqlScan(t, db, `INSERT INTO public.partners(name,kind) VALUES('Checkout Test Hotel','hotel') RETURNING id`, &hotel)
	sqlScan(t, db, `INSERT INTO public.catalog_offers(partner_id,kind,state) VALUES($1,'airline','published') RETURNING id`, &f.flight, airline)
	sqlScan(t, db, `INSERT INTO public.catalog_offers(partner_id,kind,state) VALUES($1,'hotel','published') RETURNING id`, &f.hotel, hotel)
	t.Cleanup(func() {
		sqlExec(t, db, `UPDATE public.catalog_offers SET state='archived' WHERE id IN ($1,$2)`, f.flight, f.hotel)
	})
	sqlExec(t, db, `INSERT INTO public.airports VALUES ('XQA','Checkout Origin','Asia/Jakarta'),('XQB','Checkout Destination','Asia/Makassar')
		ON CONFLICT DO NOTHING`)
	sqlScan(t, db, `SELECT ((now() AT TIME ZONE 'Asia/Makassar')::date+5)::date`, &f.start)
	sqlExec(t, db, `INSERT INTO public.flight_instances(id,flight_number,origin,destination,departure_at,arrival_at)
		VALUES($1,'QA021','XQA','XQB',($2::date+time '09:00') AT TIME ZONE 'Asia/Jakarta',
		($2::date+time '12:00') AT TIME ZONE 'Asia/Makassar')`, f.flight, f.start)
	sqlExec(t, db, `INSERT INTO public.flight_inventory(flight_instance_id,cabin,price_idr,capacity) VALUES ($1,'economy',350000,100)`, f.flight)
	sqlExec(t, db, `INSERT INTO public.properties(id,name,destination,address,timezone)
		VALUES($1,'Checkout Test Stay','XQB','Test address','Asia/Makassar')`, f.hotel)
	sqlScan(t, db, `INSERT INTO public.room_types(property_id,name,occupancy) VALUES($1,'Queen',2) RETURNING id`, &f.room, f.hotel)
	sqlExec(t, db, `INSERT INTO public.rate_plans(room_type_id,price_idr,terms) VALUES ($1,170000,'Cancel up to one day before arrival.')`, f.room)
	sqlExec(t, db, `INSERT INTO public.room_night_inventory(room_type_id,stay_date,capacity)
		SELECT $1,$2::date+offsets.day,1 FROM generate_series(-1,2) AS offsets(day)`, f.room, f.start)
	return f
}

func sqlScan(t *testing.T, db *sql.DB, query string, target any, args ...any) {
	t.Helper()
	if err := db.QueryRow(query, args...).Scan(target); err != nil {
		t.Fatal(err)
	}
}

func sqlExec(t *testing.T, db *sql.DB, query string, args ...any) {
	t.Helper()
	if _, err := db.Exec(query, args...); err != nil {
		t.Fatal(err)
	}
}

func TestPostgresHolds(t *testing.T) {
	db := disposableDB(t)
	f := setupCatalog(t, db)
	ctx, cancel := context.WithTimeout(context.Background(), 75*time.Second)
	defer cancel()
	flight := resource{"airline", f.flight, "economy", 1}
	hold := func(resources []resource) error {
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		if err := acquire(ctx, tx, resources); err != nil {
			return err
		}
		return tx.Commit()
	}
	results := make(chan error, 1000)
	var workers sync.WaitGroup
	for range cap(results) {
		workers.Go(func() { results <- hold([]resource{flight}) })
	}
	workers.Wait()
	close(results)
	var winners, shortages, unexpected int
	for err := range results {
		switch {
		case err == nil:
			winners++
		case errors.Is(err, conflict("offer_unavailable")):
			shortages++
		default:
			unexpected++
			if unexpected == 1 {
				t.Log(err)
			}
		}
	}
	var held int
	sqlScan(t, db, `SELECT held FROM public.flight_inventory WHERE flight_instance_id=$1`, &held, f.flight)
	if winners != 100 || shortages != 900 || unexpected != 0 || held != 100 {
		t.Fatalf("T01: winners=%d shortages=%d unexpected=%d held=%d", winners, shortages, unexpected, held)
	}
	sqlExec(t, db, `UPDATE public.flight_inventory SET held=0 WHERE flight_instance_id=$1`, f.flight)
	sqlExec(t, db, `UPDATE public.room_night_inventory SET sold=1 WHERE room_type_id=$1 AND stay_date=$2::date+1`, f.room, f.start)
	firstNight := resource{"hotel", f.room, f.start.Format(localDate), 1}
	secondNight := resource{"hotel", f.room, f.start.AddDate(0, 0, 1).Format(localDate), 1}
	if err := hold([]resource{flight, firstNight, secondNight}); !errors.Is(err, conflict("offer_unavailable")) {
		t.Fatalf("T02: got %v", err)
	}
	var allHeld int
	sqlScan(t, db, `SELECT (SELECT held FROM public.flight_inventory WHERE flight_instance_id=$1)
		+(SELECT sum(held) FROM public.room_night_inventory WHERE room_type_id=$2)`, &allHeld, f.flight, f.room)
	if allHeld != 0 {
		t.Fatalf("T02: partially held %d units", allHeld)
	}
}

func TestPostgresCheckout(t *testing.T) {
	db := disposableDB(t)
	f := setupCatalog(t, db)
	sqlExec(t, db, `UPDATE public.flight_inventory SET fare_conditions='Cancel for a full refund up to 24 hours before departure. Changes are permitted up to that cutoff, subject to availability and any fare difference.' WHERE flight_instance_id=$1`, f.flight)
	sqlExec(t, db, `UPDATE public.properties SET check_in_time='14:00' WHERE id=$1`, f.hotel)
	sqlExec(t, db, `UPDATE public.rate_plans SET terms=$2 WHERE room_type_id=$1`, f.room, refundableHotel)
	const origin = "http://checkout.example.test"
	const secret = "synthetic-checkout-signature-for-tests"
	mux := http.NewServeMux()
	identity.RegisterRoutes(mux, db, origin)
	trips.RegisterRoutes(mux, db, origin)
	catalog.RegisterRoutes(mux, db, origin)
	aitools.Register(mux, db, origin)
	host := os.Getenv("TRAVELOS_TEMPORAL_TEST_HOST")
	holdTTL := 6 * time.Second
	if host != "" {
		holdTTL = 20 * time.Second
	}
	service := RegisterRoutes(mux, db, Config{Origin: origin, WebhookSecret: secret, QuoteTTL: 12 * time.Second, HoldTTL: holdTTL})
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	var interruptArmed atomic.Bool
	var interrupted atomic.Bool
	var activityRetried atomic.Bool
	var temporalClient client.Client
	if host != "" {
		var err error
		temporalClient, err = client.Dial(client.Options{HostPort: host})
		if err != nil {
			cancel()
			t.Fatal(err)
		}
		defer temporalClient.Close()
	}
	go func() {
		defer close(done)
		if temporalClient != nil {
			restart := make(chan struct{})
			simulate := func(activityContext context.Context, attempt string) error {
				if err := service.simulate(activityContext, attempt); err != nil {
					return err
				}
				if !interruptArmed.Load() {
					return nil
				}
				var committed bool
				err := db.QueryRowContext(activityContext, `SELECT EXISTS(
					SELECT 1 FROM public.simulator_effects e JOIN public.payment_attempts a ON a.id=e.attempt_id
					JOIN public.bookings b ON b.id=a.booking_id
					WHERE a.id=$1 AND a.operation='capture' AND b.scenario='success')`, attempt).Scan(&committed)
				if err != nil {
					return err
				}
				if committed && interrupted.CompareAndSwap(false, true) {
					// Leave the activity open at Temporal after the simulator commits.
					// The server must time it out and deliver the same attempt again.
					close(restart)
					return activity.ErrResultPending
				}
				if committed && activity.GetInfo(activityContext).Attempt > 1 {
					activityRetried.Store(true)
				}
				return nil
			}
			firstWorker, stopFirstWorker := context.WithCancel(ctx)
			firstDone := make(chan struct{})
			go func() {
				defer close(firstDone)
				service.runTemporal(firstWorker, temporalClient, simulate)
			}()
			select {
			case <-ctx.Done():
			case <-restart:
			}
			stopFirstWorker()
			<-firstDone
			if ctx.Err() == nil {
				service.runTemporal(ctx, temporalClient, simulate)
			}
			return
		}
		service.Run(ctx)
	}()
	defer func() { cancel(); <-done }()

	call := func(method, path string, input any, cookie *http.Cookie, headers map[string]string, status int) *httptest.ResponseRecorder {
		t.Helper()
		var raw []byte
		if input != nil {
			var err error
			raw, err = json.Marshal(input)
			if err != nil {
				t.Fatal(err)
			}
		}
		req := httptest.NewRequest(method, "/api/v1"+path, bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Origin", origin)
		if cookie != nil {
			req.AddCookie(cookie)
		}
		for k, v := range headers {
			req.Header.Set(k, v)
		}
		res := httptest.NewRecorder()
		mux.ServeHTTP(res, req)
		if res.Code != status {
			t.Fatalf("%s %s got %d want %d: %s", method, path, res.Code, status, res.Body.String())
		}
		return res
	}
	login := func() *http.Cookie {
		t.Helper()
		var id string
		sqlScan(t, db, `SELECT gen_random_uuid()::text`, &id)
		email := id + "@example.test"
		const password = "synthetic booking password only"
		call("POST", "/auth/register", map[string]string{"email": email, "password": password, "displayName": "Checkout Traveler"}, nil, nil, 204)
		res := call("POST", "/auth/login", map[string]string{"email": email, "password": password}, nil, nil, 204)
		return res.Result().Cookies()[0]
	}
	owner, foreign := login(), login()
	partnerUser, admin := login(), login()
	userID := func(cookie *http.Cookie) string {
		return responseValue[struct{ ID string }](t, call("GET", "/account", nil, cookie, nil, 200)).ID
	}
	var airlineTenant, hotelTenant string
	sqlScan(t, db, `SELECT partner_id FROM public.catalog_offers WHERE id=$1`, &airlineTenant, f.flight)
	sqlScan(t, db, `SELECT partner_id FROM public.catalog_offers WHERE id=$1`, &hotelTenant, f.hotel)
	sqlExec(t, db, `INSERT INTO public.memberships(user_id,partner_id) VALUES($1,$2)`, userID(partnerUser), airlineTenant)
	sqlExec(t, db, `UPDATE public.users SET is_admin=true WHERE id=$1`, userID(admin))
	selection := map[string]any{"offer": f.flight, "cabin": "economy"}
	runTool := func(name string, args map[string]any, cookie *http.Cookie) string {
		t.Helper()
		input := map[string]any{"jsonrpc": "2.0", "method": "tools/call", "id": 1,
			"params": map[string]any{"name": name, "arguments": args}}
		return call("POST", "/mcp", input, cookie, map[string]string{
			"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-11-25",
		}, 200).Body.String()
	}
	search := runTool("search_flights", map[string]any{"origin": "XQA", "destination": "XQB", "date": f.start.Format(localDate), "adults": 1}, owner)
	if !strings.Contains(search, f.flight) {
		t.Fatalf("MCP search did not return the published fixture: %s", search)
	}
	created := runTool("create_trip_draft", map[string]any{"title": "MCP draft", "travelers": 1, "selection": selection}, owner)
	var createdReply struct {
		Result struct {
			StructuredContent struct {
				Data struct {
					ID       string `json:"id"`
					Revision int    `json:"revision"`
					Items    []struct {
						ID string `json:"id"`
					} `json:"items"`
				} `json:"data"`
			} `json:"structuredContent"`
		} `json:"result"`
	}
	if err := json.Unmarshal([]byte(created), &createdReply); err != nil {
		t.Fatal(err)
	}
	toolDraft := createdReply.Result.StructuredContent.Data
	if toolDraft.ID == "" || toolDraft.Revision != 1 || len(toolDraft.Items) != 1 {
		t.Fatalf("MCP draft was not created: %s", created)
	}
	edit := map[string]any{"trip_id": toolDraft.ID, "expected_revision": 1, "operation": "replace",
		"item_id": toolDraft.Items[0].ID, "selection": selection}
	if reply := runTool("update_itinerary", edit, foreign); !strings.Contains(reply, "not_found") {
		t.Fatalf("foreign draft edit was not rejected: %s", reply)
	}
	if reply := runTool("update_itinerary", edit, owner); !strings.Contains(reply, `"revision":2`) {
		t.Fatalf("owned draft edit did not advance its revision: %s", reply)
	}
	preview := runTool("calculate_trip_quote", map[string]any{"trip_id": toolDraft.ID, "revision": 2}, owner)
	if !strings.Contains(preview, "350000") || strings.Contains(preview, "contactEmail") {
		t.Fatalf("invalid private-data-free quote preview: %s", preview)
	}
	var previewID, previewDigest string
	if err := db.QueryRow(`SELECT id,digest FROM public.quotes WHERE trip_id=$1`, toolDraft.ID).Scan(&previewID, &previewDigest); err != nil {
		t.Fatal(err)
	}
	call("GET", "/quotes/"+previewID, nil, owner, nil, 404)
	call("POST", "/quotes/"+previewID+"/approvals", map[string]any{"digest": previewDigest, "consent": true}, owner, nil, 409)
	if reply := runTool("update_itinerary", edit, owner); !strings.Contains(reply, "trip_conflict") {
		t.Fatalf("stale revision was not rejected: %s", reply)
	}
	createTrip := func() string {
		t.Helper()
		res := call("POST", "/trips", map[string]any{"title": "Checkout test", "travelers": 1, "selection": selection}, owner, nil, 201)
		return responseValue[struct{ ID string }](t, res).ID
	}
	party := []traveler{{"Fictional", "Traveler"}}
	payload := func(revision int) map[string]any {
		return map[string]any{"revision": revision, "travelers": party, "contactEmail": "traveler@example.test"}
	}
	quoteTrip := func(id string) quote {
		t.Helper()
		return responseValue[quote](t, call("POST", "/trips/"+id+"/quotes", payload(1), owner, nil, 201))
	}
	approveQuote := func(q quote) approval {
		t.Helper()
		return responseValue[approval](t, call("POST", "/quotes/"+q.ID+"/approvals",
			map[string]any{"consent": true, "digest": q.Digest}, owner, nil, 201))
	}

	id := createTrip()
	bad := payload(1)
	bad["totalIDR"] = 1
	call("POST", "/trips/"+id+"/quotes", bad, owner, nil, 400)
	bad = payload(1)
	bad["contactEmail"] = "traveler@invalid.test"
	call("POST", "/trips/"+id+"/quotes", bad, owner, nil, 422)
	q := quoteTrip(id)
	if q.Total != 350000 || q.Currency != "IDR" || len(q.Lines) != 1 || len(q.Digest) != 64 {
		t.Fatalf("invalid quote total or review: %+v", q)
	}
	call("GET", "/quotes/"+q.ID, nil, foreign, nil, 404)
	call("POST", "/quotes/"+q.ID+"/approvals", map[string]any{"consent": true, "digest": fmt.Sprintf("%064d", 0)}, owner, nil, 409)
	approved := approveQuote(q)
	call("POST", "/quotes/"+q.ID+"/approvals", map[string]any{"consent": true, "digest": q.Digest}, owner, nil, 409)

	stale := quoteTrip(createTrip())
	staleApproval := approveQuote(stale)
	call("PATCH", "/trips/"+stale.TripID, map[string]any{"revision": 1, "title": "Changed checkout trip"}, owner, nil, 200)
	call("POST", "/bookings", bookingInput{stale.ID, staleApproval.ID, ""}, owner, map[string]string{"Idempotency-Key": "stale-revision"}, 409)
	if reply := runTool("confirm_booking", map[string]any{"quote_id": stale.ID, "approval_id": staleApproval.ID,
		"idempotency_key": "mcp-stale-approval"}, owner); !strings.Contains(reply, "trip_conflict") {
		t.Fatalf("MCP accepted a stale checkout approval: %s", reply)
	}
	repriced := quoteTrip(createTrip())
	repricedApproval := approveQuote(repriced)
	sqlExec(t, db, `UPDATE public.flight_inventory SET price_idr=360000 WHERE flight_instance_id=$1`, f.flight)
	call("POST", "/bookings", bookingInput{repriced.ID, repricedApproval.ID, ""}, owner, map[string]string{"Idempotency-Key": "stale-price"}, 409)
	originalQuote := responseValue[quote](t, call("GET", "/quotes/"+repriced.ID, nil, owner, nil, 200))
	if originalQuote.Total != repriced.Total || originalQuote.Digest != repriced.Digest {
		t.Fatal("repricing changed the immutable quote")
	}
	sqlExec(t, db, `UPDATE public.flight_inventory SET price_idr=350000 WHERE flight_instance_id=$1`, f.flight)

	incompatible := createTrip()
	stay := map[string]any{"offer": f.hotel, "room": f.room, "rooms": 1,
		"checkIn": f.start.AddDate(0, 0, -1).Format(localDate), "checkOut": f.start.AddDate(0, 0, 1).Format(localDate)}
	call("POST", "/trips/"+incompatible+"/items", map[string]any{"revision": 1, "selection": stay}, owner, nil, 200)
	call("POST", "/trips/"+incompatible+"/quotes", payload(2), owner, nil, 422)

	combined := createTrip()
	stay["checkIn"] = f.start.Format(localDate)
	stay["checkOut"] = f.start.AddDate(0, 0, 2).Format(localDate)
	call("POST", "/trips/"+combined+"/items", map[string]any{"revision": 1, "selection": stay}, owner, nil, 200)
	combinedQuote := responseValue[quote](t, call("POST", "/trips/"+combined+"/quotes", payload(2), owner, nil, 201))
	if combinedQuote.Total != 690000 || len(combinedQuote.Lines) != 2 {
		t.Fatalf("combined immutable quote did not include both room nights: %+v", combinedQuote)
	}
	combinedApproval := approveQuote(combinedQuote)
	combinedOperation := map[string]any{"quote_id": combinedQuote.ID, "approval_id": combinedApproval.ID,
		"idempotency_key": "combined-hold-and-capture"}
	if reply := runTool("confirm_booking", combinedOperation, foreign); !strings.Contains(reply, "not_found") {
		t.Fatalf("MCP accepted an approval for another customer: %s", reply)
	}
	request := runTool("confirm_booking", combinedOperation, owner)
	var combinedBooking booking
	sqlScan(t, db, `SELECT id FROM public.bookings WHERE quote_id=$1`, &combinedBooking.ID, combinedQuote.ID)
	if !strings.Contains(request, combinedBooking.ID) || !strings.Contains(runTool("confirm_booking", combinedOperation, owner), combinedBooking.ID) {
		t.Fatalf("MCP did not resolve the same booking for an approved replay: %s", request)
	}

	input := bookingInput{q.ID, approved.ID, "timeout_after_effect"}
	key := map[string]string{"Idempotency-Key": "checkout-capture-once"}
	b := responseValue[booking](t, call("POST", "/bookings", input, owner, key, 202))
	retry := responseValue[booking](t, call("POST", "/bookings", input, owner, key, 200))
	if b.ID != retry.ID {
		t.Fatal("idempotency returned another booking")
	}
	call("GET", "/bookings/"+b.ID, nil, foreign, nil, 404)
	call("GET", "/bookings/"+b.ID+"/voucher", nil, owner, nil, 409)
	call("GET", "/bookings/operation", nil, foreign, key, 404)
	if got := responseValue[booking](t, call("GET", "/bookings/operation", nil, owner, key, 200)); got.ID != b.ID {
		t.Fatal("lookup returned the wrong booking")
	}
	call("POST", "/bookings", input, foreign, key, 404)
	call("POST", "/bookings", bookingInput{q.ID, approved.ID, "decline"}, owner, key, 409)
	call("POST", "/bookings", input, owner, map[string]string{"Idempotency-Key": "repeat-approval"}, 409)

	startScenario := func(scenario string) booking {
		q := quoteTrip(createTrip())
		a := approveQuote(q)
		return responseValue[booking](t, call("POST", "/bookings", bookingInput{q.ID, a.ID, scenario}, owner,
			map[string]string{"Idempotency-Key": "scenario-" + scenario}, 202))
	}
	late := startScenario("late_capture")
	declined := startScenario("decline")
	beforeEffect := startScenario("timeout_before_effect")
	poll := func(id, state, payment string) booking {
		t.Helper()
		deadline := time.Now().Add(13 * time.Second)
		if host != "" {
			deadline = time.Now().Add(30 * time.Second)
		}
		for {
			b := responseValue[booking](t, call("GET", "/bookings/"+id, nil, owner, nil, 200))
			if b.State == state && b.Payment == payment {
				return b
			}
			if time.Now().After(deadline) {
				t.Fatalf("booking %s wanted %s/%s, got %+v", id, state, payment, b)
			}
			time.Sleep(100 * time.Millisecond)
		}
	}
	poll(b.ID, "recovery_pending", "capture:unknown")
	poll(late.ID, "recovery_pending", "capture:unknown")
	var attempt string
	sqlScan(t, db, `SELECT id FROM public.payment_attempts WHERE booking_id=$1 AND operation='capture'`, &attempt, late.ID)
	sqlExec(t, db, `UPDATE public.payment_attempts SET next_check_at=clock_timestamp()+interval '1 hour' WHERE id=$1`, attempt)
	call("GET", "/admin/bookings", nil, owner, nil, 403)
	call("GET", "/admin/", nil, nil, nil, 401)
	call("GET", "/admin/", nil, admin, nil, 200)
	call("GET", "/admin/bookings?reference="+late.ID, nil, admin, nil, 200)
	call("GET", "/admin/bookings/"+late.ID, nil, admin, nil, 200)
	call("GET", "/admin/reconciliation?status=unknown", nil, admin, nil, 200)
	call("GET", "/admin/incidents?reason=provider_unknown", nil, admin, nil, 200)
	casePath := "/admin/reconciliation/" + attempt
	call("GET", casePath, nil, admin, nil, 200)
	retryInput := map[string]string{"reason": "Verify delayed simulator evidence"}
	pendingKey := map[string]string{"Idempotency-Key": "audit-pending-001"}
	call("POST", casePath+"/retry", retryInput, owner, pendingKey, 403)
	rejected := responseValue[map[string]string](t, call("POST", casePath+"/retry", retryInput, admin, pendingKey, 409))
	if rejected["outcome"] != "ineligible" || rejected["requestId"] == "" {
		t.Fatal("pending retry was not audited")
	}
	poll(b.ID, "confirmed", "capture:succeeded")
	poll(combinedBooking.ID, "confirmed", "capture:succeeded")
	poll(declined.ID, "failed", "authorize:failed")
	poll(beforeEffect.ID, "failed", "authorize:failed")
	poll(late.ID, "expired", "capture:unknown")
	var visible time.Time
	sqlScan(t, db, `SELECT observable_at FROM public.simulator_effects WHERE attempt_id=$1`, &visible, attempt)
	time.Sleep(time.Until(visible) + 100*time.Millisecond)
	eligibleKey := map[string]string{"Idempotency-Key": "audit-schedule-001"}
	firstRetry := responseValue[map[string]string](t, call("POST", casePath+"/retry", retryInput, admin, eligibleKey, 202))
	secondRetry := responseValue[map[string]string](t, call("POST", casePath+"/retry", retryInput, admin, eligibleKey, 202))
	if firstRetry["requestId"] == "" || firstRetry["requestId"] != secondRetry["requestId"] {
		t.Fatal("admin retry changed its request ID")
	}
	call("POST", casePath+"/retry", map[string]string{"reason": "Changed reason"}, admin, eligibleKey, 409)
	if res := call("GET", "/admin/audit?outcome=scheduled", nil, admin, nil, 200); !strings.Contains(res.Body.String(), firstRetry["requestId"]) {
		t.Fatal("audit did not contain scheduled retry")
	}
	var event string
	sqlScan(t, db, `SELECT gen_random_uuid()::text`, &event)
	notice := map[string]string{"event_id": event, "attempt_id": attempt}
	call("POST", "/webhooks/payment", notice, nil, nil, 401)
	call("POST", "/webhooks/payment", notice, nil, signedHeaders(secret, notice), 204)
	call("POST", "/webhooks/payment", notice, nil, signedHeaders(secret, notice), 204)
	terminal := poll(late.ID, "expired", "refund:succeeded")
	if terminal.HoldState != "released" {
		t.Fatal("late capture resurrected the hold")
	}

	var count int
	sqlScan(t, db, `SELECT count(*) FROM public.simulator_effects e JOIN public.payment_attempts p ON p.id=e.attempt_id
		WHERE p.booking_id=$1 AND p.operation='capture' AND e.succeeded`, &count, b.ID)
	if count != 1 {
		t.Fatalf("T06: recorded %d successful captures", count)
	}
	sqlScan(t, db, `SELECT count(*) FROM public.payment_attempts WHERE booking_id=$1 AND operation='refund' AND amount_idr=350000`, &count, late.ID)
	if count != 1 {
		t.Fatalf("T07: recorded %d compensating refunds", count)
	}
	sqlScan(t, db, `SELECT held*100+sold FROM public.flight_inventory WHERE flight_instance_id=$1`, &count, f.flight)
	if count != 2 {
		t.Fatalf("expected two sold seats and no stranded holds, encoded counts=%d", count)
	}
	sqlScan(t, db, `SELECT sum(held*100+sold) FROM public.room_night_inventory WHERE room_type_id=$1`, &count, f.room)
	if count != 2 {
		t.Fatalf("expected two sold room nights and no stranded holds, encoded counts=%d", count)
	}
	bookingPath := "/bookings/" + combinedBooking.ID
	if reply := runTool("get_booking_details", map[string]any{"booking_id": combinedBooking.ID}, foreign); !strings.Contains(reply, "not_found") {
		t.Fatalf("foreign booking was not rejected by MCP: %s", reply)
	}
	if reply := runTool("get_cancellation_policy", map[string]any{"booking_id": combinedBooking.ID}, owner); !strings.Contains(reply, `"cancellationEligible":true`) {
		t.Fatalf("owner did not receive the applicable policy: %s", reply)
	}
	upcoming := call("GET", "/bookings?filter=upcoming", nil, owner, nil, 200)
	if !strings.Contains(upcoming.Body.String(), combinedBooking.ID) {
		t.Fatal("upcoming booking is missing")
	}
	detail := responseValue[bookingDetail](t, call("GET", bookingPath, nil, owner, nil, 200))
	if len(detail.Events) < 2 || !detail.Eligible {
		t.Fatalf("confirmed booking missing history or cancellation eligibility: %+v", detail)
	}
	call("GET", bookingPath+"/voucher", nil, foreign, nil, 404)
	if voucher := call("GET", bookingPath+"/voucher", nil, owner, nil, 200); !strings.Contains(voucher.Body.String(), combinedBooking.ID) || voucher.Header().Get("Content-Disposition") == "" {
		t.Fatal("missing downloadable voucher")
	}
	airlinePath := "/partners/" + airlineTenant + "/reservations"
	call("GET", airlinePath, nil, partnerUser, nil, 200)
	fulfillment := call("GET", airlinePath+"/"+combinedBooking.ID, nil, partnerUser, nil, 200).Body.String()
	for _, private := range []string{"Checkout Test Stay", "contactEmail", "payment", "350000"} {
		if strings.Contains(fulfillment, private) {
			t.Fatalf("partner view leaked %s", private)
		}
	}
	call("GET", "/partners/"+hotelTenant+"/reservations/"+combinedBooking.ID, nil, partnerUser, nil, 404)
	call("POST", "/bookings/"+declined.ID+"/cancellation-quote", struct{}{}, owner, nil, 409)
	call("POST", bookingPath+"/cancellation-quote", struct{}{}, foreign, nil, 404)
	refund := responseValue[cancellation](t, call("POST", bookingPath+"/cancellation-quote", struct{}{}, owner, nil, 201))
	if refund.Refund != combinedQuote.Total {
		t.Fatal("refund differs from original capture")
	}
	call("POST", bookingPath+"/cancellations", map[string]any{"quoteId": refund.ID, "consent": false}, owner, nil, 422)
	approvedRefund := map[string]any{"quoteId": refund.ID, "consent": true}
	const cancelKey = "approved-cancellation-test"
	cancellationArgs := map[string]any{"booking_id": combinedBooking.ID, "approval_id": refund.ID, "idempotency_key": cancelKey}
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, "invalid_approval") {
		t.Fatalf("refund quote alone authorized cancellation: %s", reply)
	}
	headers := map[string]string{"Idempotency-Key": cancelKey}
	grant := responseValue[approval](t, call("POST", bookingPath+"/cancellation-approvals", approvedRefund, owner, headers, 201))
	cancellationArgs["approval_id"] = grant.ID
	sqlExec(t, db, `UPDATE public.booking_cancellations SET expires_at=clock_timestamp() WHERE booking_id=$1`, combinedBooking.ID)
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, "cancellation_quote_changed") {
		t.Fatalf("expired cancellation approval was accepted: %s", reply)
	}
	refund = responseValue[cancellation](t, call("POST", bookingPath+"/cancellation-quote", struct{}{}, owner, nil, 201))
	approvedRefund["quoteId"] = refund.ID
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, "invalid_approval") {
		t.Fatalf("new quote did not invalidate the prior approval: %s", reply)
	}
	grant = responseValue[approval](t, call("POST", bookingPath+"/cancellation-approvals", approvedRefund, owner, headers, 201))
	cancellationArgs["approval_id"] = grant.ID
	if reply := runTool("cancel_booking", cancellationArgs, foreign); !strings.Contains(reply, "not_found") {
		t.Fatalf("foreign cancellation grant was accepted: %s", reply)
	}
	cancellationArgs["idempotency_key"] = "another-cancellation-key"
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, "invalid_approval") {
		t.Fatalf("cancellation accepted a changed operation key: %s", reply)
	}
	cancellationArgs["idempotency_key"] = cancelKey
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, "cancel_pending") {
		t.Fatalf("customer-approved cancellation was not queued: %s", reply)
	}
	poll(combinedBooking.ID, "cancelled", "refund:succeeded")
	if reply := runTool("cancel_booking", cancellationArgs, owner); !strings.Contains(reply, `"status":"cancelled"`) {
		t.Fatalf("approved cancellation replay did not return final status: %s", reply)
	}
	call("POST", bookingPath+"/cancellations", approvedRefund, owner, nil, 200)
	call("GET", bookingPath+"/voucher", nil, owner, nil, 409)
	sqlScan(t, db, `SELECT count(*) FROM public.payment_attempts WHERE booking_id=$1 AND operation='refund' AND amount_idr=$2`, &count, combinedBooking.ID, combinedQuote.Total)
	if count != 1 {
		t.Fatalf("T15: expected one full refund, got %d", count)
	}
	sqlScan(t, db, `SELECT sum(held+sold) FROM public.room_night_inventory WHERE room_type_id=$1`, &count, f.room)
	if count != 0 {
		t.Fatal("T15: cancellation did not release both room nights")
	}

	var otherAttempt string
	sqlScan(t, db, `SELECT id FROM public.payment_attempts WHERE booking_id=$1 AND operation='refund'`, &otherAttempt, late.ID)
	notice["attempt_id"] = otherAttempt
	call("POST", "/webhooks/payment", notice, nil, signedHeaders(secret, notice), 409)

	if host != "" {
		// Keep the worker interruption independent of the transient status
		// assertions for the other bookings.
		interruptArmed.Store(true)
		crashBooking := startScenario("success")
		poll(crashBooking.ID, "confirmed", "capture:succeeded")
		sqlScan(t, db, `SELECT count(*) FROM public.simulator_effects e JOIN public.payment_attempts p ON p.id=e.attempt_id
			WHERE p.booking_id=$1 AND p.operation='capture' AND e.succeeded`, &count, crashBooking.ID)
		if !interrupted.Load() || !activityRetried.Load() || count != 1 {
			t.Fatalf("T08: interrupted=%t retried=%t successful capture effects=%d", interrupted.Load(), activityRetried.Load(), count)
		}
	}

	// Use a fresh short quote to exercise the expiry path without changing the
	// immutable snapshot or relying on a manually edited database row.
	service.QuoteTTL = 2 * time.Second
	expiring := quoteTrip(createTrip())
	shortApproval := approveQuote(expiring)
	time.Sleep(time.Until(expiring.Expires) + 100*time.Millisecond)
	call("POST", "/bookings", bookingInput{expiring.ID, shortApproval.ID, ""}, owner,
		map[string]string{"Idempotency-Key": "expired-approved-quote"}, 409)
	call("POST", "/quotes/"+expiring.ID+"/approvals", map[string]any{"consent": true, "digest": expiring.Digest}, owner, nil, 409)
	sqlScan(t, db, `SELECT count(*) FROM public.bookings WHERE quote_id=$1`, &count, expiring.ID)
	if count != 0 {
		t.Fatal("T05: expired quote created a booking")
	}
	cancel()
	<-done
	verifyOutbox(t, db, service, b.ID, declined.ID)
}

func responseValue[T any](t *testing.T, res *httptest.ResponseRecorder) T {
	t.Helper()
	var value T
	if err := json.Unmarshal(res.Body.Bytes(), &value); err != nil {
		t.Fatal(err)
	}
	return value
}

func signedHeaders(secret string, payload map[string]string) map[string]string {
	raw, _ := json.Marshal(payload)
	stamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(stamp + "."))
	mac.Write(raw)
	return map[string]string{"X-Payment-Timestamp": stamp, "X-Payment-Signature": hex.EncodeToString(mac.Sum(nil))}
}

func TestWebhookSignature(t *testing.T) {
	const secret = "synthetic-test-signing-secret"
	payload := map[string]string{"event_id": "test-event", "attempt_id": "test-attempt"}
	headers := signedHeaders(secret, payload)
	raw, _ := json.Marshal(payload)
	stamp, signature := headers["X-Payment-Timestamp"], headers["X-Payment-Signature"]
	now := time.Now()
	if !validSignature(secret, stamp, signature, raw, now) {
		t.Fatal("the original signed body must verify")
	}
	for _, changed := range []struct {
		secret string
		raw    []byte
		now    time.Time
	}{
		{"different", raw, now},
		{secret, []byte(`{"event_id":"changed"}`), now},
		{secret, raw, now.Add(6 * time.Minute)},
	} {
		if validSignature(changed.secret, stamp, signature, changed.raw, changed.now) {
			t.Fatal("an altered or expired event verified")
		}
	}
}
