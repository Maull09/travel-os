BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 4) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.properties (
    id uuid PRIMARY KEY,
    kind text GENERATED ALWAYS AS ('hotel'::text) STORED,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    destination text NOT NULL REFERENCES public.airports(code),
    address text NOT NULL CHECK (length(btrim(address)) BETWEEN 1 AND 200),
    timezone text NOT NULL,
    amenities text[] NOT NULL DEFAULT '{}' CHECK (amenities <@ ARRAY['wifi','pool','breakfast','parking']::text[]),
    FOREIGN KEY (id, kind) REFERENCES public.catalog_offers (id, kind)
);
CREATE TRIGGER properties_validate_timezone BEFORE INSERT OR UPDATE OF timezone ON public.properties
    FOR EACH ROW EXECUTE FUNCTION public.validate_catalog_timezone();
CREATE INDEX properties_by_destination ON public.properties(destination);

CREATE TABLE public.room_types (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id uuid NOT NULL REFERENCES public.properties(id),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
    occupancy integer NOT NULL CHECK (occupancy BETWEEN 1 AND 12),
    UNIQUE (property_id, name)
);

CREATE TABLE public.rate_plans (
    room_type_id uuid PRIMARY KEY REFERENCES public.room_types(id),
    price_idr bigint NOT NULL CHECK (price_idr BETWEEN 1 AND 1000000000),
    terms text NOT NULL CHECK (length(btrim(terms)) BETWEEN 1 AND 1000)
);

CREATE TABLE public.room_night_inventory (
    room_type_id uuid REFERENCES public.room_types(id),
    stay_date date CHECK (isfinite(stay_date)),
    capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
    held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
    sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0 AND sold <= capacity - held),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    PRIMARY KEY (room_type_id, stay_date)
);

INSERT INTO public.schema_migrations (version) VALUES (4);
\endif
COMMIT;
