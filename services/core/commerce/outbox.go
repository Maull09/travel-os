package commerce

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"time"
)

const checkoutConsumer = "checkout"

var unsupportedEvent = errors.New("unsupported outbox event")

type outboxEvent struct {
	id, kind, booking string
	attempt           sql.NullString
	version, failures int
}

func receiveEvent(ctx context.Context, tx *sql.Tx, event outboxEvent) error {
	if event.version != 1 {
		return unsupportedEvent
	}
	switch event.kind {
	case "booking.created", "reservation.held", "reservation.expired", "booking.confirmed", "booking.cancelled",
		"payment.requested", "payment.unknown", "payment.authorized", "payment.captured", "payment.failed",
		"payment.voided", "refund.completed":
	default:
		return unsupportedEvent
	}
	receipt, err := tx.ExecContext(ctx, `INSERT INTO public.inbox_events(consumer,event_id)
		VALUES($1,$2) ON CONFLICT DO NOTHING`, checkoutConsumer, event.id)
	if err != nil {
		return err
	}
	count, err := receipt.RowsAffected()
	if err != nil || count == 0 || event.kind != "payment.requested" {
		return err
	}
	if !event.attempt.Valid {
		return unsupportedEvent
	}
	result, err := tx.ExecContext(ctx, `UPDATE public.payment_attempts SET dispatch_ready=true
		WHERE id=$1 AND booking_id=$2`, event.attempt.String, event.booking)
	if err != nil {
		return err
	}
	count, err = result.RowsAffected()
	if err == nil && count != 1 {
		return unsupportedEvent
	}
	return err
}

func (s *Service) publishEvent(ctx context.Context) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var event outboxEvent
	err = tx.QueryRowContext(ctx, `SELECT id,event_type,booking_id,attempt_id,schema_version,failures
		FROM public.outbox_events WHERE published_at IS NULL AND dead_lettered_at IS NULL
		AND available_at <= clock_timestamp() ORDER BY available_at,aggregate_version
		LIMIT 1 FOR UPDATE SKIP LOCKED`).
		Scan(&event.id, &event.kind, &event.booking, &event.attempt, &event.version, &event.failures)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if _, err := tx.ExecContext(ctx, "SAVEPOINT delivery"); err != nil {
		return false, err
	}
	if err := receiveEvent(ctx, tx, event); err != nil {
		if _, rollbackErr := tx.ExecContext(ctx, "ROLLBACK TO SAVEPOINT delivery"); rollbackErr != nil {
			return false, rollbackErr
		}
		if err := recordDeliveryFailure(ctx, tx, event, err); err != nil {
			return false, err
		}
	} else if _, err := tx.ExecContext(ctx, `UPDATE public.outbox_events SET published_at=clock_timestamp() WHERE id=$1`, event.id); err != nil {
		return false, err
	}
	return true, tx.Commit()
}

func recordDeliveryFailure(ctx context.Context, tx *sql.Tx, event outboxEvent, failure error) error {
	const maxFailures = 5
	failures := event.failures + 1
	reason := "consumer_error"
	if errors.Is(failure, unsupportedEvent) {
		reason = "unsupported_event"
	} else if failures < maxFailures {
		delay := 1 << (failures - 1)
		_, err := tx.ExecContext(ctx, `UPDATE public.outbox_events SET failures=$2,
			available_at=clock_timestamp()+$3::int * interval '1 second' WHERE id=$1`, event.id, failures, delay)
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO public.outbox_dead_letters(event_id,reason) VALUES($1,$2)`, event.id, reason); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `UPDATE public.outbox_events SET failures=$2,dead_lettered_at=clock_timestamp() WHERE id=$1`, event.id, failures)
	return err
}

func (s *Service) publishReadyEvents(ctx context.Context) {
	batch, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	for range 64 {
		more, err := s.publishEvent(batch)
		if err != nil && ctx.Err() == nil {
			log.Print("commerce outbox delivery interrupted")
		}
		if err != nil || !more {
			return
		}
	}
}
