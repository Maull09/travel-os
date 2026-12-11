BEGIN;
CREATE FUNCTION pg_temp.reject(statement text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    EXECUTE statement;
    RAISE EXCEPTION 'expected a catalog constraint violation for %', statement;
EXCEPTION WHEN check_violation OR foreign_key_violation THEN
    NULL;
END;
$$;

INSERT INTO public.partners (id, name, kind) VALUES
('33333333-3333-4333-8333-333333333333', 'Constraint test airline', 'airline'),
('44444444-4444-4444-8444-444444444444', 'Constraint test hotel', 'hotel');
INSERT INTO public.catalog_offers (id, partner_id, kind) VALUES
('55555555-5555-4555-8555-555555555555','33333333-3333-4333-8333-333333333333','airline'),
('66666666-6666-4666-8666-666666666666','44444444-4444-4444-8444-444444444444','hotel');
INSERT INTO public.airports VALUES ('XAA','Test Origin','Asia/Jakarta'),('XAB','Test Destination','Asia/Makassar');
SELECT pg_temp.reject($sql$INSERT INTO public.airports VALUES ('XAC','Test','Missing/Zone')$sql$);
INSERT INTO public.flight_instances (id, flight_number, origin, destination, departure_at, arrival_at)
VALUES ('55555555-5555-4555-8555-555555555555','TS101','XAA','XAB','2099-01-01 08:00Z','2099-01-01 10:00Z');
INSERT INTO public.flight_inventory VALUES ('55555555-5555-4555-8555-555555555555','economy',1200000,10,2,3,1);
SELECT pg_temp.reject($sql$UPDATE public.flight_instances SET arrival_at = departure_at WHERE origin = 'XAA'$sql$);
SELECT pg_temp.reject($sql$UPDATE public.flight_inventory SET capacity = 4 WHERE flight_instance_id = '55555555-5555-4555-8555-555555555555'$sql$);

INSERT INTO public.properties (id,name,destination,address,timezone)
VALUES ('66666666-6666-4666-8666-666666666666','Constraint test property','XAB','Test location','Asia/Makassar');
INSERT INTO public.room_types (id, property_id, name, occupancy)
VALUES ('77777777-7777-4777-8777-777777777777','66666666-6666-4666-8666-666666666666','Double',2);
INSERT INTO public.rate_plans VALUES ('77777777-7777-4777-8777-777777777777',390000,'Synthetic terms');
INSERT INTO public.room_night_inventory VALUES ('77777777-7777-4777-8777-777777777777','2099-02-01',5,2,2,1);
SELECT pg_temp.reject($sql$UPDATE public.room_types SET occupancy = 0 WHERE id = '77777777-7777-4777-8777-777777777777'$sql$);
SELECT pg_temp.reject($sql$UPDATE public.room_night_inventory SET stay_date = 'infinity' WHERE room_type_id = '77777777-7777-4777-8777-777777777777'$sql$);
SELECT pg_temp.reject($sql$UPDATE public.room_night_inventory SET sold = 4 WHERE room_type_id = '77777777-7777-4777-8777-777777777777'$sql$);

INSERT INTO public.rate_options (id,room_type_id,name,price_delta_idr,terms)
VALUES ('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','With breakfast',25000,'Breakfast included');
SELECT pg_temp.reject($sql$UPDATE public.rate_options SET flight_instance_id = '55555555-5555-4555-8555-555555555555', cabin = 'economy' WHERE id = '88888888-8888-4888-8888-888888888888'$sql$);
SELECT pg_temp.reject($sql$UPDATE public.rate_options SET checked_bag_kg = 25 WHERE id = '88888888-8888-4888-8888-888888888888'$sql$);
SELECT pg_temp.reject($sql$UPDATE public.rate_options SET room_type_id = NULL WHERE id = '88888888-8888-4888-8888-888888888888'$sql$);

INSERT INTO public.rate_options (id,flight_instance_id,cabin,name,price_delta_idr,terms)
VALUES ('99999999-9999-4999-8999-999999999999','55555555-5555-4555-8555-555555555555','economy','Flexible',50000,'Changes allowed');
SELECT pg_temp.reject($sql$UPDATE public.rate_options SET cabin = 'first' WHERE id = '99999999-9999-4999-8999-999999999999'$sql$);
ROLLBACK;
