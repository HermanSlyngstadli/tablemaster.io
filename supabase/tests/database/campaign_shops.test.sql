BEGIN;
SELECT plan(11);

-- Users: Ada owns a campaign, Bo doesn't.
INSERT INTO auth.users (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'ada@example.test'),
    ('22222222-2222-2222-2222-222222222222', 'bo@example.test');

CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
END;
$$;

SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');
INSERT INTO public.campaign (id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Ada''s campaign');

-- Creating a shop also creates its S entry
SELECT lives_ok(
    $$ SELECT public.create_campaign_shop('aaaaaaaa-0000-0000-0000-000000000001', ' The Salt Cellar ', 'Spices and gossip', 'Sunnivik', NULL, 'Grocer') $$,
    'Owner can create a campaign shop'
);
SELECT is(
    (SELECT category || number FROM public.library_entry WHERE name = 'The Salt Cellar'),
    'S1',
    'The shop gets the next S key'
);
SELECT is(
    (SELECT s.name FROM public.shop s JOIN public.library_entry e ON e.id = s.library_entry_id WHERE e.name = 'The Salt Cellar'),
    'The Salt Cellar',
    'The shop is linked to its entry, with the name trimmed'
);
SELECT is(
    (SELECT tags FROM public.library_entry WHERE name = 'The Salt Cellar'),
    ARRAY['Grocer'],
    'The shop type becomes a tag'
);
SELECT is(
    (SELECT data ->> 'tool' FROM public.library_entry WHERE name = 'The Salt Cellar'),
    'shops',
    'The entry records which tool made it'
);

-- A blank name makes neither
SELECT throws_ok(
    $$ SELECT public.create_campaign_shop('aaaaaaaa-0000-0000-0000-000000000001', '  ') $$,
    '23514',
    NULL,
    'A blank name is refused'
);
SELECT is((SELECT count(*)::int FROM public.shop WHERE campaign_id IS NOT NULL), 1, 'A refused shop leaves no shop behind');

-- Names and descriptions stay in step
UPDATE public.shop SET name = 'The Salt Cellar & Co', description = 'Spices, gossip and tea' WHERE name = 'The Salt Cellar';
SELECT is(
    (SELECT name || ' / ' || description FROM public.library_entry WHERE category = 'S'),
    'The Salt Cellar & Co / Spices, gossip and tea',
    'Editing the shop updates its entry'
);
UPDATE public.library_entry SET name = 'Salt & Sons', description = 'Family grocer' WHERE category = 'S';
SELECT is(
    (SELECT name || ' / ' || description FROM public.shop WHERE campaign_id IS NOT NULL),
    'Salt & Sons / Family grocer',
    'Editing the entry updates its shop'
);

-- Someone else's campaign
SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');
SELECT throws_ok(
    $$ SELECT public.create_campaign_shop('aaaaaaaa-0000-0000-0000-000000000001', 'Intruder Imports') $$,
    '42501',
    NULL,
    'Nobody can create a shop in someone else''s campaign'
);
RESET ROLE;

-- Signed out
SET LOCAL ROLE anon;
SELECT throws_ok(
    $$ SELECT public.create_campaign_shop('aaaaaaaa-0000-0000-0000-000000000001', 'Ghost Goods') $$,
    '42501',
    NULL,
    'Signed-out visitors cannot create shops'
);
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
