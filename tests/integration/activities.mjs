import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";

const base = process.env.TRAVELOS_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const day = (offset) => new Intl.DateTimeFormat("sv-SE", { dateStyle: "short", timeZone:"Asia/Jakarta" })
  .format(Date.now() + offset * 86400000);

async function read(path, expected = 200) {
  const response = await fetch(base + "/api/v1" + path, { signal: AbortSignal.timeout(5000) });
  const body = await response.json();
  assert.equal(response.status, expected, JSON.stringify(body));
  return body;
}

const browse = await read("/activities");
assert.ok(browse.total >= 5);
assert.ok(browse.items.every(item => item.startingAdultIDR === 90000));
const nature = await read("/activities?destination=DPS&category=nature");
assert.equal(nature.total, 1);
assert.equal(nature.items[0].format, "fixed_date");
const walk = (await read("/activities?destination=DPS&category=culture&date=" + day(5))).items[0];
assert.equal(walk.format, "scheduled");
assert.equal(walk.timezone, "Asia/Makassar");
const undated = await read("/activities/" + walk.id);
assert.ok(undated.meetingPoint && undated.operatingHours);
assert.ok(undated.packages.every(item => item.slots.length === 0 && item.policyVersion === 1));

const dayPath = "/activities/" + walk.id + "?date=" + day(5);
const detail = await read(dayPath + "&adults=2");
const standard = detail.packages.find(item => item.name === "Standard");
const plus = detail.packages.find(item => item.name === "Plus");
assert.deepEqual(standard.slots.map(slot => slot.id), plus.slots.map(slot => slot.id));
assert.deepEqual(standard.slots.map(slot => slot.status), ["sold_out", "available"]);
assert.deepEqual(plus.slots.map(slot => slot.status), ["sold_out", "available"]);
assert.equal(standard.slots[1].partyTotalIDR, 180000);
assert.equal(plus.slots[1].partyTotalIDR, 290000);
assert.ok(standard.slots.every(slot => slot.visitDate === day(5) && Date.parse(slot.meetingAt) < Date.parse(slot.startsAt)));

const family = await read(dayPath + "&adults=1&children=1");
assert.equal(family.packages.find(item => item.name === "Standard").slots[1].partyTotalIDR, 145000);
const ineligible = family.packages.find(item => item.name === "Plus").slots[1];
assert.equal(ineligible.status, "ineligible");
assert.equal(ineligible.partyTotalIDR, undefined);
const fixedDate = await read("/activities/" + nature.items[0].id + "?date=" + day(5));
assert.equal(fixedDate.packages[0].slots[0].meetingAt, undefined);
assert.equal((await read("/activities?date=2040-01-01")).total, 0);
await read("/activities?destination=DPS&category=invalid", 422);
await read("/activities/" + walk.id + "?adults=9&children=1", 422);
await read("/activities/invalid", 404);
await read("/offers/" + walk.id + "/overview", 404);
console.log("Activity filters, fixed and timed slots, shared availability, pricing and eligibility passed.");

if (process.argv.includes("draft")) {
  const email = `activity-${randomUUID()}@example.test`;
  const password = "synthetic activity tester password";
  let session;
  async function api(method, path, body, expected, extra = {}) {
    const response = await fetch(base + "/api/v1" + path, {
      method, headers:{ Origin:base, "Content-Type":"application/json", ...(session ? {Cookie:session} : {}), ...extra },
      body:body && JSON.stringify(body), signal:AbortSignal.timeout(7000),
    });
    if (response.status !== expected) assert.fail(`${method} ${path}: ${response.status} ${await response.text()}`);
    if (path === "/auth/login") session = response.headers.get("Set-Cookie").split(";")[0];
    return expected === 204 ? null : response.headers.get("Content-Type")?.startsWith("text/plain") ? response.text() : response.json();
  }
  await api("POST", "/auth/register", { email, password, displayName:"Activity Tester" }, 204);
  await api("POST", "/auth/login", { email, password }, 204);
  const trip = await api("POST", "/trips", { title:"Activity itinerary", travelers:2 }, 201);
  const root = "/trips/" + trip.id;
  const selection = {offer:walk.id, package:standard.id,slot:standard.slots[1].id,adults:1,children:1};
  const ineligible = await api("POST", root+"/items", {revision:trip.revision,
    selection:{...selection,package:plus.id}}, 422);
  assert.equal(ineligible.code, "activity_ineligible");
  const updated = await api("POST", root+"/items", {revision:trip.revision,selection}, 200);
  assert.equal(updated.items[0].kind, "activity");
  assert.equal(updated.items[0].starts, day(5));
  assert.equal(updated.totalIDR, 145000);
  const flights = await read(`/flights?origin=CGK&destination=DPS&departure_date=${day(5)}&adults=2&depart_after=19`);
  assert.ok(flights.items[0]);
  const conflict = await api("POST", root+"/items", {revision:updated.revision,
    selection:{offer:flights.items[0].id,cabin:flights.items[0].cabin}}, 422);
  assert.equal(conflict.code, "activity_schedule_conflict");
  const retained = await api("GET", root, null, 200);
  assert.equal(retained.revision, updated.revision);
  assert.equal(retained.items.length, 1);
  const fixed = fixedDate.packages.find(item => item.name === "Standard");
  const changed = await api("PUT", root+"/items/"+retained.items[0].id, {revision:retained.revision,
    selection:{offer:nature.items[0].id,package:fixed.id,slot:fixed.slots[0].id,adults:1,children:1,
      plannedAt:day(5)+"T14:00:00+08:00"}}, 200);
  assert.equal(changed.items[0].id, retained.items[0].id);
  assert.equal(changed.items[0].details.plannedAt, day(5)+"T06:00:00Z");
  const cleared = await api("DELETE", root+"/items/"+retained.items[0].id, {revision:changed.revision}, 200);
  assert.equal(cleared.items.length, 0);
  console.log("T17: activity add, eligibility, airport timing, replacement, local visit time and removal passed.");

  if (process.argv.includes("checkout")) {
    const morning = (await read(`/flights?origin=CGK&destination=DPS&departure_date=${day(5)}&adults=2&depart_before=8`)).items[0];
    const fare = (await read(`/offers/${morning.id}/fares?adults=2`)).find(item=>item.cabin===morning.cabin);
    const hotel = (await read(`/hotels?destination=DPS&check_in=${day(6)}&check_out=${day(7)}&guests=2&rooms=1`)).items.find(item=>item.room==="Double");
    const room = (await read(`/offers/${hotel.id}?check_in=${day(6)}&check_out=${day(7)}&guests=2&rooms=1`)).find(item=>item.roomID===hotel.roomID);
    let combined = cleared;
    const offers = [
      {offer:morning.id, cabin:morning.cabin, rateOption:fare.rateOptions.find(option=>option.name==="Flexible").id},
      {offer:hotel.id,room:room.roomID,checkIn:day(6),checkOut:day(7),rooms:1,rateOption:room.rateOptions.find(option=>option.name==="Flexible").id},
      {offer:nature.items[0].id,package:fixed.id,slot:fixed.slots[0].id,adults:1,children:1,plannedAt:day(5)+"T14:00:00+08:00"},
    ];
    for (const offer of offers) combined = await api("POST",root+"/items",{selection:offer,revision:combined.revision},200);
    const quote = revision => api("POST",root+"/quotes",{revision,contactEmail:email,
      travelers:[{firstName:"Test",lastName:"Adult"},{firstName:"Test",lastName:"Child"}]},201);
    const approve = q => api("POST",`/quotes/${q.id}/approvals`,{digest:q.digest,consent:true},201);
    const book = (q, approval, code) => api("POST","/bookings",{quote_id:q.id,approval_id:approval.id},code,{"Idempotency-Key":randomUUID()});
    const stale = await quote(combined.revision);
    const staleApproval = await approve(stale);
    const activityItem = combined.items.find(item => item.kind==="activity");
    combined = await api("PUT",root+"/items/"+activityItem.id,{revision:combined.revision,
      selection:{...offers[2], plannedAt:day(5)+"T15:00:00+08:00"}},200);
    assert.equal((await book(stale,staleApproval,409)).code,"trip_conflict");
    const review = await quote(combined.revision);
    assert.deepEqual(review.lines.map(line=>line.kind).sort(),["activity","airline","hotel"]);
    const approvedActivity = review.lines.find(line=>line.kind==="activity");
    assert.equal(approvedActivity.activity.policyVersion,1);
    assert.equal(approvedActivity.activity.childIDR,55000);
    const booking = await book(review,await approve(review),202);
    const bookingPath = "/bookings/"+booking.id;
    async function state(target) {
      for (let attempt=0;attempt<40;attempt++) {
        const item = await api("GET",bookingPath,null,200);
        if (item.status===target) return item;
        await setTimeout(250);
      }
      assert.fail("Booking did not reach " + target);
    }
    await state("confirmed");
    assert.match(await api("GET",bookingPath+"/voucher",null,200), /Bali Rice Terrace Walk/);
    assert.match(await api("GET",bookingPath+"/vouchers/"+activityItem.id,null,200), /Jatiluwih rice terraces/);
    const refund = await api("POST",bookingPath+"/cancellation-quote",{},201);
    assert.equal(refund.lines.find(line=>line.itemId===activityItem.id).feeIDR,14500);
    assert.match(refund.lines.find(line=>line.itemId===activityItem.id).terms,/10% fee/);
    assert.equal(refund.refundIDR,review.totalIDR-14500);
    const pending = await api("POST",bookingPath+"/cancellations",{quoteId:refund.id,consent:true},202);
    assert.equal(pending.status,"cancel_pending");
    await api("GET",bookingPath+"/vouchers/"+activityItem.id,null,409);
    await api("POST",bookingPath+"/cancellations",{quoteId:refund.id,consent:true},200);
    const cancelled = await state("cancelled");
    assert.equal(cancelled.paymentStatus,"refund:succeeded");
    console.log("T18/T19: combined quote, stale approval, capture, vouchers, fee breakdown and idempotent refund passed.");
  }
}
