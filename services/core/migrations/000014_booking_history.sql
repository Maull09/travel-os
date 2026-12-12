BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 14) AS apply_migration \gset
\if :apply_migration
ALTER TABLE public.bookings ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE INDEX bookings_owner_history ON public.bookings(owner_id, created_at DESC, id DESC);
CREATE TABLE public.booking_history (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id uuid NOT NULL REFERENCES public.bookings(id),
    state text NOT NULL,
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX booking_history_booking ON public.booking_history(booking_id,id);
INSERT INTO public.booking_history(booking_id,state,occurred_at)
SELECT id,state,created_at FROM public.bookings;
CREATE FUNCTION public.record_booking_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR NEW.state IS DISTINCT FROM OLD.state THEN
        INSERT INTO public.booking_history(booking_id,state) VALUES(NEW.id,NEW.state);
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER booking_history_write AFTER INSERT OR UPDATE OF state ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.record_booking_state();
INSERT INTO public.schema_migrations (version) VALUES (14);
\endif
COMMIT;
