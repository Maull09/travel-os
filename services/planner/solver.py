from datetime import date, datetime, time, timedelta, timezone
from itertools import product
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field

from preferences import Preferences


class Flight(BaseModel):
    model_config = ConfigDict(coerce_numbers_to_str=False)
    id: UUID
    airline: str = Field(max_length=180)
    number: str = Field(max_length=30)
    origin: str
    destination: str
    departure: datetime
    arrival: datetime
    originZone: str
    destinationZone: str
    stops: int = Field(strict=True, ge=0)
    cabin: str
    partyTotalIDR: int = Field(strict=True, ge=0)
    available: int = Field(strict=True, ge=0)
    durationMinutes: int = Field(strict=True, ge=1)


class Stay(BaseModel):
    id: UUID
    roomID: UUID
    name: str = Field(max_length=180)
    room: str = Field(max_length=180)
    destination: str
    timezone: str
    checkInTime: time | None = None
    checkOutTime: time | None = None
    occupancy: int = Field(strict=True, ge=1)
    totalIDR: int = Field(strict=True, ge=0)
    available: int = Field(strict=True, ge=0)


class Activity(BaseModel):
    id: UUID
    package: UUID
    slot: UUID
    name: str = Field(max_length=160)
    packageName: str = Field(max_length=160)
    venue: str = Field(max_length=200)
    destination: str
    timezone: str
    visitDate: date
    startsAt: datetime
    endsAt: datetime
    meetingAt: datetime | None = None
    totalIDR: int = Field(strict=True, ge=1)


class Proposal(BaseModel):
    outbound: Flight
    inbound: Flight
    stay: Stay
    total: int
    reason: str
    activity: Activity | None = None


def position(flight: Flight, origin: str, destination: str, day: date, prefs: Preferences) -> bool:
    return (
        (flight.origin, flight.destination, flight.cabin) == (origin, destination, prefs.cabin)
        and flight.available >= prefs.adults and (not prefs.nonstop or flight.stops == 0)
        and flight.departure.tzinfo is not None and flight.arrival.tzinfo is not None
        and flight.arrival > flight.departure
        and flight.departure.astimezone(ZoneInfo(flight.originZone)).date() == day
    )


def schedule(outbound: Flight, inbound: Flight, stay: Stay, prefs: Preferences) -> bool | None:
    if not stay.checkInTime or not stay.checkOutTime:
        return None
    zone = ZoneInfo(stay.timezone)
    end_of_arrival_day = datetime.combine(prefs.departure + timedelta(days=1), time.min, zone)
    checkout = datetime.combine(prefs.return_date, stay.checkOutTime, zone)
    return (
        outbound.arrival + timedelta(minutes=60) < end_of_arrival_day
        and inbound.departure >= checkout.astimezone(timezone.utc) + timedelta(minutes=90)
        and outbound.arrival < inbound.departure
    )


def solve(prefs: Preferences, outbound: list[Flight], inbound: list[Flight], stays: list[Stay],
          *, incomplete: bool = False, enforce_schedule: bool = True) -> tuple[str, list[Proposal]]:
    if not outbound or not inbound or not stays:
        return ("unknown" if incomplete else "unavailable"), []
    within_budget = False
    options = []
    for first, last, stay in product(outbound, inbound, stays):
        total = first.partyTotalIDR + last.partyTotalIDR + stay.totalIDR
        try:
            valid = (
                first.id != last.id
                and position(first, prefs.origin, prefs.destination, prefs.departure, prefs)
                and position(last, prefs.destination, prefs.origin, prefs.return_date, prefs)
                and stay.destination == prefs.destination and stay.available >= prefs.rooms
                and stay.occupancy * prefs.rooms >= prefs.adults
            )
            if not valid or total > prefs.budget:
                continue
            within_budget = True
            fits = schedule(first, last, stay, prefs) if enforce_schedule else True
        except ZoneInfoNotFoundError:
            incomplete = True
            continue
        if fits is None:
            incomplete = True
        elif fits:
            options.append(Proposal(outbound=first, inbound=last, stay=stay, total=total, reason=""))
    if not options:
        return ("unknown" if incomplete else "schedule" if within_budget else "constraints"), []
    options.sort(key=lambda option: (
        option.total, option.outbound.durationMinutes + option.inbound.durationMinutes,
        option.outbound.id, option.inbound.id, option.stay.id, option.stay.roomID,
    ))
    chosen = [(options[0], "Lowest total")]
    fastest = min(options, key=lambda option: option.outbound.durationMinutes + option.inbound.durationMinutes)
    if fastest != options[0]:
        chosen.append((fastest, "Shortest flight time"))
    different = next((option for option in options if option.stay.id not in {item.stay.id for item, _ in chosen}), None)
    if different:
        chosen.append((different, "Different hotel"))
    for option in options:
        if len(chosen) == 3:
            break
        if all(option != item for item, _ in chosen):
            chosen.append((option, "Different itinerary"))
    return "ready", [option.model_copy(update={"reason": reason}) for option, reason in chosen]


def solve_combined(prefs: Preferences, outbound: list[Flight], inbound: list[Flight], stays: list[Stay],
                   activities: list[Activity], *, incomplete: bool = False) -> tuple[str, list[Proposal]]:
    if not activities:
        return ("unknown" if incomplete else "activity_unavailable"), []
    if prefs.activity_date in (prefs.departure, prefs.return_date):
        return "transfer_review", []
    options: list[Proposal] = []
    for item in activities:
        if (item.destination != prefs.destination or item.visitDate != prefs.activity_date
                or item.totalIDR >= prefs.budget or item.startsAt.tzinfo is None or item.endsAt.tzinfo is None
                or item.endsAt <= item.startsAt):
            continue
        reduced = prefs.model_copy(update={"budget": prefs.budget - item.totalIDR})
        try:
            day = (item.meetingAt or item.startsAt).astimezone(ZoneInfo(item.timezone)).date()
            if day != item.visitDate:
                continue
            # Flights can arrive on the following day and still require transfer evidence.
            matching = [flight for flight in outbound if flight.arrival.astimezone(ZoneInfo(item.timezone)).date() < day]
            _, proposals = solve(reduced, matching, inbound, [stay for stay in stays if stay.timezone == item.timezone],
                                 incomplete=incomplete)
        except ZoneInfoNotFoundError:
            incomplete = True
            continue
        options.extend(proposal.model_copy(update={"activity":item,"total":proposal.total+item.totalIDR})
                       for proposal in proposals)
    if not options:
        return ("unknown" if incomplete else "activity_conflict"), []
    options.sort(key=lambda proposal: (proposal.total, proposal.activity.startsAt, proposal.activity.slot))
    chosen = [options[0].model_copy(update={"reason":"Lowest total"})]
    for option in options[1:]:
        if all((option.activity.slot, option.activity.package) != (prior.activity.slot, prior.activity.package)
               for prior in chosen):
            chosen.append(option.model_copy(update={"reason":"Different activity option"}))
        if len(chosen) == 3:
            break
    return "ready", chosen
