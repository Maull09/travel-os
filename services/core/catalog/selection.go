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
	Offer      string `json:"offer"`
	Cabin      string `json:"cabin,omitempty"`
	Room       string `json:"room,omitempty"`
	CheckIn    string `json:"checkIn,omitempty"`
	CheckOut   string `json:"checkOut,omitempty"`
	Rooms      int    `json:"rooms,omitempty"`
	RateOption string `json:"rateOption,omitempty"`
	Package    string `json:"package,omitempty"`
	Slot       string `json:"slot,omitempty"`
	Adults     int    `json:"adults,omitempty"`
	Children   int    `json:"children,omitempty"`
	PlannedAt  string `json:"plannedAt,omitempty"`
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
	var optionID pgtype.UUID
	if selection.RateOption != "" && (optionID.Scan(selection.RateOption) != nil || !optionID.Valid) {
		return Estimate{}, ErrInvalidSelection
	}
	var kind string
	err := tx.QueryRowContext(ctx, `SELECT kind FROM public.catalog_offers WHERE id=$1 AND state='published'`, offerID).Scan(&kind)
	if err != nil {
		return Estimate{}, err
	}
	if kind == "activity" {
		return estimateActivity(ctx, tx, offerID, selection, travelers)
	}
	if selection.Package != "" || selection.Slot != "" || selection.Adults != 0 || selection.Children != 0 || selection.PlannedAt != "" {
		return Estimate{}, ErrInvalidSelection
	}
	result := Estimate{Kind: kind}
	if kind == "airline" {
		if !slices.Contains(cabins, selection.Cabin) || selection.Room != "" || selection.Rooms != 0 ||
			selection.CheckIn != "" || selection.CheckOut != "" {
			return Estimate{}, ErrInvalidSelection
		}
		columns := flightColumns
		var raw json.RawMessage
		var options *json.RawMessage
		if optionID.Valid {
			columns, options = flightDetails, &raw
		}
		f, err := readFlight(tx.QueryRowContext(ctx, columns+`
		  AND o.id=$1 AND i.cabin=$2 AND i.capacity-i.held-i.sold >= $3`, offerID, selection.Cabin, travelers), options)
		if err != nil {
			return Estimate{}, err
		}
		if optionID.Valid {
			priced, err := flightRateOptions(raw, f, travelers)
			if err != nil {
				return Estimate{}, err
			}
			option, err := selectedRateOption(priced, optionID.String())
			if err != nil {
				return Estimate{}, err
			}
			f.RateOptionName, f.Terms, f.Inclusions = option.Name, option.Terms, option.Inclusions
			f.Price, f.PartyTotal, f.CheckedBagKG = option.UnitIDR, option.TotalIDR, option.CheckedBagKG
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
	var raw json.RawMessage
	h, err := readHotel(tx.QueryRowContext(ctx, hotelStayWithRates+` AND p.id=$5 AND t.id=$6`+hotelGroups,
		selection.CheckIn, selection.CheckOut, selection.Rooms, travelers, offerID, room), &raw, false)
	if err != nil {
		return Estimate{}, err
	}
	if optionID.Valid {
		priced, err := hotelRateOptions(raw, h.NightlyRates, selection.Rooms)
		if err != nil {
			return Estimate{}, err
		}
		option, err := selectedRateOption(priced, optionID.String())
		if err != nil {
			return Estimate{}, err
		}
		h.RateOptionName, h.Terms, h.Price, h.Total = option.Name, option.Terms, option.UnitIDR, option.TotalIDR
		h.NightlyRates, err = json.Marshal(option.NightlyRates)
		if err != nil {
			return Estimate{}, err
		}
	}
	result.Starts, result.Ends = selection.CheckIn, selection.CheckOut
	result.Variant = h.RoomID
	result.Amount = h.Total
	result.Details, err = json.Marshal(h)
	return result, err
}
