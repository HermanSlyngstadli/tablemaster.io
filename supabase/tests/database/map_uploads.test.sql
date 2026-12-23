BEGIN;
SELECT plan(7);

INSERT INTO auth.users (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'ada@example.test'),
    ('22222222-2222-2222-2222-222222222222', 'bo@example.test');

CREATE FUNCTION pg_temp.act_as(uid uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
END;
$$;

SELECT is(
    (SELECT public FROM storage.buckets WHERE id = 'maps'),
    false,
    'The maps bucket is private'
);

SELECT pg_temp.act_as('11111111-1111-1111-1111-111111111111');
INSERT INTO public.campaign (id, name) VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'Ada''s campaign');

SELECT lives_ok(
    $$ INSERT INTO storage.objects (bucket_id, name, owner_id)
       VALUES ('maps', 'aaaaaaaa-0000-0000-0000-000000000001/e1/original.webp', '11111111-1111-1111-1111-111111111111') $$,
    'The owner can upload into their campaign''s folder'
);

SELECT is(
    (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'maps'),
    1,
    'The owner can see their map'
);

SELECT throws_ok(
    $$ INSERT INTO storage.objects (bucket_id, name) VALUES ('maps', 'not-a-campaign/original.webp') $$,
    '42501', NULL, 'A path that does not start with a campaign is refused'
);

SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');

SELECT is(
    (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'maps'),
    0,
    'Someone else cannot see the map'
);

SELECT throws_ok(
    $$ INSERT INTO storage.objects (bucket_id, name)
       VALUES ('maps', 'aaaaaaaa-0000-0000-0000-000000000001/e2/original.webp') $$,
    '42501', NULL, 'Someone else cannot upload into the campaign'
);

RESET ROLE;
SET LOCAL ROLE anon;
SELECT is(
    (SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'maps'),
    0,
    'Signed-out visitors see no maps'
);

SELECT * FROM finish();
ROLLBACK;
