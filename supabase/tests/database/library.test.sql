-- Campaigns, library keys and shop access.
-- Run with: supabase test db
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;

SELECT plan(25);

-- Two users and an admin
INSERT INTO auth.users (id, email, raw_app_meta_data) VALUES
    ('11111111-1111-1111-1111-111111111111', 'ada@example.test', '{}'),
    ('22222222-2222-2222-2222-222222222222', 'bo@example.test', '{}'),
    ('33333333-3333-3333-3333-333333333333', 'admin@example.test', '{"role": "admin"}');

CREATE FUNCTION pg_temp.act_as(uid uuid, app_meta jsonb DEFAULT '{}') RETURNS void LANGUAGE sql AS $$
    SELECT set_config('request.jwt.claims',
        json_build_object('sub', uid, 'role', 'authenticated', 'app_metadata', app_meta)::text, true);
    SET LOCAL ROLE authenticated;
$$;

-- ---------------------------------------------------------------- Ada's campaign
SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');

INSERT INTO public.campaign (id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Sundered Coast');

SELECT is(
    (SELECT owner_id FROM public.campaign WHERE id = 'aaaaaaaa-0000-0000-0000-000000000001'),
    '11111111-1111-1111-1111-111111111111'::uuid,
    'a new campaign belongs to whoever made it');

-- Keys count up per category, and the number sent is ignored
INSERT INTO public.library_entry (campaign_id, category, number, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'N', 99, 'Mirandir');
INSERT INTO public.library_entry (campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'N', 'Theldra');
INSERT INTO public.library_entry (campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'L', 'Sunnivik');

SELECT results_eq(
    $$SELECT category::text || number FROM public.library_entry ORDER BY name$$,
    ARRAY['N1', 'L1', 'N2'],
    'keys count up from 1 in each category, whatever number is sent');

-- A deleted key is never handed out again
DELETE FROM public.library_entry WHERE name = 'Theldra';
INSERT INTO public.library_entry (campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'N', 'Caelendor');
SELECT is(
    (SELECT number FROM public.library_entry WHERE name = 'Caelendor'), 3,
    'after deleting N2 the next NPC is N3, not N2 again');

-- A key is permanent
SELECT throws_ok(
    $$UPDATE public.library_entry SET number = 7 WHERE name = 'Mirandir'$$,
    '23514', NULL, 'an entry cannot be renumbered');
SELECT throws_ok(
    $$UPDATE public.library_entry SET category = 'L' WHERE name = 'Mirandir'$$,
    '23514', NULL, 'an entry cannot change category');
SELECT lives_ok(
    $$UPDATE public.library_entry SET name = 'Mirandir the Ferryman', tags = '{elf}' WHERE name = 'Mirandir'$$,
    'name, tags and the rest can change');

SELECT throws_ok(
    $$INSERT INTO public.library_entry (campaign_id, category, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'X', 'Bad')$$,
    '23514', NULL, 'only N, L, M, S and A are categories');

SELECT throws_ok(
    $$SELECT * FROM public.campaign_key_counter$$,
    '42501', NULL, 'the key counter cannot be read directly');

-- Ada's own shop: an S entry plus the shop row
INSERT INTO public.library_entry (id, campaign_id, category, name)
VALUES ('eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'S', 'The Gilded Cauldron');
SELECT lives_ok(
    $$INSERT INTO public.shop (id, name, campaign_id, library_entry_id)
      VALUES ('5555aaaa-0000-0000-0000-000000000001', 'The Gilded Cauldron',
              'aaaaaaaa-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001')$$,
    'an owner can add a shop to their campaign');
SELECT lives_ok(
    $$INSERT INTO public.shop_item (shop_id, name, long_description, cost, item_type)
      VALUES ('5555aaaa-0000-0000-0000-000000000001', 'Healing draught', 'Tastes of pine.', 50, 'Potion')$$,
    'and items to that shop');
SELECT throws_ok(
    $$INSERT INTO public.shop (name, campaign_id) VALUES ('No key', 'aaaaaaaa-0000-0000-0000-000000000001')$$,
    '23514', NULL, 'a campaign shop must have its library entry');
SELECT throws_ok(
    $$INSERT INTO public.shop (name) VALUES ('Public shop by a non-admin')$$,
    '42501', NULL, 'only admins add public shops');

-- ---------------------------------------------------------------- Bo sees none of it
RESET ROLE;
SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');

SELECT is((SELECT count(*) FROM public.campaign)::int, 0, 'another user cannot see the campaign');
SELECT is((SELECT count(*) FROM public.library_entry)::int, 0, 'another user cannot see its library');
SELECT is((SELECT count(*) FROM public.shop WHERE campaign_id IS NOT NULL)::int, 0, 'or its shops');
SELECT is((SELECT count(*) FROM public.shop_item WHERE shop_id = '5555aaaa-0000-0000-0000-000000000001')::int, 0, 'or their items');

SELECT throws_ok(
    $$INSERT INTO public.library_entry (campaign_id, category, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'N', 'Intruder')$$,
    '42501', NULL, 'another user cannot add to the library');

UPDATE public.library_entry SET name = 'Hacked' WHERE campaign_id = 'aaaaaaaa-0000-0000-0000-000000000001';
DELETE FROM public.campaign WHERE id = 'aaaaaaaa-0000-0000-0000-000000000001';

-- ---------------------------------------------------------------- Ada again
RESET ROLE;
SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');

SELECT is((SELECT count(*) FROM public.library_entry WHERE name = 'Hacked')::int, 0, 'another user cannot rename entries');
SELECT is((SELECT count(*) FROM public.campaign)::int, 1, 'or delete the campaign');

INSERT INTO public.library_entry (campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'N', 'Nymaeth');
SELECT is(
    (SELECT number FROM public.library_entry WHERE name = 'Nymaeth'), 4,
    'a refused insert by someone else uses up no number');

-- Deleting the S entry deletes its shop and items
DELETE FROM public.library_entry WHERE id = 'eeeeeeee-0000-0000-0000-000000000001';
SELECT is((SELECT count(*) FROM public.shop WHERE id = '5555aaaa-0000-0000-0000-000000000001')::int, 0,
    'deleting a shop''s S entry deletes the shop');

-- ---------------------------------------------------------------- Admin
RESET ROLE;
SELECT pg_temp.act_as('33333333-3333-3333-3333-333333333333', '{"role": "admin"}');

SELECT lives_ok(
    $$INSERT INTO public.shop (id, name) VALUES ('5555bbbb-0000-0000-0000-000000000001', 'Public Emporium')$$,
    'admins still add public shops');
SELECT is((SELECT count(*) FROM public.library_entry)::int, 0, 'admins cannot see other people''s libraries');

-- ---------------------------------------------------------------- Signed out
RESET ROLE;
SELECT set_config('request.jwt.claims', '{"role": "anon"}', true);
SET LOCAL ROLE anon;

SELECT is((SELECT count(*) FROM public.shop WHERE id = '5555bbbb-0000-0000-0000-000000000001')::int, 1,
    'signed-out visitors can read public shops');
SELECT throws_ok($$SELECT * FROM public.campaign$$, '42501', NULL, 'signed-out visitors cannot query campaigns');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
