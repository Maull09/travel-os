package catalog

import (
	"encoding/json"
	"testing"
)

func TestHotelRateOptionsPriceEachEffectiveNight(t *testing.T) {
	nights := json.RawMessage(`[
		{"date":"2026-12-12","nightlyIDR":260000,"terms":"Weekend rate"},
		{"date":"2026-12-13","nightlyIDR":200000,"terms":"Standard rate"}
	]`)
	rows := json.RawMessage(`[
		{"id":"breakfast","name":"With breakfast","priceDeltaIDR":50000,"terms":"Breakfast included","inclusions":{"mealIncluded":true}},
		{"id":"invalid","name":"Reduced rate","priceDeltaIDR":-200000,"terms":"Room only"}
	]`)
	options, err := hotelRateOptions(rows, nights, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(options) != 1 || options[0].ID != "breakfast" {
		t.Fatalf("expected only the option with valid prices on both nights, got %+v", options)
	}
	option := options[0]
	if option.UnitIDR != 250000 || option.TotalIDR != 1120000 {
		t.Fatalf("unexpected minimum nightly price or total: %+v", option)
	}
	if len(option.NightlyRates) != 2 || option.NightlyRates[0].NightlyIDR != 310000 || option.NightlyRates[1].NightlyIDR != 250000 {
		t.Fatalf("unexpected nightly rates: %+v", option.NightlyRates)
	}
	for _, night := range option.NightlyRates {
		if night.Terms != option.Terms || string(night.Inclusions) != string(option.Inclusions) {
			t.Fatalf("expected option terms and inclusions for %s, got %+v", night.Date, night)
		}
	}
}
