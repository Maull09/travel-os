BEGIN;
SELECT pg_advisory_xact_lock(817031, 1);
SELECT NOT EXISTS (SELECT FROM public.schema_migrations WHERE version = 2) AS apply_migration \gset
\if :apply_migration
CREATE TABLE public.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 254),
    display_name text NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 100),
    password_salt bytea NOT NULL CHECK (octet_length(password_salt) = 16),
    password_hash bytea NOT NULL CHECK (octet_length(password_hash) = 32),
    is_customer boolean NOT NULL DEFAULT true,
    is_admin boolean NOT NULL DEFAULT false
);

CREATE TABLE public.partners (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 100),
    kind text NOT NULL CHECK (kind IN ('airline', 'hotel'))
);

CREATE TABLE public.memberships (
    user_id uuid REFERENCES public.users(id) ON DELETE CASCADE,
    partner_id uuid REFERENCES public.partners(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, partner_id)
);

CREATE TABLE public.sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE INDEX sessions_user_id_idx ON public.sessions(user_id);
INSERT INTO public.schema_migrations (version) VALUES (2);
\endif
COMMIT;
