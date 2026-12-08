BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 6) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.trips (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES public.users(id),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    travelers integer NOT NULL CHECK (travelers BETWEEN 1 AND 9),
    revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trips_owner_updated ON public.trips(owner_id, updated_at DESC, id);

CREATE TABLE public.trip_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    offer_id uuid NOT NULL,
    kind text NOT NULL,
    variant text NOT NULL CHECK (length(variant) BETWEEN 1 AND 40),
    starts date NOT NULL CHECK (isfinite(starts)),
    ends date NOT NULL CHECK (isfinite(ends) AND ends >= starts),
    amount_idr bigint NOT NULL CHECK (amount_idr > 0),
    selection jsonb NOT NULL CHECK (jsonb_typeof(selection) = 'object'),
    details jsonb NOT NULL CHECK (jsonb_typeof(details) = 'object'),
    FOREIGN KEY (offer_id,kind) REFERENCES public.catalog_offers(id,kind),
    UNIQUE (trip_id, offer_id, variant, starts)
);
CREATE INDEX trip_items_timeline ON public.trip_items(trip_id,starts,id);

INSERT INTO public.schema_migrations (version) VALUES (6);
\endif
COMMIT;
