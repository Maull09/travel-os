import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

const deadline = Date.now() + 60_000;

async function expectResponse(url, validate) {
  for (;;) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      assert.equal(response.status, 200);
      await validate(response);
      return;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw new Error(`Smoke check failed for ${url}`, { cause: error });
      }
      await setTimeout(1_000);
    }
  }
}

await expectResponse("http://127.0.0.1:3000", async (response) => {
  assert.match(await response.text(), /<h1 id="home-title">TravelOS<\/h1>/);
});

for (const endpoint of ["live", "ready"]) {
  await expectResponse(`http://127.0.0.1:8080/health/${endpoint}`, async (response) => {
    assert.deepEqual(await response.json(), { status: "ok" });
  });
}

console.log("Web, API liveness, and database readiness passed.");
