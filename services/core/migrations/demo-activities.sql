-- Included by demo-seed.sql after destinations have been populated.
INSERT INTO public.partners(id,name,kind)
VALUES (md5('travelos-v1-activities')::uuid,'TravelOS Experiences','activity')
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE seed_activities ON COMMIT DROP AS
SELECT md5('travelos-v1-activity/' || fixture.slug)::uuid AS id, fixture.*, airport.timezone
FROM (VALUES
    ('bali-terraces','Bali Rice Terrace Walk','DPS','nature','fixed_date','Jatiluwih rice terraces','Visitor entrance information desk','Explore the hillside rice terraces at your own pace.','08:00–17:00','bali-rice-terraces'),
    ('bali-cliffs','Uluwatu Sunset Walk','DPS','culture','scheduled','Uluwatu cliff trail','Meet the guide at the main visitor entrance 15 minutes before departure.','Follow the coastal trail with a guide and stop at viewpoints above the Indian Ocean.','15:30 and 17:30 departures','bali-cliffs'),
    ('jakarta-city','Jakarta City Highlights','CGK','sightseeing','scheduled','Jakarta city centre','Meet at the visitor desk 15 minutes before departure.','Explore public squares and city landmarks on a guided walk through central Jakarta.','09:00 and 13:00 departures','jakarta-skyline'),
    ('surabaya-heritage','Surabaya Civic Heritage Walk','SUB','culture','scheduled','Surabaya City Hall district','Meet at the heritage walk sign near the district entrance.','Walk through the civic district and hear the stories behind its historic buildings.','09:00 and 13:00 departures','surabaya-city-hall'),
    ('makassar-waterfront','Makassar Waterfront Walk','UPG','sightseeing','fixed_date','Makassar waterfront','Collect the route map at the promenade visitor desk.','Follow the waterfront route past open plazas and views across Losari Beach.','08:00–17:00','makassar-waterfront')
) AS fixture(slug,name,destination,category,format,venue,meeting_point,description,operating_hours,image_key)
JOIN public.airports airport ON airport.code=fixture.destination;

INSERT INTO public.catalog_offers(id,partner_id,kind,state)
SELECT id,md5('travelos-v1-activities')::uuid,'activity','published' FROM seed_activities
ON CONFLICT DO NOTHING;
INSERT INTO public.activities(id,name,destination,category,format,timezone,venue,meeting_point,description,operating_hours,image_key)
SELECT id,name,destination,category,format,timezone,venue,meeting_point,description,operating_hours,image_key
FROM seed_activities
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE seed_activity_packages ON COMMIT DROP AS
SELECT activity.id AS activity_id, md5(activity.id::text || package.name)::uuid AS id, package.*
FROM seed_activities activity
CROSS JOIN (VALUES
    ('Standard',ARRAY['Admission','Visitor route map'],'Adults and children ages 6–12. Children must attend with an adult.',90000,55000),
    ('Plus',ARRAY['Admission','Visitor route map','Small-group briefing'],'Ages 13 and over.',145000,NULL)
) package(name,inclusions,eligibility,adult_price,child_price);

INSERT INTO public.activity_packages(id,activity_id,name,inclusions,eligibility,redemption)
SELECT id,activity_id,name,inclusions,eligibility,'Show the voucher at the meeting point on the selected date.'
FROM seed_activity_packages
ON CONFLICT DO NOTHING;
INSERT INTO public.activity_policies(package_id,version,terms,refund_cutoff_minutes,cancellation_fee_percent)
SELECT id,1,'Cancel at least 24 hours before the visit for a refund. A 10% fee applies.',1440,10
FROM seed_activity_packages
ON CONFLICT DO NOTHING;

CREATE TEMP TABLE seed_activity_slots ON COMMIT DROP AS
SELECT activity.id AS activity_id, activity.timezone, activity.format, day, departure.hour,
       md5(activity.id::text || '/' || (:'seed_date'::date + day)::text || '/' || departure.hour)::uuid AS id,
       (:'seed_date'::date + day + make_time(departure.hour,departure.minute,0)) AT TIME ZONE activity.timezone AS starts_at,
       (:'seed_date'::date + day + make_time(departure.hour,departure.minute,0)
           + make_interval(hours => departure.duration)) AT TIME ZONE activity.timezone AS ends_at
FROM seed_activities activity
CROSS JOIN generate_series(0,59) day
CROSS JOIN LATERAL (SELECT * FROM (VALUES (8,0,9),(9,0,2),(13,0,2),(15,30,1),(17,30,1)) AS h(hour,minute,duration)
    WHERE (activity.format='fixed_date' AND h.hour=8)
       OR (activity.format='scheduled' AND activity.destination='DPS' AND h.hour IN (15,17))
       OR (activity.format='scheduled' AND activity.destination<>'DPS' AND h.hour IN (9,13))) departure;

INSERT INTO public.activity_slots(id,activity_id,timezone,format,starts_at,ends_at,meeting_at,capacity,sold)
SELECT id,activity_id,timezone,format,starts_at,ends_at,
       CASE WHEN format='scheduled' THEN starts_at - interval '15 minutes' END,
       12,CASE WHEN day=5 AND hour=15 THEN 12 ELSE 0 END
FROM seed_activity_slots
ON CONFLICT DO NOTHING;

INSERT INTO public.activity_slot_packages(activity_id,slot_id,package_id,policy_version,adult_price_idr,child_price_idr)
SELECT slot.activity_id,slot.id,package.id,1,package.adult_price,package.child_price
FROM seed_activity_slots slot JOIN seed_activity_packages package ON package.activity_id=slot.activity_id
ON CONFLICT DO NOTHING;
