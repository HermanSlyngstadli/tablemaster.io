-- Local development only: `supabase db reset` runs this; it is never pushed to production.
--
-- A test account for trying signed-in features without Google. Sign in from the
-- browser console on the dev server:
--   await (await import('/src/supabaseClient.ts')).supabase.auth.signInWithPassword({
--     email: 'gm@tablemaster.test', password: 'local-Z18Zz3GVZkAmnhvJ' })
INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token
) VALUES (
    '00000000-0000-0000-0000-000000000000', 'b0b0b0b0-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
    'gm@tablemaster.test', crypt('local-Z18Zz3GVZkAmnhvJ', gen_salt('bf')), now(),
    '{"provider": "email", "providers": ["email"]}', '{"full_name": "Test GM"}', now(), now(),
    '', '', '', ''
) ON CONFLICT (id) DO NOTHING;

INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
VALUES (
    gen_random_uuid(), 'b0b0b0b0-0000-4000-8000-000000000001', 'b0b0b0b0-0000-4000-8000-000000000001',
    '{"sub": "b0b0b0b0-0000-4000-8000-000000000001", "email": "gm@tablemaster.test"}', 'email', now(), now(), now()
) ON CONFLICT DO NOTHING;
