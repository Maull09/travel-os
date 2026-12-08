BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 5) AS apply_migration \gset
\if :apply_migration
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TABLE public.catalog_rates (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    flight_id uuid,
    cabin text,
    room_type_id uuid REFERENCES public.room_types(id),
    begins date NOT NULL CHECK (isfinite(begins)),
    ends date NOT NULL CHECK (isfinite(ends) AND ends > begins),
    price_idr bigint NOT NULL CHECK (price_idr BETWEEN 1 AND 1000000000),
    terms text NOT NULL CHECK (length(btrim(terms)) BETWEEN 1 AND 1000),
    archived boolean NOT NULL DEFAULT false,
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    FOREIGN KEY (flight_id, cabin) REFERENCES public.flight_inventory(flight_instance_id, cabin),
    CHECK ((flight_id IS NOT NULL AND cabin IS NOT NULL AND room_type_id IS NULL)
        OR (flight_id IS NULL AND cabin IS NULL AND room_type_id IS NOT NULL)),
    EXCLUDE USING gist (flight_id WITH =, cabin WITH =, daterange(begins,ends) WITH &&)
        WHERE (NOT archived AND flight_id IS NOT NULL),
    EXCLUDE USING gist (room_type_id WITH =, daterange(begins,ends) WITH &&)
        WHERE (NOT archived AND room_type_id IS NOT NULL)
);
INSERT INTO public.schema_migrations (version) VALUES (5);
\endif
COMMIT;
