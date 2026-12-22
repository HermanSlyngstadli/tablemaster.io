BEGIN;
SELECT plan(5);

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

SELECT is(public.next_library_key('aaaaaaaa-0000-0000-0000-000000000001', 'L'), 1, 'An empty category starts at 1');

INSERT INTO public.library_entry (campaign_id, category, name)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'L', 'Sunnivik'),
       ('aaaaaaaa-0000-0000-0000-000000000001', 'L', 'Hvalbø');
SELECT is(public.next_library_key('aaaaaaaa-0000-0000-0000-000000000001', 'L'), 3, 'It follows the keys handed out');

DELETE FROM public.library_entry WHERE name = 'Hvalbø';
SELECT is(public.next_library_key('aaaaaaaa-0000-0000-0000-000000000001', 'L'), 3, 'A deleted key is not offered again');

SELECT pg_temp.act_as('22222222-2222-2222-2222-222222222222');
SELECT throws_ok(
    $$ SELECT public.next_library_key('aaaaaaaa-0000-0000-0000-000000000001', 'L') $$,
    '42501', NULL, 'Someone else cannot read the campaign''s counter'
);

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok(
    $$ SELECT public.next_library_key('aaaaaaaa-0000-0000-0000-000000000001', 'L') $$,
    '42501', NULL, 'Signed-out visitors cannot call it'
);

SELECT * FROM finish();
ROLLBACK;
