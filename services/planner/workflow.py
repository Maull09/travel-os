import asyncio
from collections.abc import Awaitable, Callable
from time import perf_counter
from typing import NotRequired, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import ValidationError

from preferences import Preferences, extract
from solver import Activity, Flight, Proposal, Stay, solve, solve_combined

MAX_CANDIDATES = 12
TIME_BUDGET = 12
Tool = Callable[[str, dict], Awaitable[dict]]


class ToolError(Exception):
    def __init__(self, code: str, retryable: bool = False):
        super().__init__(code)
        self.code = code
        self.retryable = retryable


class PlanState(TypedDict):
    preferences: Preferences
    message: str
    search: bool
    questions: NotRequired[list[str]]
    candidates: NotRequired[list[dict]]
    trace: NotRequired[list[dict]]
    model_trace: NotRequired[dict]
    status: NotRequired[str]
    retryable: NotRequired[bool]
    proposals: NotRequired[list[Proposal]]


def searches(prefs: Preferences) -> list[tuple[str, dict]]:
    flight = {"adults": prefs.adults, "cabin": prefs.cabin}
    result = [
        ("search_flights", dict(flight, origin=prefs.origin, destination=prefs.destination, date=str(prefs.departure))),
        ("search_flights", dict(flight, origin=prefs.destination, destination=prefs.origin, date=str(prefs.return_date))),
        ("search_hotels", {"destination": prefs.destination, "check_in": str(prefs.departure),
                           "check_out": str(prefs.return_date), "guests": prefs.adults, "rooms": prefs.rooms}),
    ]
    if prefs.include_activity:
        result.append(("search_activities", activity_args(prefs)))
    return result


def activity_args(prefs: Preferences) -> dict:
    return {"destination": prefs.destination,"date":str(prefs.activity_date),"category":prefs.activity_category,
            "adults":prefs.adults-prefs.activity_children,"children":prefs.activity_children}


async def timed_tool(tool: Tool, name: str, args: dict) -> tuple[dict, dict]:
    started = perf_counter()
    trace = {"tool": name, "status": "ok"}
    try:
        value = await asyncio.wait_for(tool(name, args), timeout=4.5)
        trace["request_id"] = value.get("request_id")
    except (ToolError, TimeoutError) as error:
        retryable = isinstance(error, TimeoutError) or error.retryable
        trace.update(status="error", retryable=retryable)
        value = {}
    trace["duration_ms"] = round((perf_counter() - started) * 1000, 2)
    return value, trace


def decode(value: dict, model: type[Flight] | type[Stay] | type[Activity]) -> tuple[list, bool]:
    items = value.get("items")
    if not isinstance(items, list):
        return [], True
    candidates = []
    incomplete = bool(value.get("next_cursor") or value.get("truncated")) or len(items) > MAX_CANDIDATES
    for item in items[:MAX_CANDIDATES]:
        try:
            candidates.append(model.model_validate(item))
        except ValidationError:
            incomplete = True
    return candidates, incomplete


def build_graph(tool: Tool, *, enforce_schedule: bool = True, interpret=None):
    async def clarify(state: PlanState):
        prefs = state["preferences"]
        trace = {}
        if state["message"]:
            if interpret:
                prefs, trace = await interpret(state["message"], prefs)
            else:
                prefs = extract(state["message"], prefs)
        questions = prefs.questions()
        return {"preferences": prefs, "questions": questions, "status": "clarify" if questions else "confirm", "model_trace": trace}

    async def search(state: PlanState):
        results = await asyncio.gather(*(timed_tool(tool, name, args) for name, args in searches(state["preferences"])))
        candidates, trace = zip(*results)
        return {"candidates": list(candidates), "trace": list(trace)}

    def rank(state: PlanState):
        errors = [entry for entry in state["trace"] if entry["status"] == "error"]
        if errors:
            return {"status": "unknown", "retryable": any(entry["retryable"] for entry in errors)}
        outbound, inbound, stay = [
            decode(value, model) for value, model in zip(state["candidates"], (Flight, Flight, Stay))
        ]
        if state["preferences"].include_activity:
            activity, incomplete = decode(state["candidates"][3], Activity)
            status, proposals = solve_combined(state["preferences"], outbound[0], inbound[0], stay[0], activity,
                                               incomplete=outbound[1] or inbound[1] or stay[1] or incomplete)
            return {"status":status,"proposals":proposals}
        status, proposals = solve(state["preferences"], outbound[0], inbound[0], stay[0],
                                  incomplete=outbound[1] or inbound[1] or stay[1], enforce_schedule=enforce_schedule)
        return {"status": status, "proposals": proposals}

    def after_clarification(state: PlanState):
        return "search" if state["search"] and not state["message"] and not state["questions"] else END

    return (StateGraph(PlanState)
            .add_node("clarify", clarify)
            .add_node("search", search)
            .add_node("rank", rank)
            .add_edge(START, "clarify")
            .add_conditional_edges("clarify", after_clarification, ["search", END])
            .add_edge("search", "rank")
            .add_edge("rank", END)
            .compile())
