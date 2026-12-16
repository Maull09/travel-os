package commerce

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/mail"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"travelos/core/catalog"
)

const localDate = "2006-01-02"

type traveler struct {
	FirstName string `json:"firstName"`
	LastName  string `json:"lastName"`
}

type nightlyRate struct {
	Date       string          `json:"date"`
	UnitIDR    int64           `json:"nightlyIDR"`
	Terms      string          `json:"terms"`
	Inclusions json.RawMessage `json:"inclusions"`
}

type quoteLine struct {
	ItemID      string                    `json:"itemId"`
	Kind        string                    `json:"kind"`
	Name        string                    `json:"name"`
	Selection   catalog.Selection         `json:"selection"`
	Start       string                    `json:"starts"`
	End         string                    `json:"ends"`
	Quantity    int                       `json:"quantity"`
	Unit        string                    `json:"unit"`
	Total       int64                     `json:"totalIDR"`
	Terms       string                    `json:"terms"`
	Inclusions  json.RawMessage           `json:"inclusions,omitempty"`
	Nights      []nightlyRate             `json:"nights,omitempty"`
	Origin      string                    `json:"origin,omitempty"`
	Destination string                    `json:"destination"`
	Departure   *time.Time                `json:"departure,omitempty"`
	Arrival     *time.Time                `json:"arrival,omitempty"`
	Timezone    string                    `json:"timezone,omitempty"`
	Activity    *catalog.ActivityEstimate `json:"activity,omitempty"`
}

type snapshot struct {
	TripID       string      `json:"tripId"`
	Revision     int64       `json:"tripRevision"`
	Travelers    []traveler  `json:"travelers"`
	ContactEmail string      `json:"contactEmail"`
	Expires      time.Time   `json:"expiresAt"`
	Currency     string      `json:"currency"`
	Total        int64       `json:"totalIDR"`
	Lines        []quoteLine `json:"lines"`
}

type quote struct {
	ID     string `json:"id"`
	Digest string `json:"digest"`
	snapshot
}

func digest(raw []byte) string {
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

// jsonb can reorder object keys, including nested policy JSON. Encoding the
// normalized shape makes the digest identical before and after persistence.
func canonicalJSON(value any) ([]byte, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	var normalized any
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.UseNumber()
	if err := decoder.Decode(&normalized); err != nil {
		return nil, err
	}
	return json.Marshal(normalized)
}

func ownedTrip(ctx context.Context, tx *sql.Tx, owner, tripID string, exclusive bool) (int64, int, error) {
	var revision int64
	var travelers int
	lock := "FOR SHARE"
	if exclusive {
		lock = "FOR UPDATE"
	}
	err := tx.QueryRowContext(ctx, `SELECT revision,travelers FROM public.trips WHERE id=$1 AND owner_id=$2 `+lock,
		tripID, owner).Scan(&revision, &travelers)
	return revision, travelers, err
}

func clock(ctx context.Context, tx *sql.Tx) (time.Time, error) {
	var now time.Time
	err := tx.QueryRowContext(ctx, `SELECT clock_timestamp()`).Scan(&now)
	return now.UTC(), err
}

func priceTrip(ctx context.Context, tx *sql.Tx, tripID string, travelers int) ([]quoteLine, int64, error) {
	rows, err := tx.QueryContext(ctx, `SELECT id,selection FROM public.trip_items WHERE trip_id=$1 ORDER BY id`, tripID)
	if err != nil {
		return nil, 0, err
	}
	var lines []quoteLine
	for rows.Next() {
		var line quoteLine
		var raw []byte
		if err := rows.Scan(&line.ItemID, &raw); err != nil {
			rows.Close()
			return nil, 0, err
		}
		if err := json.Unmarshal(raw, &line.Selection); err != nil {
			rows.Close()
			return nil, 0, err
		}
		lines = append(lines, line)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if len(lines) == 0 {
		return nil, 0, invalid("empty_trip")
	}
	var total int64
	estimates := make([]catalog.Estimate, 0, len(lines))
	for i := range lines {
		line := &lines[i]
		offer, err := catalog.EstimateSelection(ctx, tx, line.Selection, travelers)
		switch {
		case errors.Is(err, sql.ErrNoRows), errors.Is(err, catalog.ErrInvalidSelection):
			return nil, 0, conflict("offer_unavailable")
		case errors.Is(err, catalog.ErrActivityEligibility):
			return nil, 0, invalid("activity_ineligible")
		case err != nil:
			return nil, 0, err
		}
		if err := line.price(offer, travelers); err != nil {
			return nil, 0, err
		}
		total += line.Total
		estimates = append(estimates, offer)
	}
	if err := catalog.ValidateActivitySchedule(estimates); err != nil {
		if errors.Is(err, catalog.ErrActivitySchedule) {
			return nil, 0, invalid("activity_schedule_conflict")
		}
		return nil, 0, err
	}
	slices.SortFunc(lines, func(a, b quoteLine) int {
		if a.Start != b.Start {
			return strings.Compare(a.Start, b.Start)
		}
		if a.Departure != nil && b.Departure != nil && !a.Departure.Equal(*b.Departure) {
			return a.Departure.Compare(*b.Departure)
		}
		if (a.Departure != nil) != (b.Departure != nil) {
			return strings.Compare(a.Kind, b.Kind)
		}
		return strings.Compare(a.ItemID, b.ItemID)
	})
	if err := validateItinerary(lines); err != nil {
		return nil, 0, err
	}
	return lines, total, nil
}

func (line *quoteLine) price(offer catalog.Estimate, travelers int) error {
	if offer.Kind == "activity" {
		var activity catalog.ActivityEstimate
		if err := json.Unmarshal(offer.Details, &activity); err != nil {
			return err
		}
		line.Kind, line.Start, line.End, line.Total = offer.Kind, offer.Starts, offer.Ends, offer.Amount
		line.Name = activity.Name + " · " + activity.PackageName
		line.Activity = &activity
		line.Terms, line.Destination, line.Timezone = activity.Terms, activity.Destination, activity.Timezone
		line.Quantity, line.Unit = activity.Adults+activity.Children, "participant"
		return nil
	}
	var detail struct {
		Airline, Number, Cabin, Name, Room, RateOptionName, Origin, Destination, Timezone, Terms string
		Departure, Arrival                                                                       *time.Time
		CarryOnKG, CheckedBagKG                                                                  *int
		Inclusions                                                                               json.RawMessage
		NightlyRates                                                                             []nightlyRate
	}
	if err := json.Unmarshal(offer.Details, &detail); err != nil {
		return err
	}
	line.Kind, line.Start, line.End, line.Total = offer.Kind, offer.Starts, offer.Ends, offer.Amount
	line.Terms, line.Inclusions = detail.Terms, detail.Inclusions
	line.Origin, line.Destination, line.Timezone = detail.Origin, detail.Destination, detail.Timezone
	line.Departure, line.Arrival = detail.Departure, detail.Arrival
	if offer.Kind == "airline" {
		line.Name = fmt.Sprintf("%s %s · %s–%s · %s", detail.Airline, detail.Number, detail.Origin, detail.Destination,
			strings.ReplaceAll(detail.Cabin, "_", " "))
		line.Quantity, line.Unit = travelers, "seat"
		for _, bag := range []struct {
			label string
			kg    *int
		}{{"Cabin baggage", detail.CarryOnKG}, {"Checked baggage", detail.CheckedBagKG}} {
			if bag.kg != nil {
				line.Terms += fmt.Sprintf("\n%s: %d kg per traveler.", bag.label, *bag.kg)
			}
		}
		line.Terms = strings.TrimSpace(line.Terms)
	} else {
		line.Name = detail.Name + " · " + detail.Room
		line.Quantity, line.Unit, line.Nights = line.Selection.Rooms, "room", detail.NightlyRates
	}
	if detail.RateOptionName != "" {
		line.Name += " · " + detail.RateOptionName
	}
	return nil
}

func validateItinerary(lines []quoteLine) error {
	var flights, hotels []quoteLine
	for _, line := range lines {
		if line.Kind == "airline" {
			flights = append(flights, line)
		} else if line.Kind == "hotel" {
			hotels = append(hotels, line)
		}
	}
	slices.SortFunc(flights, func(a, b quoteLine) int { return a.Departure.Compare(*b.Departure) })
	for i := 1; i < len(flights); i++ {
		prev, next := flights[i-1], flights[i]
		if prev.Arrival.After(*next.Departure) || prev.Destination != next.Origin {
			return invalid("incompatible_itinerary")
		}
	}
	for i, hotel := range hotels {
		if i > 0 && hotels[i-1].End > hotel.Start {
			return invalid("incompatible_itinerary")
		}
		zone, err := time.LoadLocation(hotel.Timezone)
		if err != nil {
			return err
		}
		var inbound, arrived bool
		for _, flight := range flights {
			if flight.Destination == hotel.Destination {
				inbound = true
				arrived = arrived || flight.Arrival.In(zone).Format(localDate) <= hotel.Start
			}
			if flight.Origin == hotel.Destination {
				departs := flight.Departure.In(zone).Format(localDate)
				if departs >= hotel.Start && departs < hotel.End {
					return invalid("incompatible_itinerary")
				}
			}
		}
		if inbound && !arrived {
			return invalid("incompatible_itinerary")
		}
	}
	return nil
}

func normalizeContact(email string) string {
	email = strings.TrimSpace(email)
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || address.Name != "" || len(email) > 254 ||
		!strings.HasSuffix(strings.ToLower(email), "@example.test") {
		return ""
	}
	return email
}

func validName(value string) bool {
	return value != "" && utf8.RuneCountInString(value) <= 70 &&
		strings.IndexFunc(value, unicode.IsControl) == -1
}

func (s *Service) createQuote(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		Revision     int64      `json:"revision"`
		Travelers    []traveler `json:"travelers"`
		ContactEmail string     `json:"contactEmail"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	ctx := r.Context()
	tripID := canonicalID(r.PathValue("id"))
	revision, count, err := ownedTrip(ctx, tx, owner, tripID, false)
	if err != nil {
		return 0, nil, err
	}
	if revision != input.Revision {
		return 0, nil, conflict("trip_conflict")
	}
	email := normalizeContact(input.ContactEmail)
	if len(input.Travelers) != count || email == "" {
		return 0, nil, invalid("invalid_travelers")
	}
	for i := range input.Travelers {
		person := &input.Travelers[i]
		person.FirstName, person.LastName = strings.TrimSpace(person.FirstName), strings.TrimSpace(person.LastName)
		if !validName(person.FirstName) || !validName(person.LastName) {
			return 0, nil, invalid("invalid_travelers")
		}
	}
	pricing := snapshot{TripID: tripID, Revision: revision, Travelers: input.Travelers, ContactEmail: email}
	return s.recordQuote(ctx, tx, owner, pricing, count)
}

func (s *Service) createQuotePreview(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		Revision int64 `json:"revision"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	ctx := r.Context()
	tripID := canonicalID(r.PathValue("id"))
	revision, count, err := ownedTrip(ctx, tx, owner, tripID, false)
	if err != nil {
		return 0, nil, err
	}
	if revision != input.Revision {
		return 0, nil, conflict("trip_conflict")
	}
	return s.recordQuote(ctx, tx, owner, snapshot{TripID: tripID, Revision: revision}, count)
}

func (s *Service) recordQuote(ctx context.Context, tx *sql.Tx, owner string, pricing snapshot, count int) (int, any, error) {
	lines, total, err := priceTrip(ctx, tx, pricing.TripID, count)
	if err != nil {
		return 0, nil, err
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return 0, nil, err
	}
	pricing.Expires, pricing.Currency, pricing.Total, pricing.Lines = now.Add(s.QuoteTTL), "IDR", total, lines
	q := quote{snapshot: pricing}
	raw, err := canonicalJSON(q.snapshot)
	if err != nil {
		return 0, nil, err
	}
	q.Digest = digest(raw)
	err = tx.QueryRowContext(ctx, `INSERT INTO public.quotes(owner_id,trip_id,trip_revision,expires_at,digest,total_idr,snapshot)
		VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`, owner, q.TripID, q.Revision, q.Expires, q.Digest, total, raw).Scan(&q.ID)
	if err == nil && q.ContactEmail == "" {
		return 201, map[string]any{"id": q.ID, "tripId": q.TripID, "tripRevision": q.Revision, "expiresAt": q.Expires,
			"currency": q.Currency, "totalIDR": q.Total, "lines": q.Lines}, nil
	}
	return 201, q, err
}

func loadQuote(ctx context.Context, tx *sql.Tx, owner, id string) (quote, error) {
	q := quote{ID: id}
	var raw []byte
	err := tx.QueryRowContext(ctx, `SELECT digest,snapshot FROM public.quotes WHERE id=$1 AND owner_id=$2`, id, owner).
		Scan(&q.Digest, &raw)
	if err != nil {
		return q, err
	}
	return q, json.Unmarshal(raw, &q.snapshot)
}

func (s *Service) getQuote(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	q, err := loadQuote(r.Context(), tx, owner, canonicalID(r.PathValue("id")))
	if err == nil && q.ContactEmail == "" {
		return 0, nil, sql.ErrNoRows
	}
	return 200, q, err
}

type approval struct {
	ID      string    `json:"id"`
	Expires time.Time `json:"expiresAt"`
}

func (s *Service) approve(r *http.Request, tx *sql.Tx, owner string) (int, any, error) {
	var input struct {
		Digest  string `json:"digest"`
		Consent bool   `json:"consent"`
	}
	if err := read(r, &input); err != nil {
		return 0, nil, err
	}
	if !input.Consent || len(input.Digest) != 64 {
		return 0, nil, invalid("consent_required")
	}
	ctx := r.Context()
	q, err := loadQuote(ctx, tx, owner, canonicalID(r.PathValue("id")))
	if err != nil {
		return 0, nil, err
	}
	if q.ContactEmail == "" {
		return 0, nil, conflict("checkout_details_required")
	}
	if input.Digest != q.Digest {
		return 0, nil, conflict("quote_changed")
	}
	if err := revalidateQuote(ctx, tx, owner, q, false); err != nil {
		return 0, nil, err
	}
	result := approval{Expires: q.Expires}
	err = tx.QueryRowContext(ctx, `INSERT INTO public.checkout_approvals(quote_id,owner_id,action,digest,expires_at)
		VALUES($1,$2,'book',$3,$4) ON CONFLICT(quote_id) DO NOTHING RETURNING id`,
		q.ID, owner, q.Digest, q.Expires).Scan(&result.ID)
	if errors.Is(err, sql.ErrNoRows) {
		err = conflict("approval_exists")
	}
	return 201, result, err
}

func revalidateQuote(ctx context.Context, tx *sql.Tx, owner string, q quote, exclusive bool) error {
	revision, travelers, err := ownedTrip(ctx, tx, owner, q.TripID, exclusive)
	if err != nil {
		return err
	}
	now, err := clock(ctx, tx)
	if err != nil {
		return err
	}
	if !now.Before(q.Expires) {
		return conflict("quote_expired")
	}
	if revision != q.Revision || travelers != len(q.Travelers) {
		return conflict("trip_conflict")
	}
	lines, total, err := priceTrip(ctx, tx, q.TripID, travelers)
	if err != nil {
		return err
	}
	q.Lines, q.Total = lines, total
	raw, err := canonicalJSON(q.snapshot)
	if err != nil {
		return err
	}
	if digest(raw) != q.Digest {
		return conflict("quote_changed")
	}
	return nil
}
