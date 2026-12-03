-- Seed demo users (auth), profiles, dining tables and default settings.

-- 1. Auth users -------------------------------------------------------------
INSERT INTO auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
) VALUES (
  '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
  'admin@espetaria.com', crypt('admin123', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"name":"Administrador"}', now(), now(), '', '', '', ''
), (
  '00000000-0000-0000-0000-000000000000', gen_random_uuid(), 'authenticated', 'authenticated',
  'operador@espetaria.com', crypt('operador123', gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', '{"name":"Operador"}', now(), now(), '', '', '', ''
);

-- 2. Identities (provider_id must be the unique sub) -------------------------
INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
SELECT gen_random_uuid(), u.id, u.id::text,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
FROM auth.users u
WHERE u.email IN ('admin@espetaria.com', 'operador@espetaria.com');

-- 3. Profiles ---------------------------------------------------------------
INSERT INTO public.app_users (id, name, email, username, role, active)
SELECT u.id,
       coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1)),
       u.email,
       split_part(u.email, '@', 1),
       CASE WHEN u.email = 'admin@espetaria.com' THEN 'admin' ELSE 'operator' END,
       true
FROM auth.users u
WHERE u.email IN ('admin@espetaria.com', 'operador@espetaria.com');

-- 4. Dining tables 1..12 ----------------------------------------------------
INSERT INTO public.dining_tables (number, seats)
SELECT n, 4 FROM generate_series(1, 12) AS n
WHERE NOT EXISTS (SELECT 1 FROM public.dining_tables);

-- 5. Default settings -------------------------------------------------------
INSERT INTO public.settings (key, value)
VALUES ('establishment_name', to_jsonb('EspetoGestor'::text))
ON CONFLICT (key) DO NOTHING;