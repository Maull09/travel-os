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
INSERT INTO public.room_types (id,property_id,name,occupancy)
SELECT md5(id::text || room)::uuid,id,room,occupancy
FROM seed_hotels CROSS JOIN (VALUES ('Double',2),('Family',4)) AS rooms(room,occupancy)
ON CONFLICT DO NOTHING;
INSERT INTO public.rate_plans (room_type_id,price_idr,terms)
SELECT md5(id::text || room)::uuid,450000 + item * 60000 + supplement,'Simulated nightly rate'
FROM seed_hotels CROSS JOIN (VALUES ('Double',0),('Family',240000)) AS rooms(room,supplement)
ON CONFLICT DO NOTHING;
INSERT INTO public.room_night_inventory (room_type_id,stay_date,capacity)
SELECT md5(id::text || room)::uuid,:'seed_date'::date + day,8
FROM seed_hotels CROSS JOIN (VALUES ('Double'),('Family')) AS rooms(room)
CROSS JOIN generate_series(0, 64) AS day
ON CONFLICT DO NOTHING;
COMMIT;
