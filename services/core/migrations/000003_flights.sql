BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 3) AS apply_migration \gset
\if :apply_migration
CREATE FUNCTION public.validate_catalog_timezone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_timezone_names WHERE name = NEW.timezone) THEN
        RAISE EXCEPTION 'unknown timezone' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

ALTER TABLE public.partners ADD UNIQUE (id, kind);

CREATE TABLE public.catalog_offers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    partner_id uuid NOT NULL,
    kind text NOT NULL,
    state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'archived')),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, kind),
    FOREIGN KEY (partner_id, kind) REFERENCES public.partners (id, kind)
);
CREATE INDEX catalog_offers_owner ON public.catalog_offers (partner_id, id);

CREATE TABLE public.airports (
    code text PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
    city text NOT NULL CHECK (length(btrim(city)) BETWEEN 1 AND 100),
    timezone text NOT NULL
);
CREATE TRIGGER airports_validate_timezone BEFORE INSERT OR UPDATE OF timezone ON public.airports
    FOR EACH ROW EXECUTE FUNCTION public.validate_catalog_timezone();

CREATE TABLE public.flight_instances (
    id uuid PRIMARY KEY,
    kind text GENERATED ALWAYS AS ('airline'::text) STORED,
    flight_number text NOT NULL CHECK (flight_number ~ '^[A-Z0-9]{2,8}$'),
    origin text NOT NULL REFERENCES public.airports(code),
    destination text NOT NULL REFERENCES public.airports(code),
    departure_at timestamptz NOT NULL CHECK (isfinite(departure_at)),
    arrival_at timestamptz NOT NULL CHECK (isfinite(arrival_at)),
    stops smallint NOT NULL DEFAULT 0 CHECK (stops BETWEEN 0 AND 2),
    FOREIGN KEY (id, kind) REFERENCES public.catalog_offers (id, kind),
    CHECK (origin <> destination AND arrival_at > departure_at)
);
CREATE INDEX flights_by_route ON public.flight_instances (origin, destination, departure_at);

CREATE TABLE public.flight_inventory (
    flight_instance_id uuid REFERENCES public.flight_instances(id),
    cabin text CHECK (cabin IN ('economy', 'premium_economy', 'business', 'first')),
    price_idr bigint NOT NULL CHECK (price_idr BETWEEN 1 AND 1000000000),
    capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
    held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
    sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0 AND sold <= capacity - held),
    version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
    PRIMARY KEY (flight_instance_id, cabin)
);

INSERT INTO public.schema_migrations (version) VALUES (3);
\endif
COMMIT;
