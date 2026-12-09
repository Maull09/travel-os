BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 9) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.properties
    ADD COLUMN house_rules text[] NOT NULL DEFAULT '{}' CHECK (cardinality(house_rules) <= 12);

CREATE TABLE public.catalog_review_samples (
    id uuid PRIMARY KEY,
    property_id uuid REFERENCES public.properties(id),
    airline_id uuid,
    airline_kind text GENERATED ALWAYS AS ('airline'::text) STORED,
    score smallint NOT NULL CHECK (score BETWEEN 1 AND 5),
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
    body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 700),
    traveler_type text NOT NULL CHECK (length(btrim(traveler_type)) BETWEEN 1 AND 40),
    CHECK (num_nonnulls(property_id, airline_id) = 1),
    FOREIGN KEY (airline_id, airline_kind) REFERENCES public.partners(id, kind)
);

INSERT INTO public.schema_migrations (version) VALUES (9);
\endif
COMMIT;
