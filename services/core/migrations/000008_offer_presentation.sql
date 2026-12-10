BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 8) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.flight_inventory
    ADD COLUMN carry_on_kg smallint CHECK (carry_on_kg BETWEEN 0 AND 50),
    ADD COLUMN checked_bag_kg smallint CHECK (checked_bag_kg BETWEEN 0 AND 100);

ALTER TABLE public.properties
    ADD COLUMN description text CHECK (length(btrim(description)) BETWEEN 1 AND 700),
    ADD COLUMN check_in_time time(0) CHECK (check_in_time < '24:00'::time),
    ADD COLUMN check_out_time time(0) CHECK (check_out_time < '24:00'::time);

INSERT INTO public.schema_migrations (version) VALUES (8);
\endif
COMMIT;
