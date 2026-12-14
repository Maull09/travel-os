package commerce

import (
	"context"
	"database/sql"
	"testing"
)

func verifyOutbox(t *testing.T, db *sql.DB, service *Service, confirmedID, failedID string) {
	t.Helper()
	var count int
	sqlScan(t, db, `SELECT count(*) FROM public.outbox_events
		WHERE booking_id=$1 AND event_type IN ('booking.created','reservation.held','payment.authorized','payment.captured','booking.confirmed')`, &count, confirmedID)
	if count != 5 {
		t.Fatalf("expected five facts from confirmed booking, got %d", count)
	}

	ctx := context.Background()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback()
	if err := queuePayment(ctx, tx, failedID, "void", 350000); err != nil {
		t.Fatal(err)
	}
	var event outboxEvent
	err = tx.QueryRowContext(ctx, `SELECT e.id,e.event_type,e.booking_id,e.attempt_id,e.schema_version
		FROM public.outbox_events e JOIN public.payment_attempts a ON a.id=e.attempt_id
		WHERE e.booking_id=$1 AND a.operation='void'`, failedID).
		Scan(&event.id, &event.kind, &event.booking, &event.attempt, &event.version)
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Rollback(); err != nil {
		t.Fatal(err)
	}
	sqlScan(t, db, `SELECT (SELECT count(*) FROM public.payment_attempts WHERE id=$1)
		+(SELECT count(*) FROM public.outbox_events WHERE id=$2)`, &count, event.attempt.String, event.id)
	if count != 0 {
		t.Fatal("business write and event did not roll back together")
	}

	// Claim and consume the next committed event, then lose the transaction
	// before acknowledging it. A fresh publisher must see the same ID.
	sqlScan(t, db, `INSERT INTO public.payment_attempts (booking_id,operation,amount_idr,state)
		VALUES($1,'void',350000,'unknown') RETURNING id`, &event.attempt.String, failedID)
	sqlScan(t, db, `SELECT id FROM public.outbox_events WHERE attempt_id=$1`, &event.id, event.attempt.String)
	sqlExec(t, db, `UPDATE public.outbox_events SET available_at='-infinity' WHERE id=$1`, event.id)
	delivery, err := db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer delivery.Rollback()
	if err := delivery.QueryRowContext(ctx, `SELECT id FROM public.outbox_events WHERE id=$1 FOR UPDATE`, event.id).Scan(&event.id); err != nil {
		t.Fatal(err)
	}
	if err := receiveEvent(ctx, delivery, event); err != nil {
		t.Fatal(err)
	}
	if err := delivery.Rollback(); err != nil {
		t.Fatal(err)
	}
	sqlScan(t, db, `SELECT count(*) FROM public.inbox_events WHERE event_id=$1`, &count, event.id)
	if count != 0 {
		t.Fatal("uncommitted receipt survived interrupted delivery")
	}
	if found, err := service.publishEvent(ctx); !found || err != nil {
		t.Fatalf("publisher did not recover delivery: %v", err)
	}
	var dispatched bool
	sqlScan(t, db, `SELECT dispatch_ready FROM public.payment_attempts WHERE id=$1`, &dispatched, event.attempt.String)
	if !dispatched {
		t.Fatal("payment intent was not dispatched")
	}
	if err := service.simulate(ctx, event.attempt.String); err != nil {
		t.Fatal(err)
	}
	sqlScan(t, db, `SELECT count(*) FROM public.simulator_effects WHERE attempt_id=$1`, &count, event.attempt.String)
	if count != 0 {
		t.Fatal("unknown payment issued a new provider command")
	}

	sqlExec(t, db, `UPDATE public.payment_attempts SET dispatch_ready=false WHERE id=$1`, event.attempt.String)
	sqlExec(t, db, `UPDATE public.outbox_events SET published_at=NULL WHERE id=$1`, event.id)
	if found, err := service.publishEvent(ctx); !found || err != nil {
		t.Fatalf("duplicate delivery failed: %v", err)
	}
	sqlScan(t, db, `SELECT dispatch_ready FROM public.payment_attempts WHERE id=$1`, &dispatched, event.attempt.String)
	sqlScan(t, db, `SELECT count(*) FROM public.inbox_events WHERE event_id=$1`, &count, event.id)
	if dispatched || count != 1 {
		t.Fatal("T09: duplicate delivery reapplied the consumer effect")
	}

	var invalidID, reason string
	sqlScan(t, db, `INSERT INTO public.outbox_events(event_type,schema_version,booking_id,available_at)
		VALUES('booking.confirmed',2,$1,'-infinity') RETURNING id`, &invalidID, confirmedID)
	if found, err := service.publishEvent(ctx); !found || err != nil {
		t.Fatalf("dead-letter dispatch failed: %v", err)
	}
	sqlScan(t, db, `SELECT reason FROM public.outbox_dead_letters WHERE event_id=$1`, &reason, invalidID)
	if reason != "unsupported_event" {
		t.Fatalf("unexpected dead-letter reason %q", reason)
	}
}
