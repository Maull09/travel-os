BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 7) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.room_types
    ADD COLUMN description text CHECK (length(btrim(description)) BETWEEN 1 AND 700),
    ADD COLUMN bed_setup text CHECK (length(btrim(bed_setup)) BETWEEN 1 AND 120),
    ADD COLUMN size_m2 integer CHECK (size_m2 BETWEEN 1 AND 2000),
    ADD COLUMN room_view text CHECK (length(btrim(room_view)) BETWEEN 1 AND 120),
    ADD COLUMN features text[] NOT NULL DEFAULT '{}' CHECK (cardinality(features) <= 24),
    ADD COLUMN demo_gallery text CHECK (demo_gallery IN ('double', 'family'));

INSERT INTO public.schema_migrations (version) VALUES (7);
\endif
COMMIT;
