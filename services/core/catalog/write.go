package catalog

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

const dateFormat = "2006-01-02"

type draftInput struct {
	Version int64        `json:"version"`
	Flight  *flightDraft `json:"flight"`
	Hotel   *hotelDraft  `json:"hotel"`
}

type flightDraft struct {
	Number      string    `json:"number"`
	Origin      string    `json:"origin"`
	Destination string    `json:"destination"`
	Departure   time.Time `json:"departure"`
	Arrival     time.Time `json:"arrival"`
	Stops       int       `json:"stops"`
	Cabin       string    `json:"cabin"`
	Price       int64     `json:"priceIDR"`
	Capacity    int       `json:"capacity"`
}

type hotelDraft struct {
	Name        string   `json:"name"`
	Destination string   `json:"destination"`
	Address     string   `json:"address"`
	Timezone    string   `json:"timezone"`
	Amenities   []string `json:"amenities"`
	Room        string   `json:"room"`
	Occupancy   int      `json:"occupancy"`
	Price       int64    `json:"priceIDR"`
	Terms       string   `json:"terms"`
	From        string   `json:"from"`
	Until       string   `json:"until"`
	Capacity    int      `json:"capacity"`
}

func (d draftInput) valid(kind string) bool {
	if kind == "airline" && d.Flight != nil && d.Hotel == nil {
		f := d.Flight
		return !f.Departure.IsZero() && f.Arrival.After(f.Departure) && f.Origin != f.Destination
	}
	if kind != "hotel" || d.Flight != nil || d.Hotel == nil {
		return false
	}
	from, err := time.Parse(dateFormat, d.Hotel.From)
	until, endErr := time.Parse(dateFormat, d.Hotel.Until)
	return err == nil && endErr == nil && until.After(from) && until.Sub(from) <= 366*24*time.Hour
}

func saveDraft(tx *sql.Tx, ctx context.Context, partner, kind, id string, draft draftInput) (listing, error) {
	var value listing
	var row *sql.Row
	if id == "" {
		row = tx.QueryRowContext(ctx, `
			INSERT INTO public.catalog_offers (partner_id,kind) VALUES ($1,$2)
			RETURNING id,kind,state,version`, partner, kind)
	} else {
		row = tx.QueryRowContext(ctx, `
			UPDATE public.catalog_offers SET version=version+1, updated_at=now()
			WHERE id=$1 AND version=$2 AND state='draft' RETURNING id,kind,state,version`, id, draft.Version)
	}
	if err := row.Scan(&value.ID, &value.Kind, &value.State, &value.Version); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			err = errConflict
		}
		return listing{}, err
	}
	if draft.Flight != nil {
		return value, saveFlight(ctx, tx, value.ID, *draft.Flight)
	}
	return value, saveHotel(ctx, tx, value.ID, *draft.Hotel)
}

func saveFlight(ctx context.Context, tx *sql.Tx, id string, draft flightDraft) error {
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO public.flight_instances (id,flight_number,origin,destination,departure_at,arrival_at,stops)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT (id) DO UPDATE SET flight_number=$2,origin=$3,destination=$4,departure_at=$5,arrival_at=$6,stops=$7`,
		id, draft.Number, draft.Origin, draft.Destination, draft.Departure, draft.Arrival, draft.Stops); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		DELETE FROM public.flight_inventory WHERE flight_instance_id=$1 AND cabin<>$2 AND held=0 AND sold=0`,
		id, draft.Cabin); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO public.flight_inventory (flight_instance_id,cabin,price_idr,capacity) VALUES ($1,$2,$3,$4)
		ON CONFLICT (flight_instance_id,cabin) DO UPDATE SET price_idr=$3,capacity=$4,version=flight_inventory.version+1`,
		id, draft.Cabin, draft.Price, draft.Capacity)
	return err
}

func saveHotel(ctx context.Context, tx *sql.Tx, id string, draft hotelDraft) error {
	amenities := draft.Amenities
	if amenities == nil {
		amenities = []string{}
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO public.properties (id,name,destination,address,timezone,amenities) VALUES ($1,$2,$3,$4,$5,$6)
		ON CONFLICT (id) DO UPDATE SET name=$2,destination=$3,address=$4,timezone=$5,amenities=$6`,
		id, draft.Name, draft.Destination, draft.Address, draft.Timezone, amenities); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO public.room_types (id,property_id,name,occupancy) VALUES ($1,$1,$2,$3)
		ON CONFLICT (id) DO UPDATE SET name=$2,occupancy=$3`, id, draft.Room, draft.Occupancy); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO public.rate_plans (room_type_id,price_idr,terms) VALUES ($1,$2,$3)
		ON CONFLICT (room_type_id) DO UPDATE SET price_idr=$2,terms=$3`, id, draft.Price, draft.Terms); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `
		DELETE FROM public.room_night_inventory WHERE room_type_id=$1 AND (stay_date<$2::date OR stay_date>=$3::date)
		AND held=0 AND sold=0`, id, draft.From, draft.Until); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO public.room_night_inventory (room_type_id,stay_date,capacity)
		SELECT $1, $2::date + day, $4 FROM generate_series(0,$3::date-$2::date-1) AS day
		ON CONFLICT (room_type_id,stay_date) DO UPDATE SET capacity=$4,version=room_night_inventory.version+1`,
		id, draft.From, draft.Until, draft.Capacity)
	return err
}

func changeState(tx *sql.Tx, ctx context.Context, id string, version int64, action string) (listing, error) {
	var value listing
	if action == "archive" {
		err := tx.QueryRowContext(ctx, `
			UPDATE public.catalog_offers SET state='archived',version=version+1,updated_at=now()
			WHERE id=$1 AND version=$2 AND state <> 'archived' RETURNING id,kind,state,version`, id, version).
			Scan(&value.ID, &value.Kind, &value.State, &value.Version)
		if errors.Is(err, sql.ErrNoRows) {
			err = errConflict
		}
		return value, err
	}
	err := tx.QueryRowContext(ctx, `
		UPDATE public.catalog_offers SET state='published',version=version+1,updated_at=now()
		WHERE id=$1 AND version=$2 AND state='draft' AND (
			(kind='airline' AND EXISTS (SELECT FROM public.flight_instances f JOIN public.flight_inventory i ON i.flight_instance_id=f.id
				WHERE f.id=$1 AND f.departure_at>now() AND i.capacity-i.held-i.sold>0))
			OR (kind='hotel' AND EXISTS (SELECT FROM public.properties p JOIN public.room_types t ON t.property_id=p.id
				JOIN public.rate_plans r ON r.room_type_id=t.id JOIN public.room_night_inventory i ON i.room_type_id=t.id
				WHERE p.id=$1 AND i.stay_date>=(now() AT TIME ZONE p.timezone)::date AND i.capacity-i.held-i.sold>0))
		) RETURNING id,kind,state,version`, id, version).Scan(&value.ID, &value.Kind, &value.State, &value.Version)
	if errors.Is(err, sql.ErrNoRows) {
		err = errConflict
	}
	return value, err
}
