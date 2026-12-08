\ir ../../services/core/migrations/000001_baseline.sql

CREATE TEMP TABLE first_run AS
SELECT version, applied_at FROM public.schema_migrations;

\ir ../../services/core/migrations/000001_baseline.sql

DO $$
BEGIN
    IF (SELECT count(*) FROM public.schema_migrations) <> 1
        OR NOT EXISTS (
            SELECT 1 FROM public.schema_migrations
            JOIN first_run USING (version, applied_at)
            WHERE version = 1
        )
    THEN
        RAISE EXCEPTION 'baseline must be recorded once and retain its timestamp on rerun';
    END IF;
END;
$$;
