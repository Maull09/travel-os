-- Dataset v1. Supply seed_date for reproducible calendar dates.
\if :{?seed_date}
\else
SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date AS seed_date \gset
\endif

BEGIN;
INSERT INTO public.airports VALUES
    ('CGK', 'Jakarta', 'Asia/Jakarta'), ('DPS', 'Bali', 'Asia/Makassar'),
    ('SUB', 'Surabaya', 'Asia/Jakarta'), ('UPG', 'Makassar', 'Asia/Makassar')
ON CONFLICT DO NOTHING;

INSERT INTO public.partners (id, name, kind) VALUES
    (md5('travelos-v1-sky')::uuid, 'Archipelago Air', 'airline'),
    (md5('travelos-v1-cloud')::uuid, 'Nusantara Skies', 'airline'),
    (md5('travelos-v1-hotel')::uuid, 'Island Stays', 'hotel')
ON CONFLICT DO NOTHING;

INSERT INTO public.catalog_review_samples (id,airline_id,score,title,body,traveler_type)
SELECT md5(airline || title)::uuid,md5(airline)::uuid,score,title,body,traveler_type
FROM (VALUES
    ('travelos-v1-sky',5,'Easy to compare cabins','I could see the baggage allowance alongside the fare before choosing a cabin.','Solo traveler'),
    ('travelos-v1-sky',4,'Good departure options','The morning flight left enough time to reach the hotel after arrival.','Couple'),
    ('travelos-v1-cloud',4,'A convenient schedule','The afternoon departure worked well for our plans.','Couple'),
    ('travelos-v1-cloud',5,'Clear baggage details','The cabin and checked baggage allowances made it easy to pack.','Solo traveler')
) AS samples(airline,score,title,body,traveler_type)
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE seed_flights ON COMMIT DROP AS
SELECT md5(concat_ws('/', 'travelos-v1-flight', routes.origin, routes.destination, :'seed_date'::date + day, hour))::uuid AS id,
       md5(CASE WHEN hour % 2 = 1 THEN 'travelos-v1-sky' ELSE 'travelos-v1-cloud' END)::uuid AS partner,
       routes.origin, routes.destination,
       (timestamp without time zone '2000-01-01' + ((:'seed_date'::date + day) - date '2000-01-01') * interval '1 day'
           + hour * interval '1 hour') AT TIME ZONE airport.timezone AS departure_at,
       hour, day
FROM (VALUES ('CGK','DPS'),('DPS','CGK'),('CGK','SUB'),('SUB','CGK'),('CGK','UPG'),('UPG','CGK')) AS routes(origin,destination)
JOIN public.airports AS airport ON airport.code = routes.origin
CROSS JOIN generate_series(0, 59) AS day
CROSS JOIN (VALUES (6),(7),(9),(10),(13),(15),(18),(20)) AS hours(hour);

INSERT INTO public.catalog_offers (id,partner_id,kind,state)
SELECT id,partner,'airline','published' FROM seed_flights
ON CONFLICT DO NOTHING;
INSERT INTO public.flight_instances (id,flight_number,origin,destination,departure_at,arrival_at,stops)
SELECT id,'TS' || (100 + hour), origin, destination, departure_at,
       departure_at + (90 + (hour % 2) * 50) * interval '1 minute', hour % 2
FROM seed_flights
ON CONFLICT DO NOTHING;
INSERT INTO public.flight_inventory (flight_instance_id,cabin,price_idr,capacity)
SELECT id, cabin, 800000 + 25000 * hour + 15000 * (day % 7) + supplement, 30
FROM seed_flights CROSS JOIN (VALUES ('economy',0),('business',900000)) AS fares(cabin,supplement)
ON CONFLICT DO NOTHING;
UPDATE public.flight_inventory AS inventory
SET carry_on_kg=COALESCE(inventory.carry_on_kg,7),
    checked_bag_kg=COALESCE(inventory.checked_bag_kg,CASE inventory.cabin WHEN 'business' THEN 30 ELSE 20 END)
FROM seed_flights
WHERE inventory.flight_instance_id=seed_flights.id AND inventory.cabin IN ('economy','business')
  AND (inventory.carry_on_kg IS NULL OR inventory.checked_bag_kg IS NULL);
UPDATE public.flight_inventory AS inventory
SET refundable=inventory.cabin='business',
    reschedulable=true,
    meal_included=inventory.cabin='business',
    services=CASE WHEN inventory.cabin='business' THEN ARRAY['Priority check-in','Priority boarding','Seat selection']
        ELSE ARRAY['Standard seat assignment'] END,
    fare_conditions=CASE WHEN inventory.cabin='business'
        THEN 'Cancel for a full refund up to 24 hours before departure. Changes are permitted up to that cutoff, subject to availability and any fare difference.'
        ELSE 'This fare is non-refundable. Changes are permitted up to 24 hours before departure. A change fee and any fare difference apply.' END
FROM seed_flights
WHERE inventory.flight_instance_id=seed_flights.id AND inventory.cabin IN ('economy','business')
  AND inventory.fare_conditions IS NULL;

INSERT INTO public.rate_options (id,flight_instance_id,cabin,name,price_delta_idr,terms,
    meal_included,refundable,reschedulable,services,checked_bag_kg)
SELECT md5(seed.id::text || offer.cabin || offer.name)::uuid,seed.id,offer.cabin,offer.name,offer.delta,offer.terms,
       true,offer.refundable,true,offer.services,offer.baggage
FROM seed_flights AS seed
CROSS JOIN (VALUES
    ('economy','With meal',80000,
        'A meal is included. Changes are permitted up to 24 hours before departure. A change fee and any fare difference apply.',
        false,ARRAY['Seat selection'],25),
    ('economy','Flexible',210000,
        'Cancel for a full refund or change flights up to 24 hours before departure. Changes depend on availability and any fare difference.',
        true,ARRAY['Seat selection'],30),
    ('business','Flexible',210000,
        'Cancel for a full refund or change flights up to 6 hours before departure. Changes depend on availability and any fare difference.',
        true,ARRAY['Priority check-in','Priority boarding','Seat selection','Lounge access'],35)
) AS offer(cabin,name,delta,terms,refundable,services,baggage)
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE seed_hotels ON COMMIT DROP AS
SELECT md5(concat_ws('/', 'travelos-v1-property', cities.city, item))::uuid AS id,
       cities.city, item, airport.city AS city_name, airport.timezone
FROM (VALUES ('CGK'),('DPS'),('SUB'),('UPG')) AS cities(city)
JOIN public.airports AS airport ON airport.code = cities.city
CROSS JOIN generate_series(1, 8) AS item;

INSERT INTO public.catalog_offers (id,partner_id,kind,state)
SELECT id,md5('travelos-v1-hotel')::uuid,'hotel','published' FROM seed_hotels
ON CONFLICT DO NOTHING;
INSERT INTO public.properties (id,name,destination,address,timezone,amenities)
SELECT id, city_name || ' ' || (ARRAY['Courtyard','Hideaway','Terrace','House'])[1+(item-1)%4] || ' ' || item,
       city, city_name, timezone, CASE WHEN item % 2 = 0 THEN ARRAY['wifi','pool'] ELSE ARRAY['wifi','breakfast','parking'] END
FROM seed_hotels
ON CONFLICT DO NOTHING;
UPDATE public.properties AS property
SET amenities = property.amenities || ARRAY(
    SELECT facility
    FROM unnest(ARRAY['parking','restaurant','24-hour front desk','luggage storage','laundry'] ||
        CASE WHEN seed_hotels.item % 2 = 0 THEN ARRAY['fitness center','terrace']
            ELSE ARRAY['garden','coffee shop'] END) AS extra(facility)
    WHERE NOT facility = ANY(property.amenities)
)
FROM seed_hotels
WHERE property.id=seed_hotels.id;
UPDATE public.properties AS property
SET description=COALESCE(property.description,
        CASE (seed_hotels.item-1)%4
            WHEN 0 THEN 'A courtyard stay in ' || seed_hotels.city_name || ' with double and family room options.'
            WHEN 1 THEN 'A quiet base in ' || seed_hotels.city_name || ' with double and family room options.'
            WHEN 2 THEN 'A terrace-style stay in ' || seed_hotels.city_name || ' with double and family room options.'
            ELSE 'A compact guesthouse in ' || seed_hotels.city_name || ' with double and family room options.'
        END),
    check_in_time=COALESCE(property.check_in_time,'14:00'::time),
    check_out_time=COALESCE(property.check_out_time,'11:00'::time),
    house_rules=CASE WHEN cardinality(property.house_rules)=0
      THEN ARRAY['Rooms are smoke-free.','Quiet hours are 22:00 to 07:00.']
      ELSE property.house_rules END
FROM seed_hotels
WHERE property.id=seed_hotels.id
  AND (property.description IS NULL OR property.check_in_time IS NULL OR property.check_out_time IS NULL OR cardinality(property.house_rules)=0);

INSERT INTO public.catalog_review_samples (id,property_id,score,title,body,traveler_type)
SELECT md5(seed_hotels.id::text || samples.title)::uuid,seed_hotels.id,
       4 + ((seed_hotels.item + samples.offset_score) % 2),samples.title,samples.body,samples.traveler_type
FROM seed_hotels CROSS JOIN (VALUES
    ('Comfortable for a short stay','The double room had a desk and enough space for a weekend bag.','Couple',0),
    ('Room for the family','The two beds and the seating area worked well for our family.','Family',1)
) AS samples(title,body,traveler_type,offset_score)
ON CONFLICT DO NOTHING;
INSERT INTO public.room_types (id,property_id,name,occupancy)
SELECT md5(id::text || room)::uuid,id,room,occupancy
FROM seed_hotels CROSS JOIN (VALUES ('Double',2),('Family',4)) AS rooms(room,occupancy)
ON CONFLICT DO NOTHING;
UPDATE public.room_types AS room
SET description=details.description, bed_setup=details.bed_setup, size_m2=details.size_m2,
    room_view=details.room_view, features=details.features, demo_gallery=details.demo_gallery
FROM seed_hotels
CROSS JOIN (VALUES
    ('Double', 'A room for two with a double bed and a desk.', '1 double bed', 24, 'Courtyard',
        ARRAY['Wi-Fi','Air conditioning','Private bathroom','Walk-in shower','Desk'], 'double'),
    ('Family', 'A larger room for up to four guests with two double beds and a seating area.', '2 double beds', 40, 'Garden',
        ARRAY['Wi-Fi','Air conditioning','Private bathroom','Bathtub','Mini fridge','Seating area'], 'family')
) AS details(name,description,bed_setup,size_m2,room_view,features,demo_gallery)
WHERE room.property_id=seed_hotels.id AND room.id=md5(seed_hotels.id::text || details.name)::uuid
  AND room.demo_gallery IS NULL;
UPDATE public.room_types AS room
SET features = room.features || ARRAY(
    SELECT amenity
    FROM unnest(ARRAY['TV','Blackout curtains','Wardrobe','Safe','Hair dryer','Kettle']) AS extra(amenity)
    WHERE NOT amenity = ANY(room.features)
    LIMIT greatest(0, 24 - cardinality(room.features))
)
FROM seed_hotels
WHERE room.property_id=seed_hotels.id AND room.demo_gallery IS NOT NULL;
INSERT INTO public.rate_plans (room_type_id,price_idr,terms)
SELECT md5(id::text || room)::uuid,450000 + item * 60000 + supplement,'Room only'
FROM seed_hotels CROSS JOIN (VALUES ('Double',0),('Family',240000)) AS rooms(room,supplement)
ON CONFLICT DO NOTHING;

UPDATE public.rate_plans AS rate
SET refundable=room.demo_gallery='family',
    reschedulable=room.demo_gallery='family',
    breakfast_included=room.demo_gallery='family',
    services=CASE WHEN room.demo_gallery='family' THEN ARRAY['Luggage storage','Welcome drinks'] ELSE ARRAY['Luggage storage'] END,
    terms=CASE WHEN room.demo_gallery='family'
        THEN 'Daily breakfast is included for registered guests. Cancel for a full refund or change dates up to 48 hours before local check-in. Changes depend on availability and any rate difference.'
        ELSE 'Room only. This rate is non-refundable and dates cannot be changed.' END
FROM public.room_types AS room JOIN seed_hotels ON seed_hotels.id=room.property_id
WHERE rate.room_type_id=room.id AND room.demo_gallery IN ('double','family')
  AND rate.refundable IS NULL AND rate.terms IN ('Room only','Simulated nightly rate');

INSERT INTO public.rate_options (id,room_type_id,name,price_delta_idr,terms,meal_included,refundable,reschedulable,services)
SELECT md5(room.id::text || offer.name)::uuid,room.id,offer.name,offer.delta,
       CASE WHEN offer.flexible THEN
           'Daily breakfast is included for registered guests. Cancel for a full refund or change dates up to 48 hours before local check-in. Changes depend on availability and any rate difference.'
       WHEN offer.breakfast THEN
           'Daily breakfast is included for registered guests. This rate is non-refundable and dates cannot be changed.'
       ELSE 'This rate is non-refundable and dates cannot be changed.' END,
       offer.breakfast,offer.flexible,offer.flexible,offer.services
FROM seed_hotels AS seed
CROSS JOIN (VALUES
    ('Double','With breakfast',90000,true,false,ARRAY['Luggage storage']),
    ('Double','Flexible',150000,true,true,ARRAY['Luggage storage','Welcome drinks']),
    ('Family','Room only',-80000,false,false,ARRAY['Luggage storage']),
    ('Family','With breakfast',-40000,true,false,ARRAY['Luggage storage'])
) AS offer(room_name,name,delta,breakfast,flexible,services)
JOIN public.room_types AS room ON room.id=md5(seed.id::text || offer.room_name)::uuid
ON CONFLICT DO NOTHING;
INSERT INTO public.room_night_inventory (room_type_id,stay_date,capacity)
SELECT md5(id::text || room)::uuid,:'seed_date'::date + day,8
FROM seed_hotels CROSS JOIN (VALUES ('Double'),('Family')) AS rooms(room)
CROSS JOIN generate_series(0, 64) AS day
ON CONFLICT DO NOTHING;
\ir demo-activities.sql
COMMIT;
