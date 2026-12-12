package commerce

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode"

	"travelos/core/identity"
)

func (s *Service) registerOperations(mux *http.ServeMux) {
	partnerScope := func(tx *sql.Tx, r *http.Request) (string, int, error) {
		partner := r.PathValue("partner")
		_, status, err := identity.PartnerKind(tx, r, partner)
		return partner, status, err
	}
	mux.HandleFunc("GET /api/v1/partners/{partner}/reservations", s.scoped(s.partnerReservations, partnerScope))
	mux.HandleFunc("GET /api/v1/partners/{partner}/reservations/{id}", s.scoped(s.partnerReservations, partnerScope))
	mux.HandleFunc("GET /api/v1/admin/{$}", s.scoped(s.dashboard, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/bookings", s.scoped(s.adminBookings, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/bookings/{id}", s.scoped(s.adminBookings, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/reconciliation", s.scoped(s.reconciliation, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/reconciliation/{id}", s.scoped(s.reconciliation, identity.AdminID))
	mux.HandleFunc("POST /api/v1/admin/reconciliation/{id}/retry", s.scoped(s.retryReconciliation, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/audit", s.scoped(s.audit, identity.AdminID))
	mux.HandleFunc("GET /api/v1/admin/incidents", s.scoped(s.incidents, identity.AdminID))
}

func offsetParam(r *http.Request) (int, error) {
	raw := r.URL.Query().Get("offset")
	if raw == "" {
		return 0, nil
	}
	offset, err := strconv.Atoi(raw)
	if err != nil || offset < 0 || offset > 10000 {
		return 0, invalid("invalid_offset")
	}
	return offset, nil
}

func operationPage(r *http.Request, tx *sql.Tx, query string, args ...any) (int, any, error) {
	offset, err := offsetParam(r)
	if err != nil {
		return 0, nil, err
	}
	rows, err := tx.QueryContext(r.Context(), query, append(args, offset)...)
	if err != nil {
		return 0, nil, err
	}
	defer rows.Close()
	items := []json.RawMessage{}
	for rows.Next() {
		var item json.RawMessage
		if err := rows.Scan(&item); err != nil {
			return 0, nil, err
		}
		items = append(items, item)
	}
	var next *int
	if len(items) > 20 {
		value := offset + 20
		next = &value
		items = items[:20]
	}
	return 200, map[string]any{"items": items, "nextOffset": next}, rows.Err()
}

func operationDetail(r *http.Request, tx *sql.Tx, query string, args ...any) (int, any, error) {
	var result json.RawMessage
	err := tx.QueryRowContext(r.Context(), query, args...).Scan(&result)
	return 200, result, err
}

// Fulfillment selects only the snapshot fields needed to serve the tenant's lines.
const fulfillment = `SELECT b.id,b.state,b.created_at,jsonb_agg(jsonb_build_object(
	'name',line->>'name','starts',line->>'starts','ends',line->>'ends','quantity',line->'quantity','unit',line->>'unit',
	'cabin',line->'selection'->>'cabin','departure',line->'departure','arrival',line->'arrival',
	'travelers',CASE WHEN o.kind='hotel' THEN jsonb_build_array(q.snapshot->'travelers'->0) ELSE q.snapshot->'travelers' END,
	'room',line->'selection'->>'room') ORDER BY item.position) AS lines
	FROM public.bookings b JOIN public.quotes q ON q.id=b.quote_id
	CROSS JOIN LATERAL jsonb_array_elements(q.snapshot->'lines') WITH ORDINALITY AS item(line,position)
	JOIN public.catalog_offers o ON o.id=(line->'selection'->>'offer')::uuid AND o.partner_id=$1
	WHERE b.state IN ('confirmed','cancel_pending','cancelled')`

func (s *Service) partnerReservations(r *http.Request, tx *sql.Tx, partner string) (int, any, error) {
	const wrap = `SELECT jsonb_build_object('id',id,'status',state,'createdAt',created_at,'lines',lines) FROM (` + fulfillment
	if id := r.PathValue("id"); id != "" {
		return operationDetail(r, tx, wrap+` AND b.id=$2 GROUP BY b.id) scoped`, partner, canonicalID(id))
	}
	return operationPage(r, tx, wrap+` AND ($2='' OR b.state=$2) GROUP BY b.id) scoped
		ORDER BY created_at DESC,id DESC LIMIT 21 OFFSET $3`, partner, r.URL.Query().Get("status"))
}

const adminBooking = `jsonb_build_object('id',b.id,'status',b.state,'holdStatus',b.hold_state,
	'createdAt',b.created_at,'totalIDR',b.total_idr,'holdExpiresAt',b.hold_expires_at)`

func (s *Service) adminBookings(r *http.Request, tx *sql.Tx, _ string) (int, any, error) {
	if id := r.PathValue("id"); id != "" {
		return operationDetail(r, tx, `SELECT `+adminBooking+` || jsonb_build_object(
			'timeline',(SELECT jsonb_agg(jsonb_build_object('status',h.state,'at',h.occurred_at) ORDER BY h.id)
				FROM public.booking_history h WHERE h.booking_id=b.id),
			'attempts',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'operation',a.operation,
				'status',a.state,'amountIDR',a.amount_idr,'requestId',a.id) ORDER BY a.created_at,a.id)
				FROM public.payment_attempts a WHERE a.booking_id=b.id),'[]'))
			FROM public.bookings b WHERE b.id=$1`, canonicalID(id))
	}
	q := r.URL.Query()
	reference := q.Get("reference")
	if reference != "" && canonicalID(reference) == "" {
		return 0, nil, invalid("invalid_reference")
	}
	day := q.Get("date")
	if _, err := time.Parse(localDate, day); day != "" && err != nil {
		return 0, nil, invalid("invalid_date")
	}
	return operationPage(r, tx, `SELECT `+adminBooking+` FROM public.bookings b
		WHERE (NULLIF($1,'') IS NULL OR b.id=NULLIF($1,'')::uuid) AND ($2='' OR b.state=$2)
		AND (NULLIF($3,'') IS NULL OR (b.created_at AT TIME ZONE 'UTC')::date=NULLIF($3,'')::date)
		ORDER BY b.created_at DESC,b.id DESC LIMIT 21 OFFSET $4`, reference, q.Get("status"), day)
}

const attemptSources = ` FROM public.payment_attempts a LEFT JOIN public.simulator_effects e ON e.attempt_id=a.id `
const attemptReason = `CASE WHEN a.state='unknown' THEN 'provider_unknown' ELSE 'worker_pending' END`
const attemptSummary = `jsonb_build_object('id',a.id,'bookingId',a.booking_id,'operation',a.operation,'status',a.state,
	'createdAt',a.created_at,'nextCheckAt',a.next_check_at,'amountIDR',a.amount_idr,
	'ageMinutes',greatest(0,floor(extract(epoch from now()-a.created_at)/60)),'reason',` + attemptReason + `)`
const eligibleAttempt = `a.state='unknown' AND e.observable_at<=clock_timestamp()`

func (s *Service) reconciliation(r *http.Request, tx *sql.Tx, _ string) (int, any, error) {
	if id := r.PathValue("id"); id != "" {
		return operationDetail(r, tx, `SELECT `+attemptSummary+` || jsonb_build_object(
			'evidence',CASE WHEN e.observable_at<=clock_timestamp() THEN CASE WHEN e.succeeded THEN 'succeeded' ELSE 'failed' END ELSE 'pending' END,
			'eligible',COALESCE(`+eligibleAttempt+`,false),
			'audit',COALESCE((SELECT jsonb_agg(jsonb_build_object('requestId',request_id,'outcome',outcome,'createdAt',created_at)
				ORDER BY created_at DESC) FROM public.reconciliation_audit WHERE attempt_id=a.id),'[]'))`+
			attemptSources+` WHERE a.id=$1`, canonicalID(id))
	}
	return operationPage(r, tx, `SELECT `+attemptSummary+attemptSources+`
		WHERE a.state IN ('intent','unknown') AND ($1='' OR a.state=$1) AND ($2='' OR $2=(`+attemptReason+`))
		ORDER BY a.created_at,a.id LIMIT 21 OFFSET $3`, r.URL.Query().Get("status"), r.URL.Query().Get("reason"))
}

func (s *Service) retryReconciliation(r *http.Request, tx *sql.Tx, actor string) (int, any, error) {
	var input struct {
		Reason string `json:"reason"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	input.Reason = strings.TrimSpace(input.Reason)
	key, id := r.Header.Get("Idempotency-Key"), canonicalID(r.PathValue("id"))
	if !validKey(key) || input.Reason == "" || len(input.Reason) > 240 || strings.ContainsFunc(input.Reason, unicode.IsControl) {
		return 0, nil, invalid("invalid_retry")
	}
	ctx := r.Context()
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,17050))`, actor+"/"+key); err != nil {
		return 0, nil, err
	}
	var priorID, priorReason, requestID, outcome string
	err := tx.QueryRowContext(ctx, `SELECT attempt_id,reason,request_id,outcome FROM public.reconciliation_audit WHERE actor_id=$1 AND operation_key=$2`, actor, key).
		Scan(&priorID, &priorReason, &requestID, &outcome)
	if err == nil {
		if priorID != id || priorReason != input.Reason {
			return 0, nil, conflict("idempotency_conflict")
		}
		return retryOutcome(requestID, outcome)
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return 0, nil, err
	}
	var eligible bool
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(`+eligibleAttempt+`,false)`+attemptSources+` WHERE a.id=$1 FOR UPDATE OF a`, id).Scan(&eligible); err != nil {
		return 0, nil, err
	}
	outcome = "ineligible"
	if eligible {
		if _, err := tx.ExecContext(ctx, `UPDATE public.payment_attempts SET next_check_at=clock_timestamp() WHERE id=$1`, id); err != nil {
			return 0, nil, err
		}
		outcome = "scheduled"
	}
	err = tx.QueryRowContext(ctx, `INSERT INTO public.reconciliation_audit(actor_id,attempt_id,operation_key,reason,outcome)
		VALUES($1,$2,$3,$4,$5) RETURNING request_id`, actor, id, key, input.Reason, outcome).Scan(&requestID)
	if err != nil {
		return 0, nil, err
	}
	return retryOutcome(requestID, outcome)
}

func retryOutcome(requestID, outcome string) (int, any, error) {
	status := http.StatusAccepted
	if outcome == "ineligible" {
		status = http.StatusConflict
	}
	return status, map[string]string{"requestId": requestID, "outcome": outcome}, nil
}

func (s *Service) audit(r *http.Request, tx *sql.Tx, _ string) (int, any, error) {
	return operationPage(r, tx, `SELECT jsonb_build_object('requestId',request_id,'actor',actor_id,'action','retry_reconciliation',
		'resource',attempt_id,'outcome',outcome,'createdAt',created_at) FROM public.reconciliation_audit
		WHERE ($1='' OR outcome=$1) ORDER BY created_at DESC,request_id DESC LIMIT 21 OFFSET $2`, r.URL.Query().Get("outcome"))
}

func (s *Service) incidents(r *http.Request, tx *sql.Tx, _ string) (int, any, error) {
	return operationPage(r, tx, `SELECT jsonb_build_object('reason',reason,'age',age,'count',count(*),'oldest',min(created_at),
		'caseId',(array_agg(id ORDER BY created_at,id))[1]) FROM (SELECT a.id,a.created_at,`+attemptReason+` AS reason,
		CASE WHEN a.created_at<=now()-interval '1 hour' THEN '1h+' ELSE 'Under 1h' END AS age
		FROM public.payment_attempts a WHERE a.state IN ('intent','unknown')) incidents
		WHERE ($1='' OR reason=$1) GROUP BY reason,age ORDER BY min(created_at),reason,age LIMIT 21 OFFSET $2`, r.URL.Query().Get("reason"))
}

func (s *Service) dashboard(r *http.Request, tx *sql.Tx, _ string) (int, any, error) {
	return operationDetail(r, tx, `SELECT jsonb_build_object(
		'pending',(SELECT count(*) FROM public.bookings WHERE state IN ('held','payment_pending','cancel_pending')),
		'recovery',(SELECT count(*) FROM public.bookings WHERE state='recovery_pending'),
		'unknown',(SELECT count(*) FROM public.payment_attempts WHERE state='unknown'))`)
}
