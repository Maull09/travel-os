package trips

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"travelos/core/catalog"
)

type summary struct {
	ID        string    `json:"id"`
	Title     string    `json:"title"`
	Travelers int       `json:"travelers"`
	Revision  int64     `json:"revision"`
	Updated   time.Time `json:"updated"`
	ItemCount int       `json:"itemCount"`
	Total     int64     `json:"totalIDR"`
	Starts    string    `json:"starts"`
	Ends      string    `json:"ends"`
	Route     string    `json:"route"`
}
type item struct {
	ID        string            `json:"id"`
	Kind      string            `json:"kind"`
	Starts    string            `json:"starts"`
	Ends      string            `json:"ends"`
	Amount    int64             `json:"amountIDR"`
	Selection catalog.Selection `json:"selection"`
	Details   json.RawMessage   `json:"details"`
}
type detail struct {
	summary
	Items []item `json:"items"`
}

var errUnavailable = errors.New("offer unavailable")

const summaryRows = `SELECT t.id,t.title,t.travelers,t.revision,t.updated_at,count(i.id),
	COALESCE(sum(i.amount_idr),0),COALESCE(min(i.starts)::text,''),COALESCE(max(i.ends)::text,''),
	COALESCE((array_agg(
		CASE WHEN i.kind='airline' THEN (i.details->>'origin') || ' → ' || (i.details->>'destination')
			ELSE i.details->>'name' END ORDER BY i.starts,i.id
		) FILTER (WHERE i.id IS NOT NULL))[1],'')
	FROM public.trips t LEFT JOIN public.trip_items i ON i.trip_id=t.id WHERE t.owner_id=$1`

type scanner interface{ Scan(...any) error }

func scanSummary(row scanner) (summary, error) {
	var t summary
	err := row.Scan(&t.ID, &t.Title, &t.Travelers, &t.Revision, &t.Updated, &t.ItemCount, &t.Total, &t.Starts, &t.Ends, &t.Route)
	t.Updated = t.Updated.UTC()
	return t, err
}

func list(ctx context.Context, tx *sql.Tx, owner string) ([]summary, error) {
	rows, err := tx.QueryContext(ctx, summaryRows+` GROUP BY t.id ORDER BY t.updated_at DESC,t.id LIMIT 100`, owner)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []summary{}
	for rows.Next() {
		value, err := scanSummary(rows)
		if err != nil {
			return nil, err
		}
		result = append(result, value)
	}
	return result, rows.Err()
}

func readTrip(ctx context.Context, tx *sql.Tx, owner, id string) (detail, error) {
	result := detail{}
	var err error
	result.summary, err = scanSummary(tx.QueryRowContext(ctx, summaryRows+` AND t.id::text=$2 GROUP BY t.id`, owner, id))
	if err != nil {
		return detail{}, err
	}
	result.Items, err = items(ctx, tx, id)
	return result, err
}

func items(ctx context.Context, tx *sql.Tx, id string) ([]item, error) {
	rows, err := tx.QueryContext(ctx, `
		SELECT id,kind,starts::text,ends::text,amount_idr,selection,details
		FROM public.trip_items WHERE trip_id::text=$1 ORDER BY starts,
			COALESCE(details->>'departure',details->>'plannedAt',details->>'meetingAt',details->>'startsAt'),id`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []item{}
	for rows.Next() {
		var value item
		var selection []byte
		if err := rows.Scan(&value.ID, &value.Kind, &value.Starts, &value.Ends, &value.Amount, &selection, &value.Details); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(selection, &value.Selection); err != nil {
			return nil, err
		}
		result = append(result, value)
	}
	return result, rows.Err()
}

func validateSchedule(result detail) error {
	estimates := make([]catalog.Estimate, 0, len(result.Items))
	for _, item := range result.Items {
		estimates = append(estimates, catalog.Estimate{Kind: item.Kind, Starts: item.Starts, Ends: item.Ends, Details: item.Details})
	}
	return catalog.ValidateActivitySchedule(estimates)
}

func saveItem(ctx context.Context, tx *sql.Tx, trip, id string, selection catalog.Selection, travelers int) error {
	estimate, err := catalog.EstimateSelection(ctx, tx, selection, travelers)
	if errors.Is(err, sql.ErrNoRows) {
		return errUnavailable
	}
	if err != nil {
		return err
	}
	payload, err := json.Marshal(selection)
	if err != nil {
		return err
	}
	if id == "" {
		_, err = tx.ExecContext(ctx, `
			INSERT INTO public.trip_items (trip_id,offer_id,kind,variant,starts,ends,amount_idr,selection,details)
			VALUES($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9)`, trip, selection.Offer, estimate.Kind, estimate.Variant,
			estimate.Starts, estimate.Ends, estimate.Amount, payload, estimate.Details)
		return err
	}
	return tx.QueryRowContext(ctx, `
		UPDATE public.trip_items SET offer_id=$3,kind=$4,variant=$5,starts=$6::date,ends=$7::date,amount_idr=$8,selection=$9,details=$10
		WHERE trip_id::text=$1 AND id::text=$2 RETURNING id`, trip, id, selection.Offer, estimate.Kind, estimate.Variant,
		estimate.Starts, estimate.Ends, estimate.Amount, payload, estimate.Details).Scan(new(string))
}
