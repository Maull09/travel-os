BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 15) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.bookings
    DROP CONSTRAINT bookings_state_check, DROP CONSTRAINT bookings_check, DROP CONSTRAINT bookings_check1,
    ADD CONSTRAINT bookings_state_check CHECK (state IN ('held','payment_pending','recovery_pending','confirmed','failed','expired','cancel_pending','cancelled')),
    ADD CONSTRAINT bookings_sold_state CHECK ((hold_state='sold') = (state IN ('confirmed','cancel_pending'))),
    ADD CONSTRAINT bookings_released_state CHECK ((hold_state='released') = (state IN ('failed','expired','cancelled')));
CREATE TABLE public.booking_cancellations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id),
    refund_idr bigint NOT NULL CHECK (refund_idr>0),
    expires_at timestamptz NOT NULL,
    approved_at timestamptz
);
ALTER TABLE public.payment_attempts ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE TABLE public.reconciliation_audit (
    request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id uuid NOT NULL REFERENCES public.users(id),
    attempt_id uuid NOT NULL REFERENCES public.payment_attempts(id),
    operation_key text NOT NULL,
    reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 240),
    outcome text NOT NULL CHECK (outcome IN ('scheduled','ineligible')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(actor_id, operation_key)
);
INSERT INTO public.schema_migrations (version) VALUES (15);
\endif
COMMIT;
