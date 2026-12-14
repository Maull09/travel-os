package commerce

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log"
	"time"
)

type reservation struct {
	ID        string
	HoldState string
	Expires   time.Time
	Resources json.RawMessage
}

type paymentJob struct {
	reservation
	Attempt, Operation, AttemptState, Scenario string
	Total                                      int64
	ApprovalExpires                            time.Time
}

func loadJob(ctx context.Context, tx *sql.Tx, attempt string) (paymentJob, error) {
	var job paymentJob
	err := tx.QueryRowContext(ctx, `SELECT b.id,b.hold_state,b.hold_expires_at,b.resources,a.id,a.operation,a.state,
		b.scenario,a.amount_idr,p.expires_at FROM public.payment_attempts a JOIN public.bookings b ON b.id=a.booking_id
		JOIN public.checkout_approvals p ON p.id=b.approval_id WHERE a.id=$1 FOR UPDATE OF b,a`, attempt).
		Scan(&job.ID, &job.HoldState, &job.Expires, &job.Resources, &job.Attempt, &job.Operation, &job.AttemptState,
			&job.Scenario, &job.Total, &job.ApprovalExpires)
	return job, err
}

func queuePayment(ctx context.Context, tx *sql.Tx, bookingID, operation string, amount int64) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO public.payment_attempts(booking_id,operation,amount_idr)
		VALUES($1,$2,$3) ON CONFLICT(booking_id,operation) DO NOTHING`, bookingID, operation, amount)
	return err
}

func (j paymentJob) pending() bool { return j.AttemptState == "intent" || j.AttemptState == "unknown" }
func (j paymentJob) requiresHold() bool {
	return j.Operation == "authorize" || j.Operation == "capture"
}

type effect struct {
	Succeeded      bool
	At, Observable time.Time
}

func simulatedEffect(job paymentJob, now time.Time) effect {
	result := effect{Succeeded: true, At: now, Observable: now}
	switch {
	case job.Operation == "authorize" && job.Scenario == "decline":
		result.Succeeded = false
	case job.Operation == "authorize" && job.Scenario == "timeout_before_effect":
		result.Succeeded = false
		result.Observable = now.Add(2 * time.Second)
	case job.Operation == "capture" && job.Scenario == "timeout_after_effect":
		result.Observable = now.Add(3 * time.Second)
	case job.Operation == "capture" && job.Scenario == "late_capture":
		result.At = job.Expires.Add(time.Second)
		result.Observable = result.At
	}
	return result
}

// The simulator commits independently. A worker crash after this commit is
// recovered by reading the same attempt ID, never by creating a second charge.
func (s *Service) simulate(ctx context.Context, id string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	job, err := loadJob(ctx, tx, id)
	if err != nil {
		return err
	}
	if job.AttemptState != "intent" {
		return nil
	}
	var recorded bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM public.simulator_effects WHERE attempt_id=$1)`,
		id).Scan(&recorded); err != nil {
		return err
	}
	if recorded {
		return nil
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return err
	}
	if job.requiresHold() && (job.HoldState != "active" || !now.Before(job.Expires) ||
		job.Operation == "authorize" && !now.Before(job.ApprovalExpires)) {
		return nil
	}
	result := simulatedEffect(job, now)
	if _, err := tx.ExecContext(ctx, `INSERT INTO public.simulator_effects(attempt_id,succeeded,effect_at,observable_at)
		VALUES($1,$2,$3,$4) ON CONFLICT(attempt_id) DO NOTHING`, id, result.Succeeded, result.At, result.Observable); err != nil {
		return err
	}
	return tx.Commit()
}

func setAttempt(ctx context.Context, tx *sql.Tx, id, state string) error {
	_, err := tx.ExecContext(ctx, `UPDATE public.payment_attempts SET state=$2,next_check_at=clock_timestamp()+interval '1 second' WHERE id=$1`, id, state)
	return err
}

func setBooking(ctx context.Context, tx *sql.Tx, id, state, holdState string) error {
	_, err := tx.ExecContext(ctx, `UPDATE public.bookings SET state=$2,hold_state=$3 WHERE id=$1`, id, state, holdState)
	return err
}

func release(ctx context.Context, tx *sql.Tx, b reservation, state string) error {
	if b.HoldState != "active" {
		return nil
	}
	if err := disposeHold(ctx, tx, b, false); err != nil {
		return err
	}
	return setBooking(ctx, tx, b.ID, state, "released")
}

// reconcile uses provider evidence for both polling and an authenticated webhook.
func reconcile(ctx context.Context, tx *sql.Tx, job paymentJob, notification bool) error {
	if !job.pending() {
		return nil
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return err
	}
	if job.HoldState == "active" && !now.Before(job.Expires) {
		if err := release(ctx, tx, job.reservation, "expired"); err != nil {
			return err
		}
		job.HoldState = "released"
	}
	var succeeded bool
	var visible time.Time
	err = tx.QueryRowContext(ctx, `SELECT succeeded,observable_at FROM public.simulator_effects WHERE attempt_id=$1`, job.Attempt).
		Scan(&succeeded, &visible)
	if errors.Is(err, sql.ErrNoRows) {
		if notification {
			return conflict("provider_pending")
		}
		if job.requiresHold() && (job.HoldState != "active" ||
			job.Operation == "authorize" && !now.Before(job.ApprovalExpires)) {
			if err := release(ctx, tx, job.reservation, "expired"); err != nil {
				return err
			}
			if err := setAttempt(ctx, tx, job.Attempt, "cancelled"); err != nil {
				return err
			}
			if job.Operation == "capture" {
				return queuePayment(ctx, tx, job.ID, "void", job.Total)
			}
			return nil
		}
		return setAttempt(ctx, tx, job.Attempt, job.AttemptState)
	}
	if err != nil {
		return err
	}
	if now.Before(visible) {
		if notification {
			return conflict("provider_pending")
		}
		if err := setAttempt(ctx, tx, job.Attempt, "unknown"); err != nil {
			return err
		}
		if job.requiresHold() && job.HoldState == "active" {
			return setBooking(ctx, tx, job.ID, "recovery_pending", "active")
		}
		return nil
	}
	state := "failed"
	if succeeded {
		state = "succeeded"
	}
	if err := setAttempt(ctx, tx, job.Attempt, state); err != nil {
		return err
	}
	switch job.Operation {
	case "authorize":
		if !succeeded {
			return release(ctx, tx, job.reservation, "failed")
		}
		if job.HoldState != "active" {
			return queuePayment(ctx, tx, job.ID, "void", job.Total)
		}
		if err := setBooking(ctx, tx, job.ID, "payment_pending", "active"); err != nil {
			return err
		}
		return queuePayment(ctx, tx, job.ID, "capture", job.Total)
	case "capture":
		if !succeeded {
			if err := release(ctx, tx, job.reservation, "failed"); err != nil {
				return err
			}
			return queuePayment(ctx, tx, job.ID, "void", job.Total)
		}
		if job.HoldState != "active" {
			return queuePayment(ctx, tx, job.ID, "refund", job.Total)
		}
		if _, err := tx.ExecContext(ctx, "SAVEPOINT captured_inventory"); err != nil {
			return err
		}
		if err := disposeHold(ctx, tx, job.reservation, true); err != nil {
			return err
		}
		confirmedAt, err := clock(ctx, tx)
		if err != nil {
			return err
		}
		if !confirmedAt.Before(job.Expires) {
			if _, err := tx.ExecContext(ctx, "ROLLBACK TO SAVEPOINT captured_inventory"); err != nil {
				return err
			}
			if err := release(ctx, tx, job.reservation, "expired"); err != nil {
				return err
			}
			return queuePayment(ctx, tx, job.ID, "refund", job.Total)
		}
		return setBooking(ctx, tx, job.ID, "confirmed", "sold")
	case "refund":
		if succeeded && job.HoldState == "sold" {
			return finishCancellation(ctx, tx, job.reservation)
		}
	}
	return nil
}

func (s *Service) process(ctx context.Context, attempt string) error {
	if err := s.simulate(ctx, attempt); err != nil {
		return err
	}
	return s.reconcileAttempt(ctx, attempt)
}

func (s *Service) reconcileAttempt(ctx context.Context, attempt string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	job, err := loadJob(ctx, tx, attempt)
	if err != nil {
		return err
	}
	if err := reconcile(ctx, tx, job, false); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Service) expireOne(ctx context.Context) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	var b reservation
	err = tx.QueryRowContext(ctx, `SELECT id,hold_state,hold_expires_at,resources FROM public.bookings
		WHERE hold_state='active' AND hold_expires_at<=clock_timestamp()
		ORDER BY hold_expires_at,id LIMIT 1 FOR UPDATE SKIP LOCKED`).Scan(&b.ID, &b.HoldState, &b.Expires, &b.Resources)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if err := release(ctx, tx, b, "expired"); err != nil {
		return false, err
	}
	return true, tx.Commit()
}

func (s *Service) dueAttempts(ctx context.Context) ([]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM public.payment_attempts
		WHERE dispatch_ready AND state IN ('intent','unknown') AND next_check_at<=clock_timestamp()
		ORDER BY next_check_at,id LIMIT 64`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var attempts []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		attempts = append(attempts, id)
	}
	return attempts, rows.Err()
}

func (s *Service) Run(ctx context.Context) {
	s.runLoop(ctx, s.processDuePayments)
}

func (s *Service) runLoop(ctx context.Context, process func(context.Context)) {
	ticker := time.NewTicker(500 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.publishReadyEvents(ctx)
			s.expireDueHolds(ctx)
			process(ctx)
		}
	}
}

func (s *Service) expireDueHolds(ctx context.Context) {
	for i := 0; i < 16 && ctx.Err() == nil; i++ {
		task, cancel := context.WithTimeout(ctx, 2*time.Second)
		expired, err := s.expireOne(task)
		cancel()
		if err != nil {
			log.Print("commerce hold expiry retry")
		}
		if err != nil || !expired {
			break
		}
	}
}

func (s *Service) processDuePayments(ctx context.Context) {
	query, stopQuery := context.WithTimeout(ctx, 2*time.Second)
	attempts, err := s.dueAttempts(query)
	stopQuery()
	if err != nil {
		if ctx.Err() == nil {
			log.Print("commerce payment queue retry")
		}
		return
	}
	for _, attempt := range attempts {
		if ctx.Err() != nil {
			return
		}
		task, cancel := context.WithTimeout(ctx, 2*time.Second)
		err := s.process(task, attempt)
		cancel()
		if err != nil && ctx.Err() == nil {
			log.Print("commerce payment attempt retry")
		}
	}
}
