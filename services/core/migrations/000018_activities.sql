BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 18) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.partners DROP CONSTRAINT partners_kind_check;
ALTER TABLE public.partners ADD CONSTRAINT partners_kind_check CHECK (kind IN ('airline', 'hotel', 'activity'));

CREATE TABLE public.activities (
    id uuid PRIMARY KEY,
    kind text GENERATED ALWAYS AS ('activity'::text) STORED,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
    destination text NOT NULL REFERENCES public.airports(code),
    category text NOT NULL CHECK (category IN ('nature', 'culture', 'sightseeing')),
    format text NOT NULL CHECK (format IN ('fixed_date', 'scheduled')),
    timezone text NOT NULL,
    venue text NOT NULL CHECK (length(btrim(venue)) BETWEEN 1 AND 200),
    meeting_point text NOT NULL CHECK (length(btrim(meeting_point)) BETWEEN 1 AND 400),
    description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 2000),
    operating_hours text NOT NULL CHECK (length(btrim(operating_hours)) BETWEEN 1 AND 400),
    image_key text NOT NULL CHECK (image_key ~ '^[a-z][a-z0-9-]{0,60}$'),
    FOREIGN KEY (id,kind) REFERENCES public.catalog_offers(id,kind),
    UNIQUE (id,timezone,format)
);
CREATE TRIGGER activities_validate_timezone BEFORE INSERT OR UPDATE OF timezone ON public.activities
    FOR EACH ROW EXECUTE FUNCTION public.validate_catalog_timezone();
CREATE INDEX activities_discovery ON public.activities(destination,category,name,id);

CREATE TABLE public.activity_packages (
    id uuid PRIMARY KEY,
    activity_id uuid NOT NULL REFERENCES public.activities(id),
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 160),
    inclusions text[] NOT NULL CHECK (cardinality(inclusions) BETWEEN 1 AND 16),
    eligibility text NOT NULL CHECK (length(btrim(eligibility)) BETWEEN 1 AND 600),
    redemption text NOT NULL CHECK (length(btrim(redemption)) BETWEEN 1 AND 600),
    active boolean NOT NULL DEFAULT true,
    UNIQUE (activity_id,id)
);

CREATE TABLE public.activity_policies (
    package_id uuid NOT NULL REFERENCES public.activity_packages(id),
    version integer NOT NULL CHECK (version > 0),
    terms text NOT NULL CHECK (length(btrim(terms)) BETWEEN 1 AND 1000),
    refund_cutoff_minutes integer CHECK (refund_cutoff_minutes BETWEEN 0 AND 43200),
    cancellation_fee_percent integer NOT NULL CHECK (cancellation_fee_percent BETWEEN 0 AND 100),
    PRIMARY KEY (package_id,version)
);

-- A slot is the physical occurrence and the single pool shared by every linked package.
CREATE TABLE public.activity_slots (
    id uuid PRIMARY KEY,
    activity_id uuid NOT NULL,
    timezone text NOT NULL,
    format text NOT NULL,
    starts_at timestamptz NOT NULL CHECK (isfinite(starts_at)),
    ends_at timestamptz NOT NULL CHECK (isfinite(ends_at) AND ends_at > starts_at),
    meeting_at timestamptz,
    visit_date date GENERATED ALWAYS AS ((starts_at AT TIME ZONE timezone)::date) STORED,
    capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
    held integer NOT NULL DEFAULT 0 CHECK (held BETWEEN 0 AND capacity),
    sold integer NOT NULL DEFAULT 0 CHECK (sold BETWEEN 0 AND capacity - held),
    FOREIGN KEY (activity_id,timezone,format) REFERENCES public.activities(id,timezone,format),
    UNIQUE (activity_id,id),
    UNIQUE (activity_id,starts_at),
    CHECK (ends_at AT TIME ZONE timezone <= ((starts_at AT TIME ZONE timezone)::date + 1)::timestamp),
    CHECK ((format = 'fixed_date' AND meeting_at IS NULL)
        OR (format = 'scheduled' AND meeting_at IS NOT NULL
            AND meeting_at BETWEEN starts_at - interval '2 hours' AND starts_at
            AND (meeting_at AT TIME ZONE timezone)::date = visit_date))
);
CREATE INDEX activity_slots_by_day ON public.activity_slots(activity_id,visit_date,starts_at);

CREATE TABLE public.activity_slot_packages (
    activity_id uuid NOT NULL,
    slot_id uuid NOT NULL,
    package_id uuid NOT NULL,
    policy_version integer NOT NULL,
    adult_price_idr bigint NOT NULL CHECK (adult_price_idr BETWEEN 1 AND 1000000000),
    child_price_idr bigint CHECK (child_price_idr BETWEEN 1 AND 1000000000),
    PRIMARY KEY (slot_id,package_id),
    FOREIGN KEY (activity_id,slot_id) REFERENCES public.activity_slots(activity_id,id),
    FOREIGN KEY (activity_id,package_id) REFERENCES public.activity_packages(activity_id,id),
    FOREIGN KEY (package_id,policy_version) REFERENCES public.activity_policies(package_id,version)
);

INSERT INTO public.schema_migrations (version) VALUES (18);
\endif
COMMIT;
