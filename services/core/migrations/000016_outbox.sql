BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 16) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.outbox_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type text NOT NULL,
    schema_version smallint NOT NULL DEFAULT 1 CHECK (schema_version > 0),
    booking_id uuid NOT NULL REFERENCES public.bookings(id),
    aggregate_version bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    attempt_id uuid REFERENCES public.payment_attempts(id),
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    failures smallint NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 5),
    published_at timestamptz,
    dead_lettered_at timestamptz,
    CHECK (published_at IS NULL OR dead_lettered_at IS NULL)
);
CREATE INDEX outbox_events_ready ON public.outbox_events(available_at,aggregate_version)
    WHERE published_at IS NULL AND dead_lettered_at IS NULL;
CREATE TABLE public.inbox_events (
    consumer text NOT NULL,
    event_id uuid NOT NULL REFERENCES public.outbox_events(id),
    processed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (consumer,event_id)
);
CREATE TABLE public.outbox_dead_letters (
    event_id uuid PRIMARY KEY REFERENCES public.outbox_events(id),
    reason text NOT NULL CHECK (reason IN ('unsupported_event','consumer_error')),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.payment_attempts ADD COLUMN dispatch_ready boolean NOT NULL DEFAULT false;
INSERT INTO public.outbox_events(event_type,booking_id,attempt_id)
SELECT 'payment.requested',booking_id,id FROM public.payment_attempts WHERE state IN ('intent','unknown');

CREATE FUNCTION public.record_booking_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        INSERT INTO public.outbox_events(event_type,booking_id)
        VALUES ('booking.created',NEW.id),('reservation.held',NEW.id);
    ELSIF NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('expired','confirmed','cancelled') THEN
        INSERT INTO public.outbox_events(event_type,booking_id)
        VALUES (CASE NEW.state WHEN 'expired' THEN 'reservation.expired' ELSE 'booking.' || NEW.state END,NEW.id);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER booking_outbox AFTER INSERT OR UPDATE OF state ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.record_booking_events();

CREATE FUNCTION public.record_payment_events() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    event_name text;
BEGIN
    IF TG_OP='INSERT' THEN
        event_name := 'payment.requested';
    ELSIF NEW.state IS DISTINCT FROM OLD.state THEN
        event_name := CASE
            WHEN NEW.state='unknown' THEN 'payment.unknown'
            WHEN NEW.state='failed' THEN 'payment.failed'
            WHEN NEW.state='succeeded' AND NEW.operation='authorize' THEN 'payment.authorized'
            WHEN NEW.state='succeeded' AND NEW.operation='capture' THEN 'payment.captured'
            WHEN NEW.state='succeeded' AND NEW.operation='void' THEN 'payment.voided'
            WHEN NEW.state='succeeded' AND NEW.operation='refund' THEN 'refund.completed'
        END;
    END IF;
    IF event_name IS NOT NULL THEN
        INSERT INTO public.outbox_events(event_type,booking_id,attempt_id) VALUES (event_name,NEW.booking_id,NEW.id);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER payment_outbox AFTER INSERT OR UPDATE OF state ON public.payment_attempts
FOR EACH ROW EXECUTE FUNCTION public.record_payment_events();
INSERT INTO public.schema_migrations (version) VALUES (16);
\endif
COMMIT;
