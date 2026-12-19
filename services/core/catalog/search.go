package catalog

import (
	"encoding/json"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgtype"
)

const pageSize = 6

var airportCode = regexp.MustCompile(`^[A-Z]{3}$`)
var cabins = []string{"economy", "premium_economy", "business", "first"}

type filters struct {
	origin, destination, date, checkIn, checkOut     string
	cabin, airline, sort, room                       string
	amenities                                        []string
	maxPrice                                         int
	minPrice                                         int
	adults, guests, rooms, stops, start, end, offset int
	limit                                            int
	notBefore                                        *time.Time
}

func intParam(query url.Values, key string, fallback, min, max int) (int, bool) {
	raw := query.Get(key)
	if raw == "" {
		return fallback, true
	}
	value, err := strconv.Atoi(raw)
	return value, err == nil && value >= min && value <= max
}

func parseFilters(query url.Values, hotel bool) (filters, bool) {
	var f filters
	f.sort = query.Get("sort")
	if f.sort == "" {
		f.sort = "price"
	}
	f.destination = strings.ToUpper(strings.TrimSpace(query.Get("destination")))
	var valid bool
	f.offset, valid = intParam(query, "cursor", 0, 0, maxCatalogOffset)
	if !valid || !airportCode.MatchString(f.destination) {
		return f, false
	}
	f.limit, valid = intParam(query, "limit", pageSize, pageSize, 60)
	if !valid {
		return f, false
	}
	f.maxPrice, valid = intParam(query, "max_price", 1_000_000_000, 1, 1_000_000_000)
	if !valid {
		return f, false
	}
	f.minPrice, valid = intParam(query, "min_price", 0, 0, f.maxPrice)
	if !valid {
		return f, false
	}
	if hotel {
		f.checkIn, f.checkOut = query.Get("check_in"), query.Get("check_out")
		in, inErr := time.Parse(dateFormat, f.checkIn)
		out, outErr := time.Parse(dateFormat, f.checkOut)
		if inErr != nil || outErr != nil || in.Year() < 2000 || !out.After(in) || out.Sub(in) > 30*24*time.Hour {
			return f, false
		}
		f.guests, valid = intParam(query, "guests", 2, 1, 24)
		if !valid {
			return f, false
		}
		f.rooms, valid = intParam(query, "rooms", 1, 1, 8)
		if !valid || f.rooms > f.guests {
			return f, false
		}
		f.room = strings.TrimSpace(query.Get("room"))
		f.amenities = query["amenity"]
		if len(f.amenities) > 4 {
			return f, false
		}
		for _, a := range f.amenities {
			if !slices.Contains([]string{"wifi", "pool", "breakfast", "parking"}, a) {
				return f, false
			}
		}
		return f, len(f.room) <= 100 && slices.Contains([]string{"price", "name"}, f.sort)
	}
	f.origin = strings.ToUpper(strings.TrimSpace(query.Get("origin")))
	f.date = query.Get("departure_date")
	day, dayErr := time.Parse(dateFormat, f.date)
	if dayErr != nil || day.Year() < 2000 || f.origin == f.destination || !airportCode.MatchString(f.origin) {
		return f, false
	}
	f.cabin = query.Get("cabin")
	if f.cabin == "" {
		f.cabin = "economy"
	}
	f.airline = strings.TrimSpace(query.Get("airline"))
	if cutoff := query.Get("depart_at_or_after"); cutoff != "" {
		instant, err := time.Parse(time.RFC3339, cutoff)
		if err != nil {
			return f, false
		}
		f.notBefore = &instant
	}
	f.adults, valid = intParam(query, "adults", 1, 1, 9)
	if !valid {
		return f, false
	}
	f.stops, valid = intParam(query, "stops", 2, 0, 2)
	if !valid {
		return f, false
	}
	f.start, valid = intParam(query, "depart_after", 0, 0, 23)
	if !valid {
		return f, false
	}
	f.end, valid = intParam(query, "depart_before", 24, 1, 24)
	return f, valid && f.start < f.end && len(f.airline) <= 100 && slices.Contains(cabins, f.cabin) &&
		slices.Contains([]string{"price", "departure", "duration"}, f.sort)
}

type flightResult struct {
	ID              string          `json:"id"`
	Airline         string          `json:"airline"`
	Number          string          `json:"number"`
	Origin          string          `json:"origin"`
	Destination     string          `json:"destination"`
	Departure       time.Time       `json:"departure"`
	Arrival         time.Time       `json:"arrival"`
	OriginZone      string          `json:"originZone"`
	DestinationZone string          `json:"destinationZone"`
	Stops           int             `json:"stops"`
	Cabin           string          `json:"cabin"`
	Price           int64           `json:"priceIDR"`
	Available       int             `json:"available"`
	Duration        int             `json:"durationMinutes"`
	Terms           string          `json:"terms"`
	OriginCity      string          `json:"originCity"`
	DestinationCity string          `json:"destinationCity"`
	CarryOnKG       *int            `json:"carryOnKG,omitempty"`
	CheckedBagKG    *int            `json:"checkedBagKG,omitempty"`
	PartyTotal      int64           `json:"partyTotalIDR,omitempty"`
	Inclusions      json.RawMessage `json:"inclusions"`
	RateOptions     []rateOption    `json:"rateOptions,omitempty"`
	RateOptionName  string          `json:"rateOptionName,omitempty"`
}

const flightSelect = `SELECT o.id,p.name,f.flight_number,f.origin,f.destination,
	f.departure_at,f.arrival_at,a.timezone,b.timezone,f.stops,i.cabin,COALESCE(rate.price_idr,i.price_idr) AS price_idr,
	i.capacity-i.held-i.sold,(extract(epoch FROM (f.arrival_at-f.departure_at))/60)::int,
	COALESCE(rate.terms,i.fare_conditions,''),
	a.city AS origin_city,b.city AS destination_city,i.carry_on_kg,i.checked_bag_kg,
	CASE WHEN rate.id IS NULL THEN jsonb_strip_nulls(jsonb_build_object(
		'refundable',i.refundable,'reschedulable',i.reschedulable,'mealIncluded',i.meal_included,'services',i.services
	)) ELSE 'null'::jsonb END`
const flightFrom = `
	FROM public.catalog_offers o JOIN public.partners p ON p.id=o.partner_id
	JOIN public.flight_instances f ON f.id=o.id JOIN public.flight_inventory i ON i.flight_instance_id=o.id
	JOIN public.airports a ON a.code=f.origin JOIN public.airports b ON b.code=f.destination
	LEFT JOIN public.catalog_rates rate ON rate.flight_id=f.id AND rate.cabin=i.cabin AND NOT rate.archived
		AND daterange(rate.begins,rate.ends,'[)') @> (f.departure_at AT TIME ZONE a.timezone)::date
	WHERE o.state='published' AND f.departure_at>now()`
const flightColumns = flightSelect + flightFrom

var flightDetails = flightSelect + `,` + rateOptionsJSON(`choice.flight_instance_id=f.id AND choice.cabin=i.cabin`, true) + flightFrom

type scanner interface{ Scan(...any) error }

func scanFlight(row scanner) (flightResult, error) {
	return readFlight(row, nil)
}

func readFlight(row scanner, options *json.RawMessage) (flightResult, error) {
	var f flightResult
	fields := []any{&f.ID, &f.Airline, &f.Number, &f.Origin, &f.Destination, &f.Departure, &f.Arrival, &f.OriginZone,
		&f.DestinationZone, &f.Stops, &f.Cabin, &f.Price, &f.Available, &f.Duration, &f.Terms,
		&f.OriginCity, &f.DestinationCity, &f.CarryOnKG, &f.CheckedBagKG, &f.Inclusions}
	if options != nil {
		fields = append(fields, options)
	}
	err := row.Scan(fields...)
	f.Departure = f.Departure.UTC()
	f.Arrival = f.Arrival.UTC()
	return f, err
}

func scanFlightForAdults(adults int) func(scanner) (flightResult, error) {
	return func(row scanner) (flightResult, error) {
		flight, err := scanFlight(row)
		if err == nil && flight.Available >= adults {
			flight.PartyTotal = flight.Price * int64(adults)
		}
		return flight, err
	}
}

func (s service) flights(w http.ResponseWriter, r *http.Request) {
	f, valid := parseFilters(r.URL.Query(), false)
	if !valid {
		fail(w, 422, "invalid_search")
		return
	}
	if !s.locationDate(w, r, f.origin, f.date) {
		return
	}
	order := "departure_at,id"
	if f.sort == "price" {
		order = "price_idr," + order
	} else if f.sort == "duration" {
		order = "arrival_at-departure_at," + order
	}
	sendPage(w, r.Context(), s.db, flightColumns+`
		AND f.origin=$1 AND f.destination=$2 AND i.cabin=$3 AND i.capacity-i.held-i.sold >= $4
		AND f.departure_at >= (($5::date + make_interval(hours=>$6)) AT TIME ZONE a.timezone)
		AND f.departure_at < (($5::date + make_interval(hours=>$7)) AT TIME ZONE a.timezone)
		AND f.stops <= $8 AND COALESCE(rate.price_idr,i.price_idr) BETWEEN $9 AND $10
		AND ($11='' OR lower(p.name)=lower($11))
		AND ($12::timestamptz IS NULL OR f.departure_at >= $12)`, order,
		[]any{f.origin, f.destination, f.cabin, f.adults, f.date, f.start, f.end, f.stops,
			f.minPrice, f.maxPrice, f.airline, f.notBefore}, f.offset, f.limit, scanFlightForAdults(f.adults))
}

type hotelResult struct {
	ID             string          `json:"id"`
	RoomID         string          `json:"roomID"`
	Name           string          `json:"name"`
	Address        string          `json:"address"`
	Destination    string          `json:"destination"`
	Timezone       string          `json:"timezone"`
	Amenities      json.RawMessage `json:"amenities"`
	Room           string          `json:"room"`
	Occupancy      int             `json:"occupancy"`
	Price          int64           `json:"nightlyIDR"`
	Total          int64           `json:"totalIDR"`
	Available      int             `json:"available"`
	Terms          string          `json:"terms"`
	NightlyRates   json.RawMessage `json:"nightlyRates,omitempty"`
	SampleReviews  json.RawMessage `json:"sampleReviews,omitempty"`
	RateOptions    []rateOption    `json:"rateOptions,omitempty"`
	RateOptionName string          `json:"rateOptionName,omitempty"`
	CheckInTime    string          `json:"checkInTime,omitempty"`
	CheckOutTime   string          `json:"checkOutTime,omitempty"`
}

const hotelStayColumns = `SELECT p.id,t.id,p.name,p.address,p.destination,p.timezone,to_json(p.amenities),
	t.name,t.occupancy,min(COALESCE(rate.price_idr,r.price_idr)),sum(COALESCE(rate.price_idr,r.price_idr)) * $3::bigint,
	min(n.capacity-n.held-n.sold),string_agg(DISTINCT COALESCE(rate.terms,r.terms), ' · ' ORDER BY COALESCE(rate.terms,r.terms)),
	COALESCE(p.check_in_time::text,''),COALESCE(p.check_out_time::text,'')`
const hotelNightRateJoin = `LEFT JOIN public.catalog_rates rate ON rate.room_type_id=t.id AND NOT rate.archived
	AND daterange(rate.begins,rate.ends,'[)') @> n.stay_date`
const hotelStayFrom = `
	FROM public.catalog_offers o JOIN public.properties p ON p.id=o.id
	JOIN public.room_types t ON t.property_id=p.id JOIN public.rate_plans r ON r.room_type_id=t.id
	JOIN public.room_night_inventory n ON n.room_type_id=t.id AND n.stay_date >= $1::date AND n.stay_date < $2::date
	` + hotelNightRateJoin + `
	WHERE o.state='published' AND t.occupancy*$3::bigint >= $4 AND ($1::date >= (now() AT TIME ZONE p.timezone)::date)`
const hotelStay = hotelStayColumns + hotelStayFrom
const hotelRateInclusions = `jsonb_strip_nulls(jsonb_build_object(
	'refundable',r.refundable,'reschedulable',r.reschedulable,'mealIncluded',r.breakfast_included,'services',r.services
))`

var hotelStayWithRates = hotelStayColumns + `,
	json_agg(json_build_object('date',n.stay_date,'nightlyIDR',COALESCE(rate.price_idr,r.price_idr),
		'terms',COALESCE(rate.terms,r.terms),'inclusions',CASE WHEN rate.id IS NULL THEN ` + hotelRateInclusions + ` END)
		ORDER BY n.stay_date),` + rateOptionsJSON(`choice.room_type_id=t.id`, true) + hotelStayFrom

const hotelGroups = ` GROUP BY p.id,t.id,r.room_type_id
	HAVING count(*) = ($2::date-$1::date) AND min(n.capacity-n.held-n.sold) >= $3::bigint`

func scanHotelListing(row scanner) (hotelResult, error) {
	return readHotel(row, nil, true)
}

func readHotel(row scanner, options *json.RawMessage, includeReviews bool) (hotelResult, error) {
	var h hotelResult
	fields := []any{&h.ID, &h.RoomID, &h.Name, &h.Address, &h.Destination, &h.Timezone, &h.Amenities,
		&h.Room, &h.Occupancy, &h.Price, &h.Total, &h.Available, &h.Terms, &h.CheckInTime, &h.CheckOutTime}
	if options != nil {
		fields = append(fields, &h.NightlyRates, options)
	}
	if includeReviews {
		fields = append(fields, &h.SampleReviews)
	}
	err := row.Scan(fields...)
	return h, err
}

func (s service) hotels(w http.ResponseWriter, r *http.Request) {
	f, valid := parseFilters(r.URL.Query(), true)
	if !valid {
		fail(w, 422, "invalid_search")
		return
	}
	if !s.locationDate(w, r, f.destination, f.checkIn) {
		return
	}
	if f.amenities == nil {
		f.amenities = []string{}
	}
	group := r.URL.Query().Get("group")
	if group != "" && group != "property" {
		fail(w, 422, "invalid_search")
		return
	}
	matches := `WITH stays (id,room_id,name,address,destination,timezone,amenities,room,occupancy,nightly,total,available,terms,check_in_time,check_out_time) AS (` + hotelStay + `
		AND p.destination=$5 AND p.amenities @> $8::text[]
		AND ($9='' OR lower(t.name)=lower($9))` + hotelGroups + `
		AND min(COALESCE(rate.price_idr,r.price_idr)) BETWEEN $6 AND $7) `
	if group == "property" {
		matches += "SELECT p.*," + hotelSampleReviews + " FROM (SELECT DISTINCT ON (id) * FROM stays ORDER BY id,total,room_id) p"
	} else {
		matches += "SELECT p.*," + hotelSampleReviews + " FROM stays p"
	}
	order := "name,id,room_id"
	if f.sort == "price" {
		order = "total," + order
	}
	sendPage(w, r.Context(), s.db, matches, order, []any{f.checkIn, f.checkOut, f.rooms, f.guests,
		f.destination, f.minPrice, f.maxPrice, f.amenities, f.room}, f.offset, f.limit, scanHotelListing)
}

func (s service) locationDate(w http.ResponseWriter, r *http.Request, code, day string) bool {
	var valid bool
	err := s.db.QueryRowContext(r.Context(), `
		SELECT EXISTS(SELECT FROM public.airports WHERE code=$1 AND $2::date >= (now() AT TIME ZONE timezone)::date)`, code, day).Scan(&valid)
	if !ok(w, err) {
		return false
	}
	if !valid {
		fail(w, 422, "invalid_search")
	}
	return valid
}

type destinationResult struct {
	Code    string `json:"code"`
	City    string `json:"city"`
	Zone    string `json:"timezone"`
	Flights bool   `json:"flights"`
	Hotels  bool   `json:"hotels"`
}

func (s service) destinations(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.QueryContext(r.Context(), `SELECT a.code,a.city,a.timezone,
		EXISTS(SELECT FROM public.flight_instances f JOIN public.catalog_offers o ON o.id=f.id
			WHERE f.destination=a.code AND o.state='published' AND f.departure_at>now()),
		EXISTS(SELECT FROM public.properties p JOIN public.catalog_offers o ON o.id=p.id
			WHERE p.destination=a.code AND o.state='published')
		FROM public.airports a ORDER BY a.city,a.code`)
	if !ok(w, err) {
		return
	}
	defer rows.Close()
	items := []destinationResult{}
	for rows.Next() {
		var d destinationResult
		if !ok(w, rows.Scan(&d.Code, &d.City, &d.Zone, &d.Flights, &d.Hotels)) {
			return
		}
		items = append(items, d)
	}
	if ok(w, rows.Err()) {
		send(w, 200, items)
	}
}

func (s service) offer(w http.ResponseWriter, r *http.Request) {
	var id pgtype.UUID
	if id.Scan(r.PathValue("id")) != nil || !id.Valid {
		fail(w, 404, "not_found")
		return
	}
	query := r.URL.Query()
	var kind string
	err := s.db.QueryRowContext(r.Context(), `SELECT kind FROM public.catalog_offers WHERE id=$1 AND state='published'`, id).Scan(&kind)
	if !ok(w, err) {
		return
	}
	if kind == "airline" {
		cabin := query.Get("cabin")
		if cabin == "" {
			cabin = "economy"
		}
		adults, valid := intParam(query, "adults", 1, 1, 9)
		if !valid || !slices.Contains(cabins, cabin) {
			fail(w, 422, "invalid_search")
			return
		}
		f, err := scanFlightForAdults(adults)(s.db.QueryRowContext(r.Context(), flightColumns+`
			AND o.id=$1 AND i.cabin=$2 AND i.capacity-i.held-i.sold >= $3`, id, cabin, adults))
		if ok(w, err) {
			send(w, 200, f)
		}
		return
	}
	// The property identifies its destination independently of browser-supplied input.
	if kind != "hotel" {
		fail(w, 404, "not_found")
		return
	}
	var destination string
	if !ok(w, s.db.QueryRowContext(r.Context(), `SELECT destination FROM public.properties WHERE id=$1`, id).Scan(&destination)) {
		return
	}
	query.Set("destination", destination)
	f, valid := parseFilters(query, true)
	if !valid {
		fail(w, 422, "invalid_search")
		return
	}
	rows, err := s.db.QueryContext(r.Context(), hotelStayWithRates+` AND p.id=$5`+hotelGroups+` ORDER BY sum(COALESCE(rate.price_idr,r.price_idr)),t.id`, f.checkIn, f.checkOut, f.rooms, f.guests, id)
	if !ok(w, err) {
		return
	}
	defer rows.Close()
	result := []hotelResult{}
	for rows.Next() {
		var raw json.RawMessage
		h, err := readHotel(rows, &raw, false)
		if err == nil {
			h.RateOptions, err = hotelRateOptions(raw, h.NightlyRates, f.rooms)
		}
		if !ok(w, err) {
			return
		}
		result = append(result, h)
	}
	if !ok(w, rows.Err()) {
		return
	}
	if len(result) == 0 {
		fail(w, 404, "not_found")
		return
	}
	send(w, 200, result)
}

func (s service) flightFares(w http.ResponseWriter, r *http.Request) {
	var id pgtype.UUID
	if id.Scan(r.PathValue("id")) != nil || !id.Valid {
		fail(w, 404, "not_found")
		return
	}
	adults, valid := intParam(r.URL.Query(), "adults", 1, 1, 9)
	if !valid {
		fail(w, 422, "invalid_search")
		return
	}
	rows, err := s.db.QueryContext(r.Context(), flightDetails+`
		AND o.id=$1 ORDER BY price_idr,i.cabin`, id)
	if !ok(w, err) {
		return
	}
	defer rows.Close()
	fares := []flightResult{}
	for rows.Next() {
		var raw json.RawMessage
		fare, err := readFlight(rows, &raw)
		if err == nil {
			if fare.Available >= adults {
				fare.PartyTotal = fare.Price * int64(adults)
			}
			fare.RateOptions, err = flightRateOptions(raw, fare, adults)
		}
		if !ok(w, err) {
			return
		}
		fares = append(fares, fare)
	}
	if ok(w, rows.Err()) {
		send(w, 200, fares)
	}
}
