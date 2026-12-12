BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 13) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.quotes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES public.users(id),
    trip_id uuid NOT NULL,
    trip_revision bigint NOT NULL CHECK (trip_revision > 0),
    expires_at timestamptz NOT NULL,
    digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
    total_idr bigint NOT NULL CHECK (total_idr > 0),
    snapshot jsonb NOT NULL CHECK (jsonb_typeof(snapshot) = 'object')
);
CREATE INDEX quotes_trip ON public.quotes(trip_id, expires_at);

CREATE TABLE public.checkout_approvals (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id uuid NOT NULL UNIQUE REFERENCES public.quotes(id),
    owner_id uuid NOT NULL REFERENCES public.users(id),
    action text NOT NULL CHECK (action = 'book'),
    digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
    expires_at timestamptz NOT NULL,
    consumed_at timestamptz
);

CREATE TABLE public.bookings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    quote_id uuid NOT NULL UNIQUE REFERENCES public.quotes(id),
    approval_id uuid NOT NULL UNIQUE REFERENCES public.checkout_approvals(id),
    owner_id uuid NOT NULL REFERENCES public.users(id),
    trip_id uuid NOT NULL,
    idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
    request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
    scenario text NOT NULL CHECK (scenario IN ('success','decline','timeout_before_effect','timeout_after_effect','late_capture')),
    state text NOT NULL CHECK (state IN ('held','payment_pending','recovery_pending','confirmed','failed','expired')),
    hold_state text NOT NULL CHECK (hold_state IN ('active','released','sold')),
    hold_expires_at timestamptz NOT NULL,
    resources jsonb NOT NULL CHECK (jsonb_typeof(resources) = 'array' AND jsonb_array_length(resources) > 0),
    total_idr bigint NOT NULL CHECK (total_idr > 0),
    CHECK ((hold_state = 'sold') = (state = 'confirmed')),
    CHECK ((hold_state = 'released') = (state IN ('failed','expired'))),
    UNIQUE (owner_id, idempotency_key)
);
CREATE UNIQUE INDEX bookings_active_trip ON public.bookings(trip_id) WHERE hold_state IN ('active','sold');
CREATE INDEX bookings_expiring ON public.bookings(hold_expires_at, id) WHERE hold_state = 'active';

CREATE TABLE public.payment_attempts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id uuid NOT NULL REFERENCES public.bookings(id),
    operation text NOT NULL CHECK (operation IN ('authorize','capture','void','refund')),
    state text NOT NULL DEFAULT 'intent' CHECK (state IN ('intent','unknown','succeeded','failed','cancelled')),
    amount_idr bigint NOT NULL CHECK (amount_idr > 0),
    next_check_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (booking_id, operation)
);
CREATE INDEX payment_attempts_due ON public.payment_attempts(next_check_at,id) WHERE state IN ('intent','unknown');

-- The simulator commits its own records separately from the booking worker.
CREATE TABLE public.simulator_effects (
    attempt_id uuid PRIMARY KEY REFERENCES public.payment_attempts(id),
    succeeded boolean NOT NULL,
    effect_at timestamptz NOT NULL,
    observable_at timestamptz NOT NULL CHECK (observable_at >= effect_at)
);
CREATE TABLE public.payment_webhook_events (
    id uuid PRIMARY KEY,
    attempt_id uuid NOT NULL REFERENCES public.payment_attempts(id)
);

INSERT INTO public.schema_migrations (version) VALUES (13);
\endif
COMMIT;
