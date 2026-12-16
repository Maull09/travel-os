import asyncio
import json
import logging
import re
from time import perf_counter
from uuid import UUID, uuid4

import httpx
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from core_client import CoreClient
from model import ollama
from preferences import Preferences
from solver import Activity, Flight, Stay, solve, solve_combined
from workflow import TIME_BUDGET, ToolError, activity_args, build_graph, decode, timed_tool

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
logger = logging.getLogger("uvicorn.error")


class PlanRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferences: Preferences
    message: str = Field("", max_length=800)
    search: bool = False


class ApplyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    preferences: Preferences
    outbound: UUID
    inbound: UUID
    hotel: UUID
    room: UUID
    activity_package: UUID | None = None
    activity_slot: UUID | None = None
    total: int = Field(strict=True, ge=0, le=1_000_000_000_000)


def cookie(value: str) -> str:
    if not re.fullmatch(r"travelos_session=[a-zA-Z0-9%._~-]{16,512}", value):
        raise HTTPException(401, "authentication_required")
    return value


def event(kind: str, **data) -> str:
    return json.dumps({"kind": kind, **data}, ensure_ascii=False) + "\n"


@app.post("/plan")
async def plan(body: PlanRequest, request: Request, session: str = Header("", alias="Cookie")):
    credential = cookie(session)
    run_id = str(uuid4())

    async def stream():
        started = perf_counter()
        status, trace, model_trace = "stopped", [], {}
        prefs = body.preferences
        questions = []
        retryable = False
        proposals = []
        try:
            async with httpx.AsyncClient(timeout=4.5, trust_env=False) as client:
                graph = build_graph(CoreClient(client, credential).call, interpret=ollama(client))
                async with asyncio.timeout(TIME_BUDGET):
                    async for update in graph.astream(body.model_dump(round_trip=True) | {"preferences": prefs},
                                                     config={"recursion_limit": 6}, stream_mode="updates"):
                        if await request.is_disconnected():
                            return
                        if change := update.get("clarify"):
                            prefs, questions, status = change["preferences"], change["questions"], change["status"]
                            model_trace = change["model_trace"]
                            if body.search and not body.message and not questions:
                                yield event("progress", stage="search")
                                status = "stopped"
                        if change := update.get("search"):
                            trace = change["trace"]
                            if all(entry["status"] == "ok" for entry in trace):
                                yield event("progress", stage="compare")
                        if change := update.get("rank"):
                            status = change["status"]
                            proposals, retryable = change.get("proposals", []), change.get("retryable", False)
        except TimeoutError:
            status, retryable = "unknown", True
        finally:
            logger.info("planner %s", json.dumps({"run_id": run_id, "status": status,
                        "duration_ms": round((perf_counter() - started) * 1000, 2), "tools": trace, "model": model_trace}))
        yield event("result", status=status, preferences=prefs.model_dump(mode="json"), questions=questions,
                    proposals=[item.model_dump(mode="json") for item in proposals], retryable=retryable)

    return StreamingResponse(stream(), media_type="application/x-ndjson", headers={"Cache-Control": "no-store"})


async def apply_proposal(body: ApplyRequest, core: CoreClient) -> dict:
    prefs = body.preferences
    activity_ids = (body.activity_package is not None, body.activity_slot is not None)
    if prefs.questions() or activity_ids != (prefs.include_activity, prefs.include_activity):
        raise ToolError("invalid_preferences")
    flight = {"kind": "flight", "quantity": prefs.adults, "cabin": prefs.cabin}
    checks = [
        dict(flight, offer_id=str(body.outbound)),
        dict(flight, offer_id=str(body.inbound)),
        {"offer_id": str(body.hotel), "kind": "hotel", "quantity": prefs.rooms, "guests": prefs.adults,
         "check_in": str(prefs.departure), "check_out": str(prefs.return_date)},
    ]
    pending = [timed_tool(core.call, "check_availability", args) for args in checks]
    if prefs.include_activity:
        pending.append(timed_tool(core.call, "search_activities",
                                  dict(activity_args(prefs), slot=str(body.activity_slot), package=str(body.activity_package))))
    values = await asyncio.gather(*pending)
    if any(trace.get("retryable") for _, trace in values):
        raise ToolError("catalog_error", True)
    outbound, inbound, stays = [decode(value, model)[0] for (value, _), model in zip(values, (Flight, Flight, Stay))]
    legs = ([item for item in outbound if item.id == body.outbound],
            [item for item in inbound if item.id == body.inbound],
            [item for item in stays if item.id == body.hotel and item.roomID == body.room])
    if prefs.include_activity:
        activities = [item for item in decode(values[3][0], Activity)[0]
                      if item.package == body.activity_package and item.slot == body.activity_slot]
        _, options = solve_combined(prefs, *legs, activities)
    else:
        _, options = solve(prefs, *legs)
    if not options or options[0].total != body.total:
        raise ToolError("stale")
    selections = [
        {"offer": str(body.outbound), "cabin": prefs.cabin},
        {"offer": str(body.hotel), "room": str(body.room), "rooms": prefs.rooms,
         "checkIn": str(prefs.departure), "checkOut": str(prefs.return_date)},
        {"offer": str(body.inbound), "cabin": prefs.cabin},
    ]
    if activity := options[0].activity:
        selections.append({"offer":str(activity.id),"package":str(activity.package),"slot":str(activity.slot),
                           "adults":prefs.adults-prefs.activity_children,"children":prefs.activity_children})
    return await core.create_draft({
        "title": f"{prefs.origin} – {prefs.destination} round trip",
        "travelers": prefs.adults,
        "expectedTotalIDR": options[0].total,
        "selections": selections,
    })


@app.post("/apply")
async def apply(body: ApplyRequest, session: str = Header("", alias="Cookie")):
    credential = cookie(session)
    try:
        async with httpx.AsyncClient(timeout=4.5, trust_env=False) as client:
            result = await apply_proposal(body, CoreClient(client, credential))
    except ToolError as error:
        status = {"stale": 409, "invalid_preferences": 422, "unauthenticated": 401}.get(error.code, 503)
        return JSONResponse({"error": error.code}, status_code=status)
    return JSONResponse(result, status_code=201)
