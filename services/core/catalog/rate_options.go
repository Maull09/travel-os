package catalog

import (
	"encoding/json"
	"slices"
)

// The predicate ties options to the inventory row used to calculate the base rate.
func rateOptionsJSON(predicate string, priced bool) string {
	fields := `json_build_object('id',choice.id,'name',choice.name,'terms',choice.terms,
		'inclusions',jsonb_strip_nulls(jsonb_build_object('mealIncluded',choice.meal_included,
		'refundable',choice.refundable,'reschedulable',choice.reschedulable,'services',choice.services))`
	if priced {
		fields += `,'priceDeltaIDR',choice.price_delta_idr,'checkedBagKG',choice.checked_bag_kg`
	}
	return `(SELECT COALESCE(json_agg(` + fields + `) ORDER BY choice.price_delta_idr,choice.id),'[]')
		FROM public.rate_options choice WHERE ` + predicate + `)`
}

type rateOption struct {
	ID           string          `json:"id"`
	Name         string          `json:"name"`
	Terms        string          `json:"terms"`
	Inclusions   json.RawMessage `json:"inclusions"`
	CheckedBagKG *int            `json:"checkedBagKG,omitempty"`
	UnitIDR      int64           `json:"unitIDR"`
	TotalIDR     int64           `json:"totalIDR,omitempty"`
	NightlyRates []roomNight     `json:"nightlyRates,omitempty"`
}

type roomNight struct {
	Date       string          `json:"date"`
	NightlyIDR int64           `json:"nightlyIDR"`
	Terms      string          `json:"terms"`
	Inclusions json.RawMessage `json:"inclusions"`
}

type rateOptionRecord struct {
	rateOption
	PriceDeltaIDR int64 `json:"priceDeltaIDR"`
}

func validOptionPrice(price int64) bool {
	return price >= 1 && price <= 1_000_000_000
}

func flightRateOptions(raw json.RawMessage, fare flightResult, adults int) ([]rateOption, error) {
	var records []rateOptionRecord
	if err := json.Unmarshal(raw, &records); err != nil {
		return nil, err
	}
	var options []rateOption
	for _, record := range records {
		option := record.rateOption
		option.UnitIDR = fare.Price + record.PriceDeltaIDR
		if !validOptionPrice(option.UnitIDR) {
			continue
		}
		if option.CheckedBagKG == nil {
			option.CheckedBagKG = fare.CheckedBagKG
		}
		if fare.Available >= adults {
			option.TotalIDR = option.UnitIDR * int64(adults)
		}
		options = append(options, option)
	}
	return options, nil
}

func hotelRateOptions(raw, nightlyRates json.RawMessage, rooms int) ([]rateOption, error) {
	var records []rateOptionRecord
	if err := json.Unmarshal(raw, &records); err != nil {
		return nil, err
	}
	if len(records) == 0 {
		return nil, nil
	}
	var nights []roomNight
	if err := json.Unmarshal(nightlyRates, &nights); err != nil {
		return nil, err
	}
	var options []rateOption
	for _, record := range records {
		option := record.rateOption
		for _, night := range nights {
			night.NightlyIDR += record.PriceDeltaIDR
			if !validOptionPrice(night.NightlyIDR) {
				break
			}
			night.Terms, night.Inclusions = option.Terms, option.Inclusions
			if option.UnitIDR == 0 || night.NightlyIDR < option.UnitIDR {
				option.UnitIDR = night.NightlyIDR
			}
			option.TotalIDR += night.NightlyIDR * int64(rooms)
			option.NightlyRates = append(option.NightlyRates, night)
		}
		if option.TotalIDR > 0 && len(option.NightlyRates) == len(nights) {
			options = append(options, option)
		}
	}
	return options, nil
}

func selectedRateOption(options []rateOption, id string) (rateOption, error) {
	index := slices.IndexFunc(options, func(option rateOption) bool { return option.ID == id })
	if index < 0 {
		return rateOption{}, ErrInvalidSelection
	}
	return options[index], nil
}
