BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 11) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.rate_plans
    ADD COLUMN refundable boolean,
    ADD COLUMN reschedulable boolean,
    ADD COLUMN breakfast_included boolean,
    ADD COLUMN services text[] CHECK (cardinality(services) <= 8);

ALTER TABLE public.flight_inventory
    ADD COLUMN refundable boolean,
    ADD COLUMN reschedulable boolean,
    ADD COLUMN meal_included boolean,
    ADD COLUMN services text[] CHECK (cardinality(services) <= 8),
    ADD COLUMN fare_conditions text CHECK (length(btrim(fare_conditions)) BETWEEN 1 AND 1000);

INSERT INTO public.schema_migrations (version) VALUES (11);
\endif
COMMIT;
