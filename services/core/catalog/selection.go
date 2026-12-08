package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"
	"time"
	_ "time/tzdata"

	"github.com/jackc/pgx/v5/pgtype"
)

var ErrInvalidSelection = errors.New("invalid offer selection")

type Selection struct {
	Offer    string `json:"offer"`
	Cabin    string `json:"cabin,omitempty"`
	Room     string `json:"room,omitempty"`
	CheckIn  string `json:"checkIn,omitempty"`
	CheckOut string `json:"checkOut,omitempty"`
	Rooms    int    `json:"rooms,omitempty"`
}

type Estimate struct {
	Kind    string
	Variant string
	Starts  string
	Ends    string
	Amount  int64
	Details json.RawMessage
}

// EstimateSelection only reads current availability. Trip edits never acquire an inventory hold.
func EstimateSelection(ctx context.Context, tx *sql.Tx, selection Selection, travelers int) (Estimate, error) {
	var offerID pgtype.UUID
	if offerID.Scan(selection.Offer) != nil || !offerID.Valid || travelers < 1 || travelers > 9 {
		return Estimate{}, ErrInvalidSelection
	}
	var kind string
	err := tx.QueryRowContext(ctx, `SELECT kind FROM public.catalog_offers WHERE id=$1 AND state='published'`, offerID).Scan(&kind)
	if err != nil {
		return Estimate{}, err
	}
	result := Estimate{Kind: kind}
	if kind == "airline" {
		if !slices.Contains(cabins, selection.Cabin) || selection.Room != "" || selection.Rooms != 0 ||
			selection.CheckIn != "" || selection.CheckOut != "" {
			return Estimate{}, ErrInvalidSelection
		}
		f, err := scanFlight(tx.QueryRowContext(ctx, flightColumns+`
		  AND o.id=$1 AND i.cabin=$2 AND i.capacity-i.held-i.sold >= $3`, offerID, selection.Cabin, travelers))
		if err != nil {
			return Estimate{}, err
		}
		location, err := time.LoadLocation(f.OriginZone)
		if err != nil {
			return Estimate{}, err
		}
		endLocation, err := time.LoadLocation(f.DestinationZone)
		if err != nil {
			return Estimate{}, err
		}
		result.Starts = f.Departure.In(location).Format(dateFormat)
		result.Ends = f.Arrival.In(endLocation).Format(dateFormat)
		if result.Ends < result.Starts {
			result.Ends = result.Starts
		}
		result.Amount = f.Price * int64(travelers)
		result.Variant = selection.Cabin
		result.Details, err = json.Marshal(f)
		return result, err
	}

	var room pgtype.UUID
	in, inErr := time.Parse(dateFormat, selection.CheckIn)
	out, outErr := time.Parse(dateFormat, selection.CheckOut)
	if room.Scan(selection.Room) != nil || !room.Valid || selection.Cabin != "" ||
		inErr != nil || outErr != nil || !out.After(in) || out.Sub(in) > 30*24*time.Hour ||
		selection.Rooms < 1 || selection.Rooms > 8 || selection.Rooms > travelers {
		return Estimate{}, ErrInvalidSelection
	}
	h, err := scanHotel(tx.QueryRowContext(ctx, hotelStay+` AND p.id=$5 AND t.id=$6`+hotelGroups,
		selection.CheckIn, selection.CheckOut, selection.Rooms, travelers, offerID, room))
	if err != nil {
		return Estimate{}, err
	}
	result.Starts, result.Ends = selection.CheckIn, selection.CheckOut
	result.Variant = h.RoomID
	result.Amount = h.Total
	result.Details, err = json.Marshal(h)
	return result, err
}
