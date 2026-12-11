BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 12) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.rate_options (
    id uuid PRIMARY KEY,
    room_type_id uuid REFERENCES public.rate_plans(room_type_id) ON DELETE CASCADE,
    flight_instance_id uuid,
    cabin text,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
    price_delta_idr bigint NOT NULL CHECK (price_delta_idr BETWEEN -1000000000 AND 1000000000),
    terms text NOT NULL CHECK (length(btrim(terms)) BETWEEN 1 AND 1000),
    meal_included boolean,
    refundable boolean,
    reschedulable boolean,
    services text[] CHECK (cardinality(services) <= 8),
    checked_bag_kg integer CHECK (checked_bag_kg BETWEEN 0 AND 100),
    FOREIGN KEY (flight_instance_id, cabin) REFERENCES public.flight_inventory(flight_instance_id, cabin) ON DELETE CASCADE,
    UNIQUE (room_type_id, name),
    UNIQUE (flight_instance_id, cabin, name),
    CHECK ((room_type_id IS NOT NULL AND flight_instance_id IS NULL AND cabin IS NULL AND checked_bag_kg IS NULL)
           OR (room_type_id IS NULL AND flight_instance_id IS NOT NULL AND cabin IS NOT NULL))
);

INSERT INTO public.schema_migrations (version) VALUES (12);
\endif
COMMIT;
