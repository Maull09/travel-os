import assert from "node:assert/strict";
import {setTimeout} from "node:timers/promises";

const base=process.env.TRAVELOS_TEST_ORIGIN ?? "http://127.0.0.1:3000";
const adminPartner="11111111-1111-4111-8111-111111111111";
const hotelPartner="22222222-2222-4222-8222-222222222222";
const password="synthetic travel account password";
const date=(offset)=>new Intl.DateTimeFormat("sv-SE",{dateStyle:"short",timeZone:"Asia/Jakarta"}).format(new Date(Date.now()+offset*86400000));
const day=date(5);
const airline=`/api/v1/partners/${adminPartner}`;
const hotel=`/api/v1/partners/${hotelPartner}`;

async function request(path,status,{method="GET",cookie,body,origin=base}={}){
  const headers=new Headers({Origin:origin});
  if(cookie)headers.set("Cookie",cookie);
  if(body)headers.set("Content-Type","application/json");
  for(let attempt=0;;attempt++){
    const result=await fetch(base+path,{method,headers,body:body&&JSON.stringify(body),signal:AbortSignal.timeout(6000),redirect:"manual"});
    if(result.status===429&&attempt<4){await setTimeout(1000);continue;}
    if(result.status!==status)assert.fail(`${method} ${path} expected ${status}, got ${result.status}: ${(await result.text()).slice(0,500)}`);
    return result;
  }
}

async function json(path,status,options){return (await request(path,status,options)).json();}
async function login(kind){
  const result=await request("/api/v1/auth/login",204,{method:"POST",body:{email:`identity-${kind}@example.test`,password}});
  return result.headers.get("Set-Cookie").split(";")[0];
}

const operator=await login("airline");
if(process.argv[2]==="prepare"){
  const draft=await json(airline+"/catalog",201,{method:"POST",cookie:operator,body:{flight:{
    number:"TR310",origin:"CGK",destination:"DPS",departure:day+"T06:00:00Z",arrival:day+"T08:00:00Z",
    stops:0,cabin:"economy",priceIDR:380000,capacity:12,
  }}});
  await json(airline+`/catalog/${draft.id}/publish`,200,{method:"POST",cookie:operator,body:{version:draft.version}});
}else{
  const foreign=await login("hotel");
  const customer=await login("customer");
  const list=await json(airline+"/catalog",200,{cookie:operator});
  const flight=list.find(row=>row.label.startsWith("TR310")&&row.state==="published");
  assert.ok(flight);
  const offerPath=`/api/v1/offers/${flight.id}`;
  assert.equal((await json(offerPath+"/overview",200)).variants[0],"economy");
  await request(`/offers/${flight.id}?cabin=economy&adults=1`,200);
  await request(hotel+`/catalog/${flight.id}`,404,{cookie:foreign});
  const editable=await json(airline+`/catalog/${flight.id}`,200,{cookie:operator});
  assert.equal(editable.flight.priceIDR,380000);
  const rows=await json(airline+`/availability?date=${day}`,200,{cookie:operator});
  const row=rows.find(item=>item.offer===flight.id);
  assert.equal(row.date,day);
  assert.deepEqual([row.held,row.sold],[2,3]);
  const capacity={offer:row.offer,variant:row.variant,date:row.date,version:row.version,capacity:4};
  await request(airline+"/availability",422,{method:"PATCH",cookie:operator,body:capacity});
  await request(hotel+"/availability",404,{method:"PATCH",cookie:foreign,body:capacity});
  await request(airline+"/availability",200,{method:"PATCH",cookie:operator,body:{...capacity,capacity:10}});
  await request(airline+"/availability",409,{method:"PATCH",cookie:operator,body:{...capacity,capacity:11}});

  const rate={offer:flight.id,variant:"economy",begins:day,ends:date(7),priceIDR:386000,terms:"Synthetic future fare conditions"};
  const createdRate=await json(airline+"/rates",201,{method:"POST",cookie:operator,body:rate});
  await request(airline+"/rates",409,{method:"POST",cookie:operator,body:{...rate,begins:date(6)}});
  await request(hotel+`/rates/${createdRate.id}`,404,{method:"PUT",cookie:foreign,body:{...rate,version:createdRate.version}});
  const updated=await json(airline+`/rates/${createdRate.id}`,200,{method:"PUT",cookie:operator,body:{...rate,version:createdRate.version,priceIDR:392000}});
  const priced=await json(offerPath,200);
  assert.equal(priced.priceIDR,392000);
  assert.equal(priced.terms,rate.terms);
  await request(airline+`/rates/${createdRate.id}/archive`,200,{method:"POST",cookie:operator,body:{version:updated.version}});
  assert.equal((await json(offerPath,200)).priceIDR,380000);

  const stayDraft=await json(hotel+"/catalog",201,{method:"POST",cookie:foreign,body:{hotel:{
    name:"Fixture seasonal stay",destination:"DPS",address:"Synthetic location",timezone:"Asia/Makassar",
    amenities:["wifi"],room:"Double",occupancy:2,priceIDR:160000,terms:"Base rate",from:day,until:date(8),capacity:4,
  }}});
  const stayPublished=await json(hotel+`/catalog/${stayDraft.id}/publish`,200,{method:"POST",cookie:foreign,body:{version:stayDraft.version}});
  const stayPath=`/api/v1/offers/${stayDraft.id}?check_in=${day}&check_out=${date(7)}&guests=2`;
  const defaultRoom=(await json(stayPath,200))[0];
  const seasonal=await json(hotel+"/rates",201,{method:"POST",cookie:foreign,body:{
    offer:stayDraft.id,variant:defaultRoom.roomID,begins:day,ends:date(6),priceIDR:220000,terms:"Seasonal rate",
  }});
  const seasonalRoom=(await json(stayPath,200))[0];
  assert.equal(seasonalRoom.nightlyIDR,160000);
  assert.equal(seasonalRoom.totalIDR,380000);
  assert.deepEqual(seasonalRoom.nightlyRates.map(({ nightlyIDR }) => nightlyIDR), [220000, 160000]);
  assert.deepEqual(seasonalRoom.nightlyRates.map(({ terms }) => terms), ["Seasonal rate", "Base rate"]);
  assert.equal(seasonalRoom.nightlyRates[0].inclusions, null);
  assert.match(seasonalRoom.terms,/Seasonal rate/);
  const stayDetail=await request(`/offers/${stayDraft.id}?check_in=${day}&check_out=${date(7)}&guests=2`,200);
  assert.match(await stayDetail.text(),/Rate conditions by night/);
  await request(hotel+`/rates/${seasonal.id}/archive`,200,{method:"POST",cookie:foreign,body:{version:seasonal.version}});
  assert.equal((await json(stayPath,200))[0].totalIDR,320000);
  await request(hotel+`/catalog/${stayDraft.id}/archive`,200,{method:"POST",cookie:foreign,body:{version:stayPublished.version}});

  const selection={offer:flight.id,cabin:"economy"};
  const tripPath="/api/v1/trips";
  await request(tripPath,401);
  await request(tripPath,403,{method:"POST",cookie:customer,origin:"https://foreign.example.test",body:{title:"Forbidden",travelers:1}});
  let trip=await json(tripPath,201,{method:"POST",cookie:customer,body:{title:"Fixture itinerary",travelers:2,selection}});
  assert.equal(trip.itemCount,1);
  assert.equal(trip.totalIDR,760000);
  assert.equal((await json(offerPath,200)).available,5);
  const path=`${tripPath}/${trip.id}`;
  const laterRate=await json(airline+"/rates",201,{method:"POST",cookie:operator,body:{...rate,priceIDR:520000}});
  assert.equal((await json(offerPath,200)).priceIDR,520000);
  assert.equal((await json(path,200,{cookie:customer})).totalIDR,760000);
  await request(airline+`/rates/${laterRate.id}/archive`,200,{method:"POST",cookie:operator,body:{version:laterRate.version}});
  await request(path,404,{cookie:foreign});
  await request(path,404,{method:"PATCH",cookie:foreign,body:{revision:trip.revision,title:"Foreign write"}});
  await request(path,409,{method:"PATCH",cookie:customer,body:{revision:trip.revision+1,title:"Stale"}});
  await request(path,409,{method:"PATCH",cookie:customer,body:{revision:trip.revision,travelers:9}});
  await request(path,400,{method:"PATCH",cookie:customer,body:{revision:trip.revision,totalIDR:1}});
  trip=await json(path,200,{method:"PATCH",cookie:customer,body:{revision:trip.revision,title:"Renamed itinerary",travelers:1}});
  assert.equal(trip.totalIDR,380000);
  const original=trip.items[0];
  const matches=await json(`/api/v1/flights?origin=CGK&destination=DPS&departure_date=${day}`,200);
  const alternative=matches.items.find(item=>item.id!==flight.id);
  trip=await json(path+`/items/${original.id}`,200,{method:"PUT",cookie:customer,body:{
    revision:trip.revision,selection:{offer:alternative.id,cabin:"economy"},
  }});
  assert.equal(trip.items[0].id,original.id);
  assert.equal(trip.totalIDR,alternative.priceIDR);
  const hotelQuery=`destination=DPS&check_in=${day}&check_out=${date(7)}&guests=1&rooms=1`;
  const stays=await json(`/api/v1/hotels?${hotelQuery}`,200);
  const stay=stays.items[0];
  trip=await json(path+"/items",200,{method:"POST",cookie:customer,body:{
    revision:trip.revision,selection:{offer:stay.id,room:stay.roomID,checkIn:day,checkOut:date(7),rooms:1},
  }});
  assert.equal(trip.itemCount,2);
  assert.equal(trip.totalIDR,alternative.priceIDR+stay.totalIDR);
  const tripPage=await request(`/trips/${trip.id}`,200,{cookie:customer});
  assert.match(await tripPage.text(),/Renamed itinerary/);
  const hotelItem=trip.items.find(item=>item.kind==="hotel");
  const deleted=await json(path+`/items/${hotelItem.id}`,200,{method:"DELETE",cookie:customer,body:{revision:trip.revision}});
  assert.equal(deleted.itemCount,1);
  await request(path,204,{method:"DELETE",cookie:customer,body:{revision:deleted.revision}});
  await request(path,404,{cookie:customer});
  await request(airline+`/catalog/${flight.id}/archive`,200,{method:"POST",cookie:operator,body:{version:flight.version}});
  const before=await json(tripPath,200,{cookie:customer});
  await request(tripPath,409,{method:"POST",cookie:customer,body:{title:"Unavailable draft",travelers:1,selection}});
  assert.deepEqual(await json(tripPath,200,{cookie:customer}),before);
  console.log("Partner inventory, rate history, owned trip revisions, offer replacement and no-hold checks passed.");
}
