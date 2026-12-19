import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    origin: str | None = Field(None, pattern=r"^[A-Z]{3}$")
    destination: str | None = Field(None, pattern=r"^[A-Z]{3}$")
    departure: date | None = None
    return_date: date | None = None
    adults: int | None = Field(None, strict=True, ge=1, le=9)
    budget: int | None = Field(None, strict=True, ge=1, le=1_000_000_000_000)
    rooms: int = Field(1, strict=True, ge=1, le=8)
    cabin: Literal["economy", "business"] = "economy"
    nonstop: bool = False
    include_activity: bool = False
    activity_date: date | None = None
    activity_category: Literal["", "nature", "culture", "sightseeing"] = ""
    activity_children: int = Field(0, strict=True, ge=0, le=8)

    def questions(self) -> list[str]:
        fields = {
            "origin": "Which airport are you leaving from?",
            "destination": "Where are you going?",
            "departure": "What day do you want to leave?",
            "return_date": "What day do you want to return?",
            "adults": "How many people are traveling?",
            "budget": "What is your total budget in IDR?",
        }
        questions = [question for field, question in fields.items() if getattr(self, field) is None]
        if self.origin and self.origin == self.destination:
            questions.append("Choose different departure and destination airports.")
        if self.adults and self.rooms > self.adults:
            questions.append("Choose at most one room per traveler.")
        if self.departure and self.return_date and not 1 <= (self.return_date - self.departure).days <= 30:
            questions.append("Choose a return date one to thirty days after departure.")
        if self.include_activity:
            if not self.activity_date:
                questions.append("Which day would you like an activity?")
            elif self.departure and self.return_date and not self.departure <= self.activity_date <= self.return_date:
                questions.append("Choose an activity date within your trip.")
            if self.adults and self.activity_children >= self.adults:
                questions.append("At least one traveler must be an adult for the activity.")
        return questions


AIRPORTS = {"jakarta": "CGK", "bali": "DPS", "denpasar": "DPS", "makassar": "UPG",
            "surabaya": "SUB", "yogyakarta": "YIA", "lombok": "LOP", "medan": "KNO"}
PLACE = r"[a-zA-Z]{3,11}"
ROUTE = re.compile(rf"\b(?:from|dari)\s+({PLACE})\s+(?:to|ke)\s+({PLACE})\b|\b({PLACE})\s*[-→]\s*({PLACE})\b", re.I)
DATES = re.compile(r"\b\d{4}-\d{2}-\d{2}\b")
BUDGET = re.compile(r"\b(?:budget(?:\s+(?:of|up to))?|anggaran|idr|rp)\s*(?:idr\s*|rp\s*)?(\d[\d.,]*)(?:\s*(million|juta|jt|k)\b)?", re.I)


def airport(value: str) -> str | None:
    return AIRPORTS.get(value.lower()) or (value.upper() if len(value) == 3 else None)


def extract(message: str, previous: Preferences) -> Preferences:
    """Read explicit travel slots. Free text never authorizes search or a write."""
    fields = previous.model_dump()
    route = ROUTE.search(message)
    if route:
        origin, destination = route.groups()[:2] if route[1] else route.groups()[2:]
        fields.update(origin=airport(origin), destination=airport(destination))
    else:
        for field, phrase in (("origin", "from|dari"), ("destination", "to|ke")):
            match = re.search(rf"\b(?:{phrase})\s+({PLACE})\b", message, re.I)
            place = airport(match[1]) if match else None
            if place:
                fields[field] = place

    dates = DATES.findall(message)
    try:
        if len(dates) == 2:
            fields["departure"], fields["return_date"] = map(date.fromisoformat, dates)
        elif len(dates) == 1:
            field = "return_date" if previous.departure or re.search(r"\b(return|pulang)\b", message, re.I) else "departure"
            if re.search(r"\b(depart|departure|berangkat)\b", message, re.I):
                field = "departure"
            fields[field] = date.fromisoformat(dates[0])
    except ValueError:
        pass

    for field, phrase, maximum in (("adults", "adults?|travelers?|people|orang|dewasa", 9), ("rooms", "rooms?|kamar", 8)):
        count = re.search(rf"\b(\d{{1,2}})\s*(?:{phrase})\b", message, re.I)
        if count and 1 <= int(count[1]) <= maximum:
            fields[field] = int(count[1])
    cabin = re.search(r"\b(?:(?:cabin|kelas)\s+(economy|business|ekonomi|bisnis)|(economy|business)\s+class)\b",
                      message, re.I)
    if cabin:
        fields["cabin"] = "business" if (cabin[1] or cabin[2]).lower() in ("business", "bisnis") else "economy"
    if re.search(r"\b(?:nonstop only|direct flights? only|tanpa transit)\b", message, re.I):
        fields["nonstop"] = True
    if re.search(r"\b(?:stops? (?:allowed|ok)|boleh transit)\b", message, re.I):
        fields["nonstop"] = False
    budget = BUDGET.search(message)
    if budget:
        value, unit = budget.groups()
        unit = (unit or "").lower()
        value = value.rstrip(".,")
        if unit and re.fullmatch(r"\d{1,8}(?:[.,]\d{1,3})?", value):
            whole, _, fraction = value.replace(",", ".").partition(".")
            scale = 1000 if unit == "k" else 1_000_000
            amount = int(whole) * scale + int(fraction.ljust(3, "0")) * (scale // 1000)
        elif not unit and re.fullmatch(r"(?:\d{1,12}|\d{1,3}(?:[.,]\d{3}){1,3})", value):
            amount = int(re.sub(r"[.,]", "", value))
        else:
            amount = 0
        if 0 < amount <= 1_000_000_000_000:
            fields["budget"] = amount
    return Preferences.model_validate(fields)
