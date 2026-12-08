BEGIN;
INSERT INTO public.partners (id, name, kind) VALUES
    ('11111111-1111-4111-8111-111111111111', 'Identity Test Airline', 'airline'),
    ('22222222-2222-4222-8222-222222222222', 'Identity Test Hotel', 'hotel')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.memberships (user_id, partner_id)
SELECT id, '11111111-1111-4111-8111-111111111111'
FROM public.users WHERE email = 'identity-airline@example.test'
ON CONFLICT DO NOTHING;

INSERT INTO public.memberships (user_id, partner_id)
SELECT id, '22222222-2222-4222-8222-222222222222'
FROM public.users WHERE email = 'identity-hotel@example.test'
ON CONFLICT DO NOTHING;

UPDATE public.users SET is_admin = true WHERE email = 'identity-admin@example.test';

INSERT INTO public.sessions (token_hash, user_id, expires_at)
SELECT sha256(decode(repeat('2a', 32), 'hex')), id, now() - interval '1 minute'
FROM public.users WHERE email = 'identity-customer@example.test'
ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at;
COMMIT;
