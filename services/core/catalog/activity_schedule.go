package catalog

import (
	"encoding/json"
	"errors"
	"time"
)

var ErrActivitySchedule = errors.New("activity conflicts with itinerary timing")

type itineraryNeighbor struct {
	Kind, Starts, Ends                                       string
	Destination, Origin, Timezone, CheckInTime, CheckOutTime string
	Departure, Arrival                                       time.Time
}

// ValidateActivitySchedule compares local-date activity windows using their UTC instants.
func ValidateActivitySchedule(items []Estimate) error {
	var activities []ActivityEstimate
	for _, item := range items {
		if item.Kind == "activity" {
			var activity ActivityEstimate
			if err := json.Unmarshal(item.Details, &activity); err != nil {
				return err
			}
			activities = append(activities, activity)
		}
	}
	if len(activities) == 0 {
		return nil
	}
	var neighbors []itineraryNeighbor
	for _, item := range items {
		if item.Kind == "activity" {
			continue
		}
		neighbor := itineraryNeighbor{Kind: item.Kind, Starts: item.Starts, Ends: item.Ends}
		if err := json.Unmarshal(item.Details, &neighbor); err != nil {
			return err
		}
		neighbors = append(neighbors, neighbor)
	}
	for i, activity := range activities {
		zone, err := time.LoadLocation(activity.Timezone)
		if err != nil {
			return err
		}
		start, end, fixedTime := activityWindow(activity)
		for _, item := range neighbors {
			if item.Kind == "airline" {
				if item.Destination == activity.Destination && item.Departure.In(zone).Format(time.DateOnly) == activity.Date &&
					item.Arrival.In(zone).Format(time.DateOnly) > activity.Date {
					return ErrActivitySchedule
				}
				if item.Destination == activity.Destination && item.Arrival.In(zone).Format(time.DateOnly) == activity.Date {
					after := item.Arrival.Add(time.Hour)
					if fixedTime && start.Before(after) {
						return ErrActivitySchedule
					}
					start = maxTime(start, after)
				}
				if item.Origin == activity.Destination && item.Departure.In(zone).Format(time.DateOnly) == activity.Date {
					before := item.Departure.Add(-90 * time.Minute)
					if fixedTime && end.After(before) {
						return ErrActivitySchedule
					}
					end = minTime(end, before)
				}
			}
			if item.Kind == "hotel" && item.Destination == activity.Destination && fixedTime {
				for _, boundary := range []struct{ day, clock string }{{item.Starts, item.CheckInTime}, {item.Ends, item.CheckOutTime}} {
					if boundary.day != activity.Date || boundary.clock == "" {
						continue
					}
					hotelZone, err := time.LoadLocation(item.Timezone)
					if err != nil {
						return err
					}
					instant, err := time.ParseInLocation("2006-01-02 15:04:05", boundary.day+" "+boundary.clock, hotelZone)
					if err != nil {
						return err
					}
					if !instant.Before(start) && instant.Before(end) {
						return ErrActivitySchedule
					}
				}
			}
		}
		if !start.Before(end) {
			return ErrActivitySchedule
		}
		if fixedTime {
			for _, other := range activities[:i] {
				first, last, hasTime := activityWindow(other)
				if hasTime && start.Before(last) && first.Before(end) {
					return ErrActivitySchedule
				}
			}
		}
	}
	return nil
}

func activityWindow(item ActivityEstimate) (start, end time.Time, fixedTime bool) {
	if item.MeetingAt != nil {
		return *item.MeetingAt, item.EndsAt, true
	}
	if item.PlannedAt != nil {
		// Fixed-date admission has a planned arrival instant, with an open-ended visit.
		return *item.PlannedAt, item.PlannedAt.Add(time.Nanosecond), true
	}
	return item.StartsAt, item.EndsAt, false
}

func maxTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return b
	}
	return a
}

func minTime(a, b time.Time) time.Time {
	if a.Before(b) {
		return a
	}
	return b
}
