import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

const origin = process.env.TRAVELOS_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const password = "synthetic travel account password";
const airline = "11111111-1111-4111-8111-111111111111";
const hotel = "22222222-2222-4222-8222-222222222222";

function dateIn(days) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", dateStyle: "short" })
    .format(new Date(Date.now() + days * 86_400_000));
}

async function response(path, status, options = {}) {
  const { cookie, method = "GET", body, redirect = "follow" } = options;
  const headers = new Headers({ Origin: origin });
  if (cookie) headers.set("Cookie", cookie);
  if (body) headers.set("Content-Type", "application/json");
  for (let attempt = 0; ; attempt++) {
    const result = await fetch(origin + path, {
      headers, method, body: body && JSON.stringify(body), redirect, signal: AbortSignal.timeout(8000),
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
const flightCatalog = await (await response("/api/v1/catalog/flights", 200)).json();
assert.equal(flightCatalog.items.length, 6);
assert.equal(flightCatalog.nextCursor, 6);
assert.equal(flightCatalog.offset, 0);
assert.equal(flightCatalog.limit, 6);
assert.ok(flightCatalog.total > 1200);
assert.equal(new Set(flightCatalog.items.map((item) => item.id)).size, flightCatalog.items.length);
assert.ok(flightCatalog.items.every((item, i, rows) =>
  Date.parse(item.departure) > Date.now() && (!i || rows[i - 1].departure <= item.departure),
));
const secondCatalogPage = await (await response("/api/v1/catalog/flights?cursor=6", 200)).json();
assert.ok(secondCatalogPage.items.length > 0 &&
  secondCatalogPage.items.every((item) => !flightCatalog.items.some((previous) => previous.id === item.id)));
const laterCatalogPage = await (await response("/api/v1/catalog/flights?cursor=1200", 200)).json();
assert.equal(laterCatalogPage.nextCursor, 1206);
await response("/api/v1/catalog/flights?cursor=-1", 422);

const hotelCatalogPage = await (await response("/api/v1/catalog/hotels", 200)).json();
const largerHotelPage = await (await response("/api/v1/catalog/hotels?limit=12&cursor=12", 200)).json();
assert.deepEqual([largerHotelPage.items.length, largerHotelPage.limit, largerHotelPage.offset, largerHotelPage.total], [12, 12, 12, hotelCatalogPage.total]);
await response("/api/v1/catalog/hotels?limit=10000", 422);
await response("/api/v1/catalog/hotels?destination=invalid", 422);
assert.ok(hotelCatalogPage.items.length > 0 &&
  hotelCatalogPage.items.every((item) => item.city && Array.isArray(item.amenities) && !("nightlyIDR" in item)));
const firstProperty = hotelCatalogPage.items[0];
assert.ok(Number.isInteger(firstProperty.startingNightlyIDR) && firstProperty.startingNightlyIDR > 0);
const jakartaCatalog = await (await response("/api/v1/catalog/hotels?destination=CGK&limit=12", 200)).json();
assert.ok(jakartaCatalog.items.length > 0 && jakartaCatalog.items.every(({ destination }) => destination === "CGK"));
assert.equal(jakartaCatalog.total, jakartaCatalog.items.length);
const overview = await (await response(`/api/v1/offers/${firstProperty.id}/overview`, 200)).json();
assert.deepEqual([overview.address, overview.city, overview.amenities], [firstProperty.address, firstProperty.city, firstProperty.amenities]);
assert.ok(overview.description);
assert.deepEqual([overview.checkInTime, overview.checkOutTime], ["14:00", "11:00"]);
assert.ok(overview.houseRules.includes("Rooms are smoke-free."));
assert.deepEqual(overview.reviewSamples.map(({ score }) => score).sort(), [4, 5]);
assert.deepEqual(firstProperty.sampleReviews, { average: 4.5, count: overview.reviewSamples.length });
assert.deepEqual(overview.rooms.map(({ name, occupancy }) => [name, occupancy]), [["Double", 2], ["Family", 4]]);
const familyRoom = overview.rooms.find(({ name }) => name === "Family");
const doubleRoom = overview.rooms.find(({ name }) => name === "Double");
assert.deepEqual(doubleRoom.standardRate.inclusions, {
  refundable: false, reschedulable: false, mealIncluded: false, services: ["Luggage storage"],
});
assert.deepEqual(familyRoom.standardRate.inclusions, {
  refundable: true, reschedulable: true, mealIncluded: true, services: ["Luggage storage", "Welcome drinks"],
});
assert.deepEqual(doubleRoom.rateOptions.map(({ name }) => name), ["With breakfast", "Flexible"]);
assert.ok(doubleRoom.rateOptions.every((option) => !("unitIDR" in option) && !("priceDeltaIDR" in option)));
assert.equal(familyRoom.sizeM2, 40);
assert.equal(familyRoom.bedSetup, "2 double beds");
assert.ok(familyRoom.features.includes("Bathtub") && !("totalIDR" in familyRoom));
const propertyURL = `/offers/${firstProperty.id}`;
const roomURL = `${propertyURL}/rooms/${familyRoom.id}`;
const propertyHTML = await (await response(propertyURL, 200)).text();
for (const content of ["hotel-exterior.webp", "hotel-pavilion.webp", "hotel-twin-suite.webp", "Up to ",
  "Bathtub", "Choose dates for rates", "Uluwatu", "House rules", "Frequently asked questions",
  "Hotel facilities", "Room amenities", "Parking and transport", "luggage storage", "openstreetmap.org/export/embed.html"]) {
  assert.ok(propertyHTML.includes(content), content);
}
assert.ok(!propertyHTML.includes("View room details") && !propertyHTML.includes("Illustrative room photo"));
assert.ok(!propertyHTML.includes("View all") && !propertyHTML.includes("<dialog"));
assert.match(propertyHTML, /aria-label="Choose a photo"/);
assert.match(propertyHTML, /data-swipeable="true"/);
assert.match(propertyHTML, /aria-keyshortcuts="ArrowLeft ArrowRight"/);
assert.match(propertyHTML, /<h2 id="reviews">Reviews<\/h2>/);
assert.match(propertyHTML, /<h3>Parking and transport<\/h3>[\s\S]*?<h3>Pool and recreation<\/h3>[\s\S]*?<h3>Food and drink<\/h3>[\s\S]*?<h3>Guest services<\/h3>/);
assert.match(propertyHTML, /Breakfast(?:<!-- -->)? (?:<!-- -->)?included/);
assert.match(propertyHTML, /Non-refundable/);
assert.doesNotMatch(propertyHTML, /Sample guest reviews/);
assert.match(propertyHTML, /aria-label="Photo 1 of \d+: [^"]+"[^>]*aria-current="true"/);
assert.doesNotMatch(propertyHTML, /gallery-strip|gallery-arrows/);
const legacy = await response(search(roomURL, { ...hotels, back: "/" }), 307, { redirect: "manual" });
const roomCard = new URL(legacy.headers.get("Location"), origin);
assert.equal(roomCard.pathname, propertyURL);
assert.equal(roomCard.hash, `#room-${familyRoom.id}`);
assert.equal(roomCard.searchParams.get("check_in"), hotels.check_in);
assert.equal(roomCard.searchParams.get("back"), "/");
const datedRoom = await (await response(roomCard.pathname + roomCard.search, 200)).text();
assert.match(datedRoom, /aria-label="Select Double, With breakfast"/);
assert.match(datedRoom, /aria-label="Select Double, Flexible"/);
assert.match(datedRoom, /<details class="rate-conditions"><summary>Rate conditions<\/summary><p>[^<]+<\/p><\/details><div class="rate-choice-pricing">/);
assert.doesNotMatch(datedRoom, /See rates by night/);
const datedChoices = await (await response(search(`/api/v1/offers/${firstProperty.id}`, hotels), 200)).json();
const doubleRate = datedChoices.find(({ roomID }) => roomID === doubleRoom.id);
const [breakfast, flexibleStay] = doubleRate.rateOptions;
assert.deepEqual(doubleRate.rateOptions.map(({ id }) => id), doubleRoom.rateOptions.map(({ id }) => id));
assert.equal(breakfast.unitIDR, doubleRate.nightlyIDR + 90_000);
assert.equal(breakfast.totalIDR, doubleRate.totalIDR + 180_000);
assert.deepEqual(breakfast.nightlyRates.map(({ nightlyIDR }) => nightlyIDR),
  doubleRate.nightlyRates.map(({ nightlyIDR }) => nightlyIDR + 90_000));
assert.equal(breakfast.inclusions.mealIncluded, true);
assert.equal(breakfast.inclusions.refundable, false);
assert.equal(flexibleStay.inclusions.refundable, true);
assert.ok(flexibleStay.totalIDR > breakfast.totalIDR);
const multiRoom = await (await response(search(`/api/v1/offers/${firstProperty.id}`, { ...hotels, rooms: 2 }), 200)).json();
assert.equal(multiRoom.find(({ roomID }) => roomID === doubleRoom.id).rateOptions[0].totalIDR, breakfast.totalIDR * 2);
const selectedStayHTML = await (await response(search(propertyURL, { ...hotels, roomID: doubleRoom.id, rate_option: breakfast.id }), 200)).text();
assert.match(selectedStayHTML, /Selected Double, With breakfast\. View summary/);
assert.match(selectedStayHTML, /Double(?:<!-- -->)? · (?:<!-- -->)?With breakfast/);
assert.match(selectedStayHTML, /<dt>Check-in<\/dt><dd><time/);
assert.match(selectedStayHTML, /<dt>Check-out<\/dt><dd><time/);
assert.match(selectedStayHTML, /<span>Stay total<\/span><strong>/);
const mismatchHTML = await (await response(search(propertyURL, { ...hotels, roomID: familyRoom.id, rate_option: breakfast.id }), 200)).text();
assert.doesNotMatch(mismatchHTML, /Sign in to save to a trip/);
const familyRates = datedChoices.find(({ roomID }) => roomID === familyRoom.id).nightlyRates;
assert.equal(familyRates.length, 2);
for (const night of familyRates) {
  assert.deepEqual(night.inclusions, familyRoom.standardRate.inclusions);
  assert.equal(night.terms, familyRoom.standardRate.terms);
}
await response(`/offers/${hotelCatalogPage.items[1].id}/rooms/${familyRoom.id}`, 404);
await response("/api/v1/catalog/hotels?cursor=invalid", 422);

for (const [path, heading, first] of [
  ["/", "Upcoming flights", flightCatalog.items[0]],
  ["/flights", "Upcoming flights", flightCatalog.items[0]],
  ["/hotels", "Explore hotels", firstProperty],
]) {
  const html = await (await response(path, 200)).text();
  assert.ok(html.includes(heading) && html.includes(`href="/offers/${first.id}?`), path);
}
const jakartaHome = await (await response("/?stay_destination=CGK", 200)).text();
assert.match(jakartaHome, /Explore hotels by destination/);
assert.match(jakartaHome, /\/hotels\?destination=CGK/);
assert.ok(jakartaHome.includes(`href="/offers/${jakartaCatalog.items[0].id}?`));
assert.match(jakartaHome, /2(?:<!-- -->)? (?:<!-- -->)?reviews/);
assert.doesNotMatch(jakartaHome, /sample reviews/);
assert.match(jakartaHome, /per room per night/);
assert.match(await (await response("/hotels?destination=CGK", 200)).text(), /Explore hotels in Jakarta/);
const flightPage = await (await response(search("/api/v1/flights", flights), 200)).json();
assert.equal(flightPage.items.length, 6);
assert.equal(flightPage.nextCursor, 6);
assert.ok(flightPage.items.every((row, i, rows) => !i || rows[i-1].priceIDR <= row.priceIDR));
const firstFlight = flightPage.items[0];
const lastDeparture = new Date(Math.max(...flightPage.items.map(({ departure }) => Date.parse(departure)))).toISOString();
const afterArrival = await (await response(search("/api/v1/flights", { ...flights, depart_at_or_after: lastDeparture, limit: 24 }), 200)).json();
assert.equal(afterArrival.items.length, afterArrival.total);
assert.ok(afterArrival.total > 0 && afterArrival.total < flightPage.total &&
  afterArrival.items.every(({ departure }) => Date.parse(departure) >= Date.parse(lastDeparture)));
await response(search("/api/v1/flights", { ...flights, depart_at_or_after: "invalid" }), 422);
const farePath = `/api/v1/offers/${firstFlight.id}/fares`;
const fares = await (await response(`${farePath}?adults=3`, 200)).json();
assert.deepEqual(fares.map(({ cabin, checkedBagKG }) => [cabin, checkedBagKG]), [["economy", 20], ["business", 30]]);
assert.deepEqual(fares.map(({ inclusions }) => [inclusions.refundable, inclusions.reschedulable, inclusions.mealIncluded]),
  [[false, true, false], [true, true, true]]);
assert.ok(fares[1].inclusions.services.includes("Priority boarding"));
assert.ok(fares.every(({ terms }) => terms.includes("24 hours before departure")));
assert.ok(fares.every((fare) => fare.originCity === "Jakarta" && fare.destinationCity === "Bali" &&
  fare.partyTotalIDR === fare.priceIDR * 3 && fare.carryOnKG === 7));
const flexibleFare = fares[0].rateOptions.find(({ name }) => name === "Flexible");
assert.equal(flexibleFare.unitIDR, fares[0].priceIDR + 210_000);
assert.equal(flexibleFare.totalIDR, flexibleFare.unitIDR * 3);
assert.equal(flexibleFare.checkedBagKG, 30);
assert.equal(flexibleFare.inclusions.refundable, true);
await response(`${farePath}?adults=10`, 422);
const flightHTML = await (await response(`/offers/${firstFlight.id}?adults=3`, 200)).text();
assert.ok(flightHTML.includes("Flight itinerary") && flightHTML.includes("Baggage allowance"));
for (const content of ["Airport guide", "jakarta-airport.webp", "bali-airport.webp", "Frequently asked questions",
  "Airport facilities", "Skytrain", "Nursing rooms", "itinerary-line"]) {
  assert.ok(flightHTML.includes(content), content);
}
assert.match(flightHTML, /id="airport-departure" aria-labelledby="airport-departure-name"/);
assert.match(flightHTML, /<span>Departure(?:<!-- -->)? airport<\/span><strong>CGK<\/strong>/);
assert.match(flightHTML, /id="airport-arrival" aria-labelledby="airport-arrival-name"/);
assert.match(flightHTML, /<span>Arrival(?:<!-- -->)? airport<\/span><strong>DPS<\/strong>/);
assert.match(flightHTML, /href="https:\/\/ngurahrai\.injourneyairports\.id\/" aria-label="Airport information for DPS"/);
assert.match(flightHTML, /<figcaption>Ngurah Rai Airport · International terminal<\/figcaption>/);
assert.match(flightHTML, /<h2 id="reviews">Reviews<\/h2>/);
assert.match(flightHTML, /Priority boarding/);
assert.match(flightHTML, /<summary>Fare conditions<\/summary>/);
assert.doesNotMatch(flightHTML, /Sample airline reviews/);
assert.ok(!flightHTML.includes("Simulated fare"));
assert.match(flightHTML, /aria-label="Select Business, Standard"/);
assert.match(flightHTML, /aria-label="Select Economy, Flexible"/);
const selectedFlightHTML = await (await response(`/offers/${firstFlight.id}?adults=3&cabin=economy&rate_option=${flexibleFare.id}`, 200)).text();
assert.match(selectedFlightHTML, /Economy(?:<!-- -->)? · (?:<!-- -->)?Flexible/);
assert.match(selectedFlightHTML, /<dt>Departure<\/dt><dd><time/);
assert.match(selectedFlightHTML, /<dt>Fare per adult<\/dt>/);
assert.match(selectedFlightHTML, /<span>Fare total<\/span><strong>/);
assert.match(selectedFlightHTML, /Selected Economy, Flexible\. View summary/);

const customer = await login("customer");
const tripPath = "/api/v1/trips";
const staySelection = { offer: firstProperty.id, room: doubleRoom.id, checkIn: hotels.check_in,
  checkOut: hotels.check_out, rooms: 2, rateOption: breakfast.id };
const fareSelection = { offer: firstFlight.id, cabin: "economy", rateOption: flexibleFare.id };
await response(tripPath, 422, { method: "POST", cookie: customer, body: {
  title: "Invalid room option", travelers: 2, selection: { ...staySelection, room: familyRoom.id },
} });
const createTrip = await response(tripPath, 201, { method: "POST", cookie: customer, body: {
  title: "Package comparison", travelers: 2, selection: staySelection,
} });
let trip = await createTrip.json();
const draftPath = `${tripPath}/${trip.id}`;
try {
  assert.equal(trip.totalIDR, breakfast.totalIDR * 2);
  assert.equal(trip.items[0].selection.rateOption, breakfast.id);
  assert.equal(trip.items[0].details.rateOptionName, "With breakfast");
  await response(`${draftPath}/items`, 422, { method: "POST", cookie: customer, body: {
    revision: trip.revision, selection: { ...fareSelection, cabin: "business" },
  } });
  trip = await (await response(`${draftPath}/items`, 200, { method: "POST", cookie: customer, body: {
    revision: trip.revision, selection: fareSelection,
  } })).json();
  assert.equal(trip.totalIDR, breakfast.totalIDR * 2 + flexibleFare.unitIDR * 2);
  assert.equal(trip.items.find(({ kind }) => kind === "airline").details.checkedBagKG, 30);
  trip = await (await response(draftPath, 200, { method: "PATCH", cookie: customer, body: {
    revision: trip.revision, travelers: 3,
  } })).json();
  assert.equal(trip.totalIDR, breakfast.totalIDR * 2 + flexibleFare.totalIDR);
  assert.equal(trip.items.find(({ kind }) => kind === "airline").selection.rateOption, flexibleFare.id);
  const itinerary = await (await response(`/trips/${trip.id}`, 200, { cookie: customer })).text();
  assert.match(itinerary, /With breakfast/);
  assert.match(itinerary, /Economy(?:<!-- -->)? · (?:<!-- -->)?Flexible/);
  const afterSave = await (await response(farePath, 200)).json();
  assert.equal(afterSave[0].available, fares[0].available);
} finally {
  await response(draftPath, 204, { method: "DELETE", cookie: customer, body: { revision: trip.revision } });
}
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
const propertyFilter = { ...hotels, group: "property" };
const groupPages = await Promise.all([0, 6, 2000].map(async (cursor) =>
  (await response(search("/api/v1/hotels", { ...propertyFilter, cursor }), 200)).json()));
const grouped = groupPages.flatMap(({ items }) => items);
assert.equal(grouped.length, new Set(grouped.map(({ id }) => id)).size);
assert.ok(groupPages.every(({ total }) => total === grouped.length));
assert.ok(grouped.length < hotelPage.total && grouped.every(({ room }) => room === "Double"));
assert.deepEqual(grouped.find(({ id }) => id === firstProperty.id).sampleReviews, firstProperty.sampleReviews);
assert.deepEqual(groupPages[2].items, []);
const datedHotelsHTML = await (await response(search("/hotels", { ...hotels, limit: 12 }), 200)).text();
assert.ok(datedHotelsHTML.includes(`1–${grouped.length} of ${grouped.length} results`));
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
assert.deepEqual(await (await response(`${flightOffer}/fares`, 200)).json(), []);
await response(`${hotelCatalog}/${draft.id}/publish`,404,{method:"POST",cookie:hotelCookie,body:{version:draft.version}});
const updated = await (await response(`${airlineCatalog}/${draft.id}`,200,{method:"PUT",cookie:airlineCookie,body:{flight:{...flight,priceIDR:440000},version:draft.version}})).json();
await response(`${airlineCatalog}/${draft.id}/publish`,409,{method:"POST",cookie:airlineCookie,body:{version:draft.version}});
const published = await (await response(`${airlineCatalog}/${draft.id}/publish`,200,{method:"POST",cookie:airlineCookie,body:{version:updated.version}})).json();
assert.equal((await (await response(flightOffer,200)).json()).priceIDR,440000);
assert.deepEqual((await (await response(`${flightOffer}/overview`, 200)).json()).reviewSamples, []);
await response(`${flightOffer}?adults=9`,404);
const unavailableFares = await (await response(`${flightOffer}/fares?adults=9`, 200)).json();
assert.equal(unavailableFares.length, 1);
assert.ok(!("partyTotalIDR" in unavailableFares[0]) && !("checkedBagKG" in unavailableFares[0]));
const archived = await (await response(`${airlineCatalog}/${draft.id}/archive`,200,{method:"POST",cookie:airlineCookie,body:{version:published.version}})).json();
assert.equal(archived.state,"archived");
await response(flightOffer,404);
assert.deepEqual(await (await response(`${flightOffer}/fares`, 200)).json(), []);
assert.ok((await (await response(airlineCatalog,200,{cookie:airlineCookie})).json()).some((item) => item.id === draft.id && item.state === "archived"));

const stay = {
  name:"Catalog integration stay", destination:"DPS", address:"Synthetic location", timezone:"Asia/Makassar",
  amenities:["wifi"], room:"Double", occupancy:2, priceIDR:150000, terms:"Synthetic test",
  from:dateIn(2), until:dateIn(3), capacity:4,
};
const hotelDraft = await (await response(hotelCatalog,201,{method:"POST",cookie:hotelCookie,body:{hotel:stay}})).json();
const hotelPublished = await (await response(`${hotelCatalog}/${hotelDraft.id}/publish`,200,{method:"POST",cookie:hotelCookie,body:{version:hotelDraft.version}})).json();
const hotelOffer = `/api/v1/offers/${hotelDraft.id}`;
const partnerRoomOverview = await (await response(`${hotelOffer}/overview`, 200)).json();
assert.deepEqual(partnerRoomOverview.rooms[0].features, []);
assert.ok(!("demoGallery" in partnerRoomOverview.rooms[0]) && !("sizeM2" in partnerRoomOverview.rooms[0]));
assert.ok(!("checkInTime" in partnerRoomOverview) && !("description" in partnerRoomOverview));
const singlePhotoHTML = await (await response(`/offers/${hotelDraft.id}`, 200)).text();
assert.match(singlePhotoHTML, /aria-label="Hotel photos"/);
assert.doesNotMatch(singlePhotoHTML, /aria-label="Choose a photo"|data-swipeable/);
async function discoverStay(id) {
  const listings = await (await response("/api/v1/catalog/hotels?destination=DPS&limit=24", 200)).json();
  const property = listings.items.find((item) => item.id === id);
  assert.ok(property, "published stay appears in its destination");
  return property;
}
const baseListing = await discoverStay(hotelDraft.id);
assert.equal(baseListing.startingNightlyIDR, stay.priceIDR);
assert.equal(baseListing.sampleReviews, null);
const seasonalRate = await (await response(`/api/v1/partners/${hotel}/rates`, 201, {
  method: "POST", cookie: hotelCookie, body: {
    offer: hotelDraft.id, variant: partnerRoomOverview.rooms[0].id,
    begins: stay.from, ends: stay.until, priceIDR: 110000, terms: "Integration seasonal price",
  },
})).json();
assert.equal((await discoverStay(hotelDraft.id)).startingNightlyIDR, 110000);
await response(`/api/v1/partners/${hotel}/rates/${seasonalRate.id}/archive`, 200,
  { method: "POST", cookie: hotelCookie, body: { version: seasonalRate.version } });
assert.equal((await discoverStay(hotelDraft.id)).startingNightlyIDR, stay.priceIDR);
await response(search(hotelOffer,{...hotels,check_out:stay.until}),200);
await response(search(hotelOffer,hotels),404);
await response(`${hotelCatalog}/${hotelDraft.id}/archive`,200,{method:"POST",cookie:hotelCookie,body:{version:hotelPublished.version}});

const futureStay = await (await response(hotelCatalog, 201, {
  method: "POST", cookie: hotelCookie, body: { hotel: {
    ...stay, name: "Catalog integration future stay", from: dateIn(35), until: dateIn(36),
  } },
})).json();
const futurePublished = await (await response(`${hotelCatalog}/${futureStay.id}/publish`, 200, {
  method: "POST", cookie: hotelCookie, body: { version: futureStay.version },
})).json();
assert.ok(!("startingNightlyIDR" in await discoverStay(futureStay.id)));
await response(`${hotelCatalog}/${futureStay.id}/archive`, 200, {
  method: "POST", cookie: hotelCookie, body: { version: futurePublished.version },
});

for (const [path, params, heading] of [["/flights",flights,"Available outbound flights"],["/hotels",hotels,"Available stays"]]) {
  assert.ok((await (await response(search(path,params),200)).text()).includes(heading));
}
console.log("Public catalog browsing, ownership, publish/archive, version conflicts, filters, pagination and all-night availability passed.");
