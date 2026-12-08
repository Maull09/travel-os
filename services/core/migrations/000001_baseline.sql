BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);

CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version bigint PRIMARY KEY CHECK (version > 0),
    applied_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.schema_migrations (version) VALUES (1)
ON CONFLICT (version) DO NOTHING;

COMMIT;
