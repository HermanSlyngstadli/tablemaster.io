BEGIN;
SELECT plan(15);

INSERT INTO auth.users (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'ada@example.test'),
    ('22222222-2222-2222-2222-222222222222', 'bo@example.test');

CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
END;
$$;

-- Bo has a campaign and an ambience of his own
SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');
INSERT INTO public.campaign (id, name) VALUES ('bbbbbbbb-0000-0000-0000-000000000001', 'Bo''s campaign');
INSERT INTO public.library_entry (id, campaign_id, category, name)
VALUES ('bbbbbbbb-0000-0000-0000-0000000000a1', 'bbbbbbbb-0000-0000-0000-000000000001', 'A', 'Bo''s rain');

-- Ada's campaign, sessions and library
SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');
INSERT INTO public.campaign (id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Ada''s campaign');
INSERT INTO public.library_entry (id, campaign_id, category, name) VALUES
    ('aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 'A', 'Storm outside the inn'),
    ('aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001', 'N', 'Mirandir');

INSERT INTO public.session (id, campaign_id, title) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000051', 'aaaaaaaa-0000-0000-0000-000000000001', 'The drowned bell'),
    ('aaaaaaaa-0000-0000-0000-000000000052', 'aaaaaaaa-0000-0000-0000-000000000001', 'Into the reef');
SELECT results_eq(
    $$ SELECT number FROM public.session ORDER BY number $$,
    ARRAY[1, 2],
    'Sessions are numbered in order within the campaign'
);

SELECT throws_ok(
    $$ UPDATE public.session SET number = 9 WHERE title = 'Into the reef' $$,
    '23514', NULL, 'A session keeps its number'
);

INSERT INTO public.library_entry (id, campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 'A', 'Quiet harbour');
INSERT INTO public.scene (id, session_id, campaign_id, position, title) VALUES
    ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-000000000051', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'The inn');
INSERT INTO public.scene_ambience (scene_id, entry_id, campaign_id, position) VALUES
    ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000a2', 'aaaaaaaa-0000-0000-0000-000000000001', 0),
    ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001', 1);
SELECT results_eq(
    $$ SELECT entry_id FROM public.scene_ambience ORDER BY position $$,
    ARRAY['aaaaaaaa-0000-0000-0000-0000000000a2'::uuid, 'aaaaaaaa-0000-0000-0000-0000000000a1'::uuid],
    'A scene can have several ambiences from the library, in order'
);

SELECT throws_ok(
    $$ INSERT INTO public.scene_ambience (scene_id, entry_id, campaign_id)
       VALUES ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
    '23514', NULL, 'The ambiences have to be A entries'
);

SELECT throws_ok(
    $$ INSERT INTO public.scene_ambience (scene_id, entry_id, campaign_id)
       VALUES ('aaaaaaaa-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
    '23514', NULL, 'The ambiences have to come from the same campaign (another campaign''s entry is not found)'
);

SELECT is((SELECT effects FROM public.scene WHERE title = 'The inn'), NULL, 'A new scene offers all effects');
UPDATE public.scene SET effects = ARRAY['wolf', 'thunderClap'] WHERE title = 'The inn';
SELECT is((SELECT effects FROM public.scene WHERE title = 'The inn'), ARRAY['wolf', 'thunderClap'], 'A scene can pick its effects');
SELECT throws_ok(
    $$ UPDATE public.scene SET effects = ARRAY['not a key!'] WHERE title = 'The inn' $$,
    '23514', NULL, 'Effects are plain keys'
);

INSERT INTO public.scene_entry (scene_id, entry_id, campaign_id)
VALUES ('aaaaaaaa-0000-0000-0000-0000000000c1', 'aaaaaaaa-0000-0000-0000-0000000000e1', 'aaaaaaaa-0000-0000-0000-000000000001');
SELECT is((SELECT count(*)::int FROM public.scene_entry), 1, 'A scene can use an entry');

SELECT throws_ok(
    $$ INSERT INTO public.scene_entry (scene_id, entry_id, campaign_id)
       VALUES ('aaaaaaaa-0000-0000-0000-0000000000c1', 'bbbbbbbb-0000-0000-0000-0000000000a1', 'aaaaaaaa-0000-0000-0000-000000000001') $$,
    '23503', NULL, 'A scene cannot use another campaign''s entry'
);

-- Deleting from the library
DELETE FROM public.library_entry WHERE name = 'Storm outside the inn';
SELECT results_eq(
    $$ SELECT entry_id FROM public.scene_ambience $$,
    ARRAY['aaaaaaaa-0000-0000-0000-0000000000a2'::uuid],
    'Deleting an ambience takes it off the scene'
);
SELECT is((SELECT count(*)::int FROM public.scene WHERE title = 'The inn'), 1, '... and keeps the scene');

-- Bo can't see or change Ada's sessions
SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');
SELECT is((SELECT count(*)::int FROM public.session), 0, 'Someone else sees none of the sessions');
SELECT throws_ok(
    $$ INSERT INTO public.session (campaign_id, title) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Sneaky') $$,
    '42501', NULL, 'Someone else cannot add a session'
);

-- Deleting a session takes its scenes with it
SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');
DELETE FROM public.session WHERE title = 'The drowned bell';
SELECT is(
    (SELECT count(*)::int FROM public.scene) + (SELECT count(*)::int FROM public.scene_entry)
        + (SELECT count(*)::int FROM public.scene_ambience),
    0,
    'Deleting a session deletes its scenes and their links'
);

SELECT * FROM finish();
ROLLBACK;
