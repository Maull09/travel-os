import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

const origin = "http://127.0.0.1:3000";
const password = "synthetic travel account password";
const airline = "11111111-1111-4111-8111-111111111111";
const hotel = "22222222-2222-4222-8222-222222222222";

function dateIn(days) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short" })
    .format(new Date(Date.now() + days * 86_400_000));
}

async function response(path, status, options = {}) {
  const { cookie, method = "GET", body } = options;
  const headers = new Headers({ Origin: origin });
  if (cookie) headers.set("Cookie", cookie);
  if (body) headers.set("Content-Type", "application/json");
  for (let attempt = 0; ; attempt++) {
    const result = await fetch(origin + path, {
      headers, method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000),
    });
    if (result.status === 429 && attempt < 3) {
      await setTimeout(1000);
      continue;
    }
    if (result.status !== status) {
      assert.fail(`${method} ${path} wanted ${status}, received ${result.status}: ${(await result.text()).slice(0,500)}`);
    }
    return result;
  }
}

async function login(kind) {
  const result = await response("/api/v1/auth/login", 204, {
    method: "POST", body: { email: `identity-${kind}@example.test`, password },
  });
  return result.headers.get("Set-Cookie").split(";")[0];
}

function search(path, params) {
  return `${path}?${new URLSearchParams(params)}`;
}

const flights = { origin: "CGK", destination: "DPS", departure_date: dateIn(2), adults: "1" };
const hotels = { destination: "DPS", check_in: dateIn(2), check_out: dateIn(4), guests: "2", rooms: "1" };
const flightPage = await (await response(search("/api/v1/flights", flights), 200)).json();
assert.equal(flightPage.items.length, 6);
assert.equal(flightPage.nextCursor, 6);
assert.ok(flightPage.items.every((row, i, rows) => !i || rows[i-1].priceIDR <= row.priceIDR));
const nextFlights = await (await response(search("/api/v1/flights",{...flights,cursor:6}), 200)).json();
assert.ok(nextFlights.items.every((item) => !flightPage.items.some((previous) => previous.id === item.id)));
const nonstop = await (await response(search("/api/v1/flights",{...flights,stops:0,depart_after:8,depart_before:18}), 200)).json();
assert.ok(nonstop.items.length > 0 && nonstop.items.every((item) => item.stops === 0));
assert.equal((await (await response(search("/api/v1/flights",{...flights,cabin:"business"}), 200)).json()).items[0].cabin,"business");
await response(search("/api/v1/flights",{...flights,destination:"CGK"}),422);
await response(search("/api/v1/flights",{...flights,departure_date:"invalid"}),422);
await response(search("/api/v1/flights",{...flights,departure_date:"2000-01-01"}),422);
await response(search("/api/v1/flights",{...flights,cursor:"-1"}),422);

const hotelPage = await (await response(search("/api/v1/hotels",hotels), 200)).json();
assert.equal(hotelPage.items.length,6);
assert.equal(hotelPage.nextCursor,6);
assert.ok(hotelPage.items.every((item) => item.totalIDR === item.nightlyIDR * 2));
const filtered = await (await response(search("/api/v1/hotels",{...hotels,amenity:"pool",room:"Family",guests:4}),200)).json();
assert.ok(filtered.items.length > 0 && filtered.items.every((item) => item.amenities.includes("pool") && item.occupancy >= 4));
const needsMoreCapacity = await (await response(search("/api/v1/hotels",{...hotels,guests:12}),200)).json();
assert.deepEqual(needsMoreCapacity.items, []);
await response(search("/api/v1/hotels",{...hotels,check_out:hotels.check_in}),422);
await response(search("/api/v1/hotels",{...hotels,check_in:"2000-01-01",check_out:"2000-01-02"}),422);
await response(search("/api/v1/hotels",{...hotels,amenity:"unknown"}),422);

const airlineCookie = await login("airline");
const hotelCookie = await login("hotel");
const airlineCatalog = `/api/v1/partners/${airline}/catalog`;
const hotelCatalog = `/api/v1/partners/${hotel}/catalog`;
await response(airlineCatalog, 401);
await response(airlineCatalog, 404, { cookie: hotelCookie });
const flight = {
  origin: "CGK", destination: "DPS", number: "QA123",
  departure: `${dateIn(2)}T09:00:00Z`, arrival: `${dateIn(2)}T10:00:00Z`,
  stops: 0, cabin: "economy", capacity: 8, priceIDR: 420000,
};
await response(airlineCatalog, 422, { method:"POST", cookie:airlineCookie, body:{flight:{...flight,capacity:0}} });
const draft = await (await response(airlineCatalog,201,{method:"POST",cookie:airlineCookie,body:{flight}})).json();
assert.equal(draft.state,"draft");
const flightOffer = `/api/v1/offers/${draft.id}`;
await response(flightOffer,404);
await response(`${hotelCatalog}/${draft.id}/publish`,404,{method:"POST",cookie:hotelCookie,body:{version:draft.version}});
const updated = await (await response(`${airlineCatalog}/${draft.id}`,200,{method:"PUT",cookie:airlineCookie,body:{flight:{...flight,priceIDR:440000},version:draft.version}})).json();
await response(`${airlineCatalog}/${draft.id}/publish`,409,{method:"POST",cookie:airlineCookie,body:{version:draft.version}});
const published = await (await response(`${airlineCatalog}/${draft.id}/publish`,200,{method:"POST",cookie:airlineCookie,body:{version:updated.version}})).json();
assert.equal((await (await response(flightOffer,200)).json()).priceIDR,440000);
await response(`${flightOffer}?adults=9`,404);
const archived = await (await response(`${airlineCatalog}/${draft.id}/archive`,200,{method:"POST",cookie:airlineCookie,body:{version:published.version}})).json();
assert.equal(archived.state,"archived");
await response(flightOffer,404);
assert.ok((await (await response(airlineCatalog,200,{cookie:airlineCookie})).json()).some((item) => item.id === draft.id && item.state === "archived"));

const stay = {
  name:"Catalog integration stay", destination:"DPS", address:"Synthetic location", timezone:"Asia/Makassar",
  amenities:["wifi"], room:"Double", occupancy:2, priceIDR:150000, terms:"Synthetic test",
  from:dateIn(2), until:dateIn(3), capacity:4,
};
const hotelDraft = await (await response(hotelCatalog,201,{method:"POST",cookie:hotelCookie,body:{hotel:stay}})).json();
const hotelPublished = await (await response(`${hotelCatalog}/${hotelDraft.id}/publish`,200,{method:"POST",cookie:hotelCookie,body:{version:hotelDraft.version}})).json();
const hotelOffer = `/api/v1/offers/${hotelDraft.id}`;
await response(search(hotelOffer,{...hotels,check_out:stay.until}),200);
await response(search(hotelOffer,hotels),404);
await response(`${hotelCatalog}/${hotelDraft.id}/archive`,200,{method:"POST",cookie:hotelCookie,body:{version:hotelPublished.version}});

for (const [path, params, heading] of [["/flights",flights,"Available outbound flights"],["/hotels",hotels,"Available stays"]]) {
  assert.ok((await (await response(search(path,params),200)).text()).includes(heading));
}
console.log("Catalog ownership, publish/archive, version conflicts, flight/hotel filters, pagination and all-night availability passed.");
