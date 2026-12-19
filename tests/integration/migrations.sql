\ir ../../services/core/migrations/apply.sql

CREATE TEMP TABLE first_run AS
SELECT version, applied_at FROM public.schema_migrations;

\ir ../../services/core/migrations/apply.sql

DO $$
BEGIN
    IF (SELECT array_agg(version ORDER BY version) FROM public.schema_migrations) IS DISTINCT FROM ARRAY[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]::bigint[]
        OR EXISTS (
            SELECT version, applied_at FROM first_run
            EXCEPT
            SELECT version, applied_at FROM public.schema_migrations
        )
    THEN
        RAISE EXCEPTION 'migrations must be recorded once and retain their timestamps on rerun';
    END IF;
END;
$$;
