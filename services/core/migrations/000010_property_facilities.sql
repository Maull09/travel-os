BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 10) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.properties
    DROP CONSTRAINT properties_amenities_check,
    ADD CONSTRAINT properties_amenities_check CHECK (amenities <@ ARRAY[
        'wifi','pool','breakfast','parking','restaurant','24-hour front desk','luggage storage',
        'laundry','fitness center','terrace','garden','coffee shop'
    ]::text[]);

INSERT INTO public.schema_migrations (version) VALUES (10);
\endif
COMMIT;
