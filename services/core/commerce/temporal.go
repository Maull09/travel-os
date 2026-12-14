package commerce

import (
	"context"
	"database/sql"
	"errors"
	"log"
	"time"

	enumspb "go.temporal.io/api/enums/v1"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/client"
	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/worker"
	"go.temporal.io/sdk/workflow"
)

const (
	bookingQueue     = "travelos-booking-v1"
	bookingWorkflow  = "TravelOSBookingV1"
	selectAttempt    = "SelectPaymentAttempt"
	simulatePayment  = "SimulatePayment"
	reconcilePayment = "ReconcilePayment"
)

type workflowAttempt struct {
	ID      string
	Pending bool
}

func runBookingWorkflow(ctx workflow.Context, bookingID string) error {
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout:    5 * time.Second,
		ScheduleToCloseTimeout: 30 * time.Second,
		RetryPolicy: &temporal.RetryPolicy{
			InitialInterval: time.Second, MaximumInterval: 4 * time.Second, MaximumAttempts: 4,
		},
	})
	for range 100 {
		var attempt workflowAttempt
		if err := workflow.ExecuteActivity(ctx, selectAttempt, bookingID).Get(ctx, &attempt); err != nil {
			return err
		}
		if !attempt.Pending {
			return nil
		}
		if attempt.ID == "" {
			if err := workflow.Sleep(ctx, time.Second); err != nil {
				return err
			}
			continue
		}
		if err := workflow.ExecuteActivity(ctx, simulatePayment, attempt.ID).Get(ctx, nil); err != nil {
			return err
		}
		if err := workflow.ExecuteActivity(ctx, reconcilePayment, attempt.ID).Get(ctx, nil); err != nil {
			return err
		}
	}
	return workflow.NewContinueAsNewError(ctx, bookingWorkflow, bookingID)
}

func (s *Service) nextWorkflowAttempt(ctx context.Context, bookingID string) (workflowAttempt, error) {
	var result workflowAttempt
	err := s.db.QueryRowContext(ctx, `SELECT
		CASE WHEN dispatch_ready AND next_check_at<=clock_timestamp() THEN id::text ELSE '' END
		FROM public.payment_attempts WHERE booking_id=$1 AND state IN ('intent','unknown')
		ORDER BY dispatch_ready DESC,next_check_at,id LIMIT 1`, bookingID).Scan(&result.ID)
	if errors.Is(err, sql.ErrNoRows) {
		return result, nil
	}
	result.Pending = err == nil
	return result, err
}

func (s *Service) workflowWorker(temporalClient client.Client, simulate func(context.Context, string) error) worker.Worker {
	w := worker.New(temporalClient, bookingQueue, worker.Options{WorkerStopTimeout: 5 * time.Second})
	w.RegisterWorkflowWithOptions(runBookingWorkflow, workflow.RegisterOptions{Name: bookingWorkflow})
	w.RegisterActivityWithOptions(s.nextWorkflowAttempt, activity.RegisterOptions{Name: selectAttempt})
	w.RegisterActivityWithOptions(simulate, activity.RegisterOptions{Name: simulatePayment})
	w.RegisterActivityWithOptions(s.reconcileAttempt, activity.RegisterOptions{Name: reconcilePayment})
	return w
}

func (s *Service) RunTemporal(ctx context.Context, host string) error {
	temporalClient, err := client.NewLazyClient(client.Options{HostPort: host})
	if err != nil {
		return err
	}
	defer temporalClient.Close()
	s.runTemporal(ctx, temporalClient, s.simulate)
	return nil
}

func (s *Service) runTemporal(ctx context.Context, temporalClient client.Client, simulate func(context.Context, string) error) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		for ctx.Err() == nil {
			w := s.workflowWorker(temporalClient, simulate)
			if err := w.Start(); err == nil {
				<-ctx.Done()
				w.Stop()
				return
			}
			log.Print("commerce Temporal worker startup retry")
			select {
			case <-ctx.Done():
				return
			case <-time.After(time.Second):
			}
		}
	}()
	s.runLoop(ctx, func(tick context.Context) {
		dispatch, cancel := context.WithTimeout(tick, 2*time.Second)
		defer cancel()
		if err := s.startDueWorkflows(dispatch, temporalClient); err != nil && tick.Err() == nil {
			log.Print("commerce Temporal dispatch retry")
		}
	})
	<-done
}

func (s *Service) startDueWorkflows(ctx context.Context, temporalClient client.Client) error {
	rows, err := s.db.QueryContext(ctx, `SELECT booking_id FROM public.payment_attempts
		WHERE dispatch_ready AND state IN ('intent','unknown') AND next_check_at<=clock_timestamp()
		GROUP BY booking_id ORDER BY min(next_check_at),booking_id LIMIT 64`)
	if err != nil {
		return err
	}
	defer rows.Close()
	var pending []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return err
		}
		pending = append(pending, id)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	for _, id := range pending {
		_, err := temporalClient.ExecuteWorkflow(ctx, client.StartWorkflowOptions{
			ID: "booking/" + id, TaskQueue: bookingQueue,
			WorkflowIDConflictPolicy: enumspb.WORKFLOW_ID_CONFLICT_POLICY_USE_EXISTING,
			WorkflowIDReusePolicy:    enumspb.WORKFLOW_ID_REUSE_POLICY_ALLOW_DUPLICATE,
		}, bookingWorkflow, id)
		if err != nil {
			return err
		}
	}
	return nil
}
