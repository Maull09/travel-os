BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 17) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.booking_cancellations
    ADD COLUMN delegated_id uuid UNIQUE,
    ADD COLUMN delegated_key text,
    ADD CONSTRAINT cancellation_delegation_bound CHECK (
        (delegated_id IS NULL AND delegated_key IS NULL)
        OR (delegated_id IS NOT NULL AND delegated_key IS NOT NULL AND length(delegated_key) BETWEEN 8 AND 128)
    );
INSERT INTO public.schema_migrations (version) VALUES (17);
\endif
COMMIT;
