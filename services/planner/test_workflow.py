import asyncio
import json
import unittest
from datetime import date
from unittest.mock import patch
from uuid import UUID

import httpx

from core_client import CoreClient
from model import ollama, travel_words
from preferences import Preferences, extract
from server import app
from workflow import ToolError, build_graph
from evaluate import CatalogFixture, OUTBOUND, INBOUND, HOTEL, ROOM
from server import ApplyRequest, apply_proposal


class PlannerTests(unittest.IsolatedAsyncioTestCase):
    async def test_combined_search_honors_slot_grounding_and_transfer_review(self):
        class Core(CatalogFixture):
            async def call(self, name, args):
                if name == "search_activities":
                    self.calls.append((name,args))
                    self_activity = {"id":str(UUID(int=11)),"package":str(UUID(int=12)),"slot":str(UUID(int=13)),
                        "name":"Fixture Walk","packageName":"Standard","venue":"Garden","destination":"DPS",
                        "timezone":"Asia/Makassar","visitDate":args["date"],"startsAt":args["date"]+"T04:00:00Z",
                        "endsAt":args["date"]+"T05:00:00Z","totalIDR":145000}
                    return {"items":[self_activity] if args["children"]==1 else []}
                return await super().call(name,args)
        prefs = Preferences(origin="CGK",destination="DPS",departure=date(2030,4,3),return_date=date(2030,4,5),
                            adults=2,budget=4000000,include_activity=True,activity_date=date(2030,4,4),activity_children=1)
        core = Core("", 2, 1)
        graph = build_graph(core.call)
        result = await graph.ainvoke({"preferences":prefs,"message":"","search":True})
        self.assertEqual(result["status"],"ready")
        proposal = result["proposals"][0]
        self.assertEqual(proposal.total,2745000)
        body = ApplyRequest(preferences=prefs,outbound=OUTBOUND,inbound=INBOUND,hotel=HOTEL,room=ROOM,total=proposal.total,
                            activity_package=proposal.activity.package,activity_slot=proposal.activity.slot)
        await apply_proposal(body,core)
        self.assertEqual(core.drafts[0]["selections"][-1]["adults"],1)
        self.assertEqual(core.drafts[0]["selections"][-1]["children"],1)
        with self.assertRaisesRegex(ToolError,"stale"):
            await apply_proposal(body.model_copy(update={"activity_slot":UUID(int=99)}),core)
        result = await graph.ainvoke({"preferences":prefs.model_copy(update={"activity_date":prefs.departure}),
                                     "message":"","search":True})
        self.assertEqual(result["status"],"transfer_review")

    def test_explicit_cabin_and_nonstop_preferences_survive_clarification(self):
        initial = extract("Dari Jakarta ke Makassar, 2 orang, kelas bisnis, tanpa transit", Preferences())
        self.assertEqual((initial.destination, initial.cabin, initial.nonstop), ("UPG", "business", True))
        result = extract("stops allowed", initial)
        self.assertEqual((result.cabin, result.nonstop), ("business", False))

    async def test_stop_cancels_all_parallel_reads(self):
        all_started = asyncio.Event()
        started, stopped = [], []

        async def tool(name, args):
            started.append((name, args))
            if len(started) == 3:
                all_started.set()
            try:
                await asyncio.Future()
            finally:
                stopped.append(name)

        prefs = extract("From CGK to DPS 2030-04-03 to 2030-04-05, 2 adults, budget 4 juta", Preferences())
        graph = build_graph(tool)
        running = asyncio.create_task(graph.ainvoke({"preferences": prefs, "search": True, "message": ""}))
        await asyncio.wait_for(all_started.wait(), timeout=2)
        running.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await running
        self.assertCountEqual(stopped, ["search_flights", "search_flights", "search_hotels"])

    async def test_chat_cannot_call_write_tools(self):
        async def transport(_):
            self.fail("Disallowed tool reached Core")

        async with httpx.AsyncClient(transport=httpx.MockTransport(transport)) as client:
            core = CoreClient(client, "travelos_session=example")
            with self.assertRaisesRegex(ToolError, "forbidden"):
                await core.call("confirm_booking", {})

    async def test_model_sees_filtered_travel_words_and_no_supplier_data(self):
        message = "Return from Bali with two adults; Alice alice@example.test +62 812 3456 7890"
        self.assertEqual(travel_words(message), "Return from Bali two adults")

        async def transport(request):
            body = json.loads(request.content)
            self.assertEqual(body["prompt"], "Return from Bali two adults")
            self.assertEqual(body["options"]["num_predict"], 192)
            return httpx.Response(200, json={"response": '{"adults":2}', "prompt_eval_count":17, "eval_count":9})

        async with httpx.AsyncClient(transport=httpx.MockTransport(transport)) as client:
            with patch.dict("os.environ", {"OLLAMA_URL":"http://test", "PLANNER_MODEL":"test-model"}):
                interpret = ollama(client)
            prefs, trace = await interpret(message, Preferences())
        self.assertEqual(prefs.adults, 2)
        self.assertEqual(trace["output_tokens"], 9)

    async def test_plan_rejects_missing_session_and_extra_fields(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://test") as client:
            response = await client.post("/plan", json={"preferences": {}})
            self.assertEqual(response.status_code, 401)
            response = await client.post("/plan", json={"preferences": {}, "tool": "confirm_booking"},
                                         headers={"Cookie": "travelos_session=synthetic-test-cookie"})
            self.assertEqual(response.status_code, 422)
