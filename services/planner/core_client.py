import os

import httpx

from workflow import ToolError

READ_TOOLS = frozenset({"search_flights", "search_hotels", "search_activities", "check_availability"})


class CoreClient:
    def __init__(self, client: httpx.AsyncClient, session: str):
        self.client = client
        self.headers = {"Cookie": session, "Origin": os.getenv("WEB_ORIGIN", "http://127.0.0.1:3000")}
        self.api = os.getenv("API_URL", "http://127.0.0.1:8080") + "/api/v1"

    async def call(self, name: str, args: dict) -> dict:
        if name not in READ_TOOLS:
            raise ToolError("forbidden")
        try:
            response = await self.client.post(
                self.api + "/mcp",
                headers={**self.headers, "Accept": "application/json, text/event-stream",
                         "MCP-Protocol-Version": "2025-11-25"},
                json={"jsonrpc": "2.0", "id": 1, "method": "tools/call",
                      "params": {"name": name, "arguments": args}},
            )
            if not response.is_success:
                raise ToolError("unauthenticated" if response.status_code in (401, 403) else "catalog_error",
                                response.status_code == 429 or response.status_code >= 500)
            result = response.json()["result"]["structuredContent"]
            if result["status"] != "ok":
                raise ToolError(result["error_code"], result["retryable"])
            data = result["data"]
            return {**data, "request_id": result["request_id"]}
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            raise ToolError("catalog_error", True) from error

    async def create_draft(self, body: dict) -> dict:
        try:
            response = await self.client.post(self.api + "/trips", headers=self.headers, json=body)
            if response.status_code in (404, 409, 422):
                raise ToolError("stale")
            if response.status_code in (401, 403):
                raise ToolError("unauthenticated")
            response.raise_for_status()
            return {"id": response.json()["id"]}
        except (httpx.HTTPError, KeyError, TypeError, ValueError) as error:
            raise ToolError("draft_unavailable") from error
