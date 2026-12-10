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
  const html = await response.text();
  assert.match(html, /<h1 id="home-title">Explore Indonesia<\/h1>/);
  assert.match(html, /Rocky Uluwatu cliffs above the Indian Ocean/);
  assert.match(html, /Photo credits/);
  assert.doesNotMatch(html, /Demo marketplace · simulated offers|TravelOS sandbox/);
});

await expectResponse("http://127.0.0.1:3000/photos/bali-cliffs.webp", async (response) => {
  assert.match(response.headers.get("content-type"), /^image\/webp/);
  await response.body.cancel();
});

for (const endpoint of ["live", "ready"]) {
  await expectResponse(`http://127.0.0.1:8080/health/${endpoint}`, async (response) => {
    assert.deepEqual(await response.json(), { status: "ok" });
  });
}

console.log("Web, local photography, API liveness, and database readiness passed.");
